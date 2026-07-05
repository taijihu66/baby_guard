var deviceService = require('../../utils/deviceService')
var constants = require('../../utils/constants')
var eventBus = require('../../utils/eventBus')
var pageAlert = require('../../utils/pageAlert')
var setTabBar = require('../../utils/setTabBar.js')
var videoNavigate = require('../../utils/videoNavigate')

Page({
  data: {
    deviceState: {},
    deviceStatusLabel: '',
    childStatusLabel: '',
    childEmoji: '🧒',
    riskLevelLabel: '',
    riskTagClass: '',
    riskScore: 12,
    scoreRingStyle: '',
    scoreColor: '#36CFC9',
    heroCardClass: 'hero-card--normal',
    isEmergency: false,
    isWarning: false,
    guardianStatus: '安全守护中',
    guardianSub: '',
    shieldEmoji: '🛡️',
    comfortLabel: '舒适',
    comfortIcon: '✨',
    comfortLevel: 'good',
    privacyOn: false,
    pendingAlertCount: 0,
    scanning: false,
  },

  onLoad: function () {
    pageAlert.bindAlertModal(this)
    var that = this
    this._onDeviceUpdated = function () {
      that.loadData()
    }
    eventBus.on('device:updated', this._onDeviceUpdated)
  },

  onUnload: function () {
    eventBus.off('device:updated', this._onDeviceUpdated)
  },

  onShow: function () {
    setTabBar.setTabBarSelected(this, 0)
    this.loadData()
  },

  loadData: function () {
    var state = deviceService.getDeviceState()
    var alerts = deviceService.getAlerts()
    var pendingCount = 0
    alerts.forEach(function (item) {
      if (item.handleStatus === 'pending') pendingCount++
    })
    this.setPageData(state, pendingCount)
  },

  setPageData: function (state, pendingCount) {
    var risk = constants.resolveRiskPresentation(state.risk_level, state.risk_score)
    var comfort = constants.getComfortLevel(state.temperature, state.humidity)
    var ringDeg = Math.round((risk.riskScore / 100) * 360)

    this.setData({
      deviceState: state,
      deviceStatusLabel: constants.DEVICE_LABELS[state.deviceStatus] || '未知',
      childStatusLabel: constants.CHILD_LABELS[state.childStatus] || '未知',
      childEmoji: constants.getChildEmoji(state.childStatus),
      riskLevelLabel: risk.riskLevelLabel,
      riskTagClass: risk.riskTagClass,
      riskScore: risk.riskScore,
      scoreRingStyle:
        'background: conic-gradient(' +
        risk.scoreColor +
        ' 0deg, ' +
        risk.scoreColor +
        ' ' +
        ringDeg +
        'deg, #E8EEF4 ' +
        ringDeg +
        'deg, #E8EEF4 360deg)',
      scoreColor: risk.scoreColor,
      heroCardClass: risk.heroCardClass,
      isEmergency: risk.isEmergency,
      isWarning: risk.isWarning,
      guardianStatus: risk.guardianStatus,
      guardianSub: risk.guardianSub,
      shieldEmoji: risk.shieldEmoji,
      comfortLabel: comfort.label,
      comfortIcon: comfort.icon,
      comfortLevel: comfort.level,
      privacyOn: state.privacyMode,
      pendingAlertCount: pendingCount || 0,
    })
  },

  onPullDownRefresh: function () {
    var state = deviceService.simulateDataUpdate()
    var alerts = deviceService.getAlerts()
    var pendingCount = 0
    alerts.forEach(function (item) {
      if (item.handleStatus === 'pending') pendingCount++
    })
    this.setPageData(state, pendingCount)
    wx.stopPullDownRefresh()
  },

  onViewVideo: function () {
    var videoUrl = this.data.deviceState.videoUrl || ''
    videoNavigate.openVideoPage(videoUrl)
  },

  onManualScan: function () {
    var that = this
    if (that.data.scanning) return

    that.setData({ scanning: true })
    wx.showLoading({ title: '扫描中...', mask: true })

    deviceService.manualScan().then(function (result) {
      wx.hideLoading()
      that.setData({ scanning: false })
      that.loadData()
      wx.showToast({ title: result.message, icon: 'success' })
    })
  },

  onTogglePrivacy: function () {
    var state = deviceService.togglePrivacyMode()
    this.loadData()
    wx.showToast({
      title: state.privacyMode ? '隐私模式已开启' : '隐私模式已关闭',
      icon: 'none',
    })
  },

  onGoAlerts: function () {
    wx.switchTab({ url: '/pages/alerts/alerts' })
  },
})
