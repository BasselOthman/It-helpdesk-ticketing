import { useState, useEffect, useCallback, useMemo } from 'react';
import { AuthSession, WorkstationInfo } from '../types';
import { authService } from '../services/authService';
import { getApiBaseUrl } from '../services/apiClient';

export interface UseWorkstationAuthResult {
  session: AuthSession | null;
  setSession: React.Dispatch<React.SetStateAction<AuthSession | null>>;
  isAuthLoading: boolean;
  workstation: WorkstationInfo;
  setWorkstation: React.Dispatch<React.SetStateAction<WorkstationInfo>>;
  macMappings: Record<string, string>;
  getAuthHeaders: () => Record<string, string>;
  login: (newSession: AuthSession) => Promise<void>;
  logout: () => Promise<void>;
  switchAccount: () => Promise<void>;
  setActiveEmployee: (name: string) => void;
  mapMacToEmployee: (mac: string, employeeName: string) => void;
  isAdmin: boolean;
}

export const useWorkstationAuth = (
  onHardwareDetected?: (hostname: string, mac: string) => void
): UseWorkstationAuthResult => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  const [workstation, setWorkstation] = useState<WorkstationInfo>({
    hostname: 'Workstation',
    os: 'Windows 10/11',
    ipAddress: '',
    macAddress: '',
    activeEmployee: '',
  });

  const [macMappings, setMacMappings] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('it_desk_mac_mappings');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  // Restore authenticated session and configure server on app start
  useEffect(() => {
    fetch('./server_config.json')
      .then(res => res.json())
      .then(cfg => {
        if (cfg && cfg.server_host) {
          const curHost = typeof window !== 'undefined' ? window.location.hostname : '';
          if (!curHost || curHost === 'localhost' || curHost === '127.0.0.1') {
            const saved = localStorage.getItem('it_desk_server_host');
            if (!saved || saved === 'localhost' || saved === '127.0.0.1') {
              localStorage.setItem('it_desk_server_host', cfg.server_host.trim());
              if (cfg.server_port) localStorage.setItem('it_desk_server_port', String(cfg.server_port));
            }
          }
        }
      })
      .catch(() => {});

    let isCancelled = false;
    const restoreAuth = async () => {
      try {
        const loaded = await authService.loadSecureSession();
        if (!isCancelled && loaded) {
          setSession(loaded);
          setWorkstation(prev => ({
            ...prev,
            activeEmployee: loaded.user.name
          }));
        }
      } catch {}
      if (!isCancelled) setIsAuthLoading(false);
    };

    restoreAuth();
    return () => { isCancelled = true; };
  }, []);

  const login = useCallback(async (newSession: AuthSession) => {
    setSession(newSession);
    setWorkstation(prev => ({
      ...prev,
      activeEmployee: newSession.user.name
    }));
    await authService.saveSecureSession(newSession);
  }, []);

  const logout = useCallback(async () => {
    await authService.clearSecureSession();
    setSession(null);
  }, []);

  const switchAccount = useCallback(async () => {
    await authService.clearSecureSession();
    setSession(null);
  }, []);

  // Standardized authorization & workstation identification headers
  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'X-Workstation-MAC': workstation.macAddress || '',
      'X-Workstation-Host': workstation.hostname || ''
    };
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    } else {
      try {
        const raw = localStorage.getItem('it_desk_dpapi_fallback') || sessionStorage.getItem('it_desk_dpapi_fallback');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.access_token) {
            headers['Authorization'] = `Bearer ${parsed.access_token}`;
          }
        }
      } catch {}
    }
    return headers;
  }, [session, workstation.macAddress, workstation.hostname]);

  // Query Workstation details (Electron IPC or Backend API fallback)
  useEffect(() => {
    const applyInfo = (info: any) => {
      if (info && info.macAddress) {
        const formattedMac = info.macAddress.toUpperCase();
        const matched = macMappings[formattedMac];
        const activeEmp = session?.user?.name || matched || workstation.activeEmployee || '';
        setWorkstation(prev => ({
          ...prev,
          hostname: info.hostname || prev.hostname,
          os: info.os || prev.os,
          ipAddress: info.ipAddress || prev.ipAddress,
          macAddress: formattedMac,
          activeEmployee: activeEmp,
        }));
        if (onHardwareDetected) {
          onHardwareDetected(info.hostname || workstation.hostname, formattedMac);
        }
      }
    };

    // @ts-ignore
    if (window.electronAPI && window.electronAPI.getWorkstationInfo) {
      // @ts-ignore
      window.electronAPI.getWorkstationInfo().then(applyInfo).catch(() => {});
    } else {
      fetch('/api/desktop/workstation-info')
        .then(res => {
          if (res.ok) return res.json();
          throw new Error('Launcher workstation info unavailable');
        })
        .then(info => {
          if (info && info.macAddress) {
            applyInfo(info);
          } else {
            throw new Error('Empty launcher workstation info');
          }
        })
        .catch(() => {
          fetch(`${getApiBaseUrl()}/api/workstation/info`, { headers: getAuthHeaders() })
            .then(res => {
              if (res.ok) return res.json();
              throw new Error('Failed to fetch workstation info');
            })
            .then(applyInfo)
            .catch(() => {});
        });
    }
  }, [macMappings, session?.user?.name, onHardwareDetected, workstation.hostname, workstation.activeEmployee]);

  const mapMacToEmployee = useCallback((mac: string, employeeName: string) => {
    const formatted = mac.toUpperCase();
    const updated = { ...macMappings, [formatted]: employeeName };
    setMacMappings(updated);
    try {
      localStorage.setItem('it_desk_mac_mappings', JSON.stringify(updated));
    } catch {}
    if (workstation.macAddress.toUpperCase() === formatted) {
      setWorkstation(prev => ({ ...prev, activeEmployee: employeeName }));
    }

    // Persist to backend
    fetch(`${getApiBaseUrl()}/api/employees/map-mac`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ mac_address: mac, employee_name: employeeName }),
    }).catch(() => {});
  }, [macMappings, workstation.macAddress, getAuthHeaders]);

  const setActiveEmployee = useCallback((name: string) => {
    setWorkstation(prev => ({ ...prev, activeEmployee: name }));
  }, []);

  // Administrator privilege check
  const isAdmin = useMemo(() => {
    return Boolean(
      session && (
        session.user.is_admin ||
        (session.user.username && session.user.username.toLowerCase() === 'admin')
      )
    );
  }, [session]);

  return {
    session,
    setSession,
    isAuthLoading,
    workstation,
    setWorkstation,
    macMappings,
    getAuthHeaders,
    login,
    logout,
    switchAccount,
    setActiveEmployee,
    mapMacToEmployee,
    isAdmin,
  };
};

