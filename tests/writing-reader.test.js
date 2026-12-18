const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const vm = require('vm');
const app = require('../app.json');
const pages = app.tabBar.list.map(tab => tab.pagePath);
assert.deepStrictEqual(pages, ['pages/today/index', 'pages/chinese/index', 'pages/english/index', 'pages/math/index', 'pages/roots/index']);
let opened;
global.wx = { pageScrollTo() {}, env: { USER_DATA_PATH: '/local' },
  getFileSystemManager: () => ({ writeFile(options) {
    assert.equal(Buffer.from(options.data,'base64').subarray(0,5).toString(), '%PDF-');
    options.success();
  } }), openDocument(options) { opened = options; }
};
async function check(pack, count) {
  const files = require('../' + pack + '/ready');
  assert.equal(files.length, pack === 'writing-cn' ? 19 : count);
  const dir = path.join(root, 'pages', pack === 'writing-cn' ? 'chinese' : 'english');
  const load = id => require(path.resolve(dir, id));
  load.async = load;
  let page;
  vm.runInNewContext(fs.readFileSync(path.join(dir, 'index.js'), 'utf8'), { require: load, Page: p => {page = p;} });
  assert.equal(page.data.labels.length, count);
  assert.match(page.data.labels[count-1], pack === 'writing-cn' ? /短题干/ : /消费结构/);
  page.setData = patch => Object.assign(page.data, patch);
  await page.retry();
  for (let i = 1; i <= count; i++) {
    assert.equal(page.data.page, i);
    assert.ok(fs.existsSync(path.join(root, page.data.src)));
    page.next();
  }
  assert.equal(page.data.page, count);
  page.jump({ detail: { value: '1' } });
  page.previous(); assert.equal(page.data.page, 1);
  if (pack === 'writing-cn') {
    await page.openPDF();
    assert.equal(opened.filePath, '/local/writing-review-original.pdf');
    page.switchBook({ currentTarget: { dataset: { book: '1' } } });
    assert.equal(page.data.count, 13);
    assert.match(page.data.labels[12], /2023/);
    for (let i = 1; i <= 13; i++) {
      assert.equal(page.data.src, '/writing-cn/page-' + i + '.jpg');
      assert(fs.existsSync(path.join(root, page.data.src)));
      page.next();
    }
  }
  await page.openPDF(); assert.equal(opened.filePath, '/local/' + pack + '-original.pdf');
}
check('writing-cn', 6).then(() => check('writing-en', 10)).catch(error => { console.error(error); process.exitCode = 1; });
