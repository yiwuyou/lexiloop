const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const reader = require('../utils/writing-reader');
const app = require('../app.json');
const pages = app.tabBar.list.map(tab => tab.pagePath);
assert.deepStrictEqual(pages, ['pages/today/index', 'pages/chinese/index', 'pages/english/index', 'pages/timer/index', 'pages/roots/index']);
let opened;
global.wx = { pageScrollTo() {}, env: { USER_DATA_PATH: '/local' },
  getFileSystemManager: () => ({ writeFile(options) {
    assert.equal(Buffer.from(options.data,'base64').subarray(0,5).toString(), '%PDF-');
    options.success();
  } }), openDocument(options) { opened = options; }
};
async function check(pack, count) {
  const files = require('../' + pack + '/ready');
  assert.equal(files.length, count);
  const page = reader({pack, count, load: async () => files, loadPDF: async () => require('../' + pack + '/pdf-data')});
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
  await page.openPDF(); assert.equal(opened.filePath, '/local/' + pack + '-original.pdf');
}
check('writing-cn', 6).then(() => check('writing-en', 10)).catch(error => { console.error(error); process.exitCode = 1; });
