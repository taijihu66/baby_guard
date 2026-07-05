/**
 * 报警弹窗 — 晃动 / 温湿度 / 声音异常
 */

var constants = require('./constants')
var videoNavigate = require('./videoNavigate')

var RISK_LEVEL_TEXT = {
  0: '正常',
  1: '关注',
  2: '警告',
  3: '紧急',
}

var PARENT_REMIND_SUFFIX = '请尽快查看儿童状态。'

var EVENT_ALERT_META = {
  fall_detected: {
    title: '⚠️ 晃动异常',
    defaultMessage: '检测到剧烈晃动，疑似跌倒。',
    vibrate: 'long',
  },
  fall: {
    title: '⚠️ 晃动异常',
    defaultMessage: '检测到剧烈晃动，疑似跌倒。',
    vibrate: 'long',
  },
  temperature_abnormal: {
    title: '⚠️ 温度异常',
    defaultMessage: '当前温度超出舒适范围，请调节空调或开窗通风。',
    vibrate: 'short',
  },
  temperature: {
    title: '⚠️ 温度异常',
    defaultMessage: '当前温度超出舒适范围，请调节空调或开窗通风。',
    vibrate: 'short',
  },
  humidity_abnormal: {
    title: '⚠️ 湿度异常',
    defaultMessage: '当前湿度异常，请考虑开启除湿或加湿设备。',
    vibrate: 'short',
  },
  humidity: {
    title: '⚠️ 湿度异常',
    defaultMessage: '当前湿度异常，请考虑开启除湿或加湿设备。',
    vibrate: 'short',
  },
  cry_detected: {
    title: '⚠️ 疑似哭闹',
    defaultMessage: '检测到声音超过设定阈值，儿童疑似哭闹。',
    vibrate: 'long',
  },
  cry: {
    title: '⚠️ 疑似哭闹',
    defaultMessage: '检测到声音超过设定阈值，儿童疑似哭闹。',
    vibrate: 'long',
  },
  sound_abnormal: {
    title: '⚠️ 声音异常',
    defaultMessage: '检测到声音超过设定阈值，儿童疑似哭闹。',
    vibrate: 'long',
  },
}

function toConfidencePercent(value) {
  var c = Number(value)
  if (isNaN(c)) return 0
  if (c <= 1) return Math.round(c * 100)
  return Math.round(c)
}

function getEventMeta(eventType) {
  return EVENT_ALERT_META[eventType] || null
}

function isAlertEvent(eventType) {
  return constants.isMqttAlertEvent(eventType)
}

function buildAlertContent(alert, eventType) {
  var meta = getEventMeta(eventType)
  var riskLevel = Number(alert.riskLevel != null ? alert.riskLevel : alert.risk_level)
  if (isNaN(riskLevel)) riskLevel = 0
  var riskText = RISK_LEVEL_TEXT[riskLevel] || constants.RISK_LABELS[alert.riskLevel] || String(riskLevel)
  var confidence = alert.confidencePercent != null ? alert.confidencePercent : toConfidencePercent(alert.confidence)

  var lines = ['风险等级：' + riskText]
  if (confidence > 0) {
    lines.push('可信度：' + confidence + '%')
  }

  var message = String(alert.message || '').trim()
  if (!message && meta) {
    message = meta.defaultMessage
  }
  if (message) {
    lines.push(message)
  }

  if (message.indexOf('请尽快查看儿童状态') < 0) {
    lines.push(PARENT_REMIND_SUFFIX)
  }

  return lines.join('\n')
}

function vibrateForEvent(eventType) {
  var meta = getEventMeta(eventType)
  if (!meta) return
  if (meta.vibrate === 'long') {
    wx.vibrateLong({})
  } else {
    wx.vibrateShort({ type: 'medium' })
  }
}

function showEventAlert(alert) {
  if (!alert) return

  var eventType = alert.eventType || alert.type || ''
  var meta = getEventMeta(eventType)
  if (!meta) return

  vibrateForEvent(eventType)

  var videoUrl = (alert.videoUrl || '').trim()

  wx.showModal({
    title: meta.title,
    content: buildAlertContent(alert, eventType),
    confirmText: videoUrl ? '查看画面' : '我知道了',
    cancelText: '关闭',
    success: function (res) {
      if (res.confirm && videoUrl) {
        videoNavigate.openVideoPage(videoUrl)
      }
    },
  })
}

/** @deprecated 使用 showEventAlert */
function showFallAlert(alert) {
  showEventAlert(alert)
}

module.exports = {
  showEventAlert: showEventAlert,
  showFallAlert: showFallAlert,
  isAlertEvent: isAlertEvent,
  toConfidencePercent: toConfidencePercent,
}
