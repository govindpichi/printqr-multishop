const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pichiqrDesktop', {
  isDesktop: true,
  getOrdersRoot: () => ipcRenderer.invoke('pichiqr:getOrdersRoot'),
  ensureOrderFolder: (payload) => ipcRenderer.invoke('pichiqr:ensureOrderFolder', payload),
  saveOriginalFile: (payload) => ipcRenderer.invoke('pichiqr:saveOriginalFile', payload),
  saveOrganizedFile: (payload) => ipcRenderer.invoke('pichiqr:saveOrganizedFile', payload),
  listOrderFiles: (payload) => ipcRenderer.invoke('pichiqr:listOrderFiles', payload),
  openFolder: (targetPath) => ipcRenderer.invoke('pichiqr:openFolder', targetPath),
  deleteOrderFolder: (payload) => ipcRenderer.invoke('pichiqr:deleteOrderFolder', payload),
  readOriginalFile: (payload) => ipcRenderer.invoke('pichiqr:readOriginalFile', payload),
  listPrinters: () => ipcRenderer.invoke('pichiqr:listPrinters'),
  printCompiledPdf: (payload) => ipcRenderer.invoke('pichiqr:printCompiledPdf', payload),
  printImages: (payload) => ipcRenderer.invoke('pichiqr:printImages', payload),
  onProtocolUrl: (cb) => {
    const handler = (_event, url) => cb(url);
    ipcRenderer.on('pichiqr:protocolUrl', handler);
    return () => ipcRenderer.removeListener('pichiqr:protocolUrl', handler);
  },
});