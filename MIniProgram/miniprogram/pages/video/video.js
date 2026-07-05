var pageAlert = require('../../utils/pageAlert')
var setTabBar = require('../../utils/setTabBar.js')
var cameraUtil = require('../../utils/cameraUtil')

Page({
  data: {
    videoUrl: '',
    hasVideo: false,
  },

  onLoad: function () {
    pageAlert.bindAlertModal(this)
  },

  onShow: function () {
    setTabBar.setTabBarSelected(this, 2)
    this.refreshVideoUrl()
  },

  refreshVideoUrl: function () {
    var videoUrl = cameraUtil.getEffectiveVideoUrl('')
    this.setData({
      videoUrl: videoUrl,
      hasVideo: !!videoUrl,
    })
  },

  onOpenLive: function () {
    var url = this.data.videoUrl
    if (!url) {
      wx.showToast({ title: '暂无视频地址', icon: 'none' })
      return
    }
    var encoded = encodeURIComponent(url)
    console.log('[video] 跳转实时画面页', url)
    wx.navigateTo({
      url: '/pages/live/live?url=' + encoded,
      fail: function (err) {
        console.error('[video] 跳转 live 页失败', err)
      },
    })
  },

  onCopyUrl: function () {
    var url = this.data.videoUrl
    if (!url) {
      wx.showToast({ title: '暂无视频地址', icon: 'none' })
      return
    }
    wx.setClipboardData({
      data: url,
      success: function () {
        wx.showToast({ title: '地址已复制', icon: 'success' })
      },
    })
  },
})
