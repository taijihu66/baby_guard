var deviceService = require('../../utils/deviceService')
var constants = require('../../utils/constants')
var eventBus = require('../../utils/eventBus')
var pageAlert = require('../../utils/pageAlert')
var mqttClient = require('../../utils/mqttClient')
var setTabBar = require('../../utils/setTabBar.js')
var videoNavigate = require('../../utils/videoNavigate')

Page({
  data: {
    deviceId: 'device01',
    mqttStatus: 'idle',
    mqttStatusLabel: '未连接',
    mqttTagClass: 'tag-offline',
    privacyMode: false,
    scanning: false,
    cameraUrl: '',
  },

  onLoad: function () {
    pageAlert.bindAlertModal(this)
    var that = this
    this._onDeviceUpdated = function () {
      that.loadSettings()
    }
    eventBus.on('device:updated', this._onDeviceUpdated)
  },

  onUnload: function () {
    eventBus.off('device:updated', this._onDeviceUpdated)
  },

  onShow: function () {
    setTabBar.setTabBarSelected(this, 3)
    this.loadSettings()
  },

  loadSettings: function () {
    var state = deviceService.getDeviceState()
    var mqttStatus = state.mqttStatus || deviceService.getMqttStatus() || 'idle'
    this.setData({
      deviceId: state.deviceId,
      mqttStatus: mqttStatus,
      mqttStatusLabel: constants.MQTT_STATUS_LABELS[mqttStatus] || '未连接',
      mqttTagClass: constants.MQTT_STATUS_TAG[mqttStatus] || 'tag-offline',
      privacyMode: state.privacyMode,
      cameraUrl: deviceService.getCameraUrl(),
    })
  },

  onCameraUrlInput: function (e) {
    this.setData({ cameraUrl: e.detail.value })
  },

  onSaveCameraUrl: function () {
    var url = (this.data.cameraUrl || '').trim()
    if (!url) {
      wx.showToast({ title: '请输入摄像头地址', icon: 'none' })
      return
    }
    deviceService.setCameraUrl(url)
    wx.showToast({ title: '摄像头地址已保存', icon: 'success' })
  },

  onPrivacyChange: function (e) {
    var enabled = e.detail.value
    mqttClient.publishCommand('set_privacy_mode', { privacy_mode: enabled })
    var state = deviceService.setPrivacyMode(enabled)
    this.setData({ privacyMode: state.privacyMode })
    wx.showToast({
      title: enabled ? '隐私模式已开启' : '隐私模式已关闭',
      icon: 'none',
    })
  },

  onManualScan: function () {
    var that = this
    if (that.data.scanning) return

    mqttClient.publishCommand('scan_camera')
    that.setData({ scanning: true })
    wx.showLoading({ title: '扫描中...', mask: true })

    deviceService.manualScan().then(function (result) {
      wx.hideLoading()
      that.setData({ scanning: false })
      wx.showToast({
        title: result.message,
        icon: 'success',
      })
      if (result.videoUrl) {
        videoNavigate.openVideoPage(result.videoUrl)
      }
    })
  },

  onClearAlerts: function () {
    wx.showModal({
      title: '消除报警',
      content: '确定要清除所有报警记录吗？',
      success: function (res) {
        if (res.confirm) {
          mqttClient.publishCommand('clear_alerts')
          deviceService.clearAlerts()
          eventBus.emit('device:updated')
          wx.showToast({ title: '报警已清除', icon: 'success' })
        }
      },
    })
  },
})
