const assert = require('assert');

const contextQuestions = require('../data/context-questions');
const context = require('../utils/context');
const vocabulary = require('../data/vocabulary');
const dates = require('../utils/date');
const scheduler = require('../utils/scheduler');
const studyPlan = require('../utils/study-plan');
const migrations = require('../utils/migrations');
const enrichment = require('../data/enrichment');
const { getWord, getWords } = require('../utils/words');

function testVocabulary() {
  assert.strictEqual(vocabulary.length, 2522, 'complete source record count');
  const ids = vocabulary.map((row) => `${row[0]}-${row[1]}-${row[2]}`);
  assert.strictEqual(new Set(ids).size, 2522, 'source ids must be unique');
  assert.strictEqual(vocabulary.filter((row) => row[0] === 'c').length, 436);
  assert.strictEqual(vocabulary.filter((row) => row[0] === 'h').length, 2086);
  assert.strictEqual(vocabulary.filter((row) => row[0] === 'h' && row[1] === 32 && row[2] === 19).length, 0);
  vocabulary.forEach((row) => {
    assert.ok(row[3] && row[4], `word and meaning required for ${row.slice(0, 3).join('-')}`);
  });
}

function testScheduler() {
  const now = Date.UTC(2026, 8, 3, 0, 0, 0);
  const good = scheduler.review(null, 'good', now);
  assert.strictEqual(good.seen, true);
  assert.strictEqual(good.interval, 2);
  assert.strictEqual(good.fsrsVersion, 'FSRS-6/ts-fsrs-5.4.1');
  assert.strictEqual(good.dueAt, now + 2 * dates.DAY_MS);

  const forgotten = scheduler.review(good, 'again', now + dates.DAY_MS);
  assert.ok(forgotten.interval <= 1 && forgotten.needsRecall);
  assert.strictEqual(forgotten.lapses, 1);
  assert.ok(forgotten.dueAt > now + dates.DAY_MS && forgotten.dueAt <= now + 2 * dates.DAY_MS);

  const easy = scheduler.review(null, 'easy', now);
  assert.strictEqual(easy.interval, 8);
  assert.ok(easy.dueAt > good.dueAt);
}

function testDailyPlan() {
  const state = { cards: {}, daily: {}, recentReviews: [] };
  const settings = { dailyNewCount: 50, examDate: '2026-12-15' };
  const now = new Date(2026, 8, 3, 9, 0, 0).getTime();
  const session = studyPlan.buildSession(state, settings, now);
  assert.strictEqual(session.newGoal, 50);
  assert.strictEqual(session.dueGoal, 0);
  assert.strictEqual(session.queue.filter((item) => item.phase === 'new').length, 50);
  assert.strictEqual(session.queue.filter((item) => item.phase === 'context').length, 0,
    'context checks must not be added before the learner answers');

  const firstId = session.queue[0].wordId;
  state.cards[firstId] = scheduler.review(null, 'hard', now - 2 * dates.DAY_MS);
  state.cards[firstId].dueAt = now - dates.DAY_MS;
  const summary = studyPlan.summarize(state, settings, now);
  assert.strictEqual(summary.due.length, 1);
  assert.strictEqual(summary.overdue.length, 1);
}

