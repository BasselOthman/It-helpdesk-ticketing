import React from 'react';
import { 
  Home, 
  CheckSquare, 
  PlusCircle, 
  ShieldCheck,
  MessageSquare,
  X,
  LogOut,
  RefreshCw,
  UserCheck
} from 'lucide-react';
import { useApp, NavigationScreen } from '../../context/AppContext';
import { useLanguage } from '../../context/LanguageContext';
import { BRAND } from '../../brand/brandSystem';
import { Task } from '../../types';

export interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onMobileClose }) => {
  const { 
    currentScreen, 
    setCurrentScreen, 
    tasks, 
    workstation, 
    connectionState, 
    setConnectionState,
    isAdmin,
    chatUnreadCount,
    session,
    logout,
    switchAccount
  } = useApp();

  const { isRTL, t } = useLanguage();

  const displayName = session?.user?.name || session?.user?.username || workstation.activeEmployee || 'IT Staff';

  // User identifiers for personal task filtering
  const userIdentifiers = [
    session?.user?.name,
    session?.user?.username,
    workstation.activeEmployee
  ].filter(Boolean).map(n => n!.trim().toLowerCase());

  const isTaskTakenByMe = (t: Task) => {
    const handledBy = (t.handledBy || '').trim().toLowerCase();
    const assignedTo = (t.assignedTo || '').trim().toLowerCase();
    const activeEmp = (t.activeEmployeeName || '').trim().toLowerCase();
    const resolvedBy = (t.resolvedBy || '').trim().toLowerCase();
    return userIdentifiers.some(id => 
      id && (
        (handledBy && (handledBy === id || handledBy.includes(id) || id.includes(handledBy))) ||
        (assignedTo && (assignedTo === id || assignedTo.includes(id) || id.includes(assignedTo))) ||
        (activeEmp && (activeEmp === id || activeEmp.includes(id) || id.includes(activeEmp))) ||
        (resolvedBy && (resolvedBy === id || resolvedBy.includes(id) || id.includes(resolvedBy)))
      )
    );
  };

  // Computed badge counts
  const allTasksCount = tasks.filter(t => t.status !== 'Completed').length;
  const myTasksCount = tasks.filter(t => isTaskTakenByMe(t) && t.status !== 'Completed').length;

  const navItems: { id: NavigationScreen; label: string; icon: React.ElementType; badge?: number; isChat?: boolean }[] = [
    { id: 'home', label: t('nav.home'), icon: Home },
    { id: 'all-tasks', label: t('nav.all_tasks'), icon: CheckSquare, badge: allTasksCount },
    { id: 'my-tasks', label: t('nav.my_tasks'), icon: UserCheck, badge: myTasksCount },
    { id: 'messages', label: t('nav.messaging'), icon: MessageSquare, badge: chatUnreadCount, isChat: true },
    { id: 'new-problem', label: t('nav.new_problem'), icon: PlusCircle },
  ];

  const handleNavClick = (screen: NavigationScreen) => {
    setCurrentScreen(screen);
    onMobileClose?.();
  };

  const renderNavList = () => (
    <nav className="p-2.5 space-y-0.5">
      {navItems.map(item => {
        const Icon = item.icon;
        const isActive = currentScreen === item.id;
        return (
          <button
            key={item.id}
            onClick={() => handleNavClick(item.id)}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs transition-colors cursor-pointer ${
              isActive
                ? isRTL 
                  ? 'bg-[#FAF5EB] text-[#8C6228] font-bold border-r-3 border-[#C5A059]'
                  : 'bg-[#FAF5EB] text-[#8C6228] font-bold border-l-3 border-[#C5A059]'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#C5A059]' : 'text-slate-400'}`} />
              </div>
              <span>{item.label}</span>
            </div>
            {item.badge !== undefined && item.badge > 0 && (
              item.isChat ? (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-red-600 text-white shadow-xs animate-pulse">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : (
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ltr-text ${
                    isActive ? 'bg-[#C5A059] text-slate-950' : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {item.badge}
                </span>
              )
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderWorkstationCard = () => (
    <div className="p-3 border-t border-slate-200 bg-slate-50/50 space-y-2">
      <div className="flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        <span>{t('ticket.device_name')}</span>
        <span className="flex items-center gap-1 text-[9px] text-emerald-800 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
          <ShieldCheck className="w-2.5 h-2.5 text-emerald-600" />
          <span>LAN Verified</span>
        </span>
      </div>

      <div className="p-2.5 rounded-lg bg-white border border-slate-200 shadow-2xs space-y-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded bg-[#0B111F] text-[#C5A059] border border-[#C5A059]/40 flex items-center justify-center font-bold text-xs shrink-0">
            {displayName.substring(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-900 truncate">
                {displayName}
              </span>
              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-[#FAF5EB] text-[#8C6228] border border-[#DFC58E]">
                {isAdmin ? t('nav.admin_badge') : t('nav.tech_badge')}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
          <span className="text-[10px] text-slate-500 font-medium ltr-text truncate max-w-[120px]">
            {workstation.hostname || 'Workstation'}
          </span>
          <button
            onClick={() => handleNavClick('settings')}
            className="text-[10px] font-bold text-[#8C6228] hover:underline cursor-pointer"
          >
            {t('nav.settings')} →
          </button>
        </div>

        <div className="pt-1.5 border-t border-slate-100 flex items-center gap-1.5">
          <button
            onClick={switchAccount}
            title={t('header.switch_user')}
            className="flex-1 flex items-center justify-center gap-1 py-1 px-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 text-slate-500" />
            <span>{t('header.switch_user')}</span>
          </button>
          <button
            onClick={logout}
            title={t('header.logout')}
            className="flex-1 flex items-center justify-center gap-1 py-1 px-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold transition-colors cursor-pointer"
          >
            <LogOut className="w-3 h-3 text-rose-600" />
            <span>{t('header.logout')}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* 1. Desktop Fixed Sidebar */}
      <aside className={`hidden md:flex w-[245px] bg-white h-screen flex-col justify-between shrink-0 select-none shadow-xs ${
        isRTL ? 'border-l border-[#E2E8F0]' : 'border-r border-[#E2E8F0]'
      }`}>
        <div>
          <div className="p-4 border-b border-[#E2E8F0]">
            <div className="flex flex-col items-start gap-1 mb-3">
              <div className="w-full max-w-[185px]">
                <img 
                  src={BRAND.assets.logoCropped} 
                  alt={BRAND.company.name} 
                  className="w-full h-auto object-contain" 
                />
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <span className="w-1.5 h-0.5 bg-[#C5A059] rounded-full" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#936E3A]">
                  {t('app.title')}
                </span>
              </div>
            </div>

            <div 
              onClick={() => setConnectionState(connectionState === 'connected' ? 'disconnected' : 'connected')}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E8ECF2] cursor-pointer hover:bg-slate-100 transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${connectionState === 'connected' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                <span className="text-[11px] font-semibold text-slate-800">
                  {connectionState === 'connected' ? t('status.lan_connected') : t('status.offline')}
                </span>
              </div>
              <span className="text-[10px] text-slate-500 font-medium">{t('status.enterprise')}</span>
            </div>
          </div>

          {renderNavList()}
        </div>

        {renderWorkstationCard()}
      </aside>

      {/* 2. Mobile Responsive Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div 
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            onClick={onMobileClose}
          />
          <aside className={`relative z-10 w-[270px] max-w-[85vw] bg-white h-full flex flex-col justify-between shadow-2xl animate-in ${
            isRTL ? 'mr-auto slide-in-from-right' : 'slide-in-from-left'
          } duration-200`}>
            <div>
              <div className="p-4 border-b border-[#E2E8F0] flex items-center justify-between">
                <div className="flex flex-col items-start gap-1">
                  <div className="w-full max-w-[150px]">
                    <img 
                      src={BRAND.assets.logoCropped} 
                      alt={BRAND.company.name} 
                      className="w-full h-auto object-contain" 
                    />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#936E3A]">
                    {t('app.title')}
                  </span>
                </div>
                <button
                  onClick={onMobileClose}
                  aria-label="Close menu"
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {renderNavList()}
            </div>

            {renderWorkstationCard()}
          </aside>
        </div>
      )}
    </>
  );
};

export default Sidebar;
