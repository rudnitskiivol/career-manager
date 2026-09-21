'use strict';

const { contextBridge } = require('electron');

// Мост для платформенных сервисов. Наполняется на итерации 7 (сохранения).
contextBridge.exposeInMainWorld('platform', {
  name: 'electron',
  version: process.versions.electron,
});
