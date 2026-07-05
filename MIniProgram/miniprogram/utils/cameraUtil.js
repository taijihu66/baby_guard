/**
 * ESP32-CAM 地址工具 — 实时画面 URL、基础地址提取、报警 /capture 截图
 */

const STORAGE_KEY_CAMERA = 'cameraUrl'
/** 示例格式，实际地址请在设置页配置或由 MQTT video_url 上报 */
const DEFAULT_CAMERA_URL = ''

function getCameraUrl() {
  try {
    var url = wx.getStorageSync(STORAGE_KEY_CAMERA)
    if (url) return normalizeVideoUrl(url)
  } catch (e) {
    console.error('[camera] 读取 cameraUrl 失败', e)
  }
  return DEFAULT_CAMERA_URL
}

function setCameraUrl(url) {
  var value = normalizeVideoUrl(url)
  if (!value) {
    console.warn('[camera] cameraUrl 无效，未保存')
    return ''
  }
  try {
    wx.setStorageSync(STORAGE_KEY_CAMERA, value)
    console.log('[camera] 已保存 cameraUrl', value)
    return value
  } catch (e) {
    console.error('[camera] 保存 cameraUrl 失败', e)
    return ''
  }
}

function sanitizeUrl(url) {
  if (!url) return ''
  if (url.indexOf(':81/stream') >= 0) {
    return ''
  }
  return url
}

/** 补全 http:// 前缀，保证复制与 web-view 使用同一格式 */
function normalizeVideoUrl(url) {
  var value = String(url || '').trim()
  if (!value) return ''
  if (!/^https?:\/\//i.test(value)) {
    value = 'http://' + value.replace(/^\/+/, '')
  }
  if (!/\/view\/?$/i.test(value) && !/\/capture\/?$/i.test(value)) {
    value = value.replace(/\/+$/, '') + '/view'
  }
  return sanitizeUrl(value)
}

function extractBaseUrl(videoUrl) {
  var url = sanitizeUrl(String(videoUrl || '').trim())
  if (!url) return ''
  url = url.replace(/\/view\/?$/i, '').replace(/\/capture\/?$/i, '').replace(/\/+$/, '')
  var match = url.match(/^(https?:\/\/[^/]+)/i)
  return match ? match[1] : url
}

function buildCaptureUrl(videoUrl, timestamp) {
  var base = extractBaseUrl(videoUrl)
  if (!base) return ''
  return base + '/capture?t=' + (timestamp || Date.now())
}

function getEffectiveVideoUrl(videoUrl) {
  var url = normalizeVideoUrl(videoUrl)
  if (url) return url
  return getCameraUrl()
}

var captureQueue = Promise.resolve()

function enqueueCapture(task) {
  var run = captureQueue.then(task, task)
  captureQueue = run.catch(function () {})
  return run
}

function delay(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms)
  })
}

function downloadSnapshotOnce(videoUrl, timestamp) {
  return new Promise(function (resolve) {
    var captureUrl = buildCaptureUrl(videoUrl, timestamp || Date.now())
    if (!captureUrl) {
      console.warn('[camera] 无法构建 capture 地址')
      resolve('')
      return
    }

    console.log('[camera] 下载报警截图', captureUrl)
    wx.downloadFile({
      url: captureUrl,
      timeout: 12000,
      success: function (res) {
        if (res.statusCode === 200 && res.tempFilePath) {
          wx.saveFile({
            tempFilePath: res.tempFilePath,
            success: function (saveRes) {
              console.log('[camera] 截图保存成功', saveRes.savedFilePath)
              resolve(saveRes.savedFilePath)
            },
            fail: function (err) {
              console.error('[camera] saveFile 失败', err)
              resolve('')
            },
          })
        } else {
          console.warn('[camera] downloadFile 状态异常', res.statusCode, captureUrl)
          resolve('')
        }
      },
      fail: function (err) {
        console.warn('[camera] 报警截图下载失败', captureUrl, err)
        resolve('')
      },
    })
  })
}

function downloadSnapshotWithRetry(videoUrl, attempt) {
  var effectiveUrl = getEffectiveVideoUrl(videoUrl)
  var ts = Date.now() + (attempt || 0)
  return downloadSnapshotOnce(effectiveUrl, ts).then(function (path) {
    if (path) return path
    if ((attempt || 0) >= 2) return ''
    return delay(1500).then(function () {
      return downloadSnapshotWithRetry(videoUrl, (attempt || 0) + 1)
    })
  })
}

function downloadSnapshot(videoUrl) {
  return enqueueCapture(function () {
    return downloadSnapshotWithRetry(videoUrl, 0).then(function (path) {
      return delay(400).then(function () {
        return path
      })
    })
  })
}

module.exports = {
  STORAGE_KEY_CAMERA: STORAGE_KEY_CAMERA,
  DEFAULT_CAMERA_URL: DEFAULT_CAMERA_URL,
  getCameraUrl: getCameraUrl,
  setCameraUrl: setCameraUrl,
  extractBaseUrl: extractBaseUrl,
  buildCaptureUrl: buildCaptureUrl,
  getEffectiveVideoUrl: getEffectiveVideoUrl,
  normalizeVideoUrl: normalizeVideoUrl,
  downloadSnapshot: downloadSnapshot,
}
