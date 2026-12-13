import React from 'react';
import { MessageSquare, PlusCircle, LogOut, Globe } from 'lucide-react';
import { BRAND } from '../brand/brandSystem';
import { UserSession } from '../types';
import { useLanguage } from '../context/LanguageContext';

interface HeaderProps {
  isConnected: boolean;
  activeTab?: 'report' | 'my-tickets';
  onTabChange?: (tab: 'report' | 'my-tickets') => void;
  unreadCount?: number;
  userSession?: UserSession | null;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isConnected,
  activeTab = 'report',
  onTabChange,
  unreadCount = 0,
  userSession,
  onLogout,
}) => {
  const { language, toggleLanguage, isRTL, t, tDept } = useLanguage();

  return (
    <header className="bg-white border-b border-slate-200 select-none shadow-xs sticky top-0 z-30">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-13 flex items-center justify-between">
        {/* Left: Official Enterprise IT Identity */}
        <div className="flex items-center gap-3">
          <div className="h-8 flex items-center">
            <img 
              src={BRAND.assets.logoCropped} 
              alt={BRAND.company.name} 
              className="h-7 w-auto object-contain" 
            />
          </div>
          <div className="h-4 w-px bg-slate-300 hidden sm:block" />
          <div className="hidden sm:flex items-center gap-1.5 text-xs">
            <span className="font-bold text-slate-900 tracking-tight">
              {t('brand.company')}
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-600 font-medium">
              {t('brand.product')}
            </span>
          </div>
        </div>

        {/* Center: Navigation Tabs (Report Problem & My Tickets) */}
        {userSession && onTabChange && (
          <div className="flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-300 shadow-2xs">
            <button
              onClick={() => onTabChange('report')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'report'
                  ? 'bg-white text-slate-950 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <PlusCircle className="w-4 h-4 text-[#C5A059]" />
              <span>{t('header.report_tab')}</span>
            </button>

            <button
              onClick={() => onTabChange('my-tickets')}
              className={`flex items-center gap-2 px-4 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer relative ${
                activeTab === 'my-tickets'
                  ? 'bg-[#0B111F] text-[#C5A059] shadow-sm border border-[#DFC58E]/70'
                  : 'bg-amber-50/70 text-slate-800 hover:bg-white border border-[#DFC58E]/50'
              }`}
            >
              <MessageSquare className="w-4 h-4 text-[#C5A059]" />
              <span>{t('header.my_tickets_tab')}</span>
              {unreadCount > 0 ? (
                <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-red-600 text-white shadow-xs animate-pulse ltr-text">
                  {unreadCount}
                </span>
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-[#C5A059]" />
              )}
            </button>
          </div>
        )}

        {/* Right: Language Switcher, User Info, Logout & Server Status */}
        <div className="flex items-center gap-3">
          {/* Language Toggle Button */}
          <button
            onClick={toggleLanguage}
            title={language === 'en' ? 'التحويل إلى اللغة العربية' : 'Switch to English'}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-[#FAF8F5] hover:bg-slate-100 text-slate-800 text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            <Globe className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>{language === 'en' ? 'العربية' : 'English'}</span>
          </button>

          {userSession && (
            <div className={`flex items-center gap-3 ${isRTL ? 'pr-2 border-r' : 'pl-2 border-l'} border-slate-200`}>
              <div className="text-right hidden sm:block">
                <span className="text-xs font-bold text-slate-900 block leading-tight">
                  {userSession.name}
                </span>
                <span className="text-[10px] text-slate-500 font-medium block">
                  {tDept(userSession.department)}
                  {(userSession.role || userSession.title) ? ` • ${userSession.role || userSession.title}` : ''}
                </span>
              </div>
              {onLogout && (
                <button
                  onClick={onLogout}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-rose-50 border border-slate-300 hover:border-rose-200 text-slate-700 hover:text-rose-700 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                  title={t('header.logout')}
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500" />
                  <span className="hidden md:inline">{t('header.logout')}</span>
                </button>
              )}
            </div>
          )}

          {isConnected ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span className="hidden sm:inline">{t('header.connected')}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              <span className="hidden sm:inline">{t('header.disconnected')}</span>
            </span>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
