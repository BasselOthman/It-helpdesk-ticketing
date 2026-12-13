import React, { useState, useEffect } from 'react';
import {
  Mail,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
  Eye,
  EyeOff,
  Send
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useLanguage } from '../../context/LanguageContext';
import { EmailOutboxItem, FeedbackMessage } from './types';

interface EmailTabProps {
  serverHost: string;
  serverPort: string;
  getAuthHeaders?: () => Record<string, string>;
}

export const EmailTab: React.FC<EmailTabProps> = ({ serverHost, serverPort, getAuthHeaders: propGetAuthHeaders }) => {
  const { getAuthHeaders: contextGetAuthHeaders } = useApp();
  const getHeaders = propGetAuthHeaders || contextGetAuthHeaders;
  const { language, isRTL } = useLanguage();
  const isArabic = language === 'ar';

  // Email Configuration state
  const [smtpHost, setSmtpHost] = useState('smtp.office365.com');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecurity, setSmtpSecurity] = useState('STARTTLS');
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [hasPasswordStored, setHasPasswordStored] = useState(false);
  const [showPasswordInput, setShowPasswordInput] = useState(false);
  const [fromName, setFromName] = useState('IT Support Desk');
  const [fromEmail, setFromEmail] = useState('it.support@example.com');
  const [managementRecipientEmail, setManagementRecipientEmail] = useState('manager@example.com');
  const [emailIsEnabled, setEmailIsEnabled] = useState(false);
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(null);

  const [isSavingEmailConfig, setIsSavingEmailConfig] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<FeedbackMessage | null>(null);

  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{ success: boolean; message: string } | null>(null);

  const [isSendingMockTicket, setIsSendingMockTicket] = useState(false);
  const [mockTicketResult, setMockTicketResult] = useState<{ success: boolean; message: string } | null>(null);

  const [outboxItems, setOutboxItems] = useState<EmailOutboxItem[]>([]);
  const [isLoadingOutbox, setIsLoadingOutbox] = useState(false);

  const fetchEmailConfig = async () => {
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/email/config`, {
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        setSmtpHost(data.smtp_host || 'smtp.office365.com');
        setSmtpPort(data.smtp_port || 587);
        setSmtpSecurity(data.smtp_security || 'STARTTLS');
        setSmtpUsername(data.smtp_username || '');
        setHasPasswordStored(data.has_password);
        setFromName(data.from_name || 'IT Support Desk');
        setFromEmail(data.from_email || 'it.support@example.com');
        setManagementRecipientEmail(data.management_recipient_email || 'manager@example.com');
        setEmailIsEnabled(data.is_enabled || false);
        setLastTestedAt(data.last_tested_at || null);
      }
    } catch {
      // Ignored
    }
  };

  const fetchEmailOutbox = async () => {
    setIsLoadingOutbox(true);
    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/email/outbox`, {
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        setOutboxItems(data);
      }
    } catch {
      // Ignored
    } finally {
      setIsLoadingOutbox(false);
    }
  };

  useEffect(() => {
    fetchEmailConfig();
    fetchEmailOutbox();
  }, [serverHost, serverPort]);

  const handleSaveEmailConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingEmailConfig(true);
    setEmailFeedback(null);

    const payload: any = {
      smtp_host: smtpHost.trim(),
      smtp_port: Number(smtpPort),
      smtp_security: smtpSecurity,
      smtp_username: smtpUsername.trim(),
      from_name: fromName.trim(),
      from_email: fromEmail.trim(),
      management_recipient_email: managementRecipientEmail.trim(),
      is_enabled: emailIsEnabled,
    };

    if (smtpPassword.trim()) {
      payload.smtp_password = smtpPassword.trim();
    }

    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/email/config`, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setEmailFeedback({ type: 'success', message: 'Email configuration successfully updated.' });
        setSmtpPassword('');
        fetchEmailConfig();
      } else {
        const err = await res.json().catch(() => ({}));
        setEmailFeedback({ type: 'error', message: err.detail || 'Failed to save configuration.' });
      }
    } catch {
      setEmailFeedback({ type: 'error', message: 'Network error saving configuration.' });
    } finally {
      setIsSavingEmailConfig(false);
      setTimeout(() => setEmailFeedback(null), 5000);
    }
  };

  const handleTestEmailConnection = async () => {
    setIsTestingEmail(true);
    setTestEmailResult(null);

    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/email/test-connection`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          smtp_host: smtpHost.trim(),
          smtp_port: Number(smtpPort),
          smtp_security: smtpSecurity,
          smtp_username: smtpUsername.trim(),
          smtp_password: smtpPassword.trim() || undefined,
          from_email: fromEmail.trim(),
          test_recipient_email: managementRecipientEmail.trim(),
        }),
      });

      const data = await res.json();
      setTestEmailResult({
        success: data.success,
        message: data.message || (data.success ? 'SMTP connection test succeeded.' : 'Connection test failed.'),
      });
      fetchEmailConfig();
    } catch {
      setTestEmailResult({
        success: false,
        message: 'Could not connect to central server to run test.',
      });
    } finally {
      setIsTestingEmail(false);
    }
  };

  const handleRetryEmail = async (id: string) => {
    try {
      const headers = getHeaders ? getHeaders() : {};
      await fetch(`http://${serverHost}:${serverPort}/api/admin/email/outbox/${id}/retry`, {
        method: 'POST',
        headers,
      });
      fetchEmailOutbox();
    } catch {
      // Ignored
    }
  };

  const handleSendMockTicketEmail = async () => {
    setIsSendingMockTicket(true);
    setMockTicketResult(null);

    try {
      const headers = getHeaders ? getHeaders() : {};
      const res = await fetch(`http://${serverHost}:${serverPort}/api/admin/email/send-test-ticket`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMockTicketResult({
          success: true,
          message: isArabic
            ? `تم إرسال بريد التذكرة التجريبية بنجاح إلى ${data.recipient || managementRecipientEmail}`
            : (data.message || `Test mock ticket email sent to ${data.recipient || managementRecipientEmail}`),
        });
        fetchEmailConfig();
        fetchEmailOutbox();
      } else {
        setMockTicketResult({
          success: false,
          message: data.detail || (isArabic ? 'فشل إرسال البريد التجريبي.' : 'Failed to send mock ticket email.'),
        });
      }
    } catch {
      setMockTicketResult({
        success: false,
        message: isArabic
          ? 'تعذر الاتصال بالخادم لإرسال البريد التجريبي.'
          : 'Could not connect to central server to send test email.',
      });
    } finally {
      setIsSendingMockTicket(false);
    }
  };

  return (
    <div className={`space-y-5 ${isRTL ? 'text-right' : 'text-left'}`}>
      {/* Email Server Configuration Card */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-3">
          <div className="space-y-0.5">
            <div className={`flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <Mail className="w-4 h-4 text-[#C5A059]" />
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                {isArabic ? 'إعدادات إرسال بريد تقرير الإنجاز الآلي (حساب الدعم الفني والموظف)' : 'Automated Resolution Email Settings (IT Account & Employee)'}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {isArabic 
                ? 'عند إغلاق أي تذكرة، يرسل النظام إيميلين آلياً: الأول لحساب الـ IT المحدد أدناه، والثاني للموظف مقدم البلاغ إذا كان بريده مسجلاً.' 
                : 'On ticket resolution, 2 emails are sent: 1 to the IT account specified below, and 1 to the employee if their email is registered.'}
            </p>
          </div>

          {lastTestedAt && (
            <div className="text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1 rounded border border-slate-200">
              {isArabic ? 'آخر فحص:' : 'Last Tested:'} <strong className="text-slate-800">{lastTestedAt}</strong>
            </div>
          )}
        </div>

        {/* Handshake Test Result Banner */}
        {testEmailResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              testEmailResult.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {testEmailResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{testEmailResult.message}</span>
            </div>
            <button onClick={() => setTestEmailResult(null)} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Mock Ticket Email Result Banner */}
        {mockTicketResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              mockTicketResult.success
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {mockTicketResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{mockTicketResult.message}</span>
            </div>
            <button onClick={() => setMockTicketResult(null)} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Feedback Alert */}
        {emailFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              emailFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {emailFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{emailFeedback.message}</span>
          </div>
        )}

        <form onSubmit={handleSaveEmailConfig} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* SMTP Host */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isArabic ? 'خادم البريد (SMTP Host)' : 'SMTP Server Host'} <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={smtpHost}
                onChange={e => setSmtpHost(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
                required
              />
            </div>

            {/* Port */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isArabic ? 'منفذ خادم البريد (Port)' : 'SMTP Port'} <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                value={smtpPort}
                onChange={e => setSmtpPort(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
                required
              />
            </div>

            {/* Security */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isArabic ? 'بروتوكول التشفير' : 'Encryption Protocol'} <span className="text-rose-500">*</span>
              </label>
              <select
                value={smtpSecurity}
                onChange={e => setSmtpSecurity(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
              >
                <option value="STARTTLS">{isArabic ? 'STARTTLS (منفذ 587 - قياسي لـ M365 وExchange)' : 'STARTTLS (Port 587 - Standard M365/Exchange)'}</option>
                <option value="SSL">{isArabic ? 'SSL / TLS (منفذ 465)' : 'SSL / TLS (Port 465)'}</option>
                <option value="None">{isArabic ? 'بدون تشفير (مرحل داخلي LAN)' : 'None / Plain (Internal LAN Relay)'}</option>
              </select>
            </div>

            {/* Username */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isArabic ? 'اسم المستخدم / حساب البريد' : 'SMTP Username / Account'}
              </label>
              <input
                type="text"
                value={smtpUsername}
                onChange={e => setSmtpUsername(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
              />
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {isArabic ? 'كلمة مرور البريد' : 'SMTP Password'}
                </label>
                {hasPasswordStored && (
                  <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                    {isArabic ? 'كلمة المرور محفوظة' : 'Password Saved'}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPasswordInput ? 'text' : 'password'}
                  value={smtpPassword}
                  onChange={e => setSmtpPassword(e.target.value)}
                  className={`w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white ${
                    isRTL ? 'pl-8' : 'pr-8'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPasswordInput(!showPasswordInput)}
                  className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 ${
                    isRTL ? 'left-2.5' : 'right-2.5'
                  }`}
                >
                  {showPasswordInput ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* From Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isArabic ? 'اسم المرسل الظاهر' : 'From Display Name'} <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={fromName}
                onChange={e => setFromName(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
                required
              />
            </div>

            {/* From Email */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isArabic ? 'عنوان بريد المرسل' : 'From Email Address'} <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                value={fromEmail}
                onChange={e => setFromEmail(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
                required
              />
            </div>

            {/* IT Account Recipient (Single Address) */}
            <div className="md:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {isArabic ? 'عنوان البريد الإلكتروني لحساب الـ IT / الإدارة' : 'IT Account / Management Recipient Email Address'} <span className="text-rose-500">*</span>
                </label>
                <span className="text-[10px] text-[#8C6228] font-bold uppercase tracking-wider">
                  {isArabic ? 'وجهة بريد الـ IT المعتمدة (Email 1)' : 'Designated IT Outbox (Email 1)'}
                </span>
              </div>
              <input
                type="email"
                value={managementRecipientEmail}
                onChange={e => setManagementRecipientEmail(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
                required
              />
              <p className="text-[11px] text-slate-500 mt-1">
                {isArabic
                  ? 'يتم إرسال الإيميل الأول لهذا الحساب. ويتم إرسال الإيميل الثاني لبريد الموظف تلقائياً إذا كان مسجلاً لديه بريد.'
                  : 'Email 1 is sent to this IT account. Email 2 is automatically sent to the employee if their email is available in the system.'}
              </p>
            </div>
          </div>

          {/* Enable Toggle & Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-200">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={emailIsEnabled}
                onChange={e => setEmailIsEnabled(e.target.checked)}
                className="w-4 h-4 text-[#C5A059] rounded border-slate-300 focus:ring-[#C5A059]"
              />
              <span className="text-xs font-bold text-slate-800">
                {isArabic
                  ? 'تفعيل إرسال إشعارات الإنجاز للإدارة عند إغلاق التذاكر'
                  : 'Enable Production Management Resolution Emails'}
              </span>
            </label>

            <div className={`flex items-center gap-2 flex-wrap ${isRTL ? 'flex-row-reverse' : ''}`}>
              {/* Handshake test button */}
              <button
                type="button"
                onClick={handleTestEmailConnection}
                disabled={isTestingEmail}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isTestingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>{isArabic ? 'اختبار الاتصال (Handshake)' : 'Test SMTP Connection'}</span>
              </button>

              {/* Send Mock Ticket Test Mail Button */}
              <button
                type="button"
                onClick={handleSendMockTicketEmail}
                disabled={isSendingMockTicket || !smtpHost || !managementRecipientEmail}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
                title={isArabic ? 'إرسال بريد إلكتروني تجريبي بتنسيق تذكرة محلولة للإدارة' : 'Send a realistic mock resolved ticket email to management'}
              >
                {isSendingMockTicket ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                ) : (
                  <Send className="w-3.5 h-3.5 text-emerald-700" />
                )}
                <span>{isArabic ? 'إرسال بريد تجريبي (تذكرة تجريبية)' : 'Send Test Mail (Mock Ticket)'}</span>
              </button>

              {/* Save Configuration Button */}
              <button
                type="submit"
                disabled={isSavingEmailConfig}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isSavingEmailConfig && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isArabic ? 'حفظ إعدادات البريد' : 'Save Email Configuration'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Email Outbox & Delivery History */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
          <div className="space-y-0.5">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              {isArabic ? 'سجل البريد الصادر وحالة التسليم' : 'Management Resolution Email Queue & Delivery Log'}
            </h3>
          </div>

          <button
            onClick={fetchEmailOutbox}
            disabled={isLoadingOutbox}
            className="flex items-center gap-1 px-2.5 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded text-xs transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOutbox ? 'animate-spin' : ''}`} />
            <span>{isArabic ? 'تحديث السجل' : 'Refresh Log'}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full text-xs ${isRTL ? 'text-right' : 'text-left'}`}>
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase tracking-wider bg-slate-50/50">
                <th className="py-2.5 px-3">{isArabic ? 'الموضوع / المعرف' : 'Subject / Event'}</th>
                <th className="py-2.5 px-3">{isArabic ? 'المستلم' : 'Recipient'}</th>
                <th className="py-2.5 px-3">{isArabic ? 'الحالة' : 'Status'}</th>
                <th className="py-2.5 px-3">{isArabic ? 'وقت الإدراج' : 'Queued At'}</th>
                <th className="py-2.5 px-3">{isArabic ? 'وقت الإرسال' : 'Sent At'}</th>
                <th className="py-2.5 px-3 text-center">{isArabic ? 'المحاولات' : 'Retries'}</th>
                <th className={`py-2.5 px-3 ${isRTL ? 'text-left' : 'text-right'}`}>{isArabic ? 'الإجراءات' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoadingOutbox ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin mx-auto text-[#C5A059] mb-1" />
                    <span>{isArabic ? 'جاري تحميل سجل الصادر...' : 'Loading outbox history...'}</span>
                  </td>
                </tr>
              ) : outboxItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {isArabic ? 'لا توجد رسائل مسجلة في صندوق الصادر حالياً.' : 'No resolution emails recorded in the outbox yet.'}
                  </td>
                </tr>
              ) : (
                outboxItems.map(item => {
                  const isSent = item.status === 'sent';
                  const isFailed = item.status.startsWith('failed');

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-slate-800 block truncate max-w-xs" title={item.subject}>
                          {item.subject}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono block">
                          Event: {item.resolution_event_id}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">{item.recipient_email}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            isSent
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : isFailed
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {isSent ? (isArabic ? 'تم الإرسال' : 'Sent') : isFailed ? (isArabic ? 'فشل' : 'Failed') : (isArabic ? 'قيد الانتظار' : 'Pending')}
                        </span>
                        {item.last_error && (
                          <span
                            className="text-[10px] text-rose-600 block mt-0.5 truncate max-w-xs"
                            title={item.last_error}
                          >
                            {item.last_error}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">{item.created_at}</td>
                      <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">{item.sent_at || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-center text-slate-600">
                        {item.retry_count} / {item.max_retries}
                      </td>
                      <td className={`py-2.5 px-3 ${isRTL ? 'text-left' : 'text-right'}`}>
                        {isFailed && (
                          <button
                            onClick={() => handleRetryEmail(item.id)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold transition-colors cursor-pointer"
                          >
                            {isArabic ? 'إعادة الإرسال' : 'Retry Now'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
