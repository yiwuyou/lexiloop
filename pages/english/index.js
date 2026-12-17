const reader = require('../../utils/writing-reader');
Page(reader({ pack: 'writing-en', tab: 2, edition: '英语二作文 · 主背册完整版 · 书信统一开头版', count: 10,
  loadPDF: () => require.async('../../writing-en/pdf-data.js'),
  load: () => require.async('../../writing-en/ready.js')
}));