function testDailyReviewShuffle() {
  const now = new Date(2026, 8, 10, 9, 0, 0).getTime();
  const state = { cards: {}, daily: {}, recentReviews: [] };
  const original = [];
  for (let index = 1; index <= 20; index += 1) {
    const id = `c-1-${index}`;
    original.push(id);
    state.cards[id] = scheduler.review(null, 'good', now - 5 * dates.DAY_MS);
  }
  const settings = { dailyNewCount: 0 };
  const reviewIds = (time) => studyPlan.buildSession(state, settings, time).queue
    .filter((item) => item.phase === 'review')
    .map((item) => item.wordId);
  const today = reviewIds(now);
  assert.deepStrictEqual(today, reviewIds(now + 60 * 60 * 1000),
    'review order must stay stable while resuming on the same day');
  assert.notDeepStrictEqual(today, original, 'daily reviews must not follow source order');
  assert.notDeepStrictEqual(today, reviewIds(now + dates.DAY_MS),
    'review order should change on the next day');
  assert.deepStrictEqual(today.slice().sort(), original.slice().sort(),
    'shuffling must neither lose nor duplicate due words');
  const sourcePosition = new Map(original.map((id, index) => [id, index]));
  const adjacentPairs = today.slice(1).filter((id, index) =>
    Math.abs(sourcePosition.get(id) - sourcePosition.get(today[index])) === 1).length;
  assert.ok(adjacentPairs <= 5, 'too many source-list neighbours survived the review shuffle');
}

function buildHeavyDueState(now) {
  const state = { cards: {}, daily: {}, recentReviews: [] };
  getWords().slice(0, 204).forEach((word, index) => {
    const id = word.id;
    state.cards[id] = {
      seen: true,
      interval: 1,
      lastAt: now - dates.DAY_MS,
      dueAt: index < 173 ? now - 2 * dates.DAY_MS : now - 60 * 60 * 1000,
    };
  });
  return state;
}

function testBacklogSmoothing() {
  const now = new Date(2026, 8, 10, 9, 0, 0).getTime();
  const state = buildHeavyDueState(now);
  const settings = { dailyNewCount: 50, dailyReviewLimit: 80, dailyBacklogLimit: 30 };
  const summary = studyPlan.summarize(state, settings, now);
  assert.strictEqual(summary.due.length, 204, 'all genuinely due words remain visible to the planner');
  assert.strictEqual(summary.overdue.length, 173);
  assert.strictEqual(summary.scheduledDue.length, 80,
    'a full quota is available to verified due words');
  assert.strictEqual(summary.scheduledBacklogCount, 80);
  assert.strictEqual(summary.deferredDueCount, 124);

  const session = studyPlan.buildSession(state, settings, now);
  const reviews = session.queue.filter((item) => item.phase === 'review');
  assert.strictEqual(reviews.length, 80);
  assert.strictEqual(reviews.filter((item) => item.overdue).length, 80);
  assert.strictEqual(session.queue.filter((item) => item.phase === 'new').length, 50,
    'smoothed reviews must leave room for today\'s new words');
  assert.strictEqual(session.reviewPlanVersion, 3);
}

