import React, { useState, useEffect, useCallback } from 'react';
import { MessageSquare } from 'lucide-react';
import { Header } from './components/Header';
import { ReportProblemScreen } from './components/ReportProblemScreen';
import { SuccessScreen } from './components/SuccessScreen';
import { StatusBar } from './components/StatusBar';
import { LoginScreen } from './components/LoginScreen';
import { MyTicketsScreen } from './components/MyTicketsScreen';
import { DepartmentConfig, DepartmentReportSuccess, UserSession, MyTicketItem } from './types';
import { resolveApiBaseUrl, resolveWsBaseUrl } from './services/apiClient';

const DEFAULT_CONFIG: DepartmentConfig = {
  departments: [
    'Administration',
    'Business Development',
    'CEO',
    'Engineering Management',
    'Finance Management',
    'Fleet & Transportation',
    'Health & Safety',
    'HR Management',
    'Internal Audit',
    'IT Management',
    'Lab',
    'Marketing',
    'Production Management',
    'Projects',
    'Quality Management',
    'R&D',
    'Sales Management',
    'Supply Chain Management',
    'Top Management',
    'Warehouse',
  ],
  device_types: [
    'Desktop PC',
    'Laptop',
    'Printer',
    'Monitor',
    'Network / Wi-Fi',
    'Software / App',
    'Barcode Scanner',
    'VoIP Desk Phone',
    'Email / Outlook',
    'Other'
  ],
  priorities: ['Normal', 'High', 'Urgent']
};



type AppScreen = 'login' | 'report' | 'my-tickets' | 'success';

