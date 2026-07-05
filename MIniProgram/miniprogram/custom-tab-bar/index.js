Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/index/index', text: '首页', icon: 'home' },
      { pagePath: '/pages/alerts/alerts', text: '报警', icon: 'alert' },
      { pagePath: '/pages/video/video', text: '视频', icon: 'video' },
      { pagePath: '/pages/settings/settings', text: '设置', icon: 'settings' },
    ],
  },

  methods: {
    switchTab: function (e) {
      var index = e.currentTarget.dataset.index
      var item = this.data.list[index]
      if (this.data.selected === index) return
      wx.switchTab({ url: item.pagePath })
    },
  },
})
