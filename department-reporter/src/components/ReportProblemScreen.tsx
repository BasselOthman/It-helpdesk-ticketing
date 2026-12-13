import React, { useState, useRef, useEffect } from 'react';
import { Paperclip, X, AlertCircle, Loader2, Send, RotateCcw, RefreshCw } from 'lucide-react';
import { DepartmentConfig, UserSession } from '../types';
import { useLanguage } from '../context/LanguageContext';

interface ReportProblemScreenProps {
  apiBaseUrl: string;
  config: DepartmentConfig;
  userSession: UserSession | null;
  onSwitchUser: () => void;
  onLogout: () => void;
  onSubmitSuccess: (result: any) => void;
}

// Device-specific common office technical problems (simple, clear everyday language)
const DEVICE_PROBLEM_MAPPINGS: Record<string, string[]> = {
  'Desktop PC': [
    'Computer will not turn on / No power',
    'Computer is frozen / Not responding',
    'Extremely slow performance / High CPU',
    'Blue Screen error (BSOD)',
    'Computer restarts or shuts down unexpectedly',
    'Cannot log in / Windows password locked',
    'Mouse or keyboard not working',
    'Audio / Headset not working',
    'USB port / Flash drive not recognized',
    'Other problem (specify below)'
  ],
  'Laptop': [
    'Laptop will not turn on / Battery not charging',
    'Laptop is frozen / Not responding',
    'Extremely slow performance / Overheating fan',
    'Blue Screen error (BSOD)',
    'Laptop screen is black / Dim display',
    'Cannot log in / Windows password locked',
    'Trackpad or keyboard not responding',
    'Wi-Fi disconnected or cannot connect',
    'Docking station / External monitor not working',
    'Audio / Webcam not working in meetings',
    'Other problem (specify below)'
  ],
  'Printer': [
    'Printer is offline / Not responding',
    'Paper jam in printer',
    'Printer not printing (jobs stuck in queue)',
    'Toner or ink replacement needed',
    'Printing blank pages or smeared text',
    'Scanner not working / Cannot scan to folder',
    'Printer making loud grinding noise',
    'Printer tray broken or paper size error',
    'Other problem (specify below)'
  ],
  'Monitor': [
    'Monitor is black / No display signal',
    'Second monitor / Dual screen not detected',
    'Screen flickering or distorted display',
    'Wrong screen resolution / Blurry display',
    'Monitor power cable or HDMI/DP cable loose',
    'Other problem (specify below)'
  ],
  'Network / Wi-Fi': [
    'No Internet access (browser error)',
    'Wi-Fi keeps dropping / Weak signal',
    'Cannot access shared network drive / ERP',
    'Ethernet cable / wall port loose',
    'Very slow download / file transfer speed',
    'Other problem (specify below)'
  ],
  'Software / App': [
    'Microsoft Excel / Word crashing or freezing',
    'Outlook not sending/receiving emails',
    'ERP system error / Cannot open ERP client',
    'Browser error / Website not loading',
    'Antivirus blocking an application',
    'Need software installation / license',
    'Other problem (specify below)'
  ],
  'Email / Outlook': [
    'Outlook password prompt looping',
    'Mailbox storage full / Cannot receive mail',
    'Emails stuck in Outbox',
    'Cannot open email attachment',
    'Spam / Phishing email received',
    'Other problem (specify below)'
  ],
  'Barcode Scanner': [
    'Scanner not reading / No laser or light',
    'Scanner beeps but does not type barcode',
    'USB connection loose / Disconnected',
    'Wrong characters or garbled barcode scan',
    'Other problem (specify below)'
  ],
  'VoIP Desk Phone': [
    'No dial tone on handset',
    'Phone screen is off / No power',
    'Cannot hear caller / Caller cannot hear me',
    'Phone keeps rebooting / Network error',
    'Extension / Speed dial not working',
    'Other problem (specify below)'
  ],
  'Other': [
    'General hardware issue',
    'General software or configuration issue',
    'Cable, power, or adapter issue',
    'Other technical issue (specify below)'
  ]
};

