const reader = require('../../utils/writing-reader');
Page(reader({ pack: 'writing-cn', tab: 1, edition: '管综论说文 · 十年真题与共用段对照版',
  titles: ["四类模板与十年真题", "共用段 · 企业经营与观点判断", "共用段 · 制度、思维与协作", "2017 扩大生产还是研发新品", "2018 人工智能与劳动岗位", "2020 专业预警与风险决策", "2025 社会评价与合群", "2021 道德教育与科学教育", "2024 发散性思维", "2019 论辩与实践", "2026 全景视角与现场判断", "2022 鸟类进化与企业取舍", "2023 指挥乐队与领导团队"],
  loadPDF: () => require.async('../../essay-original/pdf-data.js'),
  load: () => require.async('../../writing-cn/ready.js')
}));
