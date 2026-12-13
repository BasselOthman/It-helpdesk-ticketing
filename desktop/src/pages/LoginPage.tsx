import React, { useState, useRef } from 'react';
import { 
  User, 
  Lock, 
  Eye, 
  EyeOff, 
  Loader2, 
  AlertCircle, 
  Laptop, 
  ArrowRight,
  ShieldCheck,
  Globe
} from 'lucide-react';
import { AuthSession } from '../types';
import { BRAND } from '../brand/brandSystem';
import { useLanguage } from '../context/LanguageContext';

interface LoginPageProps {
  apiBaseUrl: string;
  workstationMac?: string;
  workstationHostname?: string;
  onLoginSuccess: (session: AuthSession) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  apiBaseUrl,
  workstationMac,
  workstationHostname,
  onLoginSuccess,
}) => {
  const { language, toggleLanguage, isRTL, t } = useLanguage();

  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanUsername = username.trim();
    const cleanPassword = password.trim();

    if (!cleanUsername) {
      setErrorMessage(language === 'ar' ? 'يرجى إدخال اسم المستخدم.' : 'Please enter your company username.');
      usernameInputRef.current?.focus();
      return;
    }

    if (!cleanPassword) {
      setErrorMessage(language === 'ar' ? 'يرجى إدخال كلمة المرور.' : 'Please enter your password.');
      passwordInputRef.current?.focus();
      return;
    }

    setIsAuthenticating(true);

    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUsername,
          password: cleanPassword,
        }),
      });

      if (!res.ok) {
        let msg = language === 'ar' ? 'اسم المستخدم أو كلمة المرور غير صحيحة.' : 'Invalid username or password.';
        try {
          const errData = await res.json();
          if (errData && errData.detail) msg = errData.detail;
        } catch {}
        setErrorMessage(msg);
        setIsAuthenticating(false);
        return;
      }

      const data = await res.json();
      setIsAuthenticating(false);
      onLoginSuccess(data);
    } catch {
      setIsAuthenticating(false);
      setErrorMessage(language === 'ar' 
        ? `تعذر الاتصال بخادم الدعم الفني (${apiBaseUrl}). يرجى التحقق من اتصال الشبكة.`
        : `Cannot connect to IT central server at ${apiBaseUrl}. Please verify your connection.`
      );
    }
  };

  const isFormValid = Boolean(username.trim() && password.trim());

  return (
    <div className="min-h-screen w-screen bg-[#F8FAFC] flex flex-col justify-between items-center select-none font-sans text-slate-800 antialiased p-4 sm:p-6">
      
      {/* Top Corporate Header */}
      <header className="w-full max-w-4xl mx-auto flex items-center justify-between py-2 shrink-0">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#C5A059]" />
          <span className="text-xs uppercase tracking-wider font-bold text-slate-800">
            {t('brand.company', BRAND.company.name)}
          </span>
        </div>

        {/* Language switch & Workstation Hardware Identity */}
        <div className="flex items-center gap-3">
          <button
            onClick={toggleLanguage}
            title={language === 'en' ? 'التحويل إلى اللغة العربية' : 'Switch to English'}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-300 text-[11px] text-slate-800 font-bold hover:bg-slate-50 transition-all cursor-pointer shadow-xs"
          >
            <Globe className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>{language === 'en' ? 'العربية' : 'English'}</span>
          </button>

          {workstationMac && (
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded bg-white border border-slate-200 text-[11px] text-slate-700 font-mono ltr-text">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>MAC: {workstationMac}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-slate-200 text-[11px] text-slate-800">
            <Laptop className="w-3.5 h-3.5 text-[#8C6228]" />
            <span className="font-semibold ltr-text">{workstationHostname || 'Workstation'}</span>
          </div>
        </div>
      </header>

      {/* Centered Enterprise Login Card */}
      <main className="my-auto w-full max-w-[400px] mx-auto py-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-md p-7 sm:p-8 space-y-5 text-left">
          
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-full max-w-[240px]">
              <img 
                src={BRAND.assets.logoCropped} 
                alt={BRAND.company.name} 
                className="w-full h-auto object-contain"
              />
            </div>

            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                {t('login.app_title')}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {language === 'ar' ? 'لوحة تسجيل دخول الفنيين المصرح لهم' : 'Staff Authentication Console'}
              </p>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4 pt-1">
            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed font-medium">{errorMessage}</span>
              </div>
            )}

            {/* Username */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#936E3A]" />
                  <span>{t('login.username')}</span>
                  <span className="text-rose-500">*</span>
                </span>
              </label>

              <input
                ref={usernameInputRef}
                name="it_desk_auth_username"
                type="text"
                value={username}
                onChange={e => {
                  setUsername(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                autoComplete="off"
                autoFocus
                disabled={isAuthenticating}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-[#F8FAFC] text-xs text-slate-900 font-medium placeholder:text-slate-400 focus:bg-white focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 focus:outline-none transition-all disabled:opacity-50"
              />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#936E3A]" />
                  <span>{t('login.password')}</span>
                  <span className="text-rose-500">*</span>
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(prev => !prev)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-[#936E3A] flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>{language === 'ar' ? 'إخفاء' : 'Hide'}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>{language === 'ar' ? 'إظهار' : 'Show'}</span>
                    </>
                  )}
                </button>
              </label>

              <input
                ref={passwordInputRef}
                name="it_desk_auth_password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                autoComplete="new-password"
                disabled={isAuthenticating}
                className={`w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-[#F8FAFC] text-xs text-slate-900 font-medium placeholder:text-slate-400 focus:bg-white focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 focus:outline-none transition-all disabled:opacity-50 ${
                  isRTL ? 'pl-10' : 'pr-10'
                }`}
              />
            </div>

            {/* Submit */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={!isFormValid || isAuthenticating}
                className={`w-full h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isFormValid && !isAuthenticating
                    ? 'bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 shadow-[0_4px_16px_rgba(197,160,89,0.35)]'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                }`}
              >
                {isAuthenticating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    <span>{language === 'ar' ? 'جاري التحقق...' : 'Signing in...'}</span>
                  </>
                ) : (
                  <>
                    <span>{t('login.submit_btn')}</span>
                    <ArrowRight className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Footer note */}
          <div className="pt-2 border-t border-slate-100 text-center">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {t('login.footer')}
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full max-w-4xl flex items-center justify-between py-2 text-[11px] text-slate-500 shrink-0">
        <div>
          <span>{t('brand.company', BRAND.company.name)}</span>
          <span className="mx-1.5">•</span>
          <span>{t('login.app_title')}</span>
        </div>
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059]" />
          <span>v2.5.0 • Hardware & Account Security</span>
        </div>
      </footer>
    </div>
  );
};

export default LoginPage;
