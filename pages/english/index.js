const reader = require('../../utils/writing-reader');
Page(reader({ pack: 'writing-en', tab: 2, edition: '英语二作文 · AI、就业、养老与消费结构',
  titles: ["考前主背清单", "K1 研讨会邀请", "K2 请求帮拍家乡照片", "K3 春节家宴建议", "K4 中国剪纸推荐", "K5 招募通知", "T1 AI 工具用途", "T2 大学生就业选择", "T3 老年人养老方式", "速查 · 家庭消费结构"],
  loadPDF: () => require.async('../../writing-en/pdf-data.js'),
  load: () => require.async('../../writing-en/ready.js')
}));
