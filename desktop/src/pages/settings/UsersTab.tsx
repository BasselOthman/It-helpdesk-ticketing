import React, { useState } from 'react';
import {
  UserCheck,
  RefreshCw,
  UserPlus,
  ShieldCheck,
  Key,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Edit,
  UserX,
  RotateCcw,
  Search,
  Archive,
  ArrowRight
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useLanguage } from '../../context/LanguageContext';
import { UserAccountItem, FeedbackMessage } from './types';
import {
  CreateUserModal,
  EditUserModal,
  ResetPasswordModal,
  DeleteUserModal
} from './users';

interface UsersTabProps {
  serverHost: string;
  serverPort: string;
  isAdmin: boolean;
  userAccounts: UserAccountItem[];
  isLoadingUsers: boolean;
  onRefresh: () => void;
  getAuthHeaders?: () => Record<string, string>;
}

export const UsersTab: React.FC<UsersTabProps> = ({
  serverHost,
  serverPort,
  isAdmin,
  userAccounts,
  isLoadingUsers,
  onRefresh,
  getAuthHeaders: propGetAuthHeaders,
}) => {
  const { session, getAuthHeaders: contextGetAuthHeaders } = useApp();
  const getHeaders = propGetAuthHeaders || contextGetAuthHeaders;
  const { language, isRTL, tDept } = useLanguage();
  const isArabic = language === 'ar';
  const isPrimaryAdminLoggedIn = Boolean(
    session?.user?.username?.toLowerCase() === 'admin' ||
    session?.user?.name?.toLowerCase().includes('admin')
  );

  // Sections: 'active' vs 'deactivated'
  const [activeSection, setActiveSection] = useState<'active' | 'deactivated'>('active');
  const [searchQuery, setSearchQuery] = useState('');

  // Feedback notifications
  const [userFeedback, setUserFeedback] = useState<FeedbackMessage | null>(null);

  const showSuccess = (message: string) => {
    setUserFeedback({ type: 'success', message });
    onRefresh();
    setTimeout(() => setUserFeedback(null), 5000);
  };

  const showError = (message: string) => {
    setUserFeedback({ type: 'error', message });
    setTimeout(() => setUserFeedback(null), 6000);
  };

  // Modal active states
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [addDepartment, setAddDepartment] = useState('Administration');
  const [addRole, setAddRole] = useState('Staff Member');

  const [userToEdit, setUserToEdit] = useState<UserAccountItem | null>(null);
  const [userToResetPassword, setUserToResetPassword] = useState<UserAccountItem | null>(null);
  const [userToDelete, setUserToDelete] = useState<UserAccountItem | null>(null);
  const [isPermanentPurgeModal, setIsPermanentPurgeModal] = useState<boolean>(false);

  // Admin role toggle
  const [isUpdatingAdminRole, setIsUpdatingAdminRole] = useState<string | null>(null);
  const [isReactivatingId, setIsReactivatingId] = useState<string | null>(null);

  // Partition users into Active and Deactivated
  const activeUsers = userAccounts.filter(u => u.is_active !== false);
  const deactivatedUsers = userAccounts.filter(u => u.is_active === false);

  // Filter current section list by search query
  const currentList = activeSection === 'active' ? activeUsers : deactivatedUsers;
  const filteredUsers = currentList.filter(u => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      (u.username && u.username.toLowerCase().includes(q)) ||
      (u.full_name && u.full_name.toLowerCase().includes(q)) ||
      (u.department && u.department.toLowerCase().includes(q)) ||
      (u.role && u.role.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q))
    );
  });

  const handleToggleAdminRole = async (userItem: UserAccountItem) => {
    if (userItem.username.toLowerCase() === 'admin') {
      showError('The primary administrator account cannot be modified.');
      return;
    }

    const targetAdminStatus = !userItem.is_admin;
    const actionText = targetAdminStatus ? 'grant Administrator privileges to' : 'revoke Administrator privileges from';

    if (!window.confirm(`Are you sure you want to ${actionText} '${userItem.full_name || userItem.username}'?`)) {
      return;
    }

    setIsUpdatingAdminRole(userItem.id);
    setUserFeedback(null);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/users/${userItem.id}/admin-role`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_admin: targetAdminStatus }),
      });

      if (res.ok) {
        showSuccess(
          targetAdminStatus
            ? `Administrator privileges granted to '${userItem.username}'.`
            : `Administrator privileges revoked from '${userItem.username}'.`
        );
      } else {
        const err = await res.json().catch(() => ({ detail: 'Failed to update admin privileges.' }));
        showError(err.detail || 'Failed to update admin role.');
      }
    } catch {
      showError('Network error connecting to backend.');
    } finally {
      setIsUpdatingAdminRole(null);
    }
  };

  const handleReactivateUser = async (userItem: UserAccountItem) => {
    setIsReactivatingId(userItem.id);
    setUserFeedback(null);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/users/${userItem.id}/status`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_active: true }),
      });

      if (res.ok) {
        showSuccess(
          isArabic
            ? `تمت استعادة وتفعيل حساب '${userItem.full_name || userItem.username}' بنجاح ونقله إلى الحسابات النشطة.`
            : `Account '${userItem.full_name || userItem.username}' reactivated successfully and restored to Active Accounts.`
        );
      } else {
        const err = await res.json().catch(() => ({ detail: 'Failed to reactivate account.' }));
        showError(err.detail || (isArabic ? 'فشلت عملية الاستعادة.' : 'Failed to reactivate account.'));
      }
    } catch {
      showError(isArabic ? 'خطأ في الاتصال بالخادم.' : 'Network error connecting to backend.');
    } finally {
      setIsReactivatingId(null);
    }
  };

  return (
    <div className={`space-y-4 ${isRTL ? 'text-right' : 'text-left'}`}>
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-4">
        
        {/* Top Header & Action Controls */}
        <div className={`flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <div>
            <h2 className={`text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <UserCheck className="w-4 h-4 text-[#C5A059]" />
              <span>{isArabic ? 'إدارة حسابات المستخدمين والموظفين' : 'IT Specialists & Company Staff Accounts'}</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isArabic 
                ? 'فصل الحسابات النشطة عن الحسابات المعطلة لتفادي الازدحام مع صيانة سجلات العمل' 
                : 'Dedicated segregated sections for active staff and deactivated accounts'}
            </p>
          </div>

          <div className={`flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <button
              onClick={onRefresh}
              disabled={isLoadingUsers}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUsers ? 'animate-spin' : ''}`} />
              <span>{isArabic ? 'تحديث' : 'Refresh'}</span>
            </button>

            <button
              onClick={() => {
                setAddDepartment('IT Management');
                setAddRole('IT Support Specialist');
                setIsAddUserOpen(true);
              }}
              disabled={!isAdmin}
              title={!isAdmin ? (isArabic ? 'متاح فقط لمسؤول النظام (Admin)' : 'Administrator privileges required (Admin only)') : (isArabic ? 'إضافة حساب فني دعم' : 'Add IT specialist account')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold shadow-xs transition-colors ${
                isAdmin
                  ? 'bg-[#0B111F] hover:bg-slate-800 text-[#C5A059] border border-[#DFC58E]/60 cursor-pointer'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isArabic ? '+ إضافة فني IT' : '+ Add IT Specialist'}</span>
            </button>

            <button
              onClick={() => {
                setAddDepartment('Administration');
                setAddRole('Staff Member');
                setIsAddUserOpen(true);
              }}
              disabled={!isAdmin}
              title={!isAdmin ? (isArabic ? 'متاح فقط لمسؤول النظام (Admin)' : 'Administrator privileges required (Admin only)') : (isArabic ? 'إضافة حساب موظف' : 'Add company employee account')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold shadow-xs transition-colors ${
                isAdmin
                  ? 'bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 cursor-pointer'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isArabic ? '+ إضافة موظف' : '+ Add Employee'}</span>
            </button>
          </div>
        </div>

        {/* Section Navigation Tabs & Search Filter */}
        <div className={`flex items-center justify-between gap-3 flex-wrap pt-1 ${isRTL ? 'flex-row-reverse' : ''}`}>
          {/* Segmented Control for Sections */}
          <div className="flex items-center p-1 bg-slate-100/90 rounded-xl border border-slate-200/80 gap-1">
            <button
              onClick={() => setActiveSection('active')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSection === 'active'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/90'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className={`w-3.5 h-3.5 ${activeSection === 'active' ? 'text-[#C5A059]' : 'text-slate-400'}`} />
              <span>{isArabic ? 'الحسابات النشطة' : 'Active Accounts'}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                activeSection === 'active'
                  ? 'bg-[#FAF5EB] text-[#936E3A] border border-[#DFC58E]'
                  : 'bg-slate-200/80 text-slate-600'
              }`}>
                {activeUsers.length}
              </span>
            </button>

            <button
              onClick={() => setActiveSection('deactivated')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeSection === 'deactivated'
                  ? 'bg-rose-50 text-rose-950 shadow-xs border border-rose-300'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserX className={`w-3.5 h-3.5 ${activeSection === 'deactivated' ? 'text-rose-600' : 'text-slate-400'}`} />
              <span>{isArabic ? 'الحسابات المعطلة' : 'Deactivated Accounts'}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                deactivatedUsers.length > 0
                  ? activeSection === 'deactivated'
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-100 text-rose-800 border border-rose-300'
                  : 'bg-slate-200/80 text-slate-600'
              }`}>
                {deactivatedUsers.length}
              </span>
            </button>
          </div>

          {/* Quick Search */}
          <div className="relative min-w-[240px] flex-1 max-w-xs">
            <Search className={`w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 text-slate-400 ${isRTL ? 'right-3' : 'left-3'}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={isArabic ? 'بحث بالاسم، المستخدم، القسم...' : 'Search by name, user, dept...'}
              className={`w-full py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C5A059]/40 ${
                isRTL ? 'pr-8 pl-3 text-right' : 'pl-8 pr-3 text-left'
              }`}
            />
          </div>
        </div>

        {/* User feedback alert */}
        {userFeedback && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
              userFeedback.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border border-rose-200 text-rose-900'
            }`}
          >
            {userFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{userFeedback.message}</span>
          </div>
        )}

        {/* Section Notice Banner for Deactivated Accounts */}
        {activeSection === 'deactivated' && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950 flex items-start gap-3">
            <Archive className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-amber-900">
                {isArabic ? 'أرشيف الحسابات المعطلة' : 'Deactivated Accounts Section'}
              </div>
              <p className="text-[11px] text-amber-800">
                {isArabic
                  ? 'تم إيقاف صلاحية تسجيل الدخول لهذه الحسابات حتى لا تسبب ازدحاماً في القائمة النشطة. جميع التذاكر وسجلات العمل التاريخية والمحادثات محفوظة بالكامل، ويمكنك استعادة وتفعيل أي حساب في أي وقت بنقرة واحدة.'
                  : 'These accounts are disabled from signing in and quarantined here so they do not clutter the active accounts list. Historical tickets and work records remain intact, and you can restore any account back to active status at any time.'}
              </p>
            </div>
          </div>
        )}

        {/* Accounts Table */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className={`w-full text-xs ${isRTL ? 'text-right' : 'text-left'}`}>
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="py-3 px-4">{isArabic ? 'المستخدم' : 'User'}</th>
                  <th className="py-3 px-4">{isArabic ? 'القسم / الإدارة' : 'Department'}</th>
                  <th className="py-3 px-4">{isArabic ? 'المسمى الوظيفي' : 'Role'}</th>
                  <th className="py-3 px-4">{isArabic ? 'حالة الحساب / الصلاحية' : 'Status & Privilege'}</th>
                  <th className="py-3 px-4">{isArabic ? 'آخر ظهور' : 'Last Seen'}</th>
                  <th className={`py-3 px-4 ${isRTL ? 'text-left' : 'text-right'}`}>{isArabic ? 'الإجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoadingUsers ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      <RefreshCw className="w-4 h-4 animate-spin mx-auto text-[#C5A059] mb-1" />
                      <span>{isArabic ? 'جاري تحميل الحسابات...' : 'Loading accounts...'}</span>
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 space-y-2">
                      {activeSection === 'active' ? (
                        <>
                          <UserCheck className="w-6 h-6 text-slate-300 mx-auto" />
                          <div className="text-xs font-semibold text-slate-500">
                            {searchQuery ? (isArabic ? 'لا توجد نتائج مطابقة لبحثك في الحسابات النشطة.' : 'No matching active accounts found.') : (isArabic ? 'لا توجد حسابات نشطة مسجلة حالياً.' : 'No active user accounts found.')}
                          </div>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto" />
                          <div className="text-xs font-semibold text-slate-600">
                            {searchQuery ? (isArabic ? 'لا توجد نتائج مطابقة لبحثك في الحسابات المعطلة.' : 'No matching deactivated accounts found.') : (isArabic ? 'لا توجد حسابات معطلة حالياً. كافة الحسابات نشطة ومفعلة.' : 'No deactivated accounts. All company accounts are active.')}
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map(u => {
                    const isPrimaryAdmin = u.username.toLowerCase() === 'admin';
                    const isIT = u.department === 'IT Management' || u.is_admin || (u.role && u.role.toLowerCase().includes('it'));
                    const isDeactivated = u.is_active === false;

                    return (
                      <tr 
                        key={u.id} 
                        className={`transition-colors ${
                          isDeactivated 
                            ? 'bg-slate-50/50 hover:bg-rose-50/40 text-slate-600' 
                            : 'hover:bg-slate-50/80 text-slate-900'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                              isDeactivated
                                ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-[#C5A059]/15 text-[#8C6228]'
                            }`}>
                              {u.username.substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className={`font-bold leading-tight ${isDeactivated ? 'text-slate-600 line-through decoration-slate-400' : 'text-slate-900'}`}>
                                {u.full_name || u.username}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                @{u.username}
                              </div>
                              {u.email && (
                                <div className="font-mono text-[11px] text-[#8C6228]">
                                  {u.email}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {tDept(u.department || 'Administration')}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-medium">
                          {u.role || (isIT ? (isArabic ? 'أخصائي دعم فني' : 'IT Support Specialist') : (isArabic ? 'موظف' : 'Staff Member'))}
                        </td>
                        <td className="py-3 px-4">
                          <div className={`flex items-center gap-2 flex-wrap ${isRTL ? 'flex-row-reverse' : ''}`}>
                            {isDeactivated ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200">
                                <UserX className="w-3 h-3 text-rose-500" />
                                <span>{isArabic ? 'معطل / في الأرشيف' : 'Deactivated'}</span>
                              </span>
                            ) : u.is_admin ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-900 border border-amber-300">
                                <ShieldCheck className="w-3 h-3 text-[#C5A059]" />
                                <span>{isArabic ? 'مسؤول النظام (Admin)' : 'Administrator'}</span>
                              </span>
                            ) : isIT ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-900 border border-indigo-200">
                                <span>{isArabic ? 'فني IT Desk' : 'IT Specialist'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                                <span>{isArabic ? 'موظف Report IT' : 'Staff Member'}</span>
                              </span>
                            )}

                            {!isDeactivated && !isPrimaryAdmin && isPrimaryAdminLoggedIn && (
                              <button
                                onClick={() => handleToggleAdminRole(u)}
                                disabled={isUpdatingAdminRole === u.id}
                                title={
                                  u.is_admin
                                    ? (isArabic ? 'إلغاء صلاحية مسؤول النظام' : 'Revoke Admin Privileges')
                                    : (isArabic ? 'منح صلاحية مسؤول النظام' : 'Grant Admin Privileges')
                                }
                                className={`px-2 py-0.5 text-[10px] font-bold rounded border transition-all cursor-pointer ${
                                  u.is_admin
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                    : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                } disabled:opacity-40`}
                              >
                                {isUpdatingAdminRole === u.id
                                  ? '...'
                                  : u.is_admin
                                  ? (isArabic ? 'إلغاء Admin' : 'Revoke Admin')
                                  : (isArabic ? '+ منح Admin' : '+ Grant Admin')}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                          {u.last_seen_at || '—'}
                        </td>
                        <td className={`py-3 px-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                          <div className={`flex items-center justify-end gap-1.5 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            {isDeactivated ? (
                              /* Deactivated Row Actions: Restore or Permanent Purge */
                              <>
                                <button
                                  onClick={() => handleReactivateUser(u)}
                                  disabled={isReactivatingId === u.id || !isAdmin}
                                  title={isArabic ? 'استعادة وتفعيل الحساب ونقله إلى الحسابات النشطة' : 'Reactivate account and move back to Active Accounts'}
                                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 active:bg-emerald-200 border border-emerald-300 rounded-lg cursor-pointer transition-colors disabled:opacity-40"
                                >
                                  <RotateCcw className={`w-3 h-3 text-emerald-600 ${isReactivatingId === u.id ? 'animate-spin' : ''}`} />
                                  <span>{isArabic ? 'استعادة وتفعيل' : 'Restore'}</span>
                                </button>

                                <button
                                  onClick={() => setUserToEdit(u)}
                                  disabled={!isAdmin}
                                  title={isArabic ? 'تعديل بيانات الحساب' : 'Edit Account Details'}
                                  className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer disabled:opacity-40"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>

                                {!isPrimaryAdmin && (
                                  <button
                                    onClick={() => {
                                      setUserToDelete(u);
                                      setIsPermanentPurgeModal(true);
                                    }}
                                    disabled={!isAdmin}
                                    title={isArabic ? 'حذف نهائي (فقط إذا لم توجد تذاكر تاريخية)' : 'Permanently Delete (Only if unreferenced)'}
                                    className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer disabled:opacity-40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : (
                              /* Active Row Actions: Edit, Reset Password, Deactivate */
                              <>
                                <button
                                  onClick={() => setUserToEdit(u)}
                                  disabled={!isAdmin}
                                  title={isArabic ? 'تعديل الحساب (اسم المستخدم، كلمة المرور، البريد)' : 'Edit Account (Username, Password, Email)'}
                                  className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer disabled:opacity-40"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>

                                {isIT && (
                                  <button
                                    onClick={() => setUserToResetPassword(u)}
                                    disabled={!isAdmin}
                                    title={isArabic ? 'تغيير كلمة المرور' : 'Reset Password'}
                                    className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer disabled:opacity-40"
                                  >
                                    <Key className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                {!isPrimaryAdmin && (
                                  <button
                                    onClick={() => {
                                      setUserToDelete(u);
                                      setIsPermanentPurgeModal(false);
                                    }}
                                    disabled={!isAdmin}
                                    title={isArabic ? 'تعطيل الحساب ونقله إلى قسم الحسابات المعطلة' : 'Deactivate Account & Move to Deactivated Section'}
                                    className="p-1 text-amber-600 hover:text-amber-800 hover:bg-amber-50 rounded cursor-pointer disabled:opacity-40"
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom banner in Active view alerting about Deactivated Accounts */}
        {activeSection === 'active' && deactivatedUsers.length > 0 && (
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/90 flex items-center justify-between gap-3 text-xs flex-wrap">
            <div className="flex items-center gap-2 text-slate-600">
              <Archive className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                {isArabic
                  ? `يوجد ${deactivatedUsers.length} حسابات منقولة إلى قسم الحسابات المعطلة حفاظاً على نظافة القائمة.`
                  : `There are ${deactivatedUsers.length} account(s) quarantined in the Deactivated Accounts section.`}
              </span>
            </div>
            <button
              onClick={() => setActiveSection('deactivated')}
              className="text-xs font-bold text-[#8C6228] hover:text-[#5F4014] flex items-center gap-1 hover:underline cursor-pointer"
            >
              <span>{isArabic ? 'عرض الحسابات المعطلة' : 'View Deactivated Accounts'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* 1. Create User Modal */}
      <CreateUserModal
        isOpen={isAddUserOpen}
        onClose={() => setIsAddUserOpen(false)}
        onSuccess={showSuccess}
        onError={showError}
        serverHost={serverHost}
        serverPort={serverPort}
        getHeaders={getHeaders}
        initialDepartment={addDepartment}
        initialRole={addRole}
        isPrimaryAdminLoggedIn={isPrimaryAdminLoggedIn}
      />

      {/* 2. Edit User Modal */}
      <EditUserModal
        user={userToEdit}
        onClose={() => setUserToEdit(null)}
        onSuccess={showSuccess}
        onError={showError}
        serverHost={serverHost}
        serverPort={serverPort}
        getHeaders={getHeaders}
        isPrimaryAdminLoggedIn={isPrimaryAdminLoggedIn}
      />

      {/* 3. Reset Password Modal */}
      <ResetPasswordModal
        user={userToResetPassword}
        onClose={() => setUserToResetPassword(null)}
        onSuccess={showSuccess}
        onError={showError}
        serverHost={serverHost}
        serverPort={serverPort}
        getHeaders={getHeaders}
      />

      {/* 4. Delete / Deactivate User Modal */}
      <DeleteUserModal
        user={userToDelete}
        onClose={() => {
          setUserToDelete(null);
          setIsPermanentPurgeModal(false);
        }}
        onSuccess={showSuccess}
        onError={showError}
        serverHost={serverHost}
        serverPort={serverPort}
        getHeaders={getHeaders}
        isPermanentPurge={isPermanentPurgeModal}
      />
    </div>
  );
};
