module.exports = function reader({ pack, tab, edition, count, load, loadPDF }) {
  return {
    data: { edition, count, labels: Array.from({ length: count }, (_, i) => '第 ' + (i + 1) + ' 页'), page: 1, src: '', error: false },
    onLoad() { this.retry(); },
    onShow() {
      const bar = this.getTabBar && this.getTabBar();
      if (bar) bar.setData({ selected: tab });
    },
    async retry() {
      this.setData({ error: false, src: '' });
      try { this.files = await load(); this.show(this.data.page); }
      catch (_) { this.setData({ error: true }); }
    },
    show(number) {
      const page = Math.min(count, Math.max(1, number));
      this.setData({ page, error: false, src: this.files ? '/' + pack + '/' + this.files[page - 1] : '' });
      wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    },
    previous() { this.show(this.data.page - 1); },
    next() { this.show(this.data.page + 1); },
    jump(e) { this.show(Number(e.detail.value) + 1); },
    imageFailed() { this.setData({ error: true }); },
    async openPDF() {
      const filePath = wx.env.USER_DATA_PATH + '/' + pack + '-original.pdf';
      const fail = () => wx.showToast({ title: '原版 PDF 打开失败，请重试', icon: 'none' });
      try {
        const data = await loadPDF();
        wx.getFileSystemManager().writeFile({ filePath, data, encoding: 'base64',
          success: () => wx.openDocument({ filePath, fileType: 'pdf', showMenu: true, fail }), fail });
      } catch (_) { fail(); }
    }
  };
};
