const openStudyPDF = require('../../utils/open-study-pdf');

Page({
  data: { current: 0, labels: ['图像最值', '平方根', '指数对数', '分数指数', '代数求根', '韦达数列', '几何两点', '圆与统计', '均值不等式', '绝对值不等式', '立方和差', '函数不等式', '几何最值', '整数数列', '计数概率', '应用统计'], error: false },
  onShow() {
    const bar = this.getTabBar && this.getTabBar();
    if (bar) bar.setData({ selected: 3 });
  },
  async onLoad() {
    this.setData({ error: false });
    try {
      this.groups = await require.async('../../math-data/ready.js');
      this.showGroup(0);
    } catch (_) { this.setData({ error: true }); }
  },
  showGroup(current) {
    if (!this.groups || !this.groups[current]) return;
    this.setData({ current, zoom: false, group: this.groups[current] });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  toggleZoom() { this.setData({ zoom: !this.data.zoom }); },
  jump(event) { this.showGroup(Number(event.currentTarget.dataset.index)); },
  previous() { this.showGroup(this.data.current - 1); },
  next() { this.showGroup(this.data.current + 1); },
  openPDF() { return openStudyPDF('math-data', () => require.async('../../math-original/pdf-data.js')); }
});
