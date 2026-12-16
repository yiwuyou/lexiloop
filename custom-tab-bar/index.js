Component({
  data: {
    selected: 0,
    items: [
      { pagePath: '/pages/today/index', text: '今日', icon: 'home' },
      { pagePath: '/pages/chinese/index', text: '中文写作', icon: 'book' },
      { pagePath: '/pages/english/index', text: '英语背诵', icon: 'english' },
      { pagePath: '/pages/timer/index', text: '计时器', icon: 'clock' },
      { pagePath: '/pages/roots/index', text: '词根', icon: 'roots' },
    ],
  },

  methods: {
    switchTab(event) {
      const index = Number(event.currentTarget.dataset.index);
      const item = this.data.items[index];
      if (!item || index === this.data.selected) return;
      const previous = this.data.selected;
      this.setData({ selected: index });
      wx.switchTab({
        url: item.pagePath,
        fail: () => this.setData({ selected: previous }),
      });
    },
  },
});
