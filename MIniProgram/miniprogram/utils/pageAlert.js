/**
 * 报警弹窗页面辅助 — 在各 Tab 页复用
 */

var videoNavigate = require('./videoNavigate')

function bindAlertModal(page) {
  page.showAlertModal = function (alert) {
    var modal = this.selectComponent('#alertModal')
    if (modal && modal.show) {
      modal.show(alert)
    }
  }

  page.handlePendingAlert = function () {
    var app = getApp()
    if (app.globalData.pendingAlert) {
      this.showAlertModal(app.globalData.pendingAlert)
      app.globalData.pendingAlert = null
    }
  }

  page.onAlertDismiss = function () {}

  page.onAlertViewVideo = function (e) {
    var videoUrl = (e.detail && e.detail.videoUrl) || ''
    videoNavigate.openVideoPage(videoUrl)
  }
}

function dispatchAlert(alert) {
  var pages = getCurrentPages()
  var page = pages[pages.length - 1]
  if (page && typeof page.showAlertModal === 'function') {
    page.showAlertModal(alert)
  } else {
    getApp().globalData.pendingAlert = alert
  }
}

module.exports = {
  bindAlertModal: bindAlertModal,
  dispatchAlert: dispatchAlert,
}
