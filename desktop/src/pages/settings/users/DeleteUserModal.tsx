import React, { useState } from 'react';
import { UserX, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/common/Modal';
import { useLanguage } from '../../../context/LanguageContext';
import { UserAccountItem } from '../types';

export interface DeleteUserModalProps {
  user: UserAccountItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  serverHost: string;
  serverPort: string;
  getHeaders: () => Record<string, string>;
  isPermanentPurge?: boolean;
}

export const DeleteUserModal: React.FC<DeleteUserModalProps> = ({
  user,
  onClose,
  onSuccess,
  onError,
  serverHost,
  serverPort,
  getHeaders,
  isPermanentPurge = false,
}) => {
  const { language, isRTL } = useLanguage();
  const isArabic = language === 'ar';
  const [isDeleting, setIsDeleting] = useState(false);

  const isAlreadyDeactivated = user?.is_active === false || isPermanentPurge;

  const handleConfirmAction = async () => {
    if (!user) return;
    setIsDeleting(true);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const url = isAlreadyDeactivated
        ? `http://${serverHost}:${serverPort}/api/admin/users/${user.id}?permanent=true`
        : `http://${serverHost}:${serverPort}/api/admin/users/${user.id}`;
      
      const res = await fetch(url, {
        method: 'DELETE',
        headers,
      });

      if (res.ok) {
        if (isAlreadyDeactivated) {
          onSuccess(isArabic ? `تم حذف الحساب '${user.username}' نهائياً.` : `Account '${user.username}' permanently deleted.`);
        } else {
          onSuccess(isArabic ? `تم تعطيل حساب '${user.username}' ونقله إلى قسم الحسابات المعطلة.` : `Account '${user.username}' deactivated and moved to Deactivated Accounts section.`);
        }
        onClose();
      } else {
        const err = await res.json().catch(() => ({ detail: 'Failed to process request.' }));
        onError(err.detail || (isArabic ? 'فشلت العملية.' : 'Failed to process request.'));
      }
    } catch {
      onError(isArabic ? 'خطأ في الاتصال بالخادم.' : 'Network error connecting to backend.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(user)}
      onClose={onClose}
      title={
        isAlreadyDeactivated
          ? (isArabic ? 'حذف الحساب نهائياً' : 'Permanently Delete Account')
          : (isArabic ? 'تعطيل الحساب ونقله للمنطقة المخصصة' : 'Deactivate & Archive Account')
      }
      subtitle={
        isAlreadyDeactivated
          ? (isArabic ? 'حذف الحساب غير المرتبط بأي تذاكر نهائياً' : 'Permanently remove unreferenced account')
          : (isArabic ? 'نقل الحساب إلى قسم الحسابات المعطلة' : 'Move account to Deactivated Accounts section')
      }
    >
      <div className={`space-y-4 text-xs ${isRTL ? 'text-right' : 'text-left'}`}>
        <div className={`p-4 rounded-xl border space-y-2.5 ${
          isAlreadyDeactivated
            ? 'bg-rose-50 border-rose-200 text-rose-950'
            : 'bg-amber-50/80 border-amber-200/90 text-amber-950'
        }`}>
          <div className={`flex items-center gap-2 font-bold ${
            isAlreadyDeactivated ? 'text-rose-900' : 'text-amber-900'
          } ${isRTL ? 'flex-row-reverse' : ''}`}>
            {isAlreadyDeactivated ? (
              <Trash2 className="w-4 h-4 text-rose-600" />
            ) : (
              <UserX className="w-4 h-4 text-amber-600" />
            )}
            <span>
              {isAlreadyDeactivated
                ? (isArabic ? 'تأكيد الحذف النهائي للحساب' : 'Confirm Permanent Deletion')
                : (isArabic ? 'تعطيل الحساب ونقله إلى قسم الحسابات المعطلة' : 'Deactivate Account & Move to Dedicated Section')}
            </span>
          </div>

          <p className="text-slate-700">
            {isAlreadyDeactivated
              ? (isArabic ? 'هل أنت متأكد من رغبتك في حذف الحساب التالي نهائياً من قاعدة البيانات:' : 'Are you sure you want to permanently delete this account from the database:')
              : (isArabic ? 'هل ترغب في تعطيل الحساب التالي ونقله إلى قسم الحسابات المعطلة:' : 'Are you sure you want to deactivate this account and move it to the Deactivated Accounts section:')}
            <br />
            <strong className={`font-mono text-sm inline-block mt-1 ${isAlreadyDeactivated ? 'text-rose-950' : 'text-slate-900'}`}>
              {user?.full_name || user?.username} (@{user?.username})
            </strong>
          </p>

          {!isAlreadyDeactivated ? (
            <div className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 space-y-1">
              <div className="font-bold">
                {isArabic ? '✓ لن يضيع أي سجل أو بلاغ تاريخي' : '✓ Full History Preserved'}
              </div>
              <p>
                {isArabic
                  ? 'سيتم إيقاف صلاحية تسجيل الدخول ونقل الحساب إلى قسم الحسابات المعطلة حتى لا يسبب ازدحاماً في القائمة النشطة. جميع التذاكر وسجلات العمل محفوظة، ويمكنك استعادة الحساب وتفعيله مجدداً في أي وقت.'
                  : 'Login access will be revoked and the account will move to the Deactivated Accounts section to prevent clutter. All tickets and work records remain intact, and you can restore it at any time.'}
              </p>
            </div>
          ) : (
            <div className="text-[11px] text-rose-900 bg-rose-100/60 border border-rose-300 rounded-lg p-2.5">
              {isArabic
                ? 'تنبيه أمان: إذا كان هذا الحساب مرتبطاً بأي تذاكر دعم فني أو محادثات سابقة، فسيمنع النظام حذفه نهائياً حفاظاً على سلامة البيانات وسيبقيه معطلاً بأمان.'
                : 'Security notice: If this account has any associated support tickets or work sessions, permanent deletion will be prevented to protect data integrity, keeping it safely deactivated.'}
            </div>
          )}
        </div>

        <div className={`flex items-center justify-end gap-2.5 pt-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <button
            onClick={onClose}
            disabled={isDeleting}
            className="px-3.5 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            {isArabic ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            onClick={handleConfirmAction}
            disabled={isDeleting}
            className={`px-4 py-2 rounded-lg font-bold text-white transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1.5 ${
              isAlreadyDeactivated
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {isDeleting ? (
              <span>{isArabic ? 'جاري المعالجة...' : 'Processing...'}</span>
            ) : isAlreadyDeactivated ? (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isArabic ? 'نعم، حذف نهائياً' : 'Yes, Delete Permanently'}</span>
              </>
            ) : (
              <>
                <UserX className="w-3.5 h-3.5" />
                <span>{isArabic ? 'نعم، تعطيل ونقل للقسم المخصص' : 'Yes, Deactivate & Move'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
