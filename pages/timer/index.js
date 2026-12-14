const plan = [
  ["看论效材料", 5, "找出 4–6 个逻辑谬误。08:30 正式开考前只读卷。"],
  ["完成论效", 25, "完成论证有效性分析，目标 24–27 分。"],
  ["扫读数学", 5, "扫读前 15 题，先找一眼有思路的题。09:00 开始做数学。"],
  ["数学 · 问题求解", 30, "前 15 题力争做 13 道，到点切到条件充分性判断。"],
  ["数学 · 条件充分性判断", 35, "力争做 7 道，并在本段内完成数学答题卡。到点翻篇。"],
  ["论说文 · 审题列纲", 5, "确定立意，列出大纲。"],
  ["论说文 · 正文", 25, "工整写完约 700 字，目标 24–29 分。"],
  ["逻辑", 50, "完成逻辑题，目标 48 分以上。"],
  ["涂逻辑答题卡 · 检查信息", 5, "涂完逻辑答题卡，检查考生信息。11:30 停笔。"]
];
const minute = 60_000;
const startSeconds = (8 * 60 + 25) * 60;
function buildSchedule(steps, fullExam) {
  let start = 0;
  const stages = steps.map(([title, minutes, hint]) => {
    const end = start + minutes * minute;
    const stage = { title, minutes, hint, start, end };
    start = end;
    return stage;
  });
  return {
    stages, total: start,
    rows: stages.map(stage => ({
      title: stage.title, minutes: stage.minutes,
      times: fullExam ? examTime(stage.start) + '–' + examTime(stage.end) : ''
    }))
  };
}

const twoDigits = value => String(value).padStart(2, "0");

function countdown(milliseconds, showHours = false) {
  const seconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  const tail = twoDigits(seconds % 60);
  if (!showHours) return twoDigits(minutes) + ":" + tail;
  return twoDigits(Math.floor(minutes / 60)) + ":" + twoDigits(minutes % 60) + ":" + tail;
}

function examTime(milliseconds, showSeconds = false) {
  const seconds = startSeconds + Math.floor(milliseconds / 1000);
  const time = twoDigits(Math.floor(seconds / 3600)) + ":" + twoDigits(Math.floor(seconds / 60) % 60);
  return showSeconds ? time + ":" + twoDigits(seconds % 60) : time;
}


const key = 'lexiloop_exam_timer_v1';
const schedules = {
  exam: buildSchedule(plan, true),
  math: buildSchedule(plan.slice(3, 5), false),
  logic: buildSchedule([['逻辑', 50, '50 分钟内做完逻辑。卡题先跳过，有余时再回看。']], false)
};
const modes = [
  { id: 'exam', label: '整卷模拟', subtitle: '08:25–11:30 · 含 5 分钟读卷' },
  { id: 'math', label: '数学专项', subtitle: '问题求解 30 分钟 · 条件充分性判断 35 分钟' },
  { id: 'logic', label: '逻辑专项', subtitle: '50 分钟 · 只计逻辑做题时间' }
];

function restore(saved, total) {
  return {
    elapsed: Number.isFinite(saved.elapsed) ? Math.min(total, Math.max(0, saved.elapsed)) : 0,
    startedAt: Number.isFinite(saved.startedAt) ? saved.startedAt : null
  };
}

