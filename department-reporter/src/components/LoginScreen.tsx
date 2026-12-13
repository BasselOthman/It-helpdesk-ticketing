import React, { useState, useRef } from 'react';
import { 
  User, 
  AlertCircle, 
  Loader2, 
  ArrowRight,
  ShieldCheck,
  Globe
} from 'lucide-react';
import { UserSession } from '../types';
import { BRAND } from '../brand/brandSystem';
import { useLanguage } from '../context/LanguageContext';

interface LoginScreenProps {
  apiBaseUrl: string;
  departments?: string[];
  currentSession: UserSession | null;
  onLoginSuccess: (session: UserSession) => void;
  onCancel?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  apiBaseUrl,
  onLoginSuccess,
}) => {
  const { language, toggleLanguage, isRTL, t } = useLanguage();

  const [username, setUsername] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim();

    if (!cleanUsername) {
      setError(language === 'ar' ? 'يرجى إدخال اسم مستخدم الموظف.' : 'Please enter your company username.');
      usernameInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: { username: string; password?: string } = {
        username: cleanUsername,
      };

      const response = await fetch(`${apiBaseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        let errMessage = language === 'ar' ? 'اسم المستخدم غير مسجل. يرجى مراجعة قسم الدعم الفني IT.' : 'Username not registered. Please contact IT Desk.';
        try {
          const errData = await response.json();
          if (errData && errData.detail) {
            errMessage = errData.detail;
          }
        } catch {}
        setError(errMessage);
        setIsSubmitting(false);
        return;
      }

      const data = await response.json();
      const userData = data.user || {};

      const session: UserSession = {
        username: userData.username || cleanUsername,
        name: userData.name || cleanUsername,
        department: userData.department || 'General',
        role: userData.role || 'Staff Member',
        isAdmin: userData.is_admin || false,
        token: data.access_token,
        loginTime: new Date().toISOString(),
      };

      try {
        localStorage.setItem('dept_reporter_user_session', JSON.stringify(session));
      } catch {}

      setIsSubmitting(false);
      onLoginSuccess(session);
    } catch (err: any) {
      setIsSubmitting(false);
      setError(language === 'ar' 
        ? `تعذر الاتصال بخادم الدعم الفني (${apiBaseUrl}). يرجى التحقق من اتصال كابل الشبكة LAN.`
        : `Cannot reach IT central server at ${apiBaseUrl}. Please ensure your LAN connection is active.`
      );
    }
  };

  const isFormValid = Boolean(username.trim());

  return (
    <div className="min-h-screen w-screen bg-[#F8FAFC] flex flex-col justify-between items-center select-none font-sans text-slate-800 antialiased p-4 sm:p-6">
      
      {/* Top Header Bar */}
      <header className="relative z-10 w-full max-w-4xl flex items-center justify-between py-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#C5A059] shadow-[0_0_8px_rgba(197,160,89,0.7)]" />
          <span className="text-xs uppercase tracking-[0.2em] font-bold text-slate-800">
            {t('brand.company')}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Language Switcher */}
          <button
            onClick={toggleLanguage}
            title={language === 'en' ? 'التحويل إلى اللغة العربية' : 'Switch to English'}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-300 text-[11px] text-slate-800 font-bold hover:bg-slate-50 transition-all cursor-pointer shadow-xs"
          >
            <Globe className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>{language === 'en' ? 'العربية' : 'English'}</span>
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-emerald-200 text-[11px] text-emerald-800 shadow-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-semibold">{t('header.connected')}</span>
          </div>
        </div>
      </header>

      {/* Centralized Enterprise Login Card */}
      <main className="relative z-10 my-auto w-full max-w-[430px] py-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_12px_40px_rgba(15,23,42,0.08)] p-7 sm:p-8 space-y-6 relative overflow-hidden text-left">
          
          {/* Subtle Top Gold Highlight Line */}
          <div className="absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-transparent via-[#C5A059] to-transparent opacity-90" />

          {/* Card Header: Official Company Logo, Divider, Title */}
          <div className="flex flex-col items-center text-center space-y-3">
            
            {/* Official Logo */}
            <div className="w-full max-w-[260px] sm:max-w-[280px] transition-transform duration-300 hover:scale-[1.01]">
              <img 
                src={BRAND.assets.logoCropped} 
                alt={BRAND.company.name} 
                className="w-full h-auto object-contain drop-shadow-xs"
                style={{ imageRendering: 'auto' }}
              />
            </div>

            {/* Architectural Gold Accent Divider */}
            <div className="flex items-center justify-center gap-2 pt-0.5 pb-0.5">
              <span className="w-1.5 h-0.5 bg-[#C5A059]/40 rounded-full" />
              <span className="w-3 h-0.5 bg-[#C5A059]/70 rounded-full" />
              <span className="w-12 h-0.5 bg-[#C5A059] rounded-full" />
              <span className="w-3 h-0.5 bg-[#C5A059]/70 rounded-full" />
              <span className="w-1.5 h-0.5 bg-[#C5A059]/40 rounded-full" />
            </div>

            {/* Product Identity */}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {t('login.title')}
              </h1>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#936E3A] mt-1">
                {t('brand.product')}
              </p>
            </div>
          </div>

          {/* Form Fields */}
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4 pt-1">
            
            {/* Error Notification */}
            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed font-medium">{error}</span>
              </div>
            )}

            {/* FIELD 1: Username */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#936E3A]" />
                  <span>{t('login.username')}</span>
                  <span className="text-rose-500">*</span>
                </span>
              </label>

              <div className="relative">
                <input
                  ref={usernameInputRef}
                  name="dept_auth_username"
                  type="text"
                  value={username}
                  onChange={e => {
                    setUsername(e.target.value);
                    if (error) setError(null);
                  }}
                  autoComplete="off"
                  autoFocus
                  disabled={isSubmitting}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-[#F8FAFC] text-xs text-slate-900 font-medium placeholder:text-slate-400 focus:bg-white focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 focus:outline-none transition-all disabled:opacity-50"
                />
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={!isFormValid || isSubmitting}
                className={`w-full h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isFormValid && !isSubmitting
                    ? 'bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 shadow-[0_4px_16px_rgba(197,160,89,0.35)]'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    <span>{t('login.logging_in')}</span>
                  </>
                ) : (
                  <>
                    <span>{t('login.submit')}</span>
                    <ArrowRight className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Security Notice */}
          <div className="pt-2 border-t border-slate-100 text-center">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {t('login.footer')}
            </p>
          </div>
        </div>
      </main>

      {/* Bottom Footer Bar */}
      <footer className="relative z-10 w-full max-w-4xl flex items-center justify-between py-2 text-[11px] text-slate-500 shrink-0">
        <div>
          <span>{t('brand.company')}</span>
          <span className="mx-1.5">•</span>
          <span>{t('brand.product')}</span>
        </div>
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059]" />
          <span>v1.2.0 • LAN Central Security</span>
        </div>
      </footer>
    </div>
  );
};

export default LoginScreen;
