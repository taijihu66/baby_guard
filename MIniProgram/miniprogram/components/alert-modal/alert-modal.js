var constants = require('../../utils/constants')

Component({
  data: {
    visible: false,
    modalClass: 'alert-modal--level-0',
    titleText: '异常提醒',
    typeLabel: '',
    riskScore: 0,
    confidenceText: '',
    timeText: '',
    messageText: '',
    videoUrl: '',
  },

  methods: {
    show: function (alert) {
      var level = Number(alert.risk_level)
      if (isNaN(level)) level = 0

      var titleText = level === 3 ? '紧急报警' : '异常提醒'
      var modalClass = 'alert-modal--level-' + level
      var confidence = Number(alert.confidence)
      var confidenceText =
        (confidence <= 1 ? Math.round(confidence * 100) : Math.round(confidence)) + '%'
      var typeKey = alert.eventType || alert.type

      if (level === 3) {
        wx.vibrateLong({})
      }

      this.setData({
        visible: true,
        modalClass: modalClass,
        titleText: titleText,
        typeLabel:
          constants.EVENT_TYPE_LABELS[typeKey] ||
          constants.ALERT_TYPE_LABELS[typeKey] ||
          typeKey ||
          '未知异常',
        riskScore: alert.risk_score || constants.getRiskScoreByLevel(level),
        confidenceText: confidenceText,
        timeText: alert.time || '',
        messageText: alert.message || '',
        videoUrl: alert.videoUrl || '',
      })
    },

    onDismiss: function () {
      this.setData({ visible: false })
      this.triggerEvent('dismiss')
    },

    onViewVideo: function () {
      var videoUrl = this.data.videoUrl
      this.setData({ visible: false })
      this.triggerEvent('viewvideo', { videoUrl: videoUrl })
    },

    preventMove: function () {},
  },
})
