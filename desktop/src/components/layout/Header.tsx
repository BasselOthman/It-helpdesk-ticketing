import React, { useState, useRef, useEffect } from 'react';
import { Search, Plus, Bell, Check, CheckCheck, Clock, Laptop, User, Building, Globe, Menu, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useLanguage } from '../../context/LanguageContext';

interface HeaderProps {
  title: string;
  subtitle: string;
  onToggleMobileMenu?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ title, onToggleMobileMenu }) => {
  const { 
    searchQuery, 
    setSearchQuery, 
    setCurrentScreen,
    connectionState,
    serverNotifications,
    unreadNotificationsCount,
    acknowledgeNotification,
    acknowledgeAllNotifications,
    isNotificationSoundMuted,
    toggleNotificationSoundMuted,
    openTaskByNumber,
    workstation,
    session,
    isAdmin
  } = useApp();

  const { language, toggleLanguage, isRTL, t, tDept, tDevice, tPriority } = useLanguage();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    if (isNotifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isNotifOpen]);

  const handleNotificationClick = (taskNumber: number) => {
    openTaskByNumber(taskNumber);
    setIsNotifOpen(false);
  };

  const handleAcknowledge = (e: React.MouseEvent, notifId: string) => {
    e.stopPropagation();
    acknowledgeNotification(notifId);
  };

  return (
    <header 
      style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 14px))' }}
      className="border-b border-[#E8ECF2] bg-white px-3 sm:px-4 md:px-8 pb-2.5 md:pb-3 select-none shrink-0 relative z-30 shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2 sm:gap-3 md:gap-6">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          {onToggleMobileMenu && (
            <button
              onClick={onToggleMobileMenu}
              aria-label="Toggle menu"
              className="md:hidden p-2.5 rounded-xl border border-slate-200 bg-[#F6F8FC] hover:bg-slate-100 active:bg-slate-200 text-slate-700 cursor-pointer shrink-0 transition-colors"
            >
              <Menu className="w-4 h-4 text-slate-800" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base md:text-lg font-bold text-slate-900 tracking-tight truncate">{title}</h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0">
          {/* Language Switcher Toggle */}
          <button
            onClick={toggleLanguage}
            title={language === 'en' ? 'التحويل إلى اللغة العربية' : 'Switch to English'}
            className="flex items-center gap-1.5 p-2 sm:px-2.5 md:px-3 sm:py-1.5 rounded-xl border border-slate-200 bg-[#F6F8FC] hover:bg-slate-100 text-slate-800 text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            <Globe className="w-3.5 h-3.5 text-[#C5A059]" />
            <span className="font-semibold hidden sm:inline">{language === 'en' ? 'العربية' : 'English'}</span>
          </button>

          {/* Live LAN Connection Badge (compact on small screens to prevent top button crowding) */}
          {connectionState === 'connected' ? (
            <span 
              title={t('status.lan_connected')}
              className="hidden sm:flex items-center gap-1.5 px-2 md:px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="hidden md:inline">{t('status.lan_connected')}</span>
            </span>
          ) : (
            <span 
              title={t('status.lan_disconnected')}
              className="hidden sm:flex items-center gap-1.5 px-2 md:px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300"
            >
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span className="hidden md:inline">{t('status.lan_disconnected')}</span>
            </span>
          )}

          {/* Clean Search Bar */}
          <div className="relative hidden md:block w-48 lg:w-64">
            <Search className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 ${isRTL ? 'right-3.5' : 'left-3.5'}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('header.search_placeholder')}
              className={`w-full bg-[#F6F8FC] border border-[#E8ECF2] text-xs rounded-xl py-2 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C5A059] focus:bg-white transition-all ${
                isRTL ? 'pr-9 pl-7' : 'pl-9 pr-7'
              }`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className={`absolute top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700 ${
                  isRTL ? 'left-2.5' : 'right-2.5'
                }`}
              >
                ✕
              </button>
            )}
          </div>

          {/* Notification Center Bell & Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setIsNotifOpen(prev => !prev)}
              title={t('header.notifications')}
              className={`relative p-2.5 rounded-xl border transition-all cursor-pointer ${
                isNotifOpen 
                  ? 'bg-amber-50/50 border-[#C5A059] text-[#936E3A]' 
                  : 'bg-[#F6F8FC] border-[#E8ECF2] text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className={`absolute -top-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs animate-in zoom-in-50 ${
                  isRTL ? '-left-1' : '-right-1'
                }`}>
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
              {isNotificationSoundMuted && (
                <span
                  title={t('header.sound_muted')}
                  className={`absolute -bottom-1 w-3.5 h-3.5 rounded-full bg-slate-700 text-white flex items-center justify-center border border-white ${
                    isRTL ? '-right-1' : '-left-1'
                  }`}
                >
                  <VolumeX className="w-2 h-2" />
                </span>
              )}
            </button>

            {/* Notification Dropdown Flyout */}
            {isNotifOpen && (
              <div className={`absolute mt-2 w-96 max-h-[500px] bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col z-50 animate-in fade-in zoom-in-95 duration-150 ${
                isRTL ? 'left-0' : 'right-0'
              }`}>
                {/* Header */}
                <div className="p-3.5 bg-[#0B111F] text-white flex items-center justify-between gap-2 shrink-0 border-b border-[#24334C]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-[#C5A059] shrink-0" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100 truncate">{t('header.notifications')}</h3>
                    <span className="text-[11px] font-mono text-[#C5A059] bg-[#162032] border border-[#24334C] px-2 py-0.5 rounded-md font-bold shrink-0">
                      {unreadNotificationsCount} {t('header.unread')}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={toggleNotificationSoundMuted}
                      title={isNotificationSoundMuted ? t('header.unmute_sound') : t('header.mute_sound')}
                      className={`p-1.5 rounded-md border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                        isNotificationSoundMuted
                          ? 'bg-rose-950/70 border-rose-700/70 text-rose-200 hover:bg-rose-900/80'
                          : 'bg-[#162032] border-[#24334C] text-slate-200 hover:bg-[#1E2B42]'
                      }`}
                    >
                      {isNotificationSoundMuted ? (
                        <VolumeX className="w-3.5 h-3.5 text-rose-300" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#C5A059]" />
                      )}
                    </button>

                    {unreadNotificationsCount > 0 && (
                      <button
                        onClick={() => acknowledgeAllNotifications()}
                        title={t('header.acknowledge_all')}
                        className="px-2 py-1 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>{t('header.acknowledge_all')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Subheader info: Workstation identification */}
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
                  <span>{t('ticket.device_name')}: <strong className="text-slate-800 ltr-text">{workstation.hostname}</strong></span>
                  <span className="text-slate-400">{t('status.enterprise')}</span>
                </div>

                {/* Notifications List */}
                <div className="overflow-y-auto flex-1 divide-y divide-slate-100 max-h-[380px]">
                  {serverNotifications.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      <p className="font-semibold text-slate-600">{t('header.no_notifications')}</p>
                    </div>
                  ) : (
                    serverNotifications.map(notif => (
                      <div
                        key={notif.id}
                        onClick={() => handleNotificationClick(notif.task_number)}
                        className={`p-3.5 cursor-pointer transition-all hover:bg-slate-50 group relative ${
                          !notif.is_acknowledged ? 'bg-amber-50/40' : 'bg-white'
                        }`}
                      >
                        {/* Unread indicator pip */}
                        {!notif.is_acknowledged && (
                          <div className={`absolute top-4 w-2 h-2 rounded-full bg-[#C5A059] ${isRTL ? 'right-2' : 'left-2'}`} />
                        )}

                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded ltr-text">
                              #{notif.task_number}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">
                              {tPriority((notif.priority === 'Low' || notif.priority === 'Medium') ? 'Normal' : (notif.priority || 'Normal'))}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {!notif.is_acknowledged ? (
                              <button
                                onClick={(e) => handleAcknowledge(e, notif.id)}
                                title={t('action.save')}
                                className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3 text-amber-700" />
                                <span>Ack</span>
                              </button>
                            ) : (
                              <span className="text-[10px] font-semibold text-slate-400 flex items-center gap-0.5">
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Acked</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Title */}
                        <h4 className="text-xs font-bold text-slate-900 mt-1 line-clamp-1 group-hover:text-[#936E3A] transition-colors">
                          {notif.title || notif.description}
                        </h4>

                        {/* Metadata row */}
                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500">
                          <span className="flex items-center gap-1">
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{notif.emp_name}</span>
                          </span>
                          <span className="flex items-center gap-1">
                            <Building className="w-3 h-3 text-slate-400" />
                            <span>{tDept(notif.department)}</span>
                          </span>
                        </div>

                        <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400 pt-1">
                          <span className="flex items-center gap-1">
                            <Laptop className="w-3 h-3" />
                            <span>{tDevice(notif.device_type)} {notif.device_name ? `(${notif.device_name})` : ''}</span>
                          </span>
                          <span className="flex items-center gap-1 ltr-text">
                            <Clock className="w-3 h-3" />
                            <span>{notif.created_at ? notif.created_at.substring(11, 16) : ''}</span>
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Footer */}
                <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-center">
                  <span className="text-[11px] text-slate-400">
                    {t('action.view_details')}
                  </span>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setCurrentScreen('new-problem')}
            title={t('header.new_ticket')}
            className="flex items-center gap-1.5 p-2 sm:px-3 md:px-4 py-2 rounded-xl bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 text-xs font-bold shadow-[0_2px_12px_rgba(197,160,89,0.3)] transition-all active:scale-[0.98] cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span className="hidden sm:inline">{t('header.new_ticket')}</span>
          </button>

          {/* User Info (Switch user & logout exclusively available below name in sidebar) */}
          {(session || workstation.activeEmployee) && (
            <div className={`flex items-center gap-1.5 sm:gap-2 ${isRTL ? 'pr-2 border-r' : 'pl-2 border-l'} border-slate-200`}>
              <div className="text-right hidden xl:block leading-tight">
                <span className="text-xs font-bold text-slate-900 block truncate max-w-[130px]">
                  {session?.user?.name || workstation.activeEmployee}
                </span>
                <span className="text-[10px] text-slate-500 font-medium block">
                  {session?.user?.department || (isAdmin ? t('nav.admin_badge') : t('nav.tech_badge'))}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
