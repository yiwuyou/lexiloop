const dates = require('../../utils/date');
const plan = require('../../utils/study-plan');
const store = require('../../utils/store');
const practice = require('../../utils/practice');
const audio = require('../../utils/audio');
const appVersion = require('../../utils/version');
const cloudSync = require('../../utils/cloud-sync');
const metrics = require('../../utils/learning-metrics');
const timeLedger = require('../../utils/time-ledger');
const scheduler = require('../../utils/scheduler');

const START_ERRORS = {
  prepare: ['A1', '学习功能加载失败，请再试一次。'],
  handoff: ['A2', '暂无法接续学习，请到「进度」查看同步状态。'],
  read: ['A3', '读取本机学习任务失败。请保留本机记录。'],
  plan: ['A4', '生成本机学习任务失败。'],
  record: ['A5', '准备本机学习进度失败。'],
  save: ['A6', '本机学习任务保存失败。请保留本机记录。'],
  open: ['A7', '学习页未能打开，任务已保存，请再试一次。'],
};

function startDiagnostic(code, operation, sessionShape, error) {
  const type = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError'].includes(error && error.name) ? error.name : 'Error';
  const summary = ['词序 ' + appVersion, code, type].join(' · ');
  const stack = String(error && error.stack || '');
  const frames = stack.match(/(?:utils\/[a-z-]+|pages\/today\/index|(?:chunk_\d+\.)?appservice(?:\.app)?|app-service)\.js:\d+(?::\d+)?/g) || [];
  // The user can copy the local planner's exception. Never copy cloud or storage
  // messages, which can contain request or record contents.
  const message = code === 'A4' && typeof (error && error.message) === 'string' ? error.message.slice(0, 240) : '';
  return [summary, operation, sessionShape, message, ...frames.slice(0, 6)].filter(Boolean).join('\n');
}

