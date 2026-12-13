import React, { useEffect, useState } from 'react';
import { 
  Loader2,
  Home,
  CheckSquare,
  MessageSquare,
  PlusCircle,
  Menu
} from 'lucide-react';
import { AppProvider, useApp, getApiBaseUrl } from './context/AppContext';
import { useLanguage } from './context/LanguageContext';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { HomePage } from './pages/HomePage';
import { AllTasksPage } from './pages/AllTasksPage';
import { MyTasksPage } from './pages/MyTasksPage';
import { MessagesPage } from './pages/MessagesPage';
import { NewProblemPage } from './pages/NewProblemPage';
import { TaskDetailsPage } from './pages/TaskDetailsPage';
import { TeamPage } from './pages/TeamPage';
import { SettingsPage } from './pages/SettingsPage';
import { LoginPage } from './pages/LoginPage';
import { PersistentAlertToast } from './components/common/PersistentAlertToast';

const AppContent: React.FC = () => {
  const { 
    currentScreen, 
    setCurrentScreen, 
    connectionState, 
    workstation, 
    session,
    login,
    isAuthLoading,
    tasks,
    chatUnreadCount,
    actionError,
    clearActionError
  } = useApp();

  const { language, t } = useLanguage();

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl + N or Cmd + N -> New Problem
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setCurrentScreen('new-problem');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setCurrentScreen]);

  // 1. Initial auth loading
  if (isAuthLoading) {
    return (
      <div className="min-h-screen w-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 select-none font-sans">
        <Loader2 className="w-8 h-8 text-[#C5A059] animate-spin" />
      </div>
    );
  }

  // 2. Access Control: Require valid authenticated session for everyone
  if (!session) {
    return (
      <LoginPage
        apiBaseUrl={getApiBaseUrl()}
        workstationMac={workstation.macAddress}
        workstationHostname={workstation.hostname}
        onLoginSuccess={login}
      />
    );
  }

  const getPageHeaderInfo = () => {
    switch (currentScreen) {
      case 'home':
        return {
          title: t('app.title'),
          subtitle: t('home.subtitle'),
        };
      case 'all-tasks':
        return {
          title: t('tasks.all_title'),
          subtitle: t('tasks.all_subtitle'),
        };
      case 'my-tasks':
        return {
          title: t('tasks.my_title'),
          subtitle: t('tasks.my_subtitle'),
        };
      case 'messages':
        return {
          title: t('chat.title'),
          subtitle: language === 'ar' ? 'محادثات الدعم الفني الفورية المباشرة مع موظفي الأقسام.' : 'Real-time conversation threads between IT Support and company employees.',
        };
      case 'new-problem':
        return {
          title: t('new_task.title'),
          subtitle: t('new_task.subtitle'),
        };
      case 'task-details':
        return {
          title: t('ticket.code') + ' — ' + t('action.view_details'),
          subtitle: language === 'ar' ? 'تتبع وقت المعالجة، الفني المسؤول، وسجل النشاطات.' : 'Work session time tracking, assignment, and activity timeline.',
        };
      case 'team':
        return {
          title: t('team.title'),
          subtitle: t('team.subtitle'),
        };
      case 'settings':
        return {
          title: t('settings.title'),
          subtitle: t('settings.subtitle'),
        };
      default:
        return {
          title: t('app.title'),
          subtitle: t('app.subtitle'),
        };
    }
  };

  const { title, subtitle } = getPageHeaderInfo();
  const activeTasksCount = tasks.filter(t => t.status !== 'Completed').length;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background">
      {/* 1. Sidebar (anchored to left in LTR, right in RTL, responsive drawer on mobile) */}
      <Sidebar 
        mobileOpen={isMobileMenuOpen} 
        onMobileClose={() => setIsMobileMenuOpen(false)} 
      />

      {/* 2. Main Area: Header + Dynamic Page Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        <Header 
          title={title} 
          subtitle={subtitle} 
          onToggleMobileMenu={() => setIsMobileMenuOpen(prev => !prev)} 
        />

        {/* Offline LAN Disconnected Banner */}
        {connectionState === 'disconnected' && (
          <div className="bg-amber-500/10 border-b border-amber-300/70 px-4 md:px-8 py-2 flex items-center justify-between text-xs text-amber-950 animate-in fade-in">
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
              <strong className="font-bold">{t('status.lan_disconnected')}</strong>
              <span className="text-amber-800 hidden sm:inline">
                • {language === 'ar' ? 'يعمل النظام حالياً بالوضع غير المتصل مع عرض البيانات المخزنة. ستتم المزامنة تلقائياً عند عودة الاتصال.' : 'Running in offline mode showing cached data. Changes will sync automatically when reconnected.'}
              </span>
            </div>
            <span className="text-[11px] font-mono text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md font-semibold ltr-text">
              {t('status.reconnecting')}
            </span>
          </div>
        )}

        <main className={`flex-1 ${currentScreen === 'messages' ? 'overflow-hidden pb-14 md:pb-0 flex flex-col' : 'overflow-y-auto pb-16 md:pb-0'} bg-[#F8FAFC]`}>
          <div className={currentScreen === 'messages' ? 'flex-1 flex flex-col h-full overflow-hidden' : ''}>
            {currentScreen === 'home' && <HomePage />}
            {currentScreen === 'all-tasks' && <AllTasksPage />}
            {currentScreen === 'my-tasks' && <MyTasksPage />}
            {currentScreen === 'messages' && <MessagesPage />}
            {currentScreen === 'new-problem' && <NewProblemPage />}
            {currentScreen === 'task-details' && <TaskDetailsPage />}
            {currentScreen === 'team' && <TeamPage />}
            {currentScreen === 'settings' && <SettingsPage />}
          </div>
        </main>

        {/* 3. Mobile Bottom Navigation Bar (Thumb-optimized for mobile technicians) */}
        <nav 
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          className="md:hidden fixed bottom-0 left-0 right-0 h-14 bg-white border-t border-slate-200 z-30 flex items-center justify-around px-2 py-1 shadow-lg select-none"
        >
          <button
            onClick={() => { setCurrentScreen('home'); setIsMobileMenuOpen(false); }}
            className={`flex flex-col items-center justify-center flex-1 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
              currentScreen === 'home' ? 'text-[#8C6228] font-bold' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Home className="w-4 h-4 mb-0.5" />
            <span>{t('nav.home')}</span>
          </button>

          <button
            onClick={() => { setCurrentScreen('all-tasks'); setIsMobileMenuOpen(false); }}
            className={`flex flex-col items-center justify-center flex-1 py-1 text-[10px] font-semibold transition-colors cursor-pointer relative ${
              currentScreen === 'all-tasks' ? 'text-[#8C6228] font-bold' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <CheckSquare className="w-4 h-4 mb-0.5" />
              {activeTasksCount > 0 && (
                <span className="absolute -top-1.5 -right-2 px-1 rounded-full text-[9px] font-bold bg-[#C5A059] text-slate-950 font-mono">
                  {activeTasksCount}
                </span>
              )}
            </div>
            <span>{t('nav.all_tasks')}</span>
          </button>

          <button
            onClick={() => { setCurrentScreen('new-problem'); setIsMobileMenuOpen(false); }}
            className="flex flex-col items-center justify-center flex-1 py-1 text-[10px] font-bold text-[#8C6228] cursor-pointer"
          >
            <div className="w-9 h-9 rounded-full bg-[#C5A059] flex items-center justify-center text-slate-950 shadow-md -mt-3.5 mb-0.5 active:scale-95 transition-transform">
              <PlusCircle className="w-5 h-5" />
            </div>
            <span>{language === 'ar' ? 'بلاغ جديد' : 'New'}</span>
          </button>

          <button
            onClick={() => { setCurrentScreen('messages'); setIsMobileMenuOpen(false); }}
            className={`flex flex-col items-center justify-center flex-1 py-1 text-[10px] font-semibold transition-colors cursor-pointer relative ${
              currentScreen === 'messages' ? 'text-[#8C6228] font-bold' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative">
              <MessageSquare className="w-4 h-4 mb-0.5" />
              {chatUnreadCount > 0 && (
                <span className="absolute -top-1.5 -right-2 px-1 rounded-full text-[9px] font-bold bg-red-600 text-white animate-pulse">
                  {chatUnreadCount}
                </span>
              )}
            </div>
            <span>{t('nav.messaging')}</span>
          </button>

          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center flex-1 py-1 text-[10px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <Menu className="w-4 h-4 mb-0.5" />
            <span>{language === 'ar' ? 'القائمة' : 'Menu'}</span>
          </button>
        </nav>

        {/* High-Visibility Persistent Alert Toast */}
        <PersistentAlertToast />

        {/* Action Error Toast */}
        {actionError && (
          <div className="fixed bottom-16 md:bottom-5 right-4 z-50 max-w-sm bg-rose-600 text-white px-4 py-3 rounded-xl shadow-lg border border-rose-500 flex items-center justify-between gap-3 text-xs font-semibold animate-in fade-in">
            <span>{actionError.message}</span>
            <button
              onClick={clearActionError}
              aria-label="Dismiss error"
              className="text-white/80 hover:text-white font-bold cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
};

export default App;
