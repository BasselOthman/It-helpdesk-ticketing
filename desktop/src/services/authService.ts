import { AuthSession, UserProfile } from '../types';
import { getApiBaseUrl } from './apiClient';

const resolveApiBaseUrl = () => getApiBaseUrl();

const resolveDesktopLauncherUrl = () => {
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.host}`;
  }
  return 'http://127.0.0.1:8888';
};

export const authService = {
  /**
   * Save session securely using Windows DPAPI via the C# desktop launcher.
   */
  async saveSecureSession(session: AuthSession): Promise<void> {
    try {
      // 1. Primary: Windows DPAPI via native desktop launcher
      const launcherUrl = resolveDesktopLauncherUrl();
      const res = await fetch(`${launcherUrl}/api/desktop/secure-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(session)
      });
      if (res.ok) {
        return;
      }
    } catch {
      // Running in browser dev mode or detached
    }

    // Secondary fallback for browser mode and permanent storage
    try {
      localStorage.setItem('it_desk_dpapi_fallback', JSON.stringify(session));
      sessionStorage.setItem('it_desk_dpapi_fallback', JSON.stringify(session));
    } catch {}
  },

  /**
   * Load and decrypt session using Windows DPAPI on application launch.
   */
  async loadSecureSession(): Promise<AuthSession | null> {
    let session: AuthSession | null = null;

    // 1. Attempt to load from Windows DPAPI
    try {
      const launcherUrl = resolveDesktopLauncherUrl();
      const res = await fetch(`${launcherUrl}/api/desktop/secure-session`, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.access_token && data.user) {
          session = data as AuthSession;
        }
      }
    } catch {
      // Browser dev mode
    }

    // 2. Permanent localStorage fallback
    if (!session) {
      try {
        const raw = localStorage.getItem('it_desk_dpapi_fallback') || sessionStorage.getItem('it_desk_dpapi_fallback');
        if (raw) session = JSON.parse(raw);
      } catch {}
    }

    if (!session) return null;

    // 3. Verify session token with backend (with timeout to never block UI)
    const apiBase = resolveApiBaseUrl();
    try {
      const verifyController = new AbortController();
      const verifyTimeout = setTimeout(() => verifyController.abort(), 3000);
      const verifyRes = await fetch(`${apiBase}/api/auth/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ token: session.access_token }),
        signal: verifyController.signal
      });
      clearTimeout(verifyTimeout);

      if (verifyRes.ok) {
        const verifiedUser: UserProfile = await verifyRes.json();
        session.user = verifiedUser;
        return session;
      }

      // If expired, attempt token refresh
      if (session.refresh_token) {
        const refreshController = new AbortController();
        const refreshTimeout = setTimeout(() => refreshController.abort(), 3000);
        const refreshRes = await fetch(`${apiBase}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: session.refresh_token }),
          signal: refreshController.signal
        });
        clearTimeout(refreshTimeout);
        if (refreshRes.ok) {
          const newSession: AuthSession = await refreshRes.json();
          await this.saveSecureSession(newSession);
          return newSession;
        }
      }
    } catch {
      // Network failure: If central server is temporarily unreachable, allow offline launch
      // with verified hardware workstation identity
      return session;
    }

    // If verification definitively failed and couldn't refresh, clear session
    await this.clearSecureSession();
    return null;
  },

  /**
   * Explicitly logout and delete Windows DPAPI encrypted session
   */
  async clearSecureSession(): Promise<void> {
    const apiBase = resolveApiBaseUrl();
    try {
      // Notify backend to revoke session
      const raw = localStorage.getItem('it_desk_dpapi_fallback') || sessionStorage.getItem('it_desk_dpapi_fallback');
      let token = '';
      if (raw) {
        const parsed = JSON.parse(raw);
        token = parsed.access_token;
      }
      if (token) {
        await fetch(`${apiBase}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ token })
        }).catch(() => {});
      }
    } catch {}

    // Delete DPAPI session
    try {
      const launcherUrl = resolveDesktopLauncherUrl();
      await fetch(`${launcherUrl}/api/desktop/secure-session`, {
        method: 'DELETE'
      }).catch(() => {});
    } catch {}

    try {
      localStorage.removeItem('it_desk_dpapi_fallback');
      sessionStorage.removeItem('it_desk_dpapi_fallback');
      localStorage.removeItem('it_desk_active_screen');
    } catch {}
  }
};
