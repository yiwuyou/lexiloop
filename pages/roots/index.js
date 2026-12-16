const openStudyPDF = require('../../utils/open-study-pdf');

Page({
  data: { labels: [], current: 0, group: null, error: false },
  onLoad() { this.loadRoots(); },
  onShow() {
    const bar = this.getTabBar && this.getTabBar();
    if (bar) bar.setData({ selected: 4 });
  },
  async loadRoots() {
    this.setData({ error: false });
    try {
      this.groups = await require.async('../../root-data/ready.js');
      const labels = this.groups.map((group, i) => (i + 1) + ' · ' + group.title);
      this.setData({ labels, group: this.groups[0], current: 0 });
    } catch (_) { this.setData({ error: true }); }
  },
  showGroup(current) {
    if (!this.groups[current]) return;
    this.setData({ current, group: this.groups[current] });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  jump(event) { this.showGroup(Number(event.detail.value)); },
  previous() { this.showGroup(this.data.current - 1); },
  next() { this.showGroup(this.data.current + 1); },
  openPDF() { return openStudyPDF('root-data', () => require.async('../../root-data/pdf-data.js')); }
});
