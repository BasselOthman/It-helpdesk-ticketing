/**
 * Centralized API Client for Desktop Application (IT Desk)
 * Handles endpoint URL resolution, authorization headers, and HTTP methods.
 */

export const getApiBaseUrl = (): string => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || '';
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      const port = (window.location.port === '5173' || window.location.port === '5174') ? '8000' : (window.location.port || '8000');
      return `${window.location.protocol}//${host}:${port}`;
    }

    const saved = localStorage.getItem('it_desk_server_host');
    const port = localStorage.getItem('it_desk_server_port') || '8000';
    if (saved && saved.trim() && saved.trim() !== 'localhost' && saved.trim() !== '127.0.0.1') {
      return `http://${saved.trim()}:${port}`;
    }

    // When running inside local desktop launcher (127.0.0.1 or localhost),
    // default to central IT server IP
    return 'http://127.0.0.1:8000';
  }
  return 'http://127.0.0.1:8000';
};

export const getWsBaseUrl = (): string => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || '';
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      const port = (window.location.port === '5173' || window.location.port === '5174') ? '8000' : (window.location.port || '8000');
      return `${wsProto}//${host}:${port}/ws`;
    }

    const saved = localStorage.getItem('it_desk_server_host');
    const port = localStorage.getItem('it_desk_server_port') || '8000';
    const targetHost = (saved && saved.trim() && saved.trim() !== 'localhost' && saved.trim() !== '127.0.0.1')
      ? saved.trim()
      : '127.0.0.1';
    return `${wsProto}//${targetHost}:${port}/ws`;
  }
  return 'ws://127.0.0.1:8000/ws';
};

export const getAuthHeaders = (
  token?: string,
  macAddress?: string,
  hostname?: string
): Record<string, string> => {
  const headers: Record<string, string> = {
    'X-Workstation-MAC': macAddress || '',
    'X-Workstation-Host': hostname || '',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else {
    try {
      const raw = localStorage.getItem('it_desk_dpapi_fallback') || sessionStorage.getItem('it_desk_dpapi_fallback');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.access_token) {
          headers['Authorization'] = `Bearer ${parsed.access_token}`;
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

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const url = endpoint.startsWith('http') ? endpoint : `${baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const defaultHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...getAuthHeaders(),
  };

  if (!(options.body instanceof FormData)) {
    defaultHeaders['Content-Type'] = 'application/json';
  }

  const response = await fetch(url, {
    ...options,
    headers: {
      ...defaultHeaders,
      ...(options.headers as Record<string, string>),
    },
  });

  if (!response.ok) {
    let errorData: any = null;
    try {
      errorData = await response.json();
    } catch {
      // Non-JSON response
    }
    const message = errorData?.detail || `Request failed with status ${response.status}`;
    throw new ApiError(response.status, message, errorData);
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

export const apiClient = {
  get: <T>(endpoint: string, options?: RequestInit) => request<T>(endpoint, { ...options, method: 'GET' }),
  post: <T>(endpoint: string, body?: any, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  put: <T>(endpoint: string, body?: any, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
  delete: <T>(endpoint: string, options?: RequestInit) => request<T>(endpoint, { ...options, method: 'DELETE' }),
};
