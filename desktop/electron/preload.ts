import { contextBridge, ipcRenderer } from 'electron';

// Expose safe APIs from Electron main process to React frontend
contextBridge.exposeInMainWorld('electronAPI', {
  getWorkstationInfo: () => ipcRenderer.invoke('get-workstation-info'),
  launchRemoteDesktop: (params: { provider?: string; target: string }) => 
    ipcRenderer.invoke('launch-remote-desktop', params),
  platform: process.platform,
});
