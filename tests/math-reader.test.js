const assert = require('node:assert/strict');
const fs = require('fs');
const groups = require('../math-data/ready');
assert.equal(groups.length, 16);
assert.equal(groups[1].sections[0].blocks[0].grid.length, 20);
assert.equal(groups[2].sections[0].blocks[0].grid[14][3][0].v, '59049');
assert.match(groups[0].sections[2].blocks[2].label, /−[|]b − a[|]/);
for (let i = 3; i < 8; i++) {
  assert.equal(groups[i].sheet, '/math-data/original-' + (i + 1) + '.jpg');
  assert(fs.existsSync(__dirname + '/..' + groups[i].sheet));
}
assert.match(JSON.stringify(groups[10]), /a² [+] b² − ab/);
assert.match(JSON.stringify(groups[14]), /"k":"pair"/);
assert(groups[13].sections.some(s => s.blocks.some(b => b.line && b.line.some(t => t.top && t.bottom))));
assert.equal(Buffer.from(require('../math-original/pdf-data'), 'base64').length, 1560697);
const additions = groups.slice(10).flatMap(g => g.sections);
assert.equal(additions.length, 26);
assert(additions.every(s => s.ref && s.blocks.length));
assert.equal(additions.flatMap(s => s.blocks).filter(b => b.graph).length, 2);
assert.match(JSON.stringify(groups[10]), /a³ − b³/);
assert.match(JSON.stringify(groups[15]), /方差 = .n² − 1.d²/);
const grid = groups[1].sections[0].blocks[0].grid;
assert.equal(grid[1][2][0].v, '1.4');
assert.equal(grid[19][2][0].v, '4.5');
assert.equal(groups[8].title,'均值不等式与最值');
assert.equal(groups[9].title,'绝对值三角不等式');
const roots = groups[8].sections.flatMap(s => s.blocks.flatMap(b => b.line || [])).filter(t => t.k === 'sqrt');
assert.deepEqual(roots.map(t => t.degree), ['', '3', '4', 'n', 'n', '', '3', '']);
assert.equal(roots.at(-1).v, 'ab');
assert(!JSON.stringify(groups).includes('√'));
assert(!fs.readFileSync(require.resolve('../pages/math/index.wxml'),'utf8').includes('√'));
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
  assert.equal(page.data.current,15);
  page.previous();
  assert.equal(page.data.current,14);
  page.jump({currentTarget:{dataset:{index:0}}});
  assert.equal(page.data.group,groups[0]);
  page.showGroup(3);
  page.toggleZoom();
  assert(page.data.zoom);
  page.next();
  assert(!page.data.zoom);
  await page.openPDF();
  assert.equal(opened,'/local/math-data-original.pdf');
})().catch(e => {console.error(e);process.exitCode=1;});
