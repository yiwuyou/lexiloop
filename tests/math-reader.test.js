const assert = require('node:assert/strict');
const fs = require('fs');
const groups = require('../math-data/ready');
assert.equal(groups.length, 6);
assert.equal(groups[1].sections[0].blocks[0].grid.length, 20);
assert.equal(groups[2].sections[0].blocks[0].grid[14][3][0].v, '59049');
assert.match(groups[0].sections[2].blocks[2].label, /−[|]b − a[|]/);
assert(groups[3].sections[4].blocks.some(b => b.line && b.line.some(t => t.top && t.bottom)));
assert.equal(Buffer.from(require('../math-data/pdf-data'), 'base64').length, 293127);
let page, selected, opened;
global.wx = { pageScrollTo() {}, env:{ USER_DATA_PATH:'/local' },
  getFileSystemManager: () => ({writeFile(opts) {opts.success();}}),
  openDocument(opts) {opened = opts.filePath;} };
const source = fs.readFileSync(require.resolve('../pages/math/index'), 'utf8');
const loader = id => require('../' + id.slice(6));
loader.async = loader;
new Function('Page','require',source)(p => {page=p;},loader);
page.setData = patch => Object.assign(page.data,patch);
page.getTabBar = () => ({setData(p) {selected=p.selected;}});
(async () => {
  await page.onLoad();
  page.onShow();
  assert.equal(selected,3);
  for (const g of groups) {assert.equal(page.data.group,g);page.next();}
  assert.equal(page.data.current,5);
  page.previous();
  assert.equal(page.data.current,4);
  page.jump({currentTarget:{dataset:{index:0}}});
  assert.equal(page.data.group,groups[0]);
  await page.openPDF();
  assert.equal(opened,'/local/math-data-original.pdf');
})().catch(e => {console.error(e);process.exitCode=1;});
