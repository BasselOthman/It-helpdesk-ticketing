import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import path from 'path';
import os from 'os';

let mainWindow: BrowserWindow | null = null;

function getNetworkDetails(): { ipAddress: string; macAddress: string } {
  const interfaces = os.networkInterfaces();
  let ipAddress = '127.0.0.1';
  let macAddress = 'UNKNOWN';

  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (!iface.internal && iface.family === 'IPv4') {
        ipAddress = iface.address;
        if (iface.mac && iface.mac !== '00:00:00:00:00:00') {
          macAddress = iface.mac.toUpperCase();
        }
        return { ipAddress, macAddress };
      }
    }
  }

  return { ipAddress, macAddress };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1100,
    minHeight: 700,
    title: 'IT Desk — Internal Operations',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
    autoHideMenuBar: true,
    backgroundColor: '#F6F8FC',
    show: false,
  });

  // Content Security Policy (CSP) Hardening
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; connect-src 'self' http://localhost:* ws://localhost:* http://127.0.0.1:* ws://127.0.0.1:* http://192.168.*:* ws://192.168.*:* http://10.*:* ws://10.*:*; font-src 'self' data:; frame-src 'none'; object-src 'none';"
        ],
        'X-Content-Type-Options': ['nosniff'],
        'X-Frame-Options': ['DENY'],
      },
    });
  });

  // Navigation Restrictions: Prevent redirecting or browsing to untrusted external URLs
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
    if (isDev && navigationUrl.startsWith('http://localhost:5173')) {
      return;
    }
    if (!navigationUrl.startsWith('file://')) {
      event.preventDefault();
    }
  });

  // Block popup windows and external links from spawning arbitrary Electron windows
  mainWindow.webContents.setWindowOpenHandler(() => {
    return { action: 'deny' };
  });

  // Automatically save downloads directly to the local device's Downloads directory
  session.defaultSession.on('will-download', (event, item) => {
    if (!item.getSavePath()) {
      const filename = item.getFilename();
      const savePath = path.join(app.getPath('downloads'), filename);
      item.setSavePath(savePath);
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handler to provide real workstation & MAC identification
ipcMain.handle('get-workstation-info', async () => {
  const { ipAddress, macAddress } = getNetworkDetails();
  return {
    hostname: os.hostname(),
    os: `${os.type()} ${os.release()}`,
    ipAddress,
    macAddress,
    username: os.userInfo().username,
  };
});

// IPC Handler for launching Remote Desktop clients (AnyDesk, RDP, etc.) via official OS protocol handlers
ipcMain.handle('launch-remote-desktop', async (_event, params: { provider?: string; target?: string }) => {
  try {
    const provider = (params?.provider || 'anydesk').toLowerCase();
    const cleanTarget = (params?.target || '').replace(/[\s-]/g, '');
    let url = '';
    if (provider === 'anydesk') {
      url = cleanTarget ? `anydesk:${cleanTarget}` : 'anydesk:';
    } else if (provider === 'rdp') {
      url = cleanTarget ? `rdp://${cleanTarget}` : 'mstsc:';
    } else {
      url = cleanTarget ? `${provider}:${cleanTarget}` : `${provider}:`;
    }

    await shell.openExternal(url);
    return { success: true, url };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to launch remote client. Please ensure AnyDesk is installed on this device.',
    };
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
