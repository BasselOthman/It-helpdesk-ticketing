import React, { useState } from 'react';
import { Modal } from '../../../components/common/Modal';
import { useLanguage } from '../../../context/LanguageContext';
import { UserAccountItem } from '../types';

export interface ResetPasswordModalProps {
  user: UserAccountItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  serverHost: string;
  serverPort: string;
  getHeaders: () => Record<string, string>;
}

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  user,
  onClose,
  onSuccess,
  onError,
  serverHost,
  serverPort,
  getHeaders,
}) => {
  const { language, isRTL } = useLanguage();
  const isArabic = language === 'ar';
  const [newPassword, setNewPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newPassword.trim()) return;

    if (newPassword.trim().length < 4) {
      onError(isArabic ? 'يجب أن تتكون كلمة المرور من 4 أحرف على الأقل.' : 'Password must be at least 4 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/users/${user.id}/password`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ new_password: newPassword.trim() }),
      });
      if (res.ok) {
        onSuccess(`Password reset for '${user.username}'.`);
        setNewPassword('');
        onClose();
      } else {
        const err = await res.json().catch(() => ({ detail: 'Failed to reset password.' }));
        onError(err.detail || 'Failed to reset password.');
      }
    } catch {
      onError('Network error.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(user)}
      onClose={onClose}
      title={isArabic ? 'إعادة تعيين كلمة المرور' : 'Reset Account Password'}
      subtitle={isArabic ? `تحديث بيانات الاعتماد لـ ${user?.username}` : `Update credentials for ${user?.username}`}
    >
      <form onSubmit={handleSubmit} className={`space-y-4 text-xs ${isRTL ? 'text-right' : 'text-left'}`}>
        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'كلمة المرور الجديدة' : 'New Password'} <span className="text-rose-500">*</span>
          </label>
          <input
            type="password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            required
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          />
        </div>

        <div className={`flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            {isArabic ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 font-bold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (isArabic ? 'جاري التحديث...' : 'Updating...') : (isArabic ? 'تحديث كلمة المرور' : 'Update Password')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
