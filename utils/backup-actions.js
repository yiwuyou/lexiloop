const dates = require('./date');
const appVersion = require('./version');
const store = require('./store');
const migrations = require('./migrations');
const backupCodec = require('./sync-codec');
const cloudSync = require('./cloud-sync');

function canSaveToDisk() {
  return typeof wx.saveFileToDisk === 'function'
    && (typeof wx.canIUse !== 'function' || wx.canIUse('saveFileToDisk'));
}

module.exports = {
  exportBackup() { this.generateBackup(false); },
  exportRepairBackup() { this.generateBackup(true); },

  generateBackup(beforeRepair) {
    if (this.data.backupBusy) return;
    this.backupFile = null;
    this.backupPayload = null;
    this.setData({ backupBusy: true, backupReady: false, backupHasFile: false, backupStatus: '' });
    try {
      const snapshot = beforeRepair ? cloudSync.repairBackup() : { state: store.getState(), settings: store.getSettings() };
      if (!snapshot) throw Error('missing-repair-backup');
      const payload = JSON.stringify({
        type: 'mem-vocab-backup',
        formatVersion: migrations.CURRENT_BACKUP_FORMAT,
        stateSchemaVersion: migrations.CURRENT_STATE_SCHEMA,
        appVersion,
        exportedAt: Date.now(),
        state: snapshot.state,
        settings: snapshot.settings,
      });
      this.backupPayload = payload;
      const name = `lexiloop-backup-${dates.dayKey()}-${Date.now()}.json`;
      const filePath = `${wx.env.USER_DATA_PATH}/${name}`;
      const toDisk = canSaveToDisk();
      wx.getFileSystemManager().writeFile({
        filePath, data: payload, encoding: 'utf8',
        success: () => {
          this.backupFile = { filePath, fileName: name };
          const action = toDisk ? '保存到电脑' : '发送备份文件';
          this.setData({ backupBusy: false, backupReady: true, backupHasFile: true, backupToDisk: toDisk,
            backupStatus: '文件已生成，请点“' + action + '”把文件保存到小程序外。' });
        },
        fail: (error) => {
          this.setData({ backupBusy: false, backupReady: true,
            backupStatus: '生成文件失败：' + (error.errMsg || '未知错误') + '。可复制备份文本保存。' });
        },
      });
    } catch (error) {
      this.setData({ backupBusy: false, backupReady: Boolean(this.backupPayload),
        backupStatus: this.backupPayload ? '生成文件失败，可复制备份文本保存。' : '读取记录或生成备份失败，请重试。' });
    }
  },

  saveBackupFile() {
    if (!this.backupFile || !canSaveToDisk()) {
      this.setData({ backupStatus: '当前无法保存到电脑，请复制备份文本。' });
      return;
    }
    const fail = (error) => this.setData({ backupStatus: /cancel/i.test(error && error.errMsg || '')
      ? '已取消保存，可重新选择位置。'
      : '未保存到电脑，请使用“复制备份文本”。' });
    try {
      wx.saveFileToDisk({
        filePath: this.backupFile.filePath,
        success: () => this.setData({ backupStatus: '备份已保存到电脑，请确认所选位置有 JSON 文件。' }),
        fail,
      });
    } catch (error) { fail(error); }
  },

  sendBackupFile() {
    if (!this.backupFile || typeof wx.shareFileMessage !== 'function') {
      this.setData({ backupStatus: '当前无法发送文件，请使用“复制备份文本”，粘贴到备忘录中保存。' });
      return;
    }
    // Keep this API in the direct button tap, not in an async filesystem callback.
    wx.shareFileMessage(Object.assign({}, this.backupFile, {
      success: () => this.setData({ backupStatus: '文件分享已完成，请到目标聊天确认备份文件已收到。' }),
      fail: (error) => {
        const detail = error.errMsg || '未知错误';
        const cancelled = /cancel/i.test(detail);
        this.setData({ backupStatus: cancelled
          ? '你取消了发送，文件仍只在小程序内。请重新发送或复制文本保存。'
          : /not.supported/i.test(detail) ? '当前微信不支持发送文件，请复制备份文本保存。'
          : `文件分享失败：${detail}。请重试，或复制备份文本保存。` });
      },
    }));
  },

  copyBackupText() {
    if (!this.backupPayload) return;
    let text = this.backupPayload;
    if (text.length >= 65536) {
      try {
        const packed = JSON.stringify({ type: 'mem-vocab-backup-text', packed: backupCodec.pack(text) });
        if (packed.length < text.length) text = packed;
      } catch (_) { /* The uncompressed format is still usable. */ }
    }
    wx.setClipboardData({ data: text,
      success: () => this.setData({ backupStatus: '已复制完整备份文本。请立即粘贴到备忘录并保存；剪贴板本身不是备份。恢复时可粘贴回来。' }),
      fail: () => this.setData({ backupStatus: '复制失败，请重试或发送备份文件。' }),
    });
  },

  toggleTextRestore() { this.setData({ restoreTextOpen: !this.data.restoreTextOpen }); },
  onRestoreText(event) { this.setData({ restoreText: event.detail.value }); },
  restoreFromText() { this.restorePayload(this.data.restoreText); },

  restorePayload(text) {
    try {
      let payload = JSON.parse(text);
      if (payload && payload.type === 'mem-vocab-backup-text') payload = JSON.parse(backupCodec.unpack(payload.packed));
      const migrated = migrations.migrateBackup(payload);
      wx.showModal({
        title: '恢复学习记录？',
        content: '恢复会覆盖这部手机当前的学习进度。建议先导出当前记录，再确认恢复。',
        confirmText: '确认恢复',
        success: (modal) => {
          if (!modal.confirm) return;
          store.saveState(migrated.state);
          store.saveSettings(migrated.settings);
          store.clearSession();
          store.clearSession('practice');
          this.setData({ restoreTextOpen: false, restoreText: '', backupReady: false, backupStatus: '' });
          this.backupPayload = null;
          this.backupFile = null;
          wx.showToast({ title: '恢复成功' });
          this.refresh();
        },
      });
    } catch (error) {
      wx.showModal({ title: '无法恢复', content: '备份内容无效、不完整或来自更高版本。当前学习记录没有被改动，请检查备份。', showCancel: false });
    }
  },

  importBackup() {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['json'],
      success: (result) => {
        const file = result.tempFiles && result.tempFiles[0];
        if (!file) return;
        wx.getFileSystemManager().readFile({
          filePath: file.path,
          encoding: 'utf8',
          success: (readResult) => {
            this.restorePayload(readResult.data);
          },
          fail: () => wx.showToast({ title: '读取备份失败', icon: 'none' }),
        });
      },
    });
  },
};