// Eligible words can outnumber the old 30+5 / 30+45 selection.
for (const todayCount of [5, 45]) {
  const now = new Date(2026, 10, 24, 12).getTime(), words = getWords();
  const state = { cards: {}, daily: {}, recentReviews: [] }, settings = { dailyNewCount: 50 };
  words.slice(0, 190).forEach((word, i) => {
    state.cards[word.id] = { seen: true, lastAt: now - dates.DAY_MS, dueAt: now - (i < todayCount ? 1 : 2 * dates.DAY_MS) };
  });
  const fresh = studyPlan.buildSession(state, settings, now);
  assert.equal(fresh.dueGoal, 100);
  const old = Object.assign({}, fresh, { reviewPlanVersion: 2, index: 1, dueDone: 1, dueGoal: 30 + todayCount });
  old.queue = fresh.queue.slice(0, old.dueGoal).concat(fresh.queue.slice(100));
  const prefix = old.queue[0];
  studyPlan.prepareSession(old, state, settings, now);
  assert.equal(old.dueGoal, 100);
  assert.equal(old.queue[0], prefix);
  assert.equal(new Set(old.queue.filter(i => i.phase === 'review').map(i => i.wordId)).size, 100);
  assert.equal(studyPlan.prepareSession(old, state, settings, now), false);
}
{
  const now = new Date(2026, 10, 24, 12).getTime(), day = dates.dayKey(now);
  const words = getWords().slice(0, 130), settings = { dailyNewCount: 50 };
  const done = Object.fromEntries(words.slice(0, 75).map(word => [word.id, 'review']));
  const state = { cards: {}, daily: { [day]: { completedAt: now - 1000, dueDone: 75, dueGoal: 75, newDone: 50, newGoal: 50, taskPlan: done, firstAnswers: done } }, recentReviews: [] };
  words.forEach(word => { state.cards[word.id] = { seen: true, lastAt: done[word.id] ? now - 1000 : now - 86400000, passedDay: done[word.id] ? day : '', dueAt: now + 86400000 }; });
  const session = studyPlan.buildSession(state, settings, now);
  assert.equal(session.dueGoal, 100);
  assert.equal(session.queue.length, 25);
  assert.ok(session.queue.every(q => q.phase === 'review' && !done[q.wordId]));
  const home = require('../utils/learning-metrics').summary(state, null, day, studyPlan.summarize(state, settings, now));
  assert.equal(home.reviewGoal, 100);
  assert.equal(home.reviewSeen, 75);
}
function testExistingSessionUpgrade() {
  const now = new Date(2026, 8, 10, 9, 0, 0).getTime();
  const state = buildHeavyDueState(now);
  const settings = { dailyNewCount: 50, dailyReviewLimit: 80, dailyBacklogLimit: 30 };
  const dueIds = getWords().slice(0, 204).map(word => word.id);
  const newIds = getWords().slice(204, 254).map(word => word.id);
  const oldSession = {
    day: dates.dayKey(now),
    index: 0,
    queue: dueIds.map((wordId) => ({ wordId, phase: 'review', reinforced: false }))
      .concat(newIds.map((wordId) => ({ wordId, phase: 'new', reinforced: false })))
      .concat(dueIds.map((wordId) => ({ wordId, phase: 'context', questionId: `old-${wordId}` }))),
    dueDone: 0,
    newDone: 0,
  };
  assert.strictEqual(studyPlan.prepareSession(oldSession, state, settings, now), true,
    'a session created before 0.5.9 should be upgraded today');
  assert.strictEqual(studyPlan.prepareSession(oldSession, state, settings, now), false,
    'the same session must not be reshuffled repeatedly');
  const reviews = oldSession.queue.filter((item) => item.phase === 'review');
  assert.strictEqual(reviews.length, 80);
  assert.strictEqual(reviews.filter((item) => item.overdue).length, 80);
  assert.strictEqual(oldSession.queue.filter((item) => item.phase === 'new').length, 50);
  assert.strictEqual(oldSession.queue.filter((item) => item.phase === 'context').length, 0,
    'old pre-generated or fabricated context items must be removed');
  assert.strictEqual(oldSession.dueGoal, 80);
}

function testContextQuestions() {
  assert.ok(contextQuestions.length >= 156, 'context question pool should cover all learning days');
  assert.strictEqual(new Set(contextQuestions.map((question) => question.id)).size, contextQuestions.length,
    'context question ids must be unique');
  contextQuestions.forEach((question) => {
    assert.ok(question.choices.length >= 2);
    assert.ok(question.answer >= 0 && question.answer < question.choices.length);
    assert.ok(question.translation && question.explanation);
  });
  const questionsPerWord = {};
  contextQuestions.forEach((question) => {
    const key = question.word.toLowerCase();
    questionsPerWord[key] = (questionsPerWord[key] || 0) + 1;
  });
  assert.ok(Object.values(questionsPerWord).every((count) => count >= 2),
    'every tested word should rotate between at least two sentences');
  const usesPerSentence = {};
  contextQuestions.forEach((question) => {
    usesPerSentence[question.sentence] = (usesPerSentence[question.sentence] || 0) + 1;
  });
  assert.ok(Object.values(usesPerSentence).some((count) => count === 2),
    'a natural sentence containing two target words should be reusable');
  assert.ok(Object.values(usesPerSentence).every((count) => count <= 2),
    'do not overload one sentence with too many tested words');
  const coreDayByWord = {};
  vocabulary.filter((row) => row[0] === 'c').forEach((row) => { coreDayByWord[row[3].toLowerCase()] = row[1]; });
  for (let day = 1; day <= 9; day += 1) {
    const covered = new Set(contextQuestions
      .filter((question) => coreDayByWord[question.word.toLowerCase()] === day)
      .map((question) => question.word.toLowerCase()));
    assert.ok(covered.size >= 3, `core day ${day} should contribute varied context words`);
  }
  const highDayByWord = {};
  vocabulary.filter((row) => row[0] === 'h').forEach((row) => { highDayByWord[row[3].toLowerCase()] = row[1]; });
  for (let day = 1; day <= 42; day += 1) {
    const covered = new Set(contextQuestions
      .filter((question) => highDayByWord[question.word.toLowerCase()] === day)
      .map((question) => question.word.toLowerCase()));
    assert.ok(covered.size >= 1, `high-frequency day ${day} should contribute context questions`);
  }

  assert.strictEqual(context.getById('auto-c-1-1'), null,
    'fabricated single-meaning fallback questions must stay disabled');
}

