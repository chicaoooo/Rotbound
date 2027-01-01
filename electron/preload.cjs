// Ponte segura entre a janela do jogo e o processo principal.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rotbound', {
  electron: true,
  autojoin: process.env.ROTBOUND_AUTOJOIN || null,
  autoname: process.env.ROTBOUND_NAME || null,
  host: (o) => ipcRenderer.invoke('host:start', o),
  stopHost: () => ipcRenderer.invoke('host:stop'),
  openLan: (o) => ipcRenderer.invoke('host:openLan', o),
  openNet: (o) => ipcRenderer.invoke('host:openNet', o),
  settingsLoad: () => ipcRenderer.sendSync('settings:load'),
  settingsSave: (k, v) => ipcRenderer.send('settings:save', k, v),
  lan: () => ipcRenderer.invoke('lan:list'),
  saves: () => ipcRenderer.invoke('saves:list'),
  deleteSave: (f) => ipcRenderer.invoke('saves:delete', f),
  quit: () => ipcRenderer.invoke('app:quit'),
  version: () => ipcRenderer.invoke('app:version'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openUpdatePage: () => ipcRenderer.invoke('update:page'),
  onUpdateProgress: (cb) => ipcRenderer.on('update:progress', (e, f) => cb(f)),
});
