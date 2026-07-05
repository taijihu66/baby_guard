/**
 * 设备数据服务层 — 处理 MQTT 消息、本地报警缓存
 */

const { DEFAULT_DEVICE_STATE, MOCK_ALERTS } = require('./mock')
const { formatTime } = require('./util')
const constants = require('./constants')
const cameraUtil = require('./cameraUtil')
const { HANDLE_STATUS } = constants

const STORAGE_KEY_ALERTS = 'baby_guard_alerts'
const STORAGE_KEY_ALARM = 'alarm_records'

let deviceState = Object.assign({}, DEFAULT_DEVICE_STATE)
let alerts = loadAlertsFromStorage()
let mqttStatus = 'idle'

function loadAlertsFromStorage() {
  try {
    var alarmRecords = wx.getStorageSync(STORAGE_KEY_ALARM)
    if (alarmRecords && Array.isArray(alarmRecords) && alarmRecords.length > 0) {
      return alarmRecords.map(mapAlarmRecordToAlert)
    }
    var stored = wx.getStorageSync(STORAGE_KEY_ALERTS)
    if (stored && Array.isArray(stored) && stored.length > 0) {
      return stored.map(function (item) {
        return Object.assign({}, item, {
          videoUrl: sanitizeStoredVideoUrl(item.videoUrl),
        })
      })
    }
  } catch (e) {
    console.error('[deviceService] load alerts error', e)
  }
  return []
}

function sanitizeStoredVideoUrl(url) {
  return cameraUtil.normalizeVideoUrl(url)
}

function mapAlarmRecordToAlert(record) {
  var riskLevel = Number(record.riskLevel)
  if (isNaN(riskLevel)) riskLevel = 0
  var confidence = Number(record.confidence)
  if (isNaN(confidence)) confidence = 0

  return {
    id: String(record.id),
    eventType: record.type,
    type: record.type,
    risk_level: riskLevel,
    riskLevel: constants.riskLevelNumToKey(riskLevel),
    risk_score: constants.getRiskScoreByLevel(riskLevel),
    time: record.receiveTime || getNowTimeStr(),
    receiveTime: record.receiveTime || getNowTimeStr(),
    confidence: confidence / 100,
    confidencePercent: confidence,
    message: record.message || '',
    videoUrl: sanitizeStoredVideoUrl(record.videoUrl),
    snapshot_path: record.snapshot_path || '',
    handleStatus: record.handleStatus || HANDLE_STATUS.PENDING,
  }
}

function saveAlarmRecord(record) {
  try {
    var list = wx.getStorageSync(STORAGE_KEY_ALARM) || []
    list.unshift(record)
    if (list.length > 100) {
      list = list.slice(0, 100)
    }
    wx.setStorageSync(STORAGE_KEY_ALARM, list)
    console.log('[alarm] 保存报警记录成功', record.id)
    return true
  } catch (e) {
    console.error('[alarm] 保存报警记录失败', e)
    return false
  }
}

function syncAlarmRecordsFromAlerts() {
  try {
    var records = alerts.map(function (item) {
      var c = Number(item.confidence)
      var confidencePercent = c <= 1 ? Math.round(c * 100) : Math.round(c)
      var riskLevel = item.risk_level
      if (riskLevel == null && item.riskLevel) {
        var levelMap = { normal: 0, follow: 1, warning: 2, emergency: 3 }
        riskLevel = levelMap[item.riskLevel]
      }
      return {
        id: Number(item.id) || Date.now(),
        receiveTime: item.receiveTime || item.time || getNowTimeStr(),
        type: item.eventType || item.type || '',
        riskLevel: Number(riskLevel) || 0,
        confidence: confidencePercent,
        message: item.message || '',
        videoUrl: item.videoUrl || '',
        snapshot_path: item.snapshot_path || '',
        handleStatus: item.handleStatus,
      }
    })
    wx.setStorageSync(STORAGE_KEY_ALARM, records)
  } catch (e) {
    console.error('[alarm] sync alarm_records error', e)
  }
}

function saveAlertsToStorage() {
  try {
    wx.setStorageSync(STORAGE_KEY_ALERTS, alerts)
  } catch (e) {
    console.error('[deviceService] save alerts error', e)
  }
}

function getNowTimeStr() {
  return formatTime(new Date())
}

function formatTimestamp(ts) {
  if (!ts) return getNowTimeStr()
  var ms = Number(ts)
  if (ms < 1e12) ms = ms * 1000
  return formatTime(new Date(ms))
}

