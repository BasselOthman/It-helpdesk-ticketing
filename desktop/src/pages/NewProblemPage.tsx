import React, { useState } from 'react';
import { 
  ArrowLeft, 
  Save, 
  CheckCircle2
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { Priority } from '../types';
import { SETTINGS_DEPARTMENTS } from './settings/users/CreateUserModal';
import { isEmployeeActive, isItMember } from '../utils/teamUtils';

const DEPARTMENTS_LIST = SETTINGS_DEPARTMENTS;

const DEVICE_TYPES_LIST = [
  'Desktop PC',
  'Laptop',
  'Printer',
  'Monitor',
  'Network / Wi-Fi',
  'Software / App',
  'Barcode Scanner',
  'VoIP Desk Phone',
  'Email / Outlook',
  'Other'
];

export const NewProblemPage: React.FC = () => {
  const { 
    workstation, 
    createTask, 
    setCurrentScreen, 
    openTaskDetails,
    employees
  } = useApp();

  const { language, isRTL, t, tDept, tDevice, tPriority } = useLanguage();

  // Excel Fields
  const [empName, setEmpName] = useState('');
  const [department, setDepartment] = useState('Finance Management');
  const [deviceType, setDeviceType] = useState('Desktop PC');
  const [customDevice, setCustomDevice] = useState('');
  const [issue, setIssue] = useState('');
  const [handledBy, setHandledBy] = useState(workstation.activeEmployee || '');
  const [priority, setPriority] = useState<Priority>('Normal');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successTaskNumber, setSuccessTaskNumber] = useState<number | null>(null);
  const [createdTaskId, setCreatedTaskId] = useState<string | null>(null);

  const itTeamMembers = employees.filter(e => isEmployeeActive(e) && isItMember(e));

  // Capitalize first letter of each word
  const formatCapitalized = (text: string) => {
    if (!text) return '';
    return text.replace(/(?:^|[\s\-_/\\(])([a-z])/g, (_, letter) => letter.toUpperCase());
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!empName.trim()) {
      errs.empName = language === 'ar' ? 'اسم الموظف مطلوب.' : 'Employee name is required.';
    }
    if (!issue.trim()) {
      errs.issue = language === 'ar' ? 'وصف المشكلة مطلوب.' : 'Issue description is required.';
    }
    if (deviceType === 'Other' && !customDevice.trim()) {
      errs.customDevice = language === 'ar' ? 'يرجى تحديد اسم أو نوع الجهاز.' : 'Please specify the device name.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setErrors({});

    const finalDeviceType = deviceType === 'Other' ? formatCapitalized(customDevice.trim()) : deviceType;

    try {
      const newTask = await createTask({
        title: issue.length > 50 ? issue.substring(0, 50) + '...' : issue,
        description: issue.trim(),
        deviceOwner: formatCapitalized(empName.trim()),
        department,
        deviceType: finalDeviceType,
        deviceName: `${department}-${finalDeviceType.substring(0, 3).toUpperCase()}`,
        priority,
        status: 'New',
        handledBy,
        assignedTo: handledBy,
        createdBy: workstation.activeEmployee,
      });

      setSuccessTaskNumber(newTask.taskNumber);
      setCreatedTaskId(newTask.id);
    } catch (err: any) {
      setErrors({
        submit: err?.message || (language === 'ar'
          ? 'تعذر حفظ التذكرة على الخادم. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
          : 'Failed to save ticket on the server. Please check your connection and try again.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-10 max-w-2xl mx-auto space-y-8 animate-in fade-in duration-200">
      {/* Header with clean back button */}
      <div>
        <button
          onClick={() => setCurrentScreen('all-tasks')}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 mb-3 transition-colors cursor-pointer"
        >
          <ArrowLeft className={`w-3.5 h-3.5 ${isRTL ? 'rotate-180' : ''}`} />
          <span>{language === 'ar' ? 'الرجوع إلى كافة التذاكر' : 'Back to All Tasks'}</span>
        </button>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t('new_task.title')}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {t('new_task.subtitle')}
        </p>
      </div>

      {/* Clean Success Notification */}
      {successTaskNumber && (
        <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start justify-between shadow-xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-emerald-900">
                {language === 'ar' ? `تم تسجيل التذكرة رقم #${successTaskNumber} بنجاح` : `Ticket #${successTaskNumber} Logged Successfully`}
              </h3>
              <p className="text-xs text-emerald-800 mt-0.5">
                {language === 'ar' ? 'تم حفظ التذكرة وبث الإشعار لفريق الدعم الفني فورياً.' : 'Saved and visible to all IT team members in real time.'}
              </p>
              <div className="mt-3.5 flex items-center gap-3">
                <button
                  onClick={() => {
                    if (createdTaskId) openTaskDetails(createdTaskId);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  {t('action.view_details')}
                </button>
                <button
                  onClick={() => {
                    setSuccessTaskNumber(null);
                    setIssue('');
                    setEmpName('');
                    setCustomDevice('');
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 transition-colors cursor-pointer"
                >
                  {language === 'ar' ? 'تسجيل بلاغ آخر' : 'Log Another'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Spacious Form */}
      <form onSubmit={handleSubmit} className="bg-white p-8 rounded-2xl border border-[#E8ECF2] shadow-subtle space-y-6">
        {/* Row 1: Employee Name & Department */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-2">
              {t('new_task.emp_name')} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={empName}
              onChange={e => setEmpName(e.target.value)}
              placeholder={t('new_task.emp_placeholder')}
              className={`w-full bg-[#F8FAFD] border rounded-xl px-4 py-3 text-xs text-slate-900 focus:outline-none focus:bg-white transition-colors ${
                errors.empName ? 'border-rose-400 bg-rose-50/50' : 'border-[#E8ECF2] focus:border-[#C5A059]'
              }`}
            />
            {errors.empName && (
              <span className="text-[11px] text-rose-500 mt-1 block font-medium">{errors.empName}</span>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-2">
              {t('new_task.department')}
            </label>
            <select
              value={department}
              onChange={e => setDepartment(e.target.value)}
              className="w-full bg-[#F8FAFD] border border-[#E8ECF2] rounded-xl px-4 py-3 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] cursor-pointer"
            >
              {DEPARTMENTS_LIST.map(d => (
                <option key={d} value={d}>{tDept(d)}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Device Type & Handled By */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-2">
              {t('new_task.device_type')}
            </label>
            <select
              value={deviceType}
              onChange={e => setDeviceType(e.target.value)}
              className="w-full bg-[#F8FAFD] border border-[#E8ECF2] rounded-xl px-4 py-3 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] cursor-pointer"
            >
              {DEVICE_TYPES_LIST.map(dt => (
                <option key={dt} value={dt}>{tDevice(dt)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-2">
              {t('ticket.handled_by')}
            </label>
            <select
              value={handledBy}
              onChange={e => setHandledBy(e.target.value)}
              className="w-full bg-[#F8FAFD] border border-[#E8ECF2] rounded-xl px-4 py-3 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#C5A059] cursor-pointer"
            >
              {itTeamMembers.length > 0 ? (
                itTeamMembers.map(emp => (
                  <option key={emp.id} value={emp.name}>{emp.name}</option>
                ))
              ) : (
                <option value={workstation.activeEmployee || 'Admin'}>{workstation.activeEmployee || 'Admin'}</option>
              )}
            </select>
          </div>
        </div>

        {/* Custom Device Text Bar */}
        {deviceType === 'Other' && (
          <div className="p-4 rounded-xl bg-[#F8FAFD] border border-[#C5A059]/30 space-y-1.5 animate-in fade-in duration-150">
            <label className="block text-xs font-semibold text-slate-900">
              {language === 'ar' ? 'حدد تفاصيل أو اسم الجهاز' : 'Specify Other Device'} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={customDevice}
              onChange={e => setCustomDevice(formatCapitalized(e.target.value))}
              placeholder={language === 'ar' ? 'مثال: قارئ باركود، ماسح ضوئي، جهاز بصمة' : 'e.g. Barcode Scanner, Card Reader, Projector'}
              className={`w-full bg-white border rounded-xl px-4 py-2.5 text-xs text-slate-900 focus:outline-none transition-colors ${
                errors.customDevice ? 'border-rose-400 bg-rose-50/50' : 'border-[#E8ECF2] focus:border-[#C5A059]'
              }`}
            />
            {errors.customDevice && (
              <span className="text-[11px] text-rose-500 block font-medium">{errors.customDevice}</span>
            )}
          </div>
        )}

        {/* Row 3: Issue Description */}
        <div>
          <label className="block text-xs font-semibold text-slate-900 mb-2">
            {t('new_task.issue')} <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={4}
            value={issue}
            onChange={e => setIssue(e.target.value)}
            placeholder={t('new_task.issue_placeholder')}
            className={`w-full bg-[#F8FAFD] border rounded-xl p-4 text-xs text-slate-900 focus:outline-none focus:bg-white resize-none transition-colors ${
              errors.issue ? 'border-rose-400 bg-rose-50/50' : 'border-[#E8ECF2] focus:border-[#C5A059]'
            }`}
          />
          {errors.issue && (
            <span className="text-[11px] text-rose-500 mt-1 block font-medium">{errors.issue}</span>
          )}
        </div>

        {/* Row 4: Priority */}
        <div>
          <label className="block text-xs font-semibold text-slate-900 mb-2">
            {t('ticket.priority')}
          </label>
          <div className="grid grid-cols-3 gap-3">
            {(['Normal', 'High', 'Urgent'] as Priority[]).map(p => (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                className={`py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  priority === p || (p === 'Normal' && (priority === 'Medium' || priority === 'Low'))
                    ? p === 'Urgent'
                      ? 'bg-rose-50 border-rose-400 text-rose-700 shadow-xs'
                      : p === 'High'
                      ? 'bg-amber-50 border-amber-400 text-amber-700 shadow-xs'
                      : 'bg-emerald-50/70 border-emerald-500 text-emerald-800 shadow-xs'
                    : 'bg-[#F8FAFD] border-[#E8ECF2] text-slate-600 hover:text-slate-900'
                }`}
              >
                {tPriority(p)}
              </button>
            ))}
          </div>
        </div>

        {/* Submission Error Banner */}
        {errors.submit && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            {errors.submit}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E8ECF2]">
          <button
            type="button"
            onClick={() => setCurrentScreen('all-tasks')}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {t('action.cancel')}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 text-xs font-bold shadow-[0_2px_12px_rgba(197,160,89,0.3)] transition-all active:scale-[0.98] cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{t('action.save')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default NewProblemPage;
