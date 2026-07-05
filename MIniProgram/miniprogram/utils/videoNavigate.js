/**
 * 统一跳转实时画面页 — navigateTo 到 pages/live/live
 */

var cameraUtil = require('./cameraUtil')

function openVideoPage(videoUrl) {
  var url = cameraUtil.getEffectiveVideoUrl(videoUrl)
  if (!url) {
    console.log('[videoNavigate] videoUrl 为空，无法跳转')
    wx.showToast({ title: '暂无视频地址', icon: 'none' })
    return false
  }

  var encoded = encodeURIComponent(url)
  var target = '/pages/live/live?url=' + encoded
  console.log('[videoNavigate] 跳转实时画面页', url)
  console.log('[videoNavigate] 目标路径', target)

  wx.navigateTo({
    url: target,
    success: function () {
      console.log('[videoNavigate] 跳转 live 页成功')
    },
    fail: function (err) {
      console.error('[videoNavigate] 跳转 live 页失败', err)
    },
  })
  return true
}

module.exports = {
  openVideoPage: openVideoPage,
}