function testContextScheduling() {
  const now = new Date(2026, 8, 17, 9, 0, 0).getTime();
  const word = getWord('c-1-27'); // absorb has reviewed multi-sense questions.
  assert.ok(context.getByWord(word.word), 'test word must have authored context questions');
  const session = { day: dates.dayKey(now), index: 0, queue: [{ wordId: word.id, phase: 'new' }] };
  assert.strictEqual(studyPlan.queueContextCheck(session, word, 'easy', now), false,
    'seconds-complete words must not enter delayed disambiguation');
  assert.strictEqual(session.queue.filter((item) => item.phase === 'context').length, 0);
  assert.strictEqual(studyPlan.queueContextCheck(session, word, 'good', now), true,
    'a non-easy answer may queue a reviewed polysemy question');
  const queued = session.queue.find((item) => item.phase === 'context');
  assert.ok(queued && !queued.questionId.startsWith('auto-'));
  assert.strictEqual(queued.availableAt, 0, 'delayed checks must never impose a countdown');
  assert.strictEqual(studyPlan.queueContextCheck(session, word, 'hard', now), false,
    'the same word must not be queued twice in one session');
  const noQuestion = getWord('c-1-1');
  assert.strictEqual(context.getByWord(noQuestion.word), null);
  const recallSession = { day: dates.dayKey(now), index: 0, queue: [{ wordId: noQuestion.id, phase: 'new' }] };
  assert.strictEqual(studyPlan.queueContextCheck(recallSession, noQuestion, 'again', now), true,
    'a missed ordinary word may receive a separately labelled sentence recall check');
  const recall = recallSession.queue.find((item) => item.phase === 'sentence');
  assert.ok(recall && recall.questionId === `recall-${noQuestion.id}`);
  assert.strictEqual(context.getById(recall.questionId).choices[context.getById(recall.questionId).answer], noQuestion.meaning);
  assert.strictEqual(studyPlan.queueContextCheck(recallSession, noQuestion, 'hard', now), false,
    'a word already represented in the same delayed queue must not be duplicated');
  const goodSession = { day: dates.dayKey(now), index: 0, queue: [{ wordId: noQuestion.id, phase: 'new' }] };
  assert.strictEqual(studyPlan.queueContextCheck(goodSession, noQuestion, 'good', now), false,
    'remembered single-meaning words must not be disguised as disambiguation questions');
}

function testEnrichment() {
  assert.strictEqual(Object.keys(enrichment).length, 50, 'pilot must contain the first 50 real words');
  for (let index = 1; index <= 50; index += 1) {
    const item = enrichment[`c-1-${index}`];
    assert.ok(item && item.ipa && item.core && item.cue, `missing enrichment for c-1-${index}`);
  }
}

