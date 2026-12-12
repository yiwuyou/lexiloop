const reader = require('../../utils/writing-reader');
Page(reader({ pack: 'writing-en', tab: 2, edition: '英语二作文 · 第二篇强化请求正文 · 中英同页', count: 10,
  loadPDF: () => require.async('../../writing-en/pdf-data.js'),
  load: () => require.async('../../writing-en/ready.js')
}));