function greeting(hour) {
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function isFormalSession(session, now) { return session && session.mode !== 'practice' && session.day === dates.dayKey(now); }
Page({
  ...require('../../utils/backup-actions'),
  data: {
    backupBusy: false,
    backupReady: false,
    backupToDisk: false,
    backupHasFile: false,
    backupStatus: '',
    restoreTextOpen: false,
    restoreText: '',
    repairBackupAvailable: false,
    restoreError: '',
    completed: false,
    audioStatus: '',
    dateText: '',
    daysToExam: 0,
    remainingDueCount: 0,
    currentDueCount: 0,
    deferredRecoveryCount: 0,
    todayReviewDone: 0,
    todayReviewGoal: 0,
    estimatedMinutes: 0,
    greetingText: '',
    learned: 0,
    newCount: 0,
    progress: 0,
    sourceTag: '核心 day 1',
    total: 2522,
    resume: false,
    canAdd25: false,
    canAdd50: false,
    appVersion,
    syncText: '尚未开启云同步',
    studyStartLabel: '',
    studyStartError: '',
    studyStartCode: '',
  },

  onShow() {
    if (wx.getStorageInfo) wx.getStorageInfo({ success: info => this.setData({ repairBackupAvailable: info.keys.includes('lexiloop_before_baseline_repair_v1') }) });
    const tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null;
    if (tabBar) tabBar.setData({ selected: 0 });
    this.refresh();
    if (this.stopSync) this.stopSync();
    let revision;
    this.stopSync = cloudSync.subscribe(status => {
      const syncText = status.text === '已同步' && status.last ? '已核对云端 · ' + status.last : status.text;
      if (syncText !== this.data.syncText) this.setData({ syncText });
      const dataChanged = revision !== undefined && revision !== status.dataRevision;
      revision = status.dataRevision;
      if (dataChanged) this.refresh();
    });
    clearInterval(this.audioTimer);
    this.setData({ audioStatus: audio.getStatus() });
    this.audioTimer = setInterval(() => {
      const audioStatus = audio.getStatus();
      if (audioStatus !== this.data.audioStatus) this.setData({ audioStatus });
    }, 1000);
  },
  onHide() { clearInterval(this.audioTimer); if (this.stopSync) this.stopSync(); },
  onUnload() { clearInterval(this.audioTimer); if (this.stopSync) this.stopSync(); },
  openRecovery() { wx.navigateTo({ url: '/pages/progress/index?recovery=1' }); },
  openSync() { wx.navigateTo({ url: '/pages/progress/index' }); },

  refresh() {
    try { this.refreshData(); this.setData({ restoreError: '' }); }
    catch (error) { this.restoreFailed(error); }
  },
  restoreFailed(error) {
    const reason = ['queue-delta-base-mismatch', 'queue-delta-checksum', 'invalid-answer-journal', 'invalid-path', 'incomplete-sync-storage', 'transfer-checksum-mismatch', 'missing-observed-baseline'].includes(error.message) ? error.message
      : require('../../utils/sync-storage').isFull(error) ? 'LOCAL_STORAGE_FULL' : 'LOCAL_READ_FAILED';
    this.restoreDiagnostic = startDiagnostic('A0', 'restore', '', error) + '\n' + reason;
    this.setData({ restoreError: '读取学习记录未完成，本机缓存仍保留。请重试读取。' });
  },
  retryRestore() {
    try { store.resumeCloudApply(); this.refresh(); } catch (error) { this.restoreFailed(error); }
  },
  copyRestoreDiagnostic() { if (this.restoreDiagnostic) wx.setClipboardData({ data: this.restoreDiagnostic }); },
  refreshData() {
    const now = Date.now();
    const state = store.getState();
    const settings = store.getSettings();
    const session = store.getSession();
    const repaired = !cloudSync.blocked() && plan.repairSessionPlan(session, state, settings, now);
    const prepared = !cloudSync.blocked() && plan.prepareSession(session, state, settings, now);
    if (repaired) store.saveState(state);
    if (repaired || prepared) store.saveSession(session);
    const stats = plan.summarize(state, settings, now);
    const progress = plan.progressStats(state);
    const summary = store.getTodaySummary(state, now);
    const overnightExtra = session && session.day !== dates.dayKey(now) && plan.unfinishedExtra(session);
    const task = overnightExtra ? metrics.summary(state, session, session.day) : metrics.summary(state, session, dates.dayKey(now), stats);
    const time = timeLedger.summary(summary || {}, dates.dayKey(now));
    const estimate = metrics.estimate(state, overnightExtra || isFormalSession(session, now) ? session : null,
      { review: task.reviewRemaining, new: task.newRemaining }, now);
    const isTodaySession = Boolean(session && session.day === dates.dayKey(now));
    const todayReviewDone = isTodaySession
      ? (session.dueDone || 0)
      : (summary && summary.dueDone || 0);
    const todayReviewGoal = isTodaySession
      ? Math.max(todayReviewDone, session.dueGoal || 0)
      : Math.max(todayReviewDone, (summary && summary.dueGoal) || todayReviewDone + stats.scheduledDue.length);
    const nextWord = stats.unseen[0];
    const completed = Boolean(!overnightExtra && summary && summary.completedAt && !stats.scheduledDue.length
      && !(isTodaySession && session.index < session.queue.length));
    this.setData({
      completed, overnightExtra, sprint: !stats.unseen.length,
      task, usedTime: timeLedger.format(time.seconds), remainingTime: task.remaining ? estimate.text : '已完成',
      futureReviewCount: Math.max(0, stats.remainingReviewCount - task.reviewRemaining),
      initialTime: summary && summary.initialEstimate ? metrics.range(summary.initialEstimate.seconds) : summary && summary.completedAt ? '旧版未记录' : estimate.text,
      initialLabel: summary && summary.initialEstimate ? (summary.initialEstimate.resumed ? '接续时预计' : '开始时预计') : '计划预计',
      dateText: dates.formatMonthDay(now),
      daysToExam: dates.daysUntil(settings.examDate, now),
      remainingDueCount: stats.remainingReviewCount,
      currentDueCount: stats.due.length,
      deferredRecoveryCount: stats.deferredRecoveryCount,
      todayReviewDone,
      todayReviewGoal,
      estimatedMinutes: stats.estimatedMinutes,
      greetingText: greeting(new Date(now).getHours()),
      learned: progress.learned,
      newCount: stats.newCount,
      progress: Math.round((progress.learned / progress.total) * 100),
      sourceTag: nextWord ? `${nextWord.category === 'core' ? '核心' : '高频'} day ${nextWord.day}` : '首轮已完成',
      total: progress.total,
      resume: Boolean(session && session.day === dates.dayKey(now) && session.index < session.queue.length),
      canAdd25: Boolean(completed && stats.unseen.length),
      canAdd50: Boolean(completed && stats.unseen.length >= 50),
    });
  },

  async startStudy() {
    if (this.startingStudy) return;
    this.startingStudy = true;
    let stage = 'prepare', operation = '', sessionShape = '';
    this.startDiagnostic = '';
    this.setData({ studyStartLabel: '正在准备学习…', studyStartError: '', studyStartCode: '' });
    try {
      await scheduler.prepare();
      stage = 'handoff';
      this.setData({ studyStartLabel: '正在接续学习…' });
      if (!(await cloudSync.beginStudy())) {
        this.setData({ studyStartError: '暂无法接续学习，请到「进度」查看同步状态后再试。' });
        return;
      }
      stage = 'read';
      const now = Date.now();
      const state = store.getState();
      const settings = store.getSettings();
      let session = store.getSession();
      stage = 'plan';
      const today = dates.dayKey(now);
      const hasQueue = Boolean(session && Array.isArray(session.queue));
      const fromToday = hasQueue && session.day === today;
      sessionShape = !session ? '本机无任务' : !hasQueue ? '本机任务缺少队列' : (fromToday ? '当日队列 ' : '跨日队列 ') + session.queue.length + ' 项';
      if (hasQueue && !fromToday && plan.unfinishedExtra(session)) {
        stage = 'open';
        await new Promise((resolve, reject) => wx.navigateTo({ url: '/pages/study/index', success: resolve, fail: reject }));
        return;
      }
      if (hasQueue && session.day !== timeLedger.dayKey(now) && session.mode !== 'practice') {
        operation = 'rolloverSession';
        plan.rolloverSession(session, state, settings, now);
      }
      if (hasQueue && session.day === today) {
        operation = 'prepareSession';
        plan.repairSessionPlan(session, state, settings, now);
        plan.prepareSession(session, state, settings, now);
      }
      if (!hasQueue || session.day !== today || session.index >= session.queue.length) {
        operation = 'buildSession';
        session = plan.buildSession(state, settings, now);
        if (!session.queue.length) {
          wx.showToast({ title: '今天没有待学单词', icon: 'none' });
          return;
        }
      }
      stage = 'record';
      metrics.commit(state, session, now);
      state.daily[session.day].dueGoal = session.dueGoal;
      state.daily[session.day].newGoal = session.newGoal;
      stage = 'save';
      store.saveSession(session);
      store.saveState(state);
      stage = 'open';
      this.setData({ studyStartLabel: '正在打开学习页…' });
      await new Promise((resolve, reject) => wx.navigateTo({ url: '/pages/study/index', success: resolve, fail: reject }));
    } catch (error) {
      const [code, message] = START_ERRORS[stage];
      this.startDiagnostic = startDiagnostic(code, operation, sessionShape, error);
      console.warn('词序 ' + appVersion, code, operation);
      this.setData({ studyStartError: message, studyStartCode: code });
    } finally {
      this.startingStudy = false;
      this.setData({ studyStartLabel: '' });
    }
  },

  copyPerformance() { wx.setClipboardData({ data: require('../../utils/interaction-trace').report() }); },

  copyStudyDiagnostic() {
    if (this.startDiagnostic) wx.setClipboardData({ data: this.startDiagnostic });
  },

  async startPractice() {
    if (!(await cloudSync.beginStudy())) return;
    const existing = store.getSession('practice');
    const options = [];
    if (existing && existing.index < existing.queue.length) options.push('继续上次主动复习');
    if (this.data.remainingDueCount) options.push('剩余待复习（最多 50 词）');
    options.push('最近学过的 50 词', '易忘词（最多 50 词）');
    wx.showActionSheet({ itemList: options, success: (result) => {
      const selected = options[result.tapIndex];
      if (selected !== '继续上次主动复习') {
        let scope = 'recent';
        if (selected.indexOf('剩余待复习') === 0) scope = 'due';
        if (selected.indexOf('易忘') === 0) scope = 'weak';
        const session = practice.buildSession(store.getState(), { scope });
        if (!session.queue.length) {
          wx.showToast({ title: '这个范围还没有已学词', icon: 'none' });
          return;
        }
        store.saveSession(session);
      }
      wx.navigateTo({ url: '/pages/study/index?mode=practice' });
    } });
  },

  async addExtraStudy(event) {
    if (this.startingStudy) return;
    this.startingStudy = true;
    const amount = Number(event.currentTarget.dataset.amount) || 25;
    this.setData({ extraBusy: true });
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      await scheduler.prepare();
      if (!(await cloudSync.beginStudy())) return;
      const now = Date.now(), day = dates.dayKey(now);
      const existing = store.getSession();
      if (!(existing && existing.day === day && existing.index < existing.queue.length)) {
        const state = store.getState();
        if (!state.daily[day] || !state.daily[day].completedAt) { this.refresh(); return; }
        const session = plan.buildExtraSession(state, store.getSettings(), amount, now);
        if (!session) { this.refresh(); return; }
        Object.assign(state.daily[day], { completedAt: 0, extraNew: session.extraNew, newGoal: session.newGoal });
        metrics.commit(state, session, now);
        store.saveAnswer(state, session, []);
      }
      await new Promise((resolve, reject) => wx.navigateTo({ url: '/pages/study/index', success: resolve, fail: reject }));
    } catch (error) {
      this.refresh();
      wx.showToast({ title: '加学未能打开，请重试', icon: 'none' });
    } finally {
      this.startingStudy = false;
      this.setData({ extraBusy: false });
    }
  },
});