function refreshDeviceState() {
  deviceState.lastUpdateTime = getNowTimeStr()
  return Object.assign({}, deviceState)
}

function getDeviceState() {
  if (!deviceState.lastUpdateTime) {
    deviceState.lastUpdateTime = getNowTimeStr()
  }
  deviceState.videoUrl = sanitizeStoredVideoUrl(deviceState.videoUrl)
  deviceState.mqttStatus = mqttStatus
  deviceState.mqttConnected = mqttStatus === constants.MQTT_STATUS.CONNECTED
  return Object.assign({}, deviceState)
}

function setDeviceState(partial) {
  deviceState = Object.assign({}, deviceState, partial, {
    lastUpdateTime: getNowTimeStr(),
  })
  return getDeviceState()
}

function setMqttStatus(status) {
  mqttStatus = status
  deviceState.mqttStatus = status
  deviceState.mqttConnected = status === constants.MQTT_STATUS.CONNECTED
}

function getMqttStatus() {
  return mqttStatus
}

function togglePrivacyMode() {
  deviceState.privacyMode = !deviceState.privacyMode
  deviceState.lastUpdateTime = getNowTimeStr()
  return getDeviceState()
}

function setPrivacyMode(enabled) {
  deviceState.privacyMode = !!enabled
  deviceState.lastUpdateTime = getNowTimeStr()
  return getDeviceState()
}

function getAlerts() {
  return alerts.map(function (item) {
    return Object.assign({}, item, {
      videoUrl: sanitizeStoredVideoUrl(item.videoUrl),
    })
  })
}

function getAlertById(id) {
  if (!id) return null
  var found = alerts.find(function (item) {
    return item.id === id
  })
  return found ? Object.assign({}, found) : null
}

function addAlert(alert) {
  alerts.unshift(alert)
  if (alerts.length > 100) {
    alerts = alerts.slice(0, 100)
  }
  saveAlertsToStorage()
  return alert
}

function clearAlerts() {
  alerts = []
  deviceState.videoUrl = ''
  try {
    wx.setStorageSync(STORAGE_KEY_ALARM, [])
    wx.removeStorageSync(STORAGE_KEY_ALERTS)
  } catch (e) {
    console.error('[deviceService] clear alerts error', e)
  }
  return []
}

function updateAlarmSnapshot(alertId, snapshotPath) {
  var idStr = String(alertId)
  alerts = alerts.map(function (item) {
    if (String(item.id) === idStr) {
      return Object.assign({}, item, { snapshot_path: snapshotPath })
    }
    return item
  })

  try {
    var list = wx.getStorageSync(STORAGE_KEY_ALARM) || []
    list = list.map(function (record) {
      if (String(record.id) === idStr) {
        return Object.assign({}, record, { snapshot_path: snapshotPath })
      }
      return record
    })
    wx.setStorageSync(STORAGE_KEY_ALARM, list)
    console.log('[alarm] 截图路径已更新', alertId, snapshotPath)
    return true
  } catch (e) {
    console.error('[alarm] 更新截图路径失败', e)
    return false
  }
}

function captureAndSaveSnapshot(alertId, videoUrl) {
  var url = cameraUtil.getEffectiveVideoUrl(videoUrl)
  console.log('[alarm] 开始抓取报警截图', alertId, url)
  return cameraUtil.downloadSnapshot(url).then(function (snapshotPath) {
    if (!snapshotPath) {
      console.warn('[alarm] 报警截图失败', alertId)
      return false
    }
    updateAlarmSnapshot(alertId, snapshotPath)
    return true
  })
}

function markAlertHandled(id) {
  var changed = false
  alerts = alerts.map(function (item) {
    if (item.id === id && item.handleStatus !== HANDLE_STATUS.HANDLED) {
      changed = true
      return Object.assign({}, item, { handleStatus: HANDLE_STATUS.HANDLED })
    }
    return item
  })
  if (changed) {
    syncAlarmRecordsFromAlerts()
  }
  return changed
}

function manualScan() {
  return new Promise(function (resolve) {
    setTimeout(function () {
      resolve({
        success: true,
        videoUrl: '',
        message: '已发送扫描命令，video_url 将由 MQTT event 上报',
      })
    }, 800)
  })
}

function simulateDataUpdate() {
  var temps = [23.8, 24.2, 24.5, 24.8, 25.1]
  var humids = [52, 54, 55, 57, 58]
  var childStatuses = ['active', 'quiet', 'sleep', 'quiet']
  var idx = Math.floor(Math.random() * temps.length)

  deviceState.temperature = temps[idx]
  deviceState.humidity = humids[idx]
  deviceState.childStatus = childStatuses[idx]
  deviceState.lastUpdateTime = getNowTimeStr()
  return getDeviceState()
}