const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const ReportProblemScreen: React.FC<ReportProblemScreenProps> = ({
  apiBaseUrl,
  config,
  userSession,
  onSwitchUser,
  onSubmitSuccess,
}) => {
  const { language, isRTL, t, tDept, tDevice, tProblem } = useLanguage();

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateUUID());

  // Form State
  const [empName, setEmpName] = useState(() => (userSession ? userSession.name : ''));
  const [department, setDepartment] = useState(() => (userSession ? userSession.department : ''));
  
  const [deviceType, setDeviceType] = useState('');
  const [customDeviceType, setCustomDeviceType] = useState('');

  const [selectedProblem, setSelectedProblem] = useState('');
  const [customProblem, setCustomProblem] = useState('');

  const [problemDescription, setProblemDescription] = useState('');
  const [priority, setPriority] = useState<'Normal' | 'High' | 'Urgent' | 'Low' | 'Medium'>('Normal');

  // File Attachment State
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState<boolean>(false);
  const [uploadedAttachmentName, setUploadedAttachmentName] = useState<string | null>(null);

  // UI / Submission State
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // If user session changes
  useEffect(() => {
    if (userSession) {
      setEmpName(userSession.name);
      setDepartment(userSession.department);
    }
  }, [userSession]);

  const availableProblems = deviceType
    ? DEVICE_PROBLEM_MAPPINGS[deviceType] || DEVICE_PROBLEM_MAPPINGS['Other']
    : [];

  const handleDeviceChange = (newDevice: string) => {
    setDeviceType(newDevice);
    setSelectedProblem('');
    setCustomProblem('');
    if (errors.deviceType) setErrors(prev => ({ ...prev, deviceType: '' }));
  };

  const handleResetForm = () => {
    setDeviceType('');
    setCustomDeviceType('');
    setSelectedProblem('');
    setCustomProblem('');
    setProblemDescription('');
    setPriority('Normal');
    setAttachmentFile(null);
    setUploadedAttachmentName(null);
    setErrors({});
    setServerError(null);
    setIdempotencyKey(generateUUID());
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      setErrors(prev => ({ 
        ...prev, 
        file: language === 'ar' ? 'حجم الملف يتجاوز الحد الأقصى المسموح (25 ميجابايت).' : 'File size exceeds maximum limit of 25 MB.' 
      }));
      return;
    }

    setAttachmentFile(file);
    setErrors(prev => ({ ...prev, file: '' }));
    setIsUploadingFile(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const headers: Record<string, string> = {};
      if (userSession && userSession.token) {
        headers['Authorization'] = `Bearer ${userSession.token}`;
      }

      const res = await fetch(`${apiBaseUrl}/api/department-reports/upload`, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!res.ok) {
        throw new Error(language === 'ar' ? 'فشل رفع الملف إلى الخادم.' : 'Failed to upload attachment to server.');
      }

      const data = await res.json();
      setUploadedAttachmentName(data.filename);
      setIsUploadingFile(false);
    } catch (err: any) {
      setErrors(prev => ({ ...prev, file: err.message || (language === 'ar' ? 'خطأ أثناء رفع الملف' : 'Error uploading file') }));
      setAttachmentFile(null);
      setIsUploadingFile(false);
    }
  };

  const removeAttachment = () => {
    setAttachmentFile(null);
    setUploadedAttachmentName(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateForm = () => {
    const errs: Record<string, string> = {};

    if (!empName.trim()) {
      errs.empName = language === 'ar' ? 'اسم الموظف مطلوب.' : 'Employee name is required.';
    }

    if (!department.trim()) {
      errs.department = language === 'ar' ? 'يرجى اختيار القسم.' : 'Please select your department.';
    }

    const resolvedDevice = deviceType === 'Other' ? customDeviceType.trim() : deviceType;
    if (!resolvedDevice) {
      errs.deviceType = language === 'ar' ? 'يرجى تحديد نوع الجهاز أو المعدة.' : 'Please select the equipment or device.';
    }

    const isOtherProb = selectedProblem.toLowerCase().includes('other');
    const resolvedProb = isOtherProb ? customProblem.trim() : selectedProblem;
    if (!resolvedProb) {
      errs.selectedProblem = language === 'ar' ? 'يرجى تحديد أو وصف المشكلة.' : 'Please select or describe the problem.';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    setServerError(null);

    const resolvedDept = department;
    const resolvedDevice = deviceType === 'Other' ? customDeviceType.trim() : deviceType;
    const isOtherProb = selectedProblem.toLowerCase().includes('other');
    const resolvedProblem = isOtherProb ? customProblem.trim() : selectedProblem;
    const cleanDescription = problemDescription.trim();

    const payload = {
      emp_name: empName.trim(),
      department: resolvedDept,
      device_type: resolvedDevice,
      problem_title: resolvedProblem,
      problem_description: cleanDescription || undefined,
      priority: priority,
      attachment_filename: uploadedAttachmentName || undefined,
      attachment_path: uploadedAttachmentName ? `/api/uploads/${uploadedAttachmentName}` : undefined,
      idempotency_key: idempotencyKey,
    };

    const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (userSession && userSession.token) {
      reqHeaders['Authorization'] = `Bearer ${userSession.token}`;
    }

    try {
      const res = await fetch(`${apiBaseUrl}/api/department-reports`, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ detail: 'Server error' }));
        throw new Error(errorData.detail || (language === 'ar' ? 'تعذر الاتصال بخادم الدعم الفني.' : 'Could not communicate with the IT Desk server.'));
      }

      const result = await res.json();
      onSubmitSuccess({
        ...result,
        problem_description: cleanDescription || undefined,
      });
    } catch (err: any) {
      setServerError(
        err.message || (language === 'ar' ? 'تعذر إرسال البلاغ. يرجى التحقق من اتصال الشبكة.' : 'Unable to submit report. Please check your network connection.')
      );
      setIsSubmitting(false);
    }
  };

  const isOtherProblem = selectedProblem.toLowerCase().includes('other');

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-4.5 w-full">
      {/* Top Title Banner */}
      <div className="mb-3 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            {t('report.title')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {t('report.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetForm}
          title={language === 'ar' ? 'مسح النموذج والبدء من جديد' : 'Clear all fields and restart'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 border border-slate-300 transition-colors cursor-pointer shadow-2xs"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
          <span>{language === 'ar' ? 'إعادة ضبط' : 'Clear form'}</span>
        </button>
      </div>

      {/* Server Error Alert */}
      {serverError && (
        <div className="mb-3 p-3.5 rounded-md bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-semibold block">{language === 'ar' ? 'خطأ في إرسال البلاغ' : 'Submission Error'}</span>
            <span className="leading-relaxed">{serverError}</span>
          </div>
        </div>
      )}

      {/* Main Single-Screen Form Panel */}
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
        
        {/* ROW 1: EMPLOYEE IDENTITY */}
        {userSession ? (
          <div className="px-6 py-3.5 sm:px-7 sm:py-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-lg bg-[#0B111F] text-[#C5A059] border border-[#C5A059]/40 flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
                {userSession.name.substring(0, 2).toUpperCase()}
              </div>
              <div className="flex items-center flex-wrap gap-2.5">
                <span className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                  {userSession.name}
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-[#FAF5EB] text-[#70532C] border border-[#DFC58E]">
                  {tDept(userSession.department)}
                </span>
                {(userSession.role || userSession.title) && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                    {userSession.role || userSession.title}
                  </span>
                )}
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="relative flex items-center justify-center w-2.5 h-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 session-indicator-active" />
                  </span>
                  <span className="text-xs text-slate-500 font-medium">
                    {language === 'ar' ? 'جلسة نشطة' : 'Active session'}
                  </span>
                </div>
              </div>
            </div>

            {/* Subdued account switching actions */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onSwitchUser}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors cursor-pointer"
                title={t('header.switch_user')}
              >
                <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                <span>{t('header.switch_user')}</span>
              </button>
            </div>
          </div>
        ) : (
          /* Manual input fallback when no session is active */
          <div className="p-5 sm:p-6 bg-slate-50/70 border-b border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                {t('report.emp_name')} <span className="text-rose-600 font-semibold">*</span>
              </label>
              <input
                type="text"
                value={empName}
                onChange={e => {
                  setEmpName(e.target.value);
                  if (errors.empName) setErrors(prev => ({ ...prev, empName: '' }));
                }}
                className={`w-full h-11 px-3.5 rounded-lg border text-sm text-slate-900 focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 transition-all ${
                  errors.empName ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
              />
              {errors.empName && (
                <p className="mt-1 text-xs text-rose-600">{errors.empName}</p>
              )}
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1.5">
                {t('report.department')} <span className="text-rose-600 font-semibold">*</span>
              </label>
              <select
                value={department}
                onChange={e => {
                  setDepartment(e.target.value);
                  if (errors.department) setErrors(prev => ({ ...prev, department: '' }));
                }}
                className={`w-full h-11 px-3.5 rounded-lg border text-sm text-slate-900 focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 cursor-pointer transition-all ${
                  errors.department ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
              >
                <option value="">{language === 'ar' ? '-- اختر القسم أو الإدارة --' : '-- Select department --'}</option>
                {config.departments.map(d => (
                  <option key={d} value={d}>{tDept(d)}</option>
                ))}
              </select>
              {errors.department && (
                <p className="mt-1 text-xs text-rose-600">{errors.department}</p>
              )}
            </div>
          </div>
        )}

        {/* ROW 2: TWO-COLUMN REPORTING SECTION */}
        <div className="p-6 sm:p-7 lg:p-8 grid grid-cols-1 md:grid-cols-2 gap-7 lg:gap-10">
          
          {/* LEFT COLUMN: WHAT'S HAPPENING */}
          <div className="space-y-4">
            {/* Field 1: Equipment Selection */}
            <div>
              <label className="block text-sm sm:text-base font-semibold text-slate-800 mb-1.5">
                {t('report.device_type')} <span className="text-rose-600">*</span>
              </label>
              <select
                value={deviceType}
                onChange={e => handleDeviceChange(e.target.value)}
                className={`w-full h-11 sm:h-12 px-4 rounded-lg border text-sm sm:text-base text-slate-900 focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 cursor-pointer transition-all ${
                  errors.deviceType ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300 bg-white hover:border-slate-400'
                }`}
              >
                <option value="">{language === 'ar' ? '-- اختر نوع الجهاز أو الخدمة --' : '-- Select equipment or service --'}</option>
                {config.device_types.map(dt => (
                  <option key={dt} value={dt}>{tDevice(dt)}</option>
                ))}
              </select>
              {errors.deviceType && (
                <p className="mt-1 text-xs text-rose-600">{errors.deviceType}</p>
              )}

              {/* If "Other" equipment */}
              {deviceType === 'Other' && (
                <div className="mt-2.5">
                  <input
                    type="text"
                    value={customDeviceType}
                    onChange={e => {
                      setCustomDeviceType(e.target.value);
                      if (errors.customDeviceType) setErrors(prev => ({ ...prev, customDeviceType: '' }));
                    }}
                    className="w-full h-11 px-4 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 transition-all"
                  />
                  {errors.customDeviceType && (
                    <p className="mt-1 text-xs text-rose-600">{errors.customDeviceType}</p>
                  )}
                </div>
              )}
            </div>

            {/* Field 2: Problem Selection */}
            <div>
              <label className="block text-sm sm:text-base font-semibold text-slate-800 mb-1.5">
                {t('report.problem_title')} <span className="text-rose-600">*</span>
              </label>
              <select
                disabled={!deviceType}
                value={selectedProblem}
                onChange={e => {
                  setSelectedProblem(e.target.value);
                  if (errors.selectedProblem) setErrors(prev => ({ ...prev, selectedProblem: '' }));
                }}
                className={`w-full h-11 sm:h-12 px-4 rounded-lg border text-sm sm:text-base transition-all ${
                  !deviceType
                    ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed select-none'
                    : errors.selectedProblem
                    ? 'border-rose-400 bg-rose-50/20 text-slate-900 cursor-pointer focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20'
                    : 'border-slate-300 bg-white text-slate-900 hover:border-slate-400 cursor-pointer focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20'
                }`}
              >
                {!deviceType ? (
                  <option value="">{language === 'ar' ? '-- يرجى اختيار نوع الجهاز أولاً --' : '-- Select what you need help with first --'}</option>
                ) : (
                  <>
                    <option value="">{language === 'ar' ? '-- اختر المشكلة الشائعة من القائمة --' : '-- Select the problem --'}</option>
                    {availableProblems.map((prob, i) => (
                      <option key={i} value={prob}>{tProblem(prob)}</option>
                    ))}
                  </>
                )}
              </select>
              {errors.selectedProblem && (
                <p className="mt-1 text-xs text-rose-600">{errors.selectedProblem}</p>
              )}

              {/* If "Other problem" */}
              {isOtherProblem && (
                <div className="mt-2.5">
                  <input
                    type="text"
                    value={customProblem}
                    onChange={e => {
                      setCustomProblem(e.target.value);
                      if (errors.customProblem) setErrors(prev => ({ ...prev, customProblem: '' }));
                    }}
                    className={`w-full h-11 px-4 rounded-lg border text-sm text-slate-900 focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 transition-all ${
                      errors.customProblem ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300 bg-white hover:border-slate-400'
                    }`}
                  />
                  {errors.customProblem && (
                    <p className="mt-1 text-xs text-rose-600">{errors.customProblem}</p>
                  )}
                </div>
              )}
            </div>

            {/* Field 3: Problem description (Optional) */}
            <div>
              <label className="block text-sm sm:text-base font-semibold text-slate-800 mb-1.5">
                {t('report.detailed_desc')} <span className="text-slate-400 font-normal text-xs sm:text-sm">({language === 'ar' ? 'اختياري' : 'Optional'})</span>
              </label>
              <textarea
                rows={3.5}
                value={problemDescription}
                onChange={e => setProblemDescription(e.target.value)}
                placeholder={t('report.detailed_desc_placeholder')}
                className="w-full p-3.5 sm:p-4 rounded-lg border border-slate-300 bg-white hover:border-slate-400 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C5A059] focus:ring-2 focus:ring-[#C5A059]/20 transition-all resize-y min-h-[96px] leading-relaxed"
              />
            </div>

            {/* Field 4: Optional Attachment */}
            <div className="pt-0.5">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileSelect}
                className="hidden"
                accept="image/*,.pdf,.txt,.log,.docx,.xlsx"
              />

              {!attachmentFile ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 hover:border-slate-400 text-xs sm:text-sm font-medium text-slate-700 transition-colors cursor-pointer shadow-2xs"
                >
                  <Paperclip className="w-4 h-4 text-slate-500" />
                  <span>{t('report.attachment')}</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800">
                  <Paperclip className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="font-medium max-w-sm truncate">{attachmentFile.name}</span>
                  <span className="text-xs text-slate-500 shrink-0 ltr-text">
                    ({(attachmentFile.size / 1024).toFixed(0)} KB)
                  </span>
                  {isUploadingFile && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#936E3A]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{language === 'ar' ? 'جاري الرفع...' : 'Uploading...'}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={removeAttachment}
                    className="text-slate-400 hover:text-rose-600 ml-2 p-0.5 rounded cursor-pointer transition-colors"
                    title={t('report.remove_file')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              {errors.file && (
                <p className="mt-1 text-xs text-rose-600">{errors.file}</p>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: URGENCY SELECTION */}
          <div className="flex flex-col justify-between space-y-4">
            <div>
              <label className="block text-sm sm:text-base font-semibold text-slate-800 mb-2.5">
                {t('report.priority')} <span className="text-rose-600">*</span>
              </label>

              <div 
                role="radiogroup" 
                aria-label={t('report.priority')} 
                className="grid grid-cols-1 gap-3"
              >
                {/* Normal */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={priority === 'Normal' || priority === 'Medium' || priority === 'Low'}
                  tabIndex={0}
                  onClick={() => setPriority('Normal')}
                  className={`w-full p-4 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between ${
                    (priority === 'Normal' || priority === 'Medium' || priority === 'Low')
                      ? 'bg-emerald-50/70 border-emerald-500 ring-1 ring-emerald-500/40 shadow-2xs'
                      : 'bg-white border-slate-300 hover:border-slate-400 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                      (priority === 'Normal' || priority === 'Medium' || priority === 'Low') ? 'bg-emerald-500' : 'bg-slate-300'
                    }`} />
                    <div>
                      <div className="text-sm sm:text-base font-bold text-slate-900">
                        {language === 'ar' ? 'عادية' : 'Normal'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        {language === 'ar' ? 'تأثير طبيعي على سير العمل، أو يوجد بديل مؤقت.' : "Something isn't working properly."}
                      </div>
                    </div>
                  </div>
                  {(priority === 'Normal' || priority === 'Medium' || priority === 'Low') && (
                    <span className="text-xs sm:text-sm font-semibold text-emerald-800 bg-emerald-100/90 px-3 py-1 rounded-md">
                      {language === 'ar' ? 'تم الاختيار' : 'Selected'}
                    </span>
                  )}
                </button>

                {/* High */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={priority === 'High'}
                  tabIndex={0}
                  onClick={() => setPriority('High')}
                  className={`w-full p-4 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between ${
                    priority === 'High'
                      ? 'bg-amber-50/70 border-amber-500 ring-1 ring-amber-500/40 shadow-2xs'
                      : 'bg-white border-slate-300 hover:border-slate-400 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                      priority === 'High' ? 'bg-amber-500' : 'bg-slate-300'
                    }`} />
                    <div>
                      <div className="text-sm sm:text-base font-bold text-slate-900">
                        {language === 'ar' ? 'أولوية عالية' : 'High'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        {language === 'ar' ? 'تؤثر على مواعيد العمل وهناك تعطيل جزئي.' : 'This is affecting your work.'}
                      </div>
                    </div>
                  </div>
                  {priority === 'High' && (
                    <span className="text-xs sm:text-sm font-semibold text-amber-800 bg-amber-100/90 px-3 py-1 rounded-md">
                      {language === 'ar' ? 'تم الاختيار' : 'Selected'}
                    </span>
                  )}
                </button>

                {/* Urgent */}
                <button
                  type="button"
                  role="radio"
                  aria-checked={priority === 'Urgent'}
                  tabIndex={0}
                  onClick={() => setPriority('Urgent')}
                  className={`w-full p-4 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between ${
                    priority === 'Urgent'
                      ? 'bg-rose-50/70 border-rose-500 ring-1 ring-rose-500/40 shadow-2xs'
                      : 'bg-white border-slate-300 hover:border-slate-400 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                      priority === 'Urgent' ? 'bg-rose-500' : 'bg-slate-300'
                    }`} />
                    <div>
                      <div className="text-sm sm:text-base font-bold text-slate-900">
                        {language === 'ar' ? 'عاجل جداً' : 'Urgent'}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        {language === 'ar' ? 'توقف كامل للعمل، أو عطل بخط إنتاج وشحن.' : 'You cannot continue working.'}
                      </div>
                    </div>
                  </div>
                  {priority === 'Urgent' && (
                    <span className="text-xs sm:text-sm font-semibold text-rose-800 bg-rose-100/90 px-3 py-1 rounded-md">
                      {language === 'ar' ? 'تم الاختيار' : 'Selected'}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Reassurance Note */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 text-xs sm:text-sm text-slate-600 leading-relaxed">
              <span className="font-semibold text-slate-800 block mb-0.5">
                {language === 'ar' ? 'دعم فني فوري ومباشر' : 'Quick IT Support'}
              </span>
              {language === 'ar'
                ? 'بمجرد إرسال البلاغ، يتم إشعار مهندس الدعم الفني فوراً والبدء في المعالجة بحسب درجة الأولوية.'
                : 'Once submitted, an IT technician is immediately notified and will attend to your request based on the urgency level.'}
            </div>
          </div>

        </div>

        {/* ROW 3: ACTION BAR */}
        <div className="px-6 py-4 sm:px-7 sm:py-4.5 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#C5A059]" />
            <span>{t('brand.company')} — {t('brand.product')}</span>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isUploadingFile}
            className="h-11 sm:h-12 px-8 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 text-sm sm:text-base font-bold tracking-wide inline-flex items-center justify-center gap-2.5 border border-[#B88D4B]/40 shadow-xs transition-colors duration-150 disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed disabled:shadow-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059] focus-visible:ring-offset-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                <span>{language === 'ar' ? 'جاري الإرسال...' : 'Submitting ticket...'}</span>
              </>
            ) : (
              <>
                <Send className={`w-4 h-4 text-slate-950 ${isRTL ? 'rotate-180' : ''}`} />
                <span>{t('report.submit_btn')}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ReportProblemScreen;
