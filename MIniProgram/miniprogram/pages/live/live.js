var cameraUtil = require('../../utils/cameraUtil')

var LOAD_TIMEOUT_MS = 6000

Page({
  data: {
    videoUrl: '',
    hasVideo: false,
    webViewFailed: false,
  },

  onLoad: function (options) {
    var raw = options.url ? decodeURIComponent(options.url) : ''
    var videoUrl = cameraUtil.getEffectiveVideoUrl(raw)
    this._webViewLoaded = false
    this.setData({
      videoUrl: videoUrl,
      hasVideo: !!videoUrl,
      webViewFailed: false,
    })
    if (videoUrl) {
      console.log('[live] web-view 尝试打开', videoUrl)
      this._startLoadTimer()
    } else {
      console.warn('[live] video_url 为空')
    }
  },

  onUnload: function () {
    this._clearLoadTimer()
  },

  _startLoadTimer: function () {
    var that = this
    that._clearLoadTimer()
    that._loadTimer = setTimeout(function () {
      if (!that._webViewLoaded) {
        console.warn('[live] web-view 加载超时，可能是局域网 IP 未加入业务域名')
        that.setData({ webViewFailed: true })
      }
    }, LOAD_TIMEOUT_MS)
  },

  _clearLoadTimer: function () {
    if (this._loadTimer) {
      clearTimeout(this._loadTimer)
      this._loadTimer = null
    }
  },

  onWebViewError: function (e) {
    console.warn('[live] web-view 加载失败', e.detail || e)
    this.setData({ webViewFailed: true })
  },

  onWebViewLoad: function () {
    this._webViewLoaded = true
    this._clearLoadTimer()
    console.log('[live] web-view 加载成功', this.data.videoUrl)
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

  onOpenInBrowserTip: function () {
    wx.showModal({
      title: '如何在浏览器查看',
      content:
        '1. 点击「复制视频地址」\n2. 打开手机/电脑浏览器\n3. 粘贴地址并访问\n\n注意：需与 ESP32-CAM 在同一局域网内。',
      showCancel: false,
      confirmText: '知道了',
    })
  },
})
