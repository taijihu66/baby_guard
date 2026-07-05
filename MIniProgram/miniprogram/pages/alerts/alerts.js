var deviceService = require('../../utils/deviceService')
var constants = require('../../utils/constants')
var eventBus = require('../../utils/eventBus')
var pageAlert = require('../../utils/pageAlert')
var setTabBar = require('../../utils/setTabBar.js')

Page({
  data: {
    alerts: [],
    totalCount: 0,
    pendingCount: 0,
  },

  onLoad: function () {
    pageAlert.bindAlertModal(this)
    var that = this
    this._onDeviceUpdated = function () {
      that.loadAlerts()
    }
    eventBus.on('device:updated', this._onDeviceUpdated)
    eventBus.on('alert:new', this._onDeviceUpdated)
  },

  onUnload: function () {
    eventBus.off('device:updated', this._onDeviceUpdated)
    eventBus.off('alert:new', this._onDeviceUpdated)
  },

  onShow: function () {
    setTabBar.setTabBarSelected(this, 1)
    this.loadAlerts()
  },

  loadAlerts: function () {
    var alerts = deviceService.getAlerts()
    var pendingCount = 0

    var formatted = alerts.map(function (item) {
      if (item.handleStatus === 'pending') {
        pendingCount++
      }
      var typeKey = item.eventType || item.type
      var levelNum = item.risk_level
      if (levelNum == null && item.riskLevel) {
        var levelMap = { normal: 0, follow: 1, warning: 2, emergency: 3 }
        levelNum = levelMap[item.riskLevel]
      }
      if (levelNum == null) levelNum = 0
      var riskLevelKey = item.riskLevel || constants.riskLevelNumToKey(levelNum)
      var confidencePercent =
        item.confidencePercent != null
          ? item.confidencePercent
          : (function () {
              var c = Number(item.confidence)
              return c <= 1 ? Math.round(c * 100) : Math.round(c)
            })()

      return {
        id: item.id,
        typeLabel:
          constants.EVENT_TYPE_LABELS[typeKey] ||
          constants.ALERT_TYPE_LABELS[typeKey] ||
          typeKey,
        riskLevel: riskLevelKey,
        riskScore: item.risk_score || constants.getRiskScoreByLevel(levelNum),
        riskLabel: constants.RISK_LABELS[riskLevelKey] || riskLevelKey,
        riskTagClass: 'tag-' + riskLevelKey,
        time: item.receiveTime || item.time,
        confidence: confidencePercent,
        message: item.message,
        handleStatus: item.handleStatus,
        handleLabel: constants.HANDLE_LABELS[item.handleStatus] || item.handleStatus,
        handleTagClass: item.handleStatus === 'pending' ? 'tag-warning' : 'tag-normal',
        videoUrl: item.videoUrl || '',
        snapshot_path: item.snapshot_path || '',
        hasSnapshot: !!(item.snapshot_path),
        hasCapture: !!(item.videoUrl),
      }
    })

    this.setData({
      alerts: formatted,
      totalCount: formatted.length,
      pendingCount: pendingCount,
    })
  },

  onPullDownRefresh: function () {
    this.loadAlerts()
    wx.stopPullDownRefresh()
  },

  onAlertTap: function (e) {
    var id = e.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({
      url: '/pages/alerts/detail?id=' + encodeURIComponent(id),
    })
  },

  onClearAllAlerts: function () {
    wx.showModal({
      title: '清空报警记录',
      content: '将清除本地所有报警缓存（含旧 video_url），确定继续？',
      success: function (res) {
        if (res.confirm) {
          deviceService.clearAlerts()
          eventBus.emit('device:updated')
          wx.showToast({ title: '已清空', icon: 'success' })
        }
      },
    })
  },
})
