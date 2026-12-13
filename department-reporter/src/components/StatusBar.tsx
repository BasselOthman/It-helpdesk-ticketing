import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface StatusBarProps {
  apiBaseUrl: string;
  isConnected: boolean;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  isConnected,
}) => {
  const { language, t } = useLanguage();

  return (
    <footer className="h-7 bg-white border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500 select-none shrink-0">
      <div className="max-w-[1380px] mx-auto w-full px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-700">{t('brand.company')}</span>
          <span>•</span>
          <span className="text-slate-500">{t('brand.product')}</span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>{language === 'ar' ? 'شبكة الدعم الداخلي الآمنة' : 'Internal Support Network'}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            <span className="text-slate-600 font-medium">
              {isConnected 
                ? (language === 'ar' ? 'متصل وجاهز' : 'Operational') 
                : (language === 'ar' ? 'جاري إعادة الاتصال...' : 'Reconnecting...')}
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default StatusBar;
