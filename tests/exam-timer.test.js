const assert = require('assert');
let definition, saved, now = 1000000;
const tones = [];
global.Page = page => { definition = page; };
global.wx = {
  getStorageSync: () => saved,
  setStorageSync: (_, value) => { saved = value; },
  createInnerAudioContext: () => ({ play() { tones.push(this.src); }, stop() {}, destroy() {} }),
  showModal: options => options.success({ confirm: true })
};
Date.now = () => now;
require('../pages/timer/index');
function open() {
  const page = Object.assign({}, definition, { data: Object.assign({}, definition.data), setData(p) { Object.assign(this.data,p); } });
  page.onLoad(); page.onShow(); return page;
}
let page = open();
assert.equal(page.data.exam, '08:25:00');
assert.equal(page.data.rows.length, 9);
page.toggle();
now += 240000; page.draw(true);
assert.equal(page.data.status, '最后 1 分钟');
now += 60000; page.draw(true);
assert.equal(page.data.phase, '完成论效');
assert.equal(tones.length, 2);
page.toggle(); page.onUnload(); now += 90000;
page = open(); assert.equal(page.data.exam, '08:30:00');
page.toggleSound(); page.toggle(); page.onHide(); now += 180*60000; page.onShow();
assert.equal(page.data.exam, '11:30:00');
assert.equal(page.data.primary, '再练一次');
page.toggle(); assert.equal(page.data.exam, '08:25:00');
page.reset(); assert.equal(page.data.status, '待开始');
assert.equal(page.data.sound, false);

function select(mode) { page.selectMode({ currentTarget: { dataset: { mode } } }); }
select('math');
assert.deepEqual(page.data.rows.map(row => row.minutes), [30, 35]);
assert.equal(page.data.remaining, '01:05:00');
page.toggle();
now += 30 * 60000;
page.draw(true);
assert.equal(page.data.index, 1);
assert.equal(page.data.remaining, '00:35:00');
select('logic');
assert.equal(page.data.remaining, '00:50:00');
assert.equal(page.data.rows.length, 1);
page.toggle();
now += 50 * 60000;
page.draw(true);
assert.equal(page.data.primary, '再练一次');
assert.equal(page.data.remaining, '00:00:00');
select('math');
assert.equal(page.data.status, '已暂停');
assert.equal(page.data.remaining, '00:35:00');
page.onUnload();
page = open();
assert.equal(page.data.mode, 'math');
assert.equal(page.data.index, 1);
page.toggle();
now += 35 * 60000;
page.draw(true);
assert.equal(page.data.primary, '再练一次');
select('exam');
assert.equal(page.data.exam, '08:25:00');
assert.equal(page.data.rows.length, 9);
page.onUnload();
