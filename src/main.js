'use strict';

const { app, BrowserWindow, desktopCapturer, session } = require('electron');
const path = require('node:path');

function createWindow() {
  const win = new BrowserWindow({
    width: 520,
    height: 650,
    minWidth: 460,
    minHeight: 580,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b1018',
    title: '360° AUDIO',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  // The source audio is captured from Windows loopback. loopbackWithMute is
  // chosen so the unprocessed signal is not also heard directly by the user.
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 0, height: 0 }
      });
      if (!sources.length) return callback(null);
      callback({ video: sources[0], audio: 'loopbackWithMute' });
    } catch (error) {
      console.error('System audio capture setup failed:', error);
      callback(null);
    }
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
