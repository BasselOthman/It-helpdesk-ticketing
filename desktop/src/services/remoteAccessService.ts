import { RemoteAccessInfo } from '../types';
import { getApiBaseUrl } from './apiClient';

export interface RemoteAccessProvider {
  id: string;
  name: string;
  scheme: string;
  label: string;
  placeholder: string;
  cleanTarget: (raw: string) => string;
  formatDisplay: (raw: string) => string;
  buildUrl: (raw: string) => string;
  validate: (raw: string) => boolean;
}

/**
 * Standard AnyDesk ID normalizer (strips spaces, dashes, symbols)
 */
export const cleanAnyDeskId = (raw: string): string => {
  return (raw || '').replace(/[\s-]/g, '').trim();
};

/**
 * Formats AnyDesk ID into clean 3-3-3 or 3-3-4 readable groups (e.g. 123 456 789)
 */
export const formatAnyDeskId = (raw: string): string => {
  const clean = cleanAnyDeskId(raw);
  if (/^\d{9}$/.test(clean)) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  }
  if (/^\d{10}$/.test(clean)) {
    return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6, 9)} ${clean.slice(9)}`;
  }
  return clean || raw || '';
};

// 1. AnyDesk Provider Implementation (Official URL Handler: anydesk:<ID>)
export const AnyDeskProvider: RemoteAccessProvider = {
  id: 'anydesk',
  name: 'AnyDesk',
  scheme: 'anydesk:',
  label: 'AnyDesk Address / ID',
  placeholder: 'e.g. 123 456 789',
  cleanTarget: cleanAnyDeskId,
  formatDisplay: formatAnyDeskId,
  buildUrl: (raw: string) => {
    const clean = cleanAnyDeskId(raw);
    return `anydesk:${clean}`;
  },
  validate: (raw: string) => {
    const clean = cleanAnyDeskId(raw);
    // AnyDesk IDs are typically 9 or 10 digits or an alias (name@ad)
    return clean.length >= 6;
  },
};

// 2. Windows Remote Desktop (RDP) Provider Implementation (Extensible architecture)
export const RdpProvider: RemoteAccessProvider = {
  id: 'rdp',
  name: 'Windows Remote Desktop (RDP)',
  scheme: 'rdp://',
  label: 'Computer Hostname / IP',
  placeholder: 'e.g. 192.168.1.10 or FIN-PC-01',
  cleanTarget: (raw: string) => (raw || '').trim(),
  formatDisplay: (raw: string) => (raw || '').trim(),
  buildUrl: (raw: string) => {
    const clean = (raw || '').trim();
    return `rdp://${clean}`;
  },
  validate: (raw: string) => {
    const clean = (raw || '').trim();
    return clean.length >= 2;
  },
};

// Provider Registry
const providers: Map<string, RemoteAccessProvider> = new Map([
  ['anydesk', AnyDeskProvider],
  ['rdp', RdpProvider],
]);

export const registerRemoteProvider = (provider: RemoteAccessProvider): void => {
  providers.set(provider.id.toLowerCase(), provider);
};

export const getRemoteProvider = (providerId = 'anydesk'): RemoteAccessProvider => {
  const p = providers.get(providerId.toLowerCase());
  return p || AnyDeskProvider;
};

export const getAllRemoteProviders = (): RemoteAccessProvider[] => {
  return Array.from(providers.values());
};

export interface LaunchSessionResult {
  success: boolean;
  url?: string;
  error?: string;
  method?: 'electron-ipc' | 'launcher-native' | 'protocol-navigation';
}

/**
 * Universal OS Remote Desktop session launcher:
 * 1. Electron Packaged / Dev environment via Electron Shell API
 * 2. C# Native Launcher HTTP endpoint (/api/desktop/launch-remote)
 * 3. Browser fallback protocol link navigation
 */
export const launchRemoteSession = async (
  providerId = 'anydesk',
  target?: string
): Promise<LaunchSessionResult> => {
  const provider = getRemoteProvider(providerId);
  const clean = target ? provider.cleanTarget(target) : '';
  const url = clean ? provider.buildUrl(clean) : provider.scheme;

  // Strategy 1: Electron IPC (Direct shell.openExternal in Electron desktop app)
  if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.launchRemoteDesktop === 'function') {
    try {
      const res = await window.electronAPI.launchRemoteDesktop({
        provider: provider.id,
        target: clean,
      });
      if (res && res.success) {
        return { success: true, url, method: 'electron-ipc' };
      }
      if (res && res.error) {
        return { success: false, error: res.error, method: 'electron-ipc' };
      }
    } catch (err: any) {
      console.warn('Electron remote launch failed, falling back to OS endpoint:', err);
    }
  }

  // Strategy 2: C# Launcher Embedded HTTP Endpoint (Running in IT_Desk.exe app mode)
  try {
    const launcherUrl = `/api/desktop/launch-remote?provider=${encodeURIComponent(provider.id)}&target=${encodeURIComponent(clean)}&url=${encodeURIComponent(url)}`;
    const res = await fetch(launcherUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.success) {
        return { success: true, url, method: 'launcher-native' };
      }
      if (data && data.error) {
        return { success: false, error: data.error };
      }
    } else {
      const errData = await res.json().catch(() => ({}));
      return {
        success: false,
        error: errData.error || 'Failed to launch AnyDesk. Please verify AnyDesk is installed on your workstation.',
      };
    }
  } catch (err) {
    // Launcher endpoint not available (e.g. running in pure Vite dev mode or remote web browser)
  }

  // Strategy 3: Browser Protocol Navigation
  try {
    if (typeof window !== 'undefined') {
      window.location.href = url;
      return { success: true, url, method: 'protocol-navigation' };
    }
  } catch (err: any) {
    return {
      success: false,
      error: `Could not launch protocol handler for ${url}: ${err?.message || 'Unknown error'}`,
    };
  }

  return { success: true, url, method: 'protocol-navigation' };
};

/**
 * Fetches the resolved remote access metadata for a ticket from the central API.
 */
export const fetchRemoteAccessInfo = async (
  taskId: string,
  authHeaders: Record<string, string> = {}
): Promise<RemoteAccessInfo> => {
  const res = await fetch(`${getApiBaseUrl()}/api/tasks/${encodeURIComponent(taskId)}/remote-access`, {
    headers: {
      ...authHeaders,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(errorText || 'Failed to fetch remote access information');
  }

  return res.json();
};

/**
 * Registers or updates the AnyDesk ID, LAN IP, & Device Name for a ticket and its associated device/staff records.
 */
export const updateRemoteAccessInfo = async (
  taskId: string,
  payload: { anydesk_id?: string; ip_address?: string; device_name?: string; provider?: string },
  authHeaders: Record<string, string> = {}
): Promise<RemoteAccessInfo> => {
  const res = await fetch(`${getApiBaseUrl()}/api/tasks/${encodeURIComponent(taskId)}/remote-access`, {
    method: 'PUT',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.detail || 'Failed to update remote access information');
  }

  return res.json();
};
