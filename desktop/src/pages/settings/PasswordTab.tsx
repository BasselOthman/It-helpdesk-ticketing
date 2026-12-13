import React, { useState } from 'react';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { getApiBaseUrl } from '../../services/apiClient';

interface PasswordTabProps {
  getAuthHeaders: () => Record<string, string>;
}

export const PasswordTab: React.FC<PasswordTabProps> = ({ getAuthHeaders }) => {
  const { language, isRTL } = useLanguage();
  const isArabic = language === 'ar';

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!currentPassword.trim()) {
      setFeedback({
        type: 'error',
        message: isArabic ? 'يرجى إدخال كلمة المرور الحالية.' : 'Please enter your current password.',
      });
      return;
    }
    if (newPassword.trim().length < 4) {
      setFeedback({
        type: 'error',
        message: isArabic ? 'يجب أن تكون كلمة المرور الجديدة 4 أحرف على الأقل.' : 'New password must be at least 4 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'error',
        message: isArabic ? 'كلمة المرور الجديدة وتأكيدها غير متطابقين.' : 'New password and confirmation do not match.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/change-password`, {
        method: 'PUT',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          current_password: currentPassword.trim(),
          new_password: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setFeedback({
          type: 'success',
          message: isArabic ? 'تم تغيير كلمة المرور بنجاح.' : (data.message || 'Password changed successfully.'),
        });
      } else {
        setFeedback({
          type: 'error',
          message: data.detail || (isArabic ? 'فشل تغيير كلمة المرور.' : 'Failed to change password.'),
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: isArabic ? 'تعذر الاتصال بالخادم.' : 'Could not reach the server.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`bg-white rounded-xl border border-slate-200 shadow-2xs p-6 max-w-xl ${isRTL ? 'text-right' : 'text-left'}`}>
      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <div className="w-9 h-9 rounded-lg bg-[#FAF5EB] border border-[#DFC58E] text-[#8C6228] flex items-center justify-center">
          <Lock className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {isArabic ? 'تغيير كلمة المرور الخاصة بك' : 'Change Your Password'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isArabic
              ? 'قم بتحديث كلمة مرور حسابك الشخصي في قسم تقنية المعلومات.'
              : 'Update the password for your IT staff account.'}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-4 p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            {isArabic ? 'كلمة المرور الحالية' : 'Current Password'}
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C5A059]/40 focus:border-[#C5A059]"
            autoComplete="current-password"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            {isArabic ? 'كلمة المرور الجديدة' : 'New Password'}
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C5A059]/40 focus:border-[#C5A059]"
            autoComplete="new-password"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            {isArabic ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'}
          </label>
          <input
            type={showPasswords ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#C5A059]/40 focus:border-[#C5A059]"
            autoComplete="new-password"
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => setShowPasswords((prev) => !prev)}
            className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPasswords ? (isArabic ? 'إخفاء كلمات المرور' : 'Hide passwords') : (isArabic ? 'إظهار كلمات المرور' : 'Show passwords')}</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] disabled:opacity-60 text-slate-950 text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isArabic ? 'تحديث كلمة المرور' : 'Update Password'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
