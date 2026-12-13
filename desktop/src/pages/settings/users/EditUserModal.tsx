import React, { useState, useEffect } from 'react';
import { Monitor, ShieldCheck, AlertCircle } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import { useLanguage } from '../../../context/LanguageContext';
import { UserAccountItem } from '../types';
import { SETTINGS_DEPARTMENTS } from './CreateUserModal';

export interface EditUserModalProps {
  user: UserAccountItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  serverHost: string;
  serverPort: string;
  getHeaders: () => Record<string, string>;
  isPrimaryAdminLoggedIn?: boolean;
}

export const EditUserModal: React.FC<EditUserModalProps> = ({
  user,
  onClose,
  onSuccess,
  onError,
  serverHost,
  serverPort,
  getHeaders,
  isPrimaryAdminLoggedIn = false,
}) => {
  const { language, isRTL, tDept } = useLanguage();
  const isArabic = language === 'ar';

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Administration');
  const [role, setRole] = useState('Staff Member');
  const [anydeskId, setAnydeskId] = useState('');
  const [isAdminRole, setIsAdminRole] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setUsername(user.username);
      setFullName(user.full_name || user.username);
      setEmail(user.email || '');
      setDepartment(user.department || 'Administration');
      setRole(user.role || 'Staff Member');
      setAnydeskId(user.anydesk_id || '');
      setIsAdminRole(Boolean(user.is_admin));
      setModalError(null);
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (!username.trim() || !fullName.trim()) {
      const msg = 'Username and full name are required.';
      setModalError(msg);
      onError(msg);
      return;
    }

    setIsSubmitting(true);
    setModalError(null);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/users/${user.id}`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          full_name: fullName.trim(),
          email: email.trim() || null,
          department,
          role: role.trim() || 'Staff Member',
          anydesk_id: anydeskId.trim() || null,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Failed to update user.' }));
        const msg = err.detail || 'Failed to update account.';
        setModalError(msg);
        onError(msg);
        return;
      }

      // Sync Admin role change if Admin toggled the Administrator Privileges checkbox
      if (isPrimaryAdminLoggedIn && !isPrimaryAdmin && isAdminRole !== Boolean(user.is_admin)) {
        const roleRes = await fetch(`http://${serverHost}:${serverPort}/api/admin/users/${user.id}/admin-role`, {
          method: 'PUT',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ is_admin: isAdminRole }),
        });
        if (!roleRes.ok) {
          const roleErr = await roleRes.json().catch(() => ({ detail: 'Profile saved, but failed to update admin privileges.' }));
          const msg = roleErr.detail || 'Profile saved, but failed to update admin privileges.';
          setModalError(msg);
          onError(msg);
          return;
        }
      }

      onSuccess(`Account '${username.trim().toLowerCase()}' updated successfully.`);
      onClose();
    } catch {
      const msg = 'Network error connecting to backend.';
      setModalError(msg);
      onError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPrimaryAdmin = user?.username.toLowerCase() === 'admin';

  return (
    <Modal
      isOpen={Boolean(user)}
      onClose={onClose}
      title={isArabic ? 'تعديل بيانات الحساب' : 'Edit User Account'}
      subtitle={isArabic ? `تعديل اسم المستخدم، القسم، أو البريد الإلكتروني لـ @${user?.username}` : `Edit username, department, or email for @${user?.username}`}
    >
      <form onSubmit={handleSubmit} className={`space-y-4 text-xs ${isRTL ? 'text-right' : 'text-left'}`}>
        {modalError && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{modalError}</span>
          </div>
        )}
        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'اسم المستخدم' : 'Username'} <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            disabled={isPrimaryAdmin}
            required
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 font-mono focus:outline-none focus:border-[#C5A059] focus:bg-white disabled:opacity-60 disabled:cursor-not-allowed"
          />
          {isPrimaryAdmin && (
            <span className="text-[10px] text-amber-700 block">
              {isArabic ? 'اسم مستخدم مسؤول النظام الرئيسي محمي ولا يمكن تغييره.' : 'Primary administrator username is protected and cannot be altered.'}
            </span>
          )}
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'الاسم الكامل للموظف' : 'Employee Full Name'} <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            required
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          />
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'البريد الإلكتروني (اختياري)' : 'Email Address (Optional)'}
          </label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder={isArabic ? 'اختياري: employee@example.com (اتركه فارغاً لإزالته)' : 'Optional: employee@example.com (leave blank to clear)'}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          />
          <span className="text-[10px] text-slate-500 block">
            {isArabic
              ? 'عند تسجيل بريد إلكتروني، سيتم إرسال إشعارات التذاكر المكتملة إلى الموظف وإلى بريد الإدارة العام.'
              : 'When configured, ticket resolution notices are dispatched both to this employee and the central management recipient.'}
          </span>
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'القسم / الإدارة' : 'Department'}
          </label>
          <select
            value={department}
            onChange={e => setDepartment(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          >
            {SETTINGS_DEPARTMENTS.map(d => (
              <option key={d} value={d}>
                {tDept(d)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'المسمى الوظيفي' : 'Role / Job Title'}
          </label>
          <input
            type="text"
            value={role}
            onChange={e => setRole(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          />
        </div>

        {/* AnyDesk ID / Remote Address */}
        <div className="space-y-1 bg-rose-50/40 p-2.5 rounded-lg border border-rose-100">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-rose-600" />
              <span>{isArabic ? 'معرف AnyDesk للتحكم عن بُعد (AnyDesk ID)' : 'AnyDesk Remote Address / ID'}</span>
            </label>
            <span className="text-[10px] font-mono text-rose-600 bg-rose-100/70 px-1.5 py-0.5 rounded font-semibold">AnyDesk</span>
          </div>
          <input
            type="text"
            value={anydeskId}
            onChange={e => setAnydeskId(e.target.value)}
            placeholder={isArabic ? 'مثال: 123 456 789 أو oessam@ad' : 'e.g. 123 456 789 or employee@ad'}
            className="w-full bg-white border border-rose-200 rounded-lg px-3 py-2 font-mono text-slate-900 focus:outline-none focus:border-rose-500"
          />
          <span className="text-[10px] text-slate-500 block">
            {isArabic
              ? 'عند إدخال معرف AnyDesk، سيتمكن فني الـ IT من فتح جلسة تحكم عن بعد مباشرة بنقرة واحدة من التذكرة.'
              : 'When configured, IT technicians can connect directly via AnyDesk with 1-click from tickets.'}
          </span>
        </div>

        {/* Administrator Privileges Toggle (Admin Only) */}
        {isPrimaryAdminLoggedIn && !isPrimaryAdmin && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/70 border border-amber-200/80">
            <input
              type="checkbox"
              id="edit_is_admin"
              checked={isAdminRole}
              onChange={e => setIsAdminRole(e.target.checked)}
              className="mt-0.5 rounded border-amber-400 text-[#C5A059] focus:ring-[#C5A059] cursor-pointer"
            />
            <label htmlFor="edit_is_admin" className="text-xs text-slate-800 select-none cursor-pointer flex-1">
              <strong className="flex items-center gap-1.5 text-amber-950 font-bold">
                <ShieldCheck className="w-3.5 h-3.5 text-[#C5A059]" />
                <span>{isArabic ? 'صلاحيات مسؤول النظام (Admin Role)' : 'Grant Administrator Privileges (Admin Role)'}</span>
              </strong>
              <span className="text-[10px] text-amber-800 block mt-0.5">
                {isArabic
                  ? 'يسمح بالوصول إلى كافة المحادثات، إدارة المستخدمين، النسخ الاحتياطي، وإعدادات النظام.'
                  : 'Allows access to all ticket conversations, user management, backups, and system settings.'}
              </span>
            </label>
          </div>
        )}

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
            {isSubmitting ? (isArabic ? 'جاري الحفظ...' : 'Saving...') : (isArabic ? 'حفظ التعديلات' : 'Save Changes')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
