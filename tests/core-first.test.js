const assert = require('node:assert/strict');
const plan = require('../utils/study-plan');
const metrics = require('../utils/learning-metrics');
const order = require('../utils/study-order');
const words = require('../utils/words').getWords();
const day = 86400000;
const start = Date.parse('2026-12-17T09:00:00+08:00');
const settings = { dailyReviewLimit: 100, dailyNewCount: 50 };
const core = words.filter(w => w.category === 'core');
function fixture() {
  const cards = {};
  for (const w of words) cards[w.id] = { seen:true, lastAt:start-day, dueAt:w.category === 'core' ? start+7*day : start-1 };
  return { cards, daily:{}, recentReviews:[], weakBook:{} };
}
const state = fixture();
const seen = new Set();
for (let i = 0; i < 7; i++) {
  const now = start + i*day;
  const session = plan.buildSession(state, settings, now);
  assert.equal(session.queue.length, Math.min(400, words.length-seen.size));
  if (i === 1) {
    const extra = { wordId:session.queue[0].wordId, phase:'reinforcement' };
    session.queue.push(extra);
    order.reconcile(session, state);
    assert.equal(session.queue.indexOf(extra), core.length-400);
    session.queue.splice(session.queue.indexOf(extra), 1);
  }
  for (const item of session.queue) {
    assert.equal(item.wordId.startsWith('c-'), seen.size < core.length);
    assert(!seen.has(item.wordId));
    seen.add(item.wordId);
    state.cards[item.wordId].passedDay = session.day;
  }
  session.index = session.queue.length;
  const daily = metrics.commit(state, session, now);
  daily.dueDone = session.dueDone;
  daily.completedAt = now;
}
assert.equal(seen.size, words.length);
assert(plan.buildSession(state, settings, start+7*day).queue.every(q => q.wordId.startsWith('c-')));
const old = fixture();
const mixed = plan.buildSession(old, settings, start);
delete mixed.reviewRound;
mixed.queue = words.filter(w => w.category === 'high').slice(0,400).map(w => ({wordId:w.id, phase:'review'}));
mixed.index = 1;
const first = mixed.queue[0];
old.cards[first.wordId].passedDay = mixed.day;
metrics.commit(old, mixed, start).dueDone = 1;
assert(plan.repairSessionPlan(mixed, old, settings, start));
assert.equal(mixed.queue[0], first);
assert.equal(mixed.dueDone, 1);
assert.equal(mixed.queue.length, 400);
assert(mixed.queue.slice(1).every(q => q.wordId.startsWith('c-')));
console.log('Reviewed', core.length, 'core then', words.length-core.length, 'high');


const pending = fixture();
const legacy = plan.buildSession(pending, settings, start);
delete legacy.reviewRound;
const followup = {wordId:first.wordId,phase:'reinforcement'};
legacy.queue = [first, followup];
legacy.index = 1;
pending.cards[first.wordId].needsRecall = true;
metrics.commit(pending, legacy, start).dueDone = 1;
assert(plan.repairSessionPlan(legacy, pending, settings, start));
assert.equal(legacy.queue.indexOf(followup), core.length+1);
assert.equal(legacy.dueDone, 1);
