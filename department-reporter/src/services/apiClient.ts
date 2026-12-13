/**
 * Centralized API Client for Department Reporter Application
 * Resolves LAN backend API endpoints and handles authenticated requests.
 */

export const resolveApiBaseUrl = (): string => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || '';
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      const port = (window.location.port === '5173' || window.location.port === '5174') ? '8000' : (window.location.port || '8000');
      return `${window.location.protocol}//${host}:${port}`;
    }

    const savedHost = localStorage.getItem('it_desk_server_host');
    const savedPort = localStorage.getItem('it_desk_server_port') || '8000';
    if (savedHost && savedHost.trim() && savedHost.trim() !== 'localhost' && savedHost.trim() !== '127.0.0.1') {
      return `http://${savedHost.trim()}:${savedPort}`;
    }

    return 'http://127.0.0.1:8000';
  }
  return 'http://127.0.0.1:8000';
};

export const resolveWsBaseUrl = (apiBaseUrl: string): string => {
  try {
    const url = new URL(apiBaseUrl);
    const wsProto = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${url.host}/ws`;
  } catch {
    if (typeof window !== 'undefined' && window.location.hostname) {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const port = (window.location.port === '5173' || window.location.port === '5174') ? '8000' : (window.location.port || '8000');
      return `${wsProto}//${window.location.hostname}:${port}/ws`;
    }
    return 'ws://127.0.0.1:8000/ws';
  }
};

export const getAuthHeaders = (token?: string): Record<string, string> => {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else {
    try {
      const saved = localStorage.getItem('dept_reporter_user_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.token) {
          headers['Authorization'] = `Bearer ${parsed.token}`;
        }
      }
    } catch {
      // Ignored
    }
  }
  return headers;
};

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}
