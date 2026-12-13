import React, { useState, useEffect } from 'react';
import { CheckCircle2, Monitor } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import { useLanguage } from '../../../context/LanguageContext';

export const SETTINGS_DEPARTMENTS = [
  'Administration',
  'Business Development',
  'CEO',
  'Engineering Management',
  'Finance Management',
  'Fleet & Transportation',
  'Health & Safety',
  'HR Management',
  'Internal Audit',
  'IT Management',
  'Lab',
  'Marketing',
  'Production Management',
  'Projects',
  'Quality Management',
  'R&D',
  'Sales Management',
  'Supply Chain Management',
  'Top Management',
  'Warehouse',
];

export interface CreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  serverHost: string;
  serverPort: string;
  getHeaders: () => Record<string, string>;
  initialDepartment?: string;
  initialRole?: string;
  isPrimaryAdminLoggedIn: boolean;
}

export const CreateUserModal: React.FC<CreateUserModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onError,
  serverHost,
  serverPort,
  getHeaders,
  initialDepartment = 'Administration',
  initialRole = 'Staff Member',
  isPrimaryAdminLoggedIn,
}) => {
  const { language, isRTL, tDept } = useLanguage();
  const isArabic = language === 'ar';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(initialDepartment);
  const [role, setRole] = useState(initialRole);
  const [email, setEmail] = useState('');
  const [anydeskId, setAnydeskId] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDepartment(initialDepartment);
      setRole(initialRole);
      setUsername('');
      setPassword('');
      setFullName('');
      setEmail('');
      setAnydeskId('');
      setIsAdmin(false);
    }
  }, [isOpen, initialDepartment, initialRole]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isIT = department === 'IT Management' || isAdmin || (role && role.toLowerCase().includes('it'));

    if (!username.trim() || !fullName.trim()) {
      onError('Please fill out username and full name.');
      return;
    }
    if (isIT && (!password.trim() || password.trim().length < 4)) {
      onError('Password must be at least 4 characters for IT Specialist accounts.');
      return;
    }

    setIsSubmitting(true);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/users`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          password: isIT ? password.trim() : (password.trim() || 'EMPLOYEE_NO_PASSWORD'),
          full_name: fullName.trim(),
          department,
          role: role.trim() || (isIT ? 'IT Support Specialist' : 'Staff Member'),
          email: email.trim() || null,
          anydesk_id: anydeskId.trim() || null,
          is_admin: isAdmin,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Failed to create user.' }));
        onError(err.detail || 'Failed to create account.');
        setIsSubmitting(false);
        return;
      }

      onSuccess(`Account '${username}' created successfully.`);
      onClose();
    } catch {
      onError('Network error connecting to backend.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isArabic ? 'إنشاء حساب مستخدم جديد' : 'Create Employee Login Account'}
      subtitle={isArabic ? 'إصدار بيانات اعتماد لموظفي الشركة وفنيي الدعم' : 'Issue new credentials for company staff'}
    >
      <form onSubmit={handleSubmit} className={`space-y-4 text-xs ${isRTL ? 'text-right' : 'text-left'}`}>
        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'اسم المستخدم المؤسسي' : 'Username'} <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value)}
            required
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          />
        </div>

        {department === 'IT Management' || isAdmin ? (
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">
              {isArabic ? 'كلمة مرور فني الدعم IT' : 'IT Specialist Password'} <span className="text-rose-500">*</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
            />
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">{isArabic ? 'لا تتطلب كلمة مرور:' : 'No Password Required:'}</span>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                {isArabic
                  ? 'يقوم موظفو الأقسام بتسجيل الدخول إلى تطبيق الإبلاغ Report IT باستخدام اسم المستخدم المخصص فقط وبدون كلمة مرور.'
                  : 'Company employees log into the Report IT app using only their assigned username.'}
              </p>
            </div>
          </div>
        )}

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
            placeholder={isArabic ? 'اختياري: employee@example.com' : 'Optional: employee@example.com'}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
          />
        </div>

        <div className="space-y-1">
          <label className="block font-semibold text-slate-700">
            {isArabic ? 'القسم / الإدارة' : 'Department'} <span className="text-rose-500">*</span>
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
            placeholder={isArabic ? 'مثال: 123 456 789 أو employee@ad' : 'e.g. 123 456 789 or employee@ad'}
            className="w-full bg-white border border-rose-200 rounded-lg px-3 py-2 font-mono text-slate-900 focus:outline-none focus:border-rose-500"
          />
          <span className="text-[10px] text-slate-500 block">
            {isArabic
              ? 'عند إدخال معرف AnyDesk، سيتمكن فني الـ IT من فتح جلسة تحكم عن بعد مباشرة بنقرة واحدة من التذكرة.'
              : 'When configured, IT technicians can connect directly via AnyDesk with 1-click from tickets.'}
          </span>
        </div>

        {isPrimaryAdminLoggedIn && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2.5">
            <input
              type="checkbox"
              id="new_is_admin"
              checked={isAdmin}
              onChange={e => setIsAdmin(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#C5A059] focus:ring-[#C5A059] cursor-pointer"
            />
            <label htmlFor="new_is_admin" className="text-xs text-slate-800 select-none cursor-pointer">
              <span className="font-bold text-amber-900 block">
                {isArabic ? 'منح صلاحيات مسؤول النظام (Admin Role)' : 'Grant Administrator Privileges (Admin Role)'}
              </span>
              <span className="text-[11px] text-amber-800 block mt-0.5">
                {isArabic
                  ? 'صلاحية حصرية لحساب Admin، يتم التحقق منها عبر عنوان الماك لجهازك.'
                  : 'Exclusive to Admin. Hardware MAC address is verified upon submission.'}
              </span>
            </label>
          </div>
        )}

        <div className={`flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            {isArabic ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (isArabic ? 'جاري الإنشاء...' : 'Creating...') : (isArabic ? 'إنشاء الحساب' : 'Create Account')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
