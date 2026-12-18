const reader = require('../../utils/writing-reader');
const books = [
  {
    edition: '中文写作 · 论效首尾定稿版',
    titles: ['论效 · 固定模板', '论说 · 选边题与负面现象', '论说 · 正面现象与其他题', '论说 · 关系与思维', '论说 · 企业与组织', '论说 · 从短题干展开'],
    pdf: () => require.async('../../essay-original/review.js'),
  },
  {
    edition: '管综论说文 · 十年真题与共用段对照版',
    titles: ["四类模板与十年真题", "共用段 · 企业经营与观点判断", "共用段 · 制度、思维与协作", "2017 扩大生产还是研发新品", "2018 人工智能与劳动岗位", "2020 专业预警与风险决策", "2025 社会评价与合群", "2021 道德教育与科学教育", "2024 发散性思维", "2019 论辩与实践", "2026 全景视角与现场判断", "2022 鸟类进化与企业取舍", "2023 指挥乐队与领导团队"],
    pdf: () => require.async('../../essay-original/pdf-data.js'),
  },
];

const page = reader({ pack: 'writing-cn', tab: 1, ...books[0],
  load: () => require.async('../../writing-cn/ready.js')
});
page.data.book = 0;
page.switchBook = function (event) {
  const book = Number(event.currentTarget.dataset.book);
  if (!books[book] || book === this.data.book) return;
  const { edition, titles } = books[book];
  this.setData({ book, offset: book ? books[0].titles.length : 0, edition, count: titles.length, labels: titles.map((t, i) => (i + 1) + ' · ' + t) });
  this.show(1);
};
page.openPDF = function () {
  return require('../../utils/open-study-pdf')(this.data.book ? 'writing-cn' : 'writing-review', books[this.data.book].pdf);
};
Page(page);