export const App: React.FC = () => {
  // Persistent User Session (remembers account across restarts, requires valid token)
  const [userSession, setUserSession] = useState<UserSession | null>(() => {
    try {
      const saved = localStorage.getItem('dept_reporter_user_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.token) return parsed;
      }
    } catch {}
    return null;
  });

  const [currentScreen, setCurrentScreen] = useState<AppScreen>(() => (userSession ? 'report' : 'login'));
  const [selectedTicketToOpen, setSelectedTicketToOpen] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(resolveApiBaseUrl);
  const [config, setConfig] = useState<DepartmentConfig>(DEFAULT_CONFIG);
  const [lastSuccessReport, setLastSuccessReport] = useState<DepartmentReportSuccess | null>(null);
  const [totalUnreadMessages, setTotalUnreadMessages] = useState<number>(0);

  // Load server config dynamically from server_config.json if available
  useEffect(() => {
    fetch('./server_config.json')
      .then(res => res.json())
      .then(cfg => {
        if (cfg && cfg.server_host) {
          const port = cfg.server_port || 8000;
          const host = cfg.server_host.trim();
          const curHost = typeof window !== 'undefined' ? window.location.hostname : '';
          if (!curHost || curHost === 'localhost' || curHost === '127.0.0.1') {
            const targetUrl = `http://${host}:${port}`;
            localStorage.setItem('it_desk_server_host', host);
            localStorage.setItem('it_desk_server_port', String(port));
            setApiBaseUrl(targetUrl);
          }
        }
      })
      .catch(() => {});
  }, []);

  // ----------------------------------------------------
  // Automatic Zero-Click Live Application Auto-Updater
  // ----------------------------------------------------
  useEffect(() => {
    let initialVersion: string | null = null;
    let isChecking = false;

    // 1. Periodic version stamp check (every 45 seconds)
    const checkAppVersion = async () => {
      if (isChecking) return;
      isChecking = true;
      try {
        // Local static server version
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.version) {
            const vStr = String(data.version);
            if (!initialVersion) {
              initialVersion = vStr;
            } else if (initialVersion !== vStr) {
              console.log(`[Auto-Update] New Department Reporter local build detected (${initialVersion} -> ${vStr}). Data continues to sync silently; update will apply on next app restart.`);
            }
          }
        }

        // Direct central server version check: request launcher to sync in background WITHOUT reloading UI
        try {
          const remoteRes = await fetch(`${apiBaseUrl}/System_Resources/department-reporter/dist/version.json?t=${Date.now()}`, { cache: 'no-store' });
          if (remoteRes.ok) {
            const remoteData = await remoteRes.json();
            if (remoteData && remoteData.version && initialVersion) {
              const rStr = String(remoteData.version);
              if (rStr !== initialVersion) {
                console.log(`[Auto-Update] Remote server build is newer (${initialVersion} -> ${rStr}). Triggering launcher sync...`);
                await fetch('/api/sync-now').catch(() => {});
              }
            }
          }
        } catch {}
      } catch {}
      isChecking = false;
    };

    checkAppVersion();
    const verInterval = setInterval(checkAppVersion, 45000);

    // 2. Instant WebSocket events from server
    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;
    const connectWs = () => {
      try {
        ws = new WebSocket(resolveWsBaseUrl(apiBaseUrl));
        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload.event === 'auth.force_logout' || payload.event === 'session.revoked_all') {
              console.log('[Auth] Force logout broadcast received. Clearing user session...');
              const reasonMsg = payload?.data?.message || 'تم إنهاء الجلسة لتسجيل الدخول من جهاز آخر / Your session was ended because this account logged in from another device.';
              try {
                localStorage.removeItem('dept_reporter_user_session');
              } catch {}
              setUserSession(null);
              try {
                alert(reasonMsg);
              } catch {}
              return;
            }

            if (payload.event === 'app.update' || payload.event === 'system.reload') {
              console.log('[Auto-Update] System reload broadcast received. Refreshing silently without screen reload...');
            }
          } catch {}
        };
        ws.onclose = () => {
          reconnectTimeout = setTimeout(connectWs, 5000);
        };
      } catch {
        reconnectTimeout = setTimeout(connectWs, 5000);
      }
    };

    connectWs();

    return () => {
      clearInterval(verInterval);
      if (ws) ws.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, [apiBaseUrl]);

  // Send exit beacon to C# desktop launcher on window close
  useEffect(() => {
    const handleBeforeUnload = () => {
      try {
        if (navigator.sendBeacon) {
          navigator.sendBeacon('/api/exit');
        } else {
          fetch('/api/exit', { method: 'POST', keepalive: true }).catch(() => {});
        }
      } catch {}
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Poll unread messages
  const checkUnreadMessages = useCallback(async () => {
    if (!userSession || !userSession.token) return;

    try {
      const res = await fetch(`${apiBaseUrl}/api/department-reporter/my-tickets`, {
        headers: {
          'Authorization': `Bearer ${userSession.token}`
        }
      });
      if (res.ok) {
        const data: MyTicketItem[] = await res.json();
        const unreadSum = data.reduce((sum, item) => sum + (item.unread_messages || 0), 0);
        setTotalUnreadMessages(unreadSum);
      }
    } catch {}
  }, [apiBaseUrl, userSession]);

  // Synchronize active user session profile (role, title, department) with server on startup
  useEffect(() => {
    if (!userSession || !userSession.token) return;

    fetch(`${apiBaseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${userSession.token}`
      },
      body: JSON.stringify({ token: userSession.token })
    })
      .then(res => {
        if (res.status === 401) {
          // Stale, revoked, or unverified session token - clear to let user log in clean
          console.warn('[Auth] Session token unverified or revoked. Resetting to login screen.');
          try {
            localStorage.removeItem('dept_reporter_user_session');
          } catch {}
          setUserSession(null);
          setCurrentScreen('login');
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then(profile => {
        if (profile) {
          setUserSession(prev => {
            if (!prev) return null;
            const newRole = profile.role || prev.role || '';
            const newDept = profile.department || prev.department;
            const newName = profile.name || prev.name;
            if (prev.role === newRole && prev.department === newDept && prev.name === newName) {
              return prev;
            }
            const updated: UserSession = {
              ...prev,
              name: newName,
              department: newDept,
              role: newRole,
              isAdmin: profile.is_admin ?? prev.isAdmin
            };
            try {
              localStorage.setItem('dept_reporter_user_session', JSON.stringify(updated));
            } catch {}
            return updated;
          });
        }
      })
      .catch(() => {});
  }, [apiBaseUrl, userSession?.token]);

  useEffect(() => {
    if (userSession?.token) {
      checkUnreadMessages();
      const interval = setInterval(checkUnreadMessages, 10000);
      return () => clearInterval(interval);
    }
  }, [userSession?.token, checkUnreadMessages]);

  // Health check & fetch configuration
  const checkConnection = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${apiBaseUrl}/api/department-reports/config`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.departments && data.device_types) {
          setConfig(prev => {
            if (JSON.stringify(prev) === JSON.stringify(data)) return prev;
            return data;
          });
        }
        setIsConnected(true);
        return true;
      }
    } catch {
      setIsConnected(false);
    }
    return false;
  }, [apiBaseUrl]);

  useEffect(() => {
    checkConnection();
    const interval = setInterval(checkConnection, 10000);
    return () => clearInterval(interval);
  }, [checkConnection]);

  const handleReportSuccess = (result: any) => {
    setLastSuccessReport({
      task_number: result.task_number,
      ticket_code: result.ticket_code,
      asset_id: result.asset_id,
      task_id: result.task_id,
      date: result.date,
      emp_name: result.emp_name,
      department: result.department,
      device_type: result.device_type,
      problem_title: result.problem_title,
      problem_description: result.problem_description,
      priority: result.priority,
    });
    setCurrentScreen('success');
  };

  const handleLoginSuccess = (session: UserSession) => {
    setUserSession(session);
    setCurrentScreen('report');
  };

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem('dept_reporter_user_session');
    } catch {}
    setUserSession(null);
    setCurrentScreen('login');
  }, []);

  // If screen is login, render full-screen modernized login
  if (currentScreen === 'login') {
    return (
      <LoginScreen
        apiBaseUrl={apiBaseUrl}
        departments={config.departments}
        currentSession={userSession}
        onLoginSuccess={handleLoginSuccess}
        onCancel={userSession ? () => setCurrentScreen('report') : undefined}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800 antialiased select-none relative">
      <div className="relative z-10 flex-1 flex flex-col min-h-screen">
        {/* Compact Clean Header with Tab Switcher */}
        <Header 
          isConnected={isConnected} 
          activeTab={currentScreen === 'my-tickets' ? 'my-tickets' : 'report'}
          onTabChange={(tab) => setCurrentScreen(tab)}
          unreadCount={totalUnreadMessages}
          userSession={userSession}
          onLogout={handleLogout}
        />

        {/* Main Content Area */}
        <main className="flex-1 overflow-y-auto flex flex-col">
          {currentScreen === 'report' && (
            <ReportProblemScreen
              apiBaseUrl={apiBaseUrl}
              config={config}
              userSession={userSession}
              onSwitchUser={() => setCurrentScreen('login')}
              onLogout={handleLogout}
              onSubmitSuccess={handleReportSuccess}
            />
          )}

          {currentScreen === 'my-tickets' && (
            <MyTicketsScreen
              apiBaseUrl={apiBaseUrl}
              userSession={userSession}
              onOpenReportNew={() => setCurrentScreen('report')}
              onLogout={handleLogout}
              initialTicketId={selectedTicketToOpen}
            />
          )}

          {currentScreen === 'success' && lastSuccessReport && (
            <SuccessScreen
              reportData={lastSuccessReport}
              onReportAnother={() => {
                setSelectedTicketToOpen(null);
                setCurrentScreen('report');
              }}
              onGoToChat={(ticketId) => {
                setSelectedTicketToOpen(ticketId);
                setCurrentScreen('my-tickets');
              }}
            />
          )}
        </main>

        {/* Floating Quick Ticket Chat Compose Button (Gmail Style) */}
        {currentScreen !== 'my-tickets' && (
          <button
            type="button"
            onClick={() => setCurrentScreen('my-tickets')}
            className="fixed bottom-10 right-6 z-40 flex items-center gap-2.5 px-4 py-2.5 bg-[#0B111F] hover:bg-slate-800 text-white rounded-full shadow-2xl border border-[#DFC58E]/70 transition-all transform hover:scale-105 cursor-pointer font-bold text-xs group"
            title="Open Ticket Chat"
          >
            <div className="relative">
              <MessageSquare className="w-4 h-4 text-[#C5A059] group-hover:scale-110 transition-transform" />
              {totalUnreadMessages > 0 && (
                <span className="absolute -top-2.5 -right-2.5 bg-red-600 text-white text-[9px] font-extrabold rounded-full px-1.5 py-0.2 shadow-sm animate-pulse">
                  {totalUnreadMessages}
                </span>
              )}
            </div>
            <span className="text-[#FAF8F5] tracking-wide font-bold">Ticket Chat</span>
          </button>
        )}

        {/* Windows Desktop Status Bar */}
        <StatusBar 
          apiBaseUrl={apiBaseUrl}
          isConnected={isConnected}
        />
      </div>
    </div>
  );
};

export default App;
