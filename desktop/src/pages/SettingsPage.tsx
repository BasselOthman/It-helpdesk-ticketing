import React, { useState, useEffect } from 'react';
import {
  Server,
  Database,
  UserCheck,
  FileSpreadsheet,
  Mail,
  Lock,
  Bell
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { getApiBaseUrl } from '../services/apiClient';
import { SettingsTabId, UserAccountItem } from './settings/types';
import { ServerTab } from './settings/ServerTab';
import { UsersTab } from './settings/UsersTab';
import { EmailTab } from './settings/EmailTab';
import { BackupsTab } from './settings/BackupsTab';
import { ExcelTab } from './settings/ExcelTab';
import { PasswordTab } from './settings/PasswordTab';
import { NotificationsTab } from './settings/NotificationsTab';

export const SettingsPage: React.FC = () => {
  const {
    workstation,
    connectionState,
    setConnectionState,
    exportToCsv,
    exportToExcel,
    importFromExcelCsv,
    getAuthHeaders,
    backups,
    createManualBackup,
    restoreFromBackup,
    session,
    isAdmin,
  } = useApp();

  const { language, isRTL } = useLanguage();
  const isArabic = language === 'ar';

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const t = params.get('tab');
        if (t && ['server', 'users', 'email', 'backups', 'excel', 'password', 'notifications'].includes(t)) {
          if (!isAdmin && !['excel', 'server', 'password', 'notifications'].includes(t)) {
            return 'excel';
          }
          return t as SettingsTabId;
        }
      }
    } catch {}
    return isAdmin ? 'server' : 'excel';
  });

  // Server config states (derived from saved settings or getApiBaseUrl, never hardcoded)
  const getDefaultServerAddress = () => {
    try {
      const url = new URL(getApiBaseUrl());
      return { host: url.hostname, port: url.port || '8000' };
    } catch {
      return { host: typeof window !== 'undefined' ? (window.location.hostname || 'localhost') : 'localhost', port: '8000' };
    }
  };

  const [serverHost, setServerHost] = useState(() => {
    const saved = localStorage.getItem('it_desk_server_host');
    if (saved && saved.trim() && saved.trim() !== 'localhost' && saved.trim() !== '127.0.0.1') {
      return saved.trim();
    }
    return getDefaultServerAddress().host;
  });
  const [serverPort, setServerPort] = useState(() => localStorage.getItem('it_desk_server_port') || getDefaultServerAddress().port);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [isSavingConnection, setIsSavingConnection] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [saveResult, setSaveResult] = useState<string | null>(null);

  // User Accounts
  const [userAccounts, setUserAccounts] = useState<UserAccountItem[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  const resolveTargetBaseUrl = () => {
    const trimmedHost = serverHost.trim();
    const port = serverPort.trim() || '8000';
    if (trimmedHost && trimmedHost !== 'localhost' && trimmedHost !== '127.0.0.1') {
      return `http://${trimmedHost}:${port}`;
    }
    return getApiBaseUrl();
  };

  const fetchUserAccounts = async () => {
    setIsLoadingUsers(true);
    try {
      const res = await fetch(`${resolveTargetBaseUrl()}/api/admin/users`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setUserAccounts(data);
      }
    } catch {
      // Ignored
    } finally {
      setIsLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'users') {
      fetchUserAccounts();
    }
  }, [activeTab, serverHost, serverPort]);

  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setTestResult(null);

    const targetUrl = `${resolveTargetBaseUrl()}/api/health`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        setConnectionState('connected');
        setTestResult(isArabic ? 'تم الاتصال بالخادم المركزي بنجاح (قاعدة البيانات متصلة).' : 'Successfully reached Central IT Server (PostgreSQL Database Connected).');
      } else {
        setTestResult(isArabic ? `استجاب الخادم برمز خطأ: ${res.status}` : `Server responded with error status: ${res.status}`);
      }
    } catch {
      setTestResult(isArabic ? 'فشل الاتصال. تعذر الوصول إلى الخادم المركزي عبر هذا العنوان والمنفذ.' : 'Connection test failed. Central server is not reachable at this host/port.');
    } finally {
      setIsTestingConnection(false);
      setTimeout(() => setTestResult(null), 6000);
    }
  };

  const handleSaveConnection = async () => {
    if (!isAdmin) return;
    setIsSavingConnection(true);
    setSaveResult(null);

    const host = serverHost.trim() || 'localhost';
    const port = serverPort.trim() || '8000';

    try {
      localStorage.setItem('it_desk_server_host', host);
      localStorage.setItem('it_desk_server_port', port);
      setConnectionState('connected');
      setSaveResult(isArabic ? 'تم حفظ إعدادات الخادم بنجاح في تكوين المنظومة.' : 'Server connection settings saved successfully.');
    } catch {
      setSaveResult(isArabic ? 'حدث خطأ أثناء حفظ الإعدادات.' : 'Failed to save server settings.');
    } finally {
      setIsSavingConnection(false);
      setTimeout(() => setSaveResult(null), 6000);
    }
  };

  return (
    <div className={`p-6 lg:p-8 space-y-5 max-w-6xl mx-auto overflow-y-auto ${isRTL ? 'text-right' : 'text-left'}`}>
      {/* 1. Header & User Identity Strip */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80 ${isRTL ? 'flex-row-reverse' : ''}`}>
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {isArabic ? 'إعدادات المنظومة والبنية التحتية' : 'System Settings & Infrastructure'}
          </h1>
        </div>

        {/* Current Active Session Pill */}
        <div className={`flex items-center gap-2.5 bg-white px-3 py-1.5 rounded-lg border border-slate-200/90 shadow-2xs ${isRTL ? 'flex-row-reverse' : ''}`}>
          <div className="w-7 h-7 rounded bg-[#C5A059] text-slate-950 font-bold text-xs flex items-center justify-center">
            {(session?.user.name || workstation.activeEmployee).substring(0, 2).toUpperCase()}
          </div>
          <div className={isRTL ? 'text-right' : 'text-left'}>
            <div className="text-xs font-bold text-slate-900 leading-tight">
              {session?.user.name || workstation.activeEmployee}
            </div>
            <span className="text-[10px] text-slate-500">
              {isAdmin ? (isArabic ? 'مسؤول النظام (Admin)' : 'Administrator') : (isArabic ? 'فني دعم متخصص' : 'IT Specialist')}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Structured Section Tabs */}
      <div className={`flex items-center gap-1 border border-slate-200 bg-white p-1 rounded-lg shadow-2xs overflow-x-auto ${isRTL ? 'flex-row-reverse' : ''}`}>
        <button
          onClick={() => setActiveTab('excel')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'excel'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>{isAdmin ? (isArabic ? 'تصدير واستيراد إكسل' : 'Excel Export / Import') : (isArabic ? 'تصدير إكسل' : 'Excel Export')}</span>
        </button>

        <button
          onClick={() => setActiveTab('server')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'server'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          <span>{isAdmin ? (isArabic ? 'اتصال الخادم وقاعدة البيانات' : 'Server & Database Connection') : (isArabic ? 'فحص الاتصال بالخادم' : 'Test Server Connection')}</span>
        </button>

        <button
          onClick={() => setActiveTab('password')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'password'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{isArabic ? 'تغيير كلمة المرور' : 'Change Password'}</span>
        </button>

        <button
          onClick={() => setActiveTab('notifications')}
          className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'notifications'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>{isArabic ? 'الإشعارات والصوت' : 'Notifications & Sound'}</span>
        </button>

        {isAdmin && (
          <>
            <button
              onClick={() => setActiveTab('users')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'users'
                  ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{isArabic ? 'حسابات الفنيين والموظفين' : 'IT & User Accounts'}</span>
            </button>

            <button
              onClick={() => setActiveTab('email')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'email'
                  ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{isArabic ? 'بريد تقارير الإنجاز للإدارة' : 'Management Resolution Emails'}</span>
            </button>

            <button
              onClick={() => setActiveTab('backups')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'backups'
                  ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>{isArabic ? 'النسخ الاحتياطي والاستعادة' : 'Daily Backups & Restore'}</span>
            </button>
          </>
        )}
      </div>

      {/* 3. Tab Contents */}
      {activeTab === 'excel' && (
        <ExcelTab
          exportToCsv={exportToCsv}
          exportToExcel={exportToExcel}
          importFromExcelCsv={importFromExcelCsv}
          isAdmin={isAdmin}
        />
      )}

      {activeTab === 'server' && (
        <ServerTab
          serverHost={serverHost}
          setServerHost={setServerHost}
          serverPort={serverPort}
          setServerPort={setServerPort}
          connectionState={connectionState}
          isTestingConnection={isTestingConnection}
          isSavingConnection={isSavingConnection}
          testResult={testResult}
          saveResult={saveResult}
          isAdmin={isAdmin}
          onTestConnection={handleTestConnection}
          onSaveConnection={handleSaveConnection}
        />
      )}

      {activeTab === 'password' && (
        <PasswordTab getAuthHeaders={getAuthHeaders} />
      )}

      {activeTab === 'notifications' && (
        <NotificationsTab />
      )}

      {activeTab === 'users' && isAdmin && (
        <UsersTab
          serverHost={serverHost}
          serverPort={serverPort}
          isAdmin={isAdmin}
          userAccounts={userAccounts}
          isLoadingUsers={isLoadingUsers}
          onRefresh={fetchUserAccounts}
          getAuthHeaders={getAuthHeaders}
        />
      )}

      {activeTab === 'email' && isAdmin && (
        <EmailTab
          serverHost={serverHost}
          serverPort={serverPort}
          getAuthHeaders={getAuthHeaders}
        />
      )}

      {activeTab === 'backups' && isAdmin && (
        <BackupsTab
          serverHost={serverHost}
          serverPort={serverPort}
          backups={backups}
          createManualBackup={createManualBackup}
          restoreFromBackup={restoreFromBackup}
          getAuthHeaders={getAuthHeaders}
        />
      )}
    </div>
  );
};
