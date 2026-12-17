const assert = require('node:assert/strict');
const fs = require('fs');
const groups = require('../math-data/ready');
assert.equal(groups.length, 12);
assert.equal(groups[1].sections[0].blocks[0].grid.length, 20);
assert.equal(groups[2].sections[0].blocks[0].grid[14][3][0].v, '59049');
assert.match(groups[0].sections[2].blocks[2].label, /−[|]b − a[|]/);
assert(groups[3].sections[4].blocks.some(b => b.line && b.line.some(t => t.top && t.bottom)));
assert.equal(Buffer.from(require('../math-data/pdf-data'), 'base64').length, 499424);
const additions = groups.slice(6).flatMap(g => g.sections);
assert.equal(additions.length, 26);
assert(additions.every(s => s.ref && s.blocks.length));
assert.equal(additions.flatMap(s => s.blocks).filter(b => b.graph).length, 2);
assert.match(JSON.stringify(groups[6]), /a³ − b³/);
assert.match(JSON.stringify(groups[11]), /方差 = .n² − 1.d²/);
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
  assert.equal(page.data.labels.length,groups.length);
  page.onShow();
  assert.equal(selected,3);
  for (const g of groups) {assert.equal(page.data.group,g);page.next();}
  assert.equal(page.data.current,11);
  page.previous();
  assert.equal(page.data.current,10);
  page.jump({currentTarget:{dataset:{index:0}}});
  assert.equal(page.data.group,groups[0]);
  await page.openPDF();
  assert.equal(opened,'/local/math-data-original.pdf');
})().catch(e => {console.error(e);process.exitCode=1;});
