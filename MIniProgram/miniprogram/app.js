var deviceService = require('./utils/deviceService')
var mqttClient = require('./utils/mqttClient')
var eventBus = require('./utils/eventBus')
var alertNotify = require('./utils/alertNotify')
var constants = require('./utils/constants')

var TOPIC_EVENT = 'baby_guard/device01/event'

App({
  globalData: {
    deviceState: null,
    pendingVideoUrl: '',
  },

  deviceService: deviceService,

  onLaunch: function () {
    this.globalData.deviceState = deviceService.getDeviceState()
    this.initMqtt()
  },

  initMqtt: function () {
    if (this._mqttInited) return
    this._mqttInited = true

    var that = this

    mqttClient.connectMqtt({
      onConnect: function () {
        console.log('[MQTT] 连接成功')
        deviceService.setMqttStatus(constants.MQTT_STATUS.CONNECTED)
        that.globalData.deviceState = deviceService.getDeviceState()
        eventBus.emit('device:updated')
      },
      onMessage: function (topic, text) {
        if (topic !== TOPIC_EVENT) {
          return
        }

        console.log('[event] 收到 event 消息', text)

        var payload = null
        try {
          payload = JSON.parse(text)
        } catch (e) {
          console.error('[event] JSON 解析失败', e, text)
          return
        }

        var eventType = payload.event_type || payload.eventType || ''
        if (!constants.isMqttAlertEvent(eventType)) {
          console.log('[event] 非报警 event，忽略', eventType)
          return
        }

        var alert = null
        try {
          alert = deviceService.applyEventMessage(payload)
          that.globalData.deviceState = deviceService.getDeviceState()
          eventBus.emit('device:updated')
          eventBus.emit('alert:new', alert)
        } catch (e) {
          console.error('[event] 报警处理失败', e, payload)
          return
        }

        try {
          alertNotify.showEventAlert(alert)
        } catch (e) {
          console.error('[event] 弹窗显示失败', e)
        }

        deviceService.captureAndSaveSnapshot(alert.id, alert.videoUrl).then(function () {
          eventBus.emit('device:updated')
          eventBus.emit('alert:new', deviceService.getAlertById(alert.id))
        })
      },
      onError: function () {
        deviceService.setMqttStatus(constants.MQTT_STATUS.DISCONNECTED)
        that.globalData.deviceState = deviceService.getDeviceState()
        eventBus.emit('device:updated')
      },
      onClose: function () {
        deviceService.setMqttStatus(constants.MQTT_STATUS.DISCONNECTED)
        that.globalData.deviceState = deviceService.getDeviceState()
        eventBus.emit('device:updated')
      },
    })
  },

  getDeviceState: function () {
    return deviceService.getDeviceState()
  },

  refreshDeviceState: function () {
    var state = deviceService.getDeviceState()
    this.globalData.deviceState = state
    return state
  },
})
