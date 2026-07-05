var deviceService = require('../../utils/deviceService')
var constants = require('../../utils/constants')
var videoNavigate = require('../../utils/videoNavigate')

function formatAlertDetail(item) {
  if (!item) return null

  var typeKey = item.eventType || item.type
  var levelNum = item.risk_level
  if (levelNum == null && item.riskLevel) {
    var levelMap = { normal: 0, follow: 1, warning: 2, emergency: 3 }
    levelNum = levelMap[item.riskLevel]
  }
  if (levelNum == null) levelNum = 0

  var riskLevelKey = item.riskLevel || constants.riskLevelNumToKey(levelNum)
  var confidence = Number(item.confidencePercent != null ? item.confidencePercent : item.confidence)
  var confidencePercent =
    item.confidencePercent != null
      ? item.confidencePercent
      : confidence <= 1
        ? Math.round(confidence * 100)
        : Math.round(confidence)
  var videoUrl = String(item.videoUrl || '').trim()
  var snapshotPath = String(item.snapshot_path || '').trim()

  return {
    id: item.id,
    typeLabel:
      constants.EVENT_TYPE_LABELS[typeKey] ||
      constants.ALERT_TYPE_LABELS[typeKey] ||
      typeKey ||
      '未知异常',
    riskLevel: riskLevelKey,
    riskLabel: constants.RISK_LABELS[riskLevelKey] || riskLevelKey,
    riskTagClass: 'tag-' + riskLevelKey,
    riskScore: item.risk_score || constants.getRiskScoreByLevel(levelNum),
    time: item.receiveTime || item.time || '',
    confidence: confidencePercent,
    message: item.message || '',
    handleStatus: item.handleStatus,
    handleLabel: constants.HANDLE_LABELS[item.handleStatus] || item.handleStatus,
    handleTagClass: item.handleStatus === 'pending' ? 'tag-warning' : 'tag-normal',
    videoUrl: videoUrl,
    snapshot_path: snapshotPath,
    hasSnapshot: !!snapshotPath,
    hasVideo: !!videoUrl,
  }
}

Page({
  data: {
    alert: null,
    notFound: false,
  },

  onLoad: function (options) {
    var id = options.id
    var raw = deviceService.getAlertById(id)
    if (!raw) {
      this.setData({ notFound: true })
      return
    }
    this.setData({ alert: formatAlertDetail(raw) })
  },

  onViewLive: function () {
    var videoUrl = this.data.alert && this.data.alert.videoUrl
    videoNavigate.openVideoPage(videoUrl)
  },

  onMarkHandled: function () {
    var alert = this.data.alert
    if (!alert || alert.handleStatus !== 'pending') return

    deviceService.markAlertHandled(alert.id)

    wx.showToast({ title: '已标记为已处理', icon: 'success' })
    this.setData({
      alert: Object.assign({}, alert, {
        handleStatus: 'handled',
        handleLabel: constants.HANDLE_LABELS.handled,
        handleTagClass: 'tag-normal',
      }),
    })
  },
})
