'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, shell } = require('electron');

const devServerUrl = process.env.VITE_DEV_SERVER_URL;

/** Заголовок из index.html: по нему видно, что на порту отвечает именно эта игра. */
const APP_TITLE = 'Career Manager';

const SLOT_ID = /^[a-z0-9_-]{1,32}$/i;

function savesDir() {
  return path.join(app.getPath('userData'), 'saves');
}

// Имя слота приходит из окна, поэтому проверяется здесь же: иначе «../» уведёт запись
// за пределы каталога сохранений.
function slotFile(id) {
  if (typeof id !== 'string' || !SLOT_ID.test(id)) {
    throw new Error(`Недопустимое имя слота: ${String(id)}`);
  }
  return path.join(savesDir(), `${id}.json`);
}

async function listSaves() {
  const dir = savesDir();
  let names;
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const slots = [];
  for (const name of names) {
    if (!name.endsWith('.json')) {
      continue;
    }
    const id = name.slice(0, -'.json'.length);
    if (!SLOT_ID.test(id)) {
      continue;
    }
    const stat = await fs.stat(path.join(dir, name));
    slots.push({ id, updatedAtIso: stat.mtime.toISOString(), sizeBytes: stat.size });
  }
  slots.sort((left, right) => left.id.localeCompare(right.id));
  return slots;
}

async function writeSave(id, contents) {
  const file = slotFile(id);
  await fs.mkdir(savesDir(), { recursive: true });
  // Запись через временный файл: обрыв на середине не портит предыдущий сейв.
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, contents, 'utf8');
  await fs.rename(temp, file);
}

function registerStorage() {
  ipcMain.handle('saves:list', () => listSaves());
  ipcMain.handle('saves:read', async (_event, id) => {
    try {
      return await fs.readFile(slotFile(id), 'utf8');
    } catch {
      return null;
    }
  });
  ipcMain.handle('saves:write', (_event, id, contents) => {
    if (typeof contents !== 'string') {
      throw new Error('Содержимое сохранения должно быть строкой');
    }
    return writeSave(id, contents);
  });
  ipcMain.handle('saves:remove', async (_event, id) => {
    await fs.rm(slotFile(id), { force: true });
  });
}

async function loadRenderer(window) {
  if (!devServerUrl) {
    await window.loadFile(path.join(__dirname, '..', 'dist', 'renderer', 'index.html'));
    return;
  }
  // В dev-режиме Electron может стартовать раньше Vite, поэтому повторяем попытки.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await window.loadURL(devServerUrl);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }
    // Порт мог занять dev-сервер другого проекта: молча открывать его нельзя.
    const title = window.webContents.getTitle();
    if (title !== APP_TITLE) {
      throw new Error(`На ${devServerUrl} отвечает другое приложение: «${title}». Освободите порт.`);
    }
    return;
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
  registerStorage();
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