Page({
  data: { modes, mode: 'exam', rows: schedules.exam.rows },
  onLoad() {
    const saved = wx.getStorageSync(key) || {};
    const practice = saved.practice || {};
    this.sessions = {
      exam: restore(saved, schedules.exam.total),
      math: restore(practice.math || {}, schedules.math.total),
      logic: restore(practice.logic || {}, schedules.logic.total)
    };
    this.mode = modes.some(mode => mode.id === saved.mode) ? saved.mode : 'exam';
    this.sound = saved.sound !== false;
  },
  onShow() {
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ selected: 3 });
    this.draw(false);
    this.startTicks();
  },
  startTicks() {
    clearInterval(this.ticks);
    if (this.sessions[this.mode].startedAt !== null) this.ticks = setInterval(() => this.draw(true), 250);
  },
  onHide() {
    clearInterval(this.ticks);
    if (this.audio) { this.audio.destroy(); this.audio = null; }
  },
  onUnload() { this.onHide(); },
  save() {
    wx.setStorageSync(key, {
      ...this.sessions.exam, mode: this.mode, sound: this.sound,
      practice: { math: this.sessions.math, logic: this.sessions.logic }
    });
  },
  selectMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (mode === this.mode || !modes.some(option => option.id === mode)) return;
    const session = this.sessions[this.mode];
    if (session.startedAt !== null) {
      session.elapsed = this.current();
      session.startedAt = null;
    }
    if (this.audio) this.audio.stop();
    this.mode = mode;
    this.save();
    this.draw(false);
    this.startTicks();
  },
  current() {
    const { elapsed, startedAt } = this.sessions[this.mode];
    return Math.min(schedules[this.mode].total, elapsed + (startedAt === null ? 0 : Math.max(0, Date.now() - startedAt)));
  },
  draw(alert) {
    const { stages: schedule, total, rows } = schedules[this.mode];
    const session = this.sessions[this.mode];
    const fullExam = this.mode === 'exam';
    const elapsed = this.current(), index = schedule.findIndex(stage => elapsed < stage.end);
    const stage = schedule[index], left = stage ? stage.end - elapsed : 0;
    const running = session.startedAt !== null;
    const warning = running && left > 0 && left <= minute;
    if (alert && this.sound && running) {
      const tone = index !== this.data.index ? (stage ? 'stage' : 'end') : warning && !this.data.warning ? 'minute' : '';
      if (tone) {
        if (!this.audio) this.audio = wx.createInnerAudioContext();
        this.audio.stop();
        this.audio.src = '/pages/timer/' + tone + '.wav';
        this.audio.play();
      }
    }
    if (!stage && running) {
      session.elapsed = total; session.startedAt = null; clearInterval(this.ticks); this.save();
    }
    const update = {
      mode: this.mode, rows, fullExam, subtitle: modes.find(mode => mode.id === this.mode).subtitle,
      index, warning, sound: this.sound, exam: fullExam ? examTime(elapsed, true) : countdown(elapsed, true),
      remaining: countdown(total - elapsed, true),
      countdown: countdown(left), deadline: stage && fullExam ? examTime(stage.end) : '', progress: Math.floor(100*elapsed/total),
      phase: stage ? stage.title : fullExam ? '模拟结束' : '练习结束',
      hint: stage ? stage.hint : fullExam ? '11:30 到，停笔。' : '时间到，停笔。',
      next: stage && schedule[index+1] ? schedule[index+1].title : '',
      status: !stage ? '已结束' : warning ? '最后 1 分钟' : running ? '进行中' : elapsed ? '已暂停' : '待开始',
      primary: !stage ? '再练一次' : running ? '暂停' : elapsed ? '继续' : fullExam ? '开始模拟' : '开始练习',
      canReset: running || elapsed > 0
    };
    if (Object.keys(update).some(k => update[k] !== this.data[k])) this.setData(update);
  },
  toggle() {
    const session = this.sessions[this.mode];
    const elapsed = this.current();
    if (elapsed >= schedules[this.mode].total) { session.elapsed = 0; session.startedAt = null; }
    if (session.startedAt === null) session.startedAt = Date.now();
    else { session.elapsed = elapsed; session.startedAt = null; }
    this.save(); this.draw(false); this.startTicks();
  },
  toggleSound() { this.sound = !this.sound; this.save(); this.draw(false); },
  reset() {
    const mode = this.mode;
    const clear = () => {
      this.sessions[mode] = { elapsed: 0, startedAt: null };
      this.save(); this.draw(false); this.startTicks();
    };
    if (this.current() >= schedules[mode].total) clear();
    else wx.showModal({ title: '重置计时', content: '清除当前模式的计时进度？', success: res => { if (res.confirm) clear(); } });
  }
});
