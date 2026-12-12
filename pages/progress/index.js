const dates = require('../../utils/date');
const plan = require('../../utils/study-plan');
const store = require('../../utils/store');
const recovery = require('../../utils/progress-recovery');
const cloudSync = require('../../utils/cloud-sync');

const recoveryGroups = recovery.checkpoints();
const initialRecoveryIndex = recoveryGroups.findIndex((group) => group.category === 'high' && group.day === 13);

function recoveryCounts(index) {
  return ['该日尚未开始'].concat(recoveryGroups[index].words.map((word, position, words) => `已学到 #${word.index} ${word.word}${position === words.length - 1 ? '（该日学完）' : ''}`));
}

function shortDate(key) {
  const parts = key.split('-');
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

Page({
  data: {
    learningHistory: [], historyLimit: 7, historyCount: 0, expandedDay: '',
    dueCompletionRate: 0,
    firstRecognitionRate: 0,
    firstRoundEstimate: '',
    progress: 0,
    stats: null,
    week: [],
    recoveryOpen: false,
    recoveryLabels: recoveryGroups.map((group) => group.label),
    recoveryIndex: initialRecoveryIndex,
    recoveryCounts: recoveryCounts(initialRecoveryIndex),
    recoveryCount: 0,
    recoveryPreview: null,
    recoveryStatus: '',
    recoveryBatch: recovery.REVIEW_BATCH,
    sync: { text: '尚未开启云同步', enabled: false, busy: false, pending: 0, last: '' },
    syncBusy: false,
    syncError: '',
  },

  onLoad(options) { if (options && options.recovery) this.setData({ recoveryOpen: true }); },
  onShow() {
    this.refresh();
    if (this.stopSync) this.stopSync();
    let revision;
    this.stopSync = cloudSync.subscribe(sync => {
      this.setData(sync.text === '已同步' ? { sync, syncError: '' } : { sync });
      const dataChanged = revision !== undefined && revision !== sync.dataRevision;
      revision = sync.dataRevision;
      if (dataChanged) this.refresh();
    });
  },
  onHide() { if (this.stopSync) this.stopSync(); },
  onUnload() { if (this.stopSync) this.stopSync(); },

  syncNow() { return this.runSync(false); },
  confirmCloudRead() {
    wx.showModal({
      title: '备份本机并接回云端',
      content: '请先确认最新的设备已同步。本机会补传同步队列中的记录，再读取云端进度。修复前的本机记录可在「今日」底部导出。',
      confirmText: '接回云端',
      success: result => { if (result.confirm) this.runSync(true); },
    });
  },


  async runSync(preferCloud) {
    if (this.data.syncBusy) return;
    this.setData({ syncBusy: true, syncError: '' });
    try {
      if (cloudSync.status().enabled) await cloudSync.flush({ preferCloud });
      else await cloudSync.enable();
      this.refresh();
    } catch (error) {
      this.setData({ syncError: cloudSync.status().errorText || '同步未完成，本机记录已保留。请勿清缓存。' });
    } finally { this.setData({ syncBusy: false }); }
  },

  copySyncError() {
    const text = cloudSync.status().errorText || this.data.syncError;
    if (text) wx.setClipboardData({ data: text });
  },

  refresh() {
    const state = store.getState();
    const settings = store.getSettings();
    const stats = plan.progressStats(state);
    const keys = dates.recentDayKeys(7);
    let dueGoal = 0;
    let dueDone = 0;
    const week = keys.map((key) => {
      const day = state.daily[key];
      const goal = day ? (day.newGoal || 0) + (day.dueGoal || 0) : 0;
      const task = day && day.taskStatus ? require('../../utils/learning-metrics').summary(state, null, key) : null;
      const done = task ? task.reviewSeen + task.newSeen : day ? (day.newDone || 0) + (day.dueDone || 0) : 0;
      if (day) {
        dueGoal += day.dueGoal || 0;
        dueDone += day.dueDone || 0;
      }
      const rate = goal ? Math.min(100, Math.round((done / goal) * 100)) : 0;
      return {
        key,
        label: shortDate(key),
        rate,
        height: Math.max(6, rate),
        status: day && day.completedAt ? 'done' : rate > 0 ? 'partial' : 'missed',
      };
    });

    const since = Date.now() - 7 * dates.DAY_MS;
    const newReviews = (state.recentReviews || []).filter((review) => review.at >= since && review.phase === 'new');
    const recognized = newReviews.filter((review) => review.result === 'good' || review.result === 'easy').length;
    const remainingDays = Math.ceil((stats.total - stats.learned) / settings.dailyNewCount);
    const estimate = new Date(Date.now() + remainingDays * dates.DAY_MS);

    this.setData({
      dueCompletionRate: dueGoal ? Math.round((dueDone / dueGoal) * 100) : 0,
      firstRecognitionRate: newReviews.length ? Math.round((recognized / newReviews.length) * 100) : 0,
      firstRoundEstimate: `${estimate.getMonth() + 1}月${estimate.getDate()}日前后`,
      learningHistory: require('../../utils/learning-history').rows(state, this.data.historyLimit), historyCount: Object.keys(state.daily).length,
      progress: Math.round((stats.learned / stats.total) * 100),
      stats,
      week,
      recoveryPreview: recovery.preview(state, this.data.recoveryIndex, this.data.recoveryCount),
    });
  },

  toggleDay(event) { this.setData({ expandedDay: this.data.expandedDay === event.currentTarget.dataset.day ? '' : event.currentTarget.dataset.day }); },
  moreHistory() { this.setData({ historyLimit: this.data.historyLimit + 30 }); this.refresh(); },
  toggleRecovery() { this.setData({ recoveryOpen: !this.data.recoveryOpen }); },
  onRecoveryDay(event) {
    const index = Number(event.detail.value);
    this.setData({ recoveryIndex: index, recoveryCount: 0, recoveryCounts: recoveryCounts(index) });
    this.refresh();
  },
  onRecoveryCount(event) {
    this.setData({ recoveryCount: Number(event.detail.value) });
    this.refresh();
  },
  recoverProgress() {
    const index = this.data.recoveryIndex;
    const count = this.data.recoveryCount;
    const summary = recovery.preview(store.getState(), index, count);
    if (!summary.added) {
      wx.showToast({ title: '所选范围已经记录', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '补回已学范围？',
      content: `${recoveryGroups[index].label}，${count ? `已学到该日第 ${count} 词` : '该日尚未开始'}。补回 ${summary.added} 条已学记录，按每天 ${recovery.REVIEW_BATCH} 词分批到期，并计入每日复习上限；实际完成时间取决于答题和复习情况。现有记录保留，不恢复旧成绩、收藏或易忘清单。`,
      confirmText: '补回进度',
      success: (result) => {
        if (!result.confirm) return;
        try {
          store.saveState(recovery.recover(store.getState(), index, count));
          store.clearSession();
          store.clearSession('practice');
          this.setData({ recoveryOpen: false, recoveryStatus: '已补回学习范围，旧答题历史并未恢复。新词会从未学范围继续；旧词全部待重新复习，分批安排，不代表已经掌握。' });
          this.refresh();
          wx.showToast({ title: '已补回进度' });
        } catch (error) {
          wx.showToast({ title: '保存失败，请重试', icon: 'none' });
        }
      },
    });
  },

});
