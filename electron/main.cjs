'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, shell } = require('electron');

const devServerUrl = process.env.VITE_DEV_SERVER_URL;

/** Заголовок из index.html: по нему видно, что на порту отвечает именно эта игра. */
const APP_TITLE = 'Career Manager';

const SLOT_ID = /^[a-z0-9_-]{1,32}$/i;

// Каталог текстового хранилища: «saves» для сохранений, «leagues» для пакетов лиг.
function storeDir(dirName) {
  return path.join(app.getPath('userData'), dirName);
}

// Имя слота приходит из окна, поэтому проверяется здесь же: иначе «../» уведёт запись
// за пределы каталога хранилища.
function slotFile(dirName, id) {
  if (typeof id !== 'string' || !SLOT_ID.test(id)) {
    throw new Error(`Недопустимое имя слота: ${String(id)}`);
  }
  return path.join(storeDir(dirName), `${id}.json`);
}

async function listSlots(dirName) {
  const dir = storeDir(dirName);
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

async function writeSlot(dirName, id, contents) {
  const file = slotFile(dirName, id);
  await fs.mkdir(storeDir(dirName), { recursive: true });
  // Запись через временный файл: обрыв на середине не портит предыдущую версию.
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, contents, 'utf8');
  await fs.rename(temp, file);
}

/** Каналы `<channel>:list|read|write|remove` для текстов в каталоге dirName. */
function registerTextStore(channel, dirName) {
  ipcMain.handle(`${channel}:list`, () => listSlots(dirName));
  ipcMain.handle(`${channel}:read`, async (_event, id) => {
    try {
      return await fs.readFile(slotFile(dirName, id), 'utf8');
    } catch {
      return null;
    }
  });
  ipcMain.handle(`${channel}:write`, (_event, id, contents) => {
    if (typeof contents !== 'string') {
      throw new Error('Содержимое должно быть строкой');
    }
    return writeSlot(dirName, id, contents);
  });
  ipcMain.handle(`${channel}:remove`, async (_event, id) => {
    await fs.rm(slotFile(dirName, id), { force: true });
  });
}

function registerStorage() {
  registerTextStore('saves', 'saves');
  registerTextStore('leagues', 'leagues');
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
