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
const schedule = buildSchedule();
const total = schedule[schedule.length - 1].end;
const startSeconds = (8 * 60 + 25) * 60;
function buildSchedule() {
  let start = 0;
  return plan.map(([title, minutes, hint]) => {
    const end = start + minutes * minute;
    const stage = { title, minutes, hint, start, end };
    start = end;
    return stage;
  });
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
const rows = schedule.map(stage => ({
  title: stage.title, minutes: stage.minutes, times: examTime(stage.start) + '–' + examTime(stage.end)
}));

Page({
  data: { rows },
  onLoad() {
    const saved = wx.getStorageSync(key) || {};
    this.elapsed = Number.isFinite(saved.elapsed) ? Math.min(total, Math.max(0, saved.elapsed)) : 0;
    this.startedAt = Number.isFinite(saved.startedAt) ? saved.startedAt : null;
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
    if (this.startedAt !== null) this.ticks = setInterval(() => this.draw(true), 250);
  },
  onHide() {
    clearInterval(this.ticks);
    if (this.audio) { this.audio.destroy(); this.audio = null; }
  },
  onUnload() { this.onHide(); },
  save() {
    wx.setStorageSync(key, { elapsed: this.elapsed, startedAt: this.startedAt, sound: this.sound });
  },
  current() {
    return Math.min(total, this.elapsed + (this.startedAt === null ? 0 : Math.max(0, Date.now() - this.startedAt)));
  },
  draw(alert) {
    const elapsed = this.current(), index = schedule.findIndex(stage => elapsed < stage.end);
    const stage = schedule[index], left = stage ? stage.end - elapsed : 0;
    const running = this.startedAt !== null;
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
      this.elapsed = total; this.startedAt = null; clearInterval(this.ticks); this.save();
    }
    const update = {
      index, warning, sound: this.sound, exam: examTime(elapsed,true), remaining: countdown(total-elapsed,true),
      countdown: countdown(left), deadline: stage && examTime(stage.end), progress: Math.floor(100*elapsed/total),
      phase: stage ? stage.title : '模拟结束', hint: stage ? stage.hint : '11:30 到，停笔。',
      next: stage && schedule[index+1] ? schedule[index+1].title : '',
      status: !stage ? '已结束' : warning ? '最后 1 分钟' : running ? '进行中' : elapsed ? '已暂停' : '待开始',
      primary: !stage ? '再练一次' : running ? '暂停' : elapsed ? '继续' : '开始模拟',
      canReset: running || elapsed > 0
    };
    if (Object.keys(update).some(k => update[k] !== this.data[k])) this.setData(update);
  },
  toggle() {
    const elapsed = this.current();
    if (elapsed >= total) { this.elapsed = 0; this.startedAt = null; }
    if (this.startedAt === null) this.startedAt = Date.now();
    else { this.elapsed = elapsed; this.startedAt = null; }
    this.save(); this.draw(false); this.startTicks();
  },
  toggleSound() { this.sound = !this.sound; this.save(); this.draw(false); },
  reset() {
    const clear = () => { this.elapsed = 0; this.startedAt = null; this.save(); this.draw(false); this.startTicks(); };
    if (this.current() >= total) clear();
    else wx.showModal({ title: '重置模拟', content: '清除本次进度，回到模拟开始前？', success: res => { if (res.confirm) clear(); } });
  }
});
