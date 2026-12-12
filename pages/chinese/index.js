const reader = require('../../utils/writing-reader');
Page(reader({ pack: 'writing-cn', tab: 1, edition: '管综中文写作背诵版 · 考生模板修订版', count: 6,
  loadPDF: () => require.async('../../writing-cn/pdf-data.js'),
  load: () => require.async('../../writing-cn/ready.js')
}));
