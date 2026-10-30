'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Мост для платформенных сервисов: окно получает только эти вызовы,
// пути к каталогам сохранений и лиг остаются в main-процессе.
const textStore = (channel) => ({
  list: () => ipcRenderer.invoke(`${channel}:list`),
  read: (id) => ipcRenderer.invoke(`${channel}:read`, id),
  write: (id, contents) => ipcRenderer.invoke(`${channel}:write`, id, contents),
  remove: (id) => ipcRenderer.invoke(`${channel}:remove`, id),
});

contextBridge.exposeInMainWorld('platform', {
  name: 'electron',
  version: process.versions.electron,
  storage: textStore('saves'),
  leagues: textStore('leagues'),
});