/** 处理 MQTT status 消息 */
function applyStatusMessage(payload) {
  var partial = {}

  if (payload.device_status != null) partial.deviceStatus = payload.device_status
  if (payload.deviceStatus != null) partial.deviceStatus = payload.deviceStatus
  if (payload.child_status != null) partial.childStatus = payload.child_status
  if (payload.childStatus != null) partial.childStatus = payload.childStatus
  if (payload.temperature != null) partial.temperature = Number(payload.temperature)
  if (payload.humidity != null) partial.humidity = Number(payload.humidity)
  if (payload.risk_level != null) partial.risk_level = Number(payload.risk_level)
  if (payload.risk_score != null) partial.risk_score = Number(payload.risk_score)
  if (payload.privacy_mode != null) partial.privacyMode = !!payload.privacy_mode
  if (payload.privacyMode != null) partial.privacyMode = !!payload.privacyMode
  if (payload.video_url != null) partial.videoUrl = payload.video_url
  if (payload.videoUrl != null) partial.videoUrl = payload.videoUrl

  return setDeviceState(partial)
}

/** 处理 MQTT event 消息，保存报警并更新风险状态 */
function applyEventMessage(payload) {
  var eventType = payload.event_type || payload.eventType || ''
  var riskLevel = Number(payload.risk_level)
  if (isNaN(riskLevel)) riskLevel = 0

  var confidenceRaw = Number(payload.confidence)
  if (isNaN(confidenceRaw)) confidenceRaw = 0
  var confidencePercent =
    confidenceRaw <= 1 ? Math.round(confidenceRaw * 100) : Math.round(confidenceRaw)
  var confidence = confidencePercent / 100

  var riskScore =
    payload.risk_score != null && payload.risk_score !== ''
      ? Number(payload.risk_score)
      : constants.getRiskScoreByLevel(riskLevel)

  var videoUrl = cameraUtil.getEffectiveVideoUrl(
    String(payload.video_url || payload.videoUrl || '').trim()
  )
  var receiveTime = getNowTimeStr()
  var recordId = Date.now()

  var alarmRecord = {
    id: recordId,
    receiveTime: receiveTime,
    type: eventType,
    riskLevel: riskLevel,
    confidence: confidencePercent,
    message: payload.message || '',
    videoUrl: videoUrl,
    snapshot_path: '',
    handleStatus: HANDLE_STATUS.PENDING,
  }
  saveAlarmRecord(alarmRecord)

  var alert = {
    id: String(recordId),
    eventType: eventType,
    type: eventType,
    deviceTick: payload.timestamp,
    risk_level: riskLevel,
    riskLevel: constants.riskLevelNumToKey(riskLevel),
    risk_score: riskScore,
    time: receiveTime,
    receiveTime: receiveTime,
    confidence: confidence,
    confidencePercent: confidencePercent,
    message: payload.message || '',
    videoUrl: videoUrl,
    snapshot_path: '',
    handleStatus: HANDLE_STATUS.PENDING,
  }

  alerts.unshift(alert)
  if (alerts.length > 100) {
    alerts = alerts.slice(0, 100)
  }

  var partial = {
    risk_level: riskLevel,
    risk_score: riskScore,
  }
  if (videoUrl) partial.videoUrl = videoUrl
  setDeviceState(partial)

  return alert
}

module.exports = {
  getDeviceState: getDeviceState,
  setDeviceState: setDeviceState,
  refreshDeviceState: refreshDeviceState,
  togglePrivacyMode: togglePrivacyMode,
  setPrivacyMode: setPrivacyMode,
  getAlerts: getAlerts,
  getAlertById: getAlertById,
  addAlert: addAlert,
  clearAlerts: clearAlerts,
  markAlertHandled: markAlertHandled,
  manualScan: manualScan,
  simulateDataUpdate: simulateDataUpdate,
  setMqttStatus: setMqttStatus,
  getMqttStatus: getMqttStatus,
  applyStatusMessage: applyStatusMessage,
  applyEventMessage: applyEventMessage,
  captureAndSaveSnapshot: captureAndSaveSnapshot,
  updateAlarmSnapshot: updateAlarmSnapshot,
  getCameraUrl: cameraUtil.getCameraUrl,
  setCameraUrl: cameraUtil.setCameraUrl,
}
