import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { 
  Language, 
  TRANSLATIONS, 
  ARABIC_DEPARTMENTS, 
  ARABIC_DEVICE_TYPES, 
  ARABIC_PRIORITIES, 
  ARABIC_STATUSES,
  ARABIC_COMMON_PROBLEMS
} from '../i18n/translations';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  isRTL: boolean;
  t: (key: string, fallback?: string) => string;
  tDept: (dept: string) => string;
  tDevice: (device: string) => string;
  tPriority: (priority: string) => string;
  tStatus: (status: string) => string;
  tProblem: (problem: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const STORAGE_KEY = 'dept_reporter_language';

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'ar' || saved === 'en') {
        return saved;
      }
    } catch {}
    return 'en'; // English recommended default
  });

  const isRTL = language === 'ar';

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {}

    // Apply document direction and language attribute
    document.documentElement.dir = isRTL ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language, isRTL]);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState(prev => (prev === 'en' ? 'ar' : 'en'));
  }, []);

  const t = useCallback((key: string, fallback?: string): string => {
    const entry = TRANSLATIONS[key];
    if (!entry) {
      if (fallback) return fallback;
      if (key === 'brand.company') return language === 'ar' ? 'نفرتاري جي إم كيميت' : 'Enterprise IT';
      if (key === 'brand.product') return language === 'ar' ? 'بلاغات المشاكل' : 'IT Help Desk';
      return key;
    }
    return entry[language] || fallback || entry.en || key;
  }, [language]);

  const tDept = useCallback((dept: string): string => {
    if (language === 'ar' && ARABIC_DEPARTMENTS[dept]) {
      return ARABIC_DEPARTMENTS[dept];
    }
    return dept;
  }, [language]);

  const tDevice = useCallback((device: string): string => {
    if (language === 'ar' && ARABIC_DEVICE_TYPES[device]) {
      return ARABIC_DEVICE_TYPES[device];
    }
    return device;
  }, [language]);

  const tPriority = useCallback((priority: string): string => {
    if (language === 'ar' && ARABIC_PRIORITIES[priority]) {
      return ARABIC_PRIORITIES[priority];
    }
    return priority;
  }, [language]);

  const tStatus = useCallback((status: string): string => {
    if (language === 'ar' && ARABIC_STATUSES[status]) {
      return ARABIC_STATUSES[status];
    }
    return status;
  }, [language]);

  const tProblem = useCallback((problem: string): string => {
    if (language === 'ar' && ARABIC_COMMON_PROBLEMS[problem]) {
      return ARABIC_COMMON_PROBLEMS[problem];
    }
    return problem;
  }, [language]);

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        toggleLanguage,
        isRTL,
        t,
        tDept,
        tDevice,
        tPriority,
        tStatus,
        tProblem
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
