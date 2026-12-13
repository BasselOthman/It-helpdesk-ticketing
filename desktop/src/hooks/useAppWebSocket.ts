import { useEffect, useRef } from 'react';
import { getWsBaseUrl } from '../services/apiClient';
import { authService } from '../services/authService';

export interface UseAppWebSocketOptions {
  onTasksUpdated: () => void;
  onLogsUpdated: () => void;
  onBackupsUpdated: () => void;
  onNotificationsUpdated: () => void;
  onAuthorizedDevicesUpdated: () => void;
  onDeviceAssetsUpdated: () => void;
  onEmployeesUpdated: () => void;
  setConnectionState: (state: 'connected' | 'reconnecting' | 'disconnected') => void;
  onForceLogout: () => void;
}

export const useAppWebSocket = (options: UseAppWebSocketOptions): void => {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const wsRef = useRef<WebSocket | null>(null);

  // 1. WebSocket Live LAN Synchronization (Long-lived single connection)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;
    let isDestroyed = false;

    const connectWebSocket = () => {
      if (isDestroyed) return;
      try {
        const url = getWsBaseUrl();
        ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (isDestroyed) return;
          optionsRef.current.setConnectionState('connected');
          optionsRef.current.onTasksUpdated();
          optionsRef.current.onLogsUpdated();
          optionsRef.current.onBackupsUpdated();
          optionsRef.current.onNotificationsUpdated();
          optionsRef.current.onAuthorizedDevicesUpdated();
          optionsRef.current.onDeviceAssetsUpdated();
        };

        ws.onmessage = (event) => {
          if (isDestroyed) return;
          try {
            const payload = JSON.parse(event.data);
            const { event: eventName } = payload;

            // Automatic session revocation when server broadcasts force logout
            if (eventName === 'auth.force_logout' || eventName === 'session.revoked_all') {
              console.log('[Auth] Force logout broadcast received. Clearing session...');
              const reasonMsg = payload?.data?.message || 'تم إنهاء الجلسة لتسجيل الدخول من جهاز آخر / Your session was ended because this account logged in from another device.';
              authService.clearSecureSession().then(() => {
                optionsRef.current.onForceLogout();
                try {
                  alert(reasonMsg);
                } catch {}
              });
              return;
            }

            if (eventName === 'app.update' || eventName === 'system.reload') {
              console.log('[Auto-Update] System reload broadcast received. Triggering launcher sync...');
              fetch('/api/sync-now')
                .then(r => (r.ok ? r.json() : null))
                .then(d => {
                  if (d && d.updated) {
                    window.location.reload();
                  } else {
                    optionsRef.current.onTasksUpdated();
                    optionsRef.current.onLogsUpdated();
                    optionsRef.current.onNotificationsUpdated();
                  }
                })
                .catch(() => {
                  optionsRef.current.onTasksUpdated();
                  optionsRef.current.onLogsUpdated();
                  optionsRef.current.onNotificationsUpdated();
                });
              return;
            }

            // Instantly refresh tasks and notifications when modified
            if (
              eventName.startsWith('task.') ||
              eventName.startsWith('notification.') ||
              eventName === 'tasks.restored'
            ) {
              optionsRef.current.onTasksUpdated();
              optionsRef.current.onLogsUpdated();
              optionsRef.current.onBackupsUpdated();
              optionsRef.current.onNotificationsUpdated();
              optionsRef.current.onDeviceAssetsUpdated();
            }
            if (eventName === 'employees.updated') {
              optionsRef.current.onEmployeesUpdated();
            }
            if (eventName === 'backup.created') {
              optionsRef.current.onBackupsUpdated();
            }
            if (eventName === 'authorized_devices.updated') {
              optionsRef.current.onAuthorizedDevicesUpdated();
            }
            if (eventName === 'device_assets.updated') {
              optionsRef.current.onDeviceAssetsUpdated();
            }
          } catch {}
        };

        ws.onclose = () => {
          if (isDestroyed) return;
          // Reconnect silently without overriding HTTP health check state
          reconnectTimeout = setTimeout(connectWebSocket, 3000);
        };

        ws.onerror = () => {
          if (isDestroyed) return;
          try {
            ws?.close();
          } catch {}
        };
      } catch {
        if (!isDestroyed) {
          reconnectTimeout = setTimeout(connectWebSocket, 3000);
        }
      }
    };

    connectWebSocket();

    return () => {
      isDestroyed = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (ws) {
        ws.onclose = null;
        ws.onerror = null;
        try {
          ws.close();
        } catch {}
      }
      wsRef.current = null;
    };
  }, []);

  // 2. Safe Local Version Tracking (Data updates silently, never force-reloads screen)
  useEffect(() => {
    let initialVersion: string | null = null;

    const checkAppVersion = async () => {
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.version) {
            const vStr = String(data.version);
            if (!initialVersion) {
              initialVersion = vStr;
            } else if (initialVersion !== vStr) {
              console.log(`[Auto-Update] New local build detected (${initialVersion} -> ${vStr}). Reloading application to apply update...`);
              window.location.reload();
            }
          }
        }
      } catch {}
    };

    checkAppVersion();
    const interval = setInterval(checkAppVersion, 60000);
    return () => clearInterval(interval);
  }, []);
};
