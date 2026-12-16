module.exports = async function openStudyPDF(pack, loadPDF) {
  const filePath = wx.env.USER_DATA_PATH + '/' + pack + '-original.pdf';
  const fail = () => wx.showToast({ title: '原版 PDF 打开失败，请重试', icon: 'none' });
  try {
    const data = await loadPDF();
    wx.getFileSystemManager().writeFile({ filePath, data, encoding: 'base64',
      success: () => wx.openDocument({ filePath, fileType: 'pdf', showMenu: true, fail }), fail });
  } catch (_) { fail(); }
};
