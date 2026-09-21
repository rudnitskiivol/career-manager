'use strict';

const path = require('node:path');
const { app, BrowserWindow, shell } = require('electron');

const devServerUrl = process.env.VITE_DEV_SERVER_URL;

async function loadRenderer(window) {
  if (!devServerUrl) {
    await window.loadFile(path.join(__dirname, '..', 'dist', 'renderer', 'index.html'));
    return;
  }
  // В dev-режиме Electron может стартовать раньше Vite, поэтому повторяем попытки.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await window.loadURL(devServerUrl);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error(`Не удалось подключиться к dev-серверу ${devServerUrl}`);
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0e1116',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => window.show());

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  void loadRenderer(window);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
