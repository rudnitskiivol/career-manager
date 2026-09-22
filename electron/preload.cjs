'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Мост для платформенных сервисов: окно получает только эти четыре вызова,
// путь к каталогу сохранений остаётся в main-процессе.
contextBridge.exposeInMainWorld('platform', {
  name: 'electron',
  version: process.versions.electron,
  storage: {
    list: () => ipcRenderer.invoke('saves:list'),
    read: (id) => ipcRenderer.invoke('saves:read', id),
    write: (id, contents) => ipcRenderer.invoke('saves:write', id, contents),
    remove: (id) => ipcRenderer.invoke('saves:remove', id),
  },
});