function testMigration() {
  const old = {
    version: 1,
    createdAt: 123,
    cards: { 'c-1-1': { seen: true, interval: 3 } },
    daily: { '2026-09-04': { newGoal: 50, newDone: 50 } },
    recentReviews: [{ wordId: 'c-1-1' }],
  };
  const migrated = migrations.migrateState(old);
  assert.strictEqual(migrated.schemaVersion, 3);
  assert.strictEqual(migrated.cards['c-1-1'].interval, 3);
  assert.strictEqual(migrated.daily['2026-09-04'].newDone, 50);
  assert.strictEqual(migrated.daily['2026-09-04'].extraNew, 0);
  assert.deepStrictEqual(migrated.weakBook, {});
  const backup = migrations.migrateBackup({ type: 'mem-vocab-backup', version: 1, state: old });
  assert.strictEqual(backup.state.schemaVersion, 3, 'v1 backup should remain importable');

  const v2 = {
    schemaVersion: 2,
    createdAt: 456,
    cards: {
      'c-1-1': { seen: true, lapses: 2, lastGrade: 'hard', interval: 1, lastAt: 789 },
      'c-1-2': { seen: true, lapses: 0, lastGrade: 'good', interval: 3, lastAt: 790 },
    },
    daily: {},
    recentReviews: [],
  };
  const migratedV2 = migrations.migrateState(v2);
  assert.deepStrictEqual(migratedV2.weakBook['c-1-1'], { addedAt: 789, source: 'migration' });
  assert.strictEqual(migratedV2.weakBook['c-1-2'], undefined);
}

function testExtraPlan() {
  const now = new Date(2026, 8, 5, 9, 0, 0).getTime();
  const state = { schemaVersion: 3, cards: {}, daily: {}, weakBook: {}, recentReviews: [] };
  for (let index = 1; index <= 50; index += 1) {
    state.cards[`c-1-${index}`] = scheduler.review(null, 'good', now);
  }
  state.daily['2026-09-05'] = { newGoal: 50, newDone: 50, completedAt: now };
  const settings = { dailyNewCount: 50, dailyMaxNewCount: 100, extraStep: 25 };
  const firstExtra = studyPlan.buildExtraSession(state, settings, 25, now);
  assert.strictEqual(firstExtra.newGoal, 75);
  assert.strictEqual(firstExtra.queue.filter((item) => item.phase === 'new').length, 25);
  assert.strictEqual(firstExtra.queue.find((item) => item.phase === 'new').wordId, 'c-2-1');

  firstExtra.queue.filter((item) => item.phase === 'new').forEach((item) => {
    state.cards[item.wordId] = scheduler.review(null, 'good', now);
  });
  state.daily['2026-09-05'] = { newGoal: 75, newDone: 75, extraNew: 25, completedAt: now };
  // A stale reservation from repeated taps must not consume an unstudied batch.
  state.daily['2026-09-05'].newGoal = 100;
  firstExtra.index = 7;
  const snapshot = JSON.stringify(firstExtra);
  assert.equal(studyPlan.rolloverSession(firstExtra, state, settings, now + 86400000), false);
  assert.equal(JSON.stringify(firstExtra), snapshot);
  const secondExtra = studyPlan.buildExtraSession(state, settings, 50, now);
  assert.strictEqual(secondExtra.newGoal, 125, 'extra batches can exceed the former daily maximum');
  assert.strictEqual(secondExtra.queue.filter((item) => item.phase === 'new').length, 50);
  const all = require('../utils/words').getWords();
  for (const word of all) state.cards[word.id] = {seen:true, dueAt:now-1, lastAt:now-86400000};
  assert.equal(studyPlan.buildSession(state, settings, now).dueGoal, 400);
}

testVocabulary();
testScheduler();
testDailyPlan();
testDailyReviewShuffle();
testBacklogSmoothing();
testExistingSessionUpgrade();
testContextQuestions();
testContextScheduling();
testEnrichment();
testMigration();
testExtraPlan();
console.log('All core tests passed.');
