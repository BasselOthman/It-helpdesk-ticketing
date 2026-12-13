import React from 'react';
import { 
  CheckCircle2, 
  PlusCircle, 
  Clock, 
  User, 
  Building2, 
  Laptop, 
  AlertTriangle,
  Radio,
  Tag,
  FileText,
  MessageSquare,
  ArrowRight
} from 'lucide-react';
import { DepartmentReportSuccess } from '../types';
import { useLanguage } from '../context/LanguageContext';

interface SuccessScreenProps {
  reportData: DepartmentReportSuccess;
  onReportAnother: () => void;
  onGoToChat: (ticketIdOrCode: string) => void;
}

export const SuccessScreen: React.FC<SuccessScreenProps> = ({
  reportData,
  onReportAnother,
  onGoToChat,
}) => {
  const { language, isRTL, t, tDept, tDevice, tPriority, tStatus } = useLanguage();
  const displayTicketCode = reportData.ticket_code || `#${reportData.task_number}`;
  const targetId = reportData.task_id || reportData.ticket_code || String(reportData.task_number);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 w-full">
      <div className="bg-white rounded-lg border border-slate-200/90 shadow-sm overflow-hidden">
        
        {/* Header Banner */}
        <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center gap-3 bg-emerald-50/60">
          <div className="w-9 h-9 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">
              {t('success.title')}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {t('success.subtitle')}
            </p>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 space-y-4">
          
          {/* Ticket Number & Live Status Box */}
          <div className="p-4 rounded-md bg-[#FAF8F5] border border-[#DFC58E]/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="block text-xs font-semibold text-[#936E3A]">
                {t('success.ticket_code')}
              </span>
              <span className="text-2xl font-bold font-mono text-[#0B111F] tracking-tight block mt-0.5 ltr-text">
                {displayTicketCode}
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5">
                {t('brand.company')} — {t('brand.product')}
              </span>
            </div>

            <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-white border border-[#DFC58E]/60 text-xs shadow-2xs">
              <Radio className="w-3.5 h-3.5 text-[#C5A059] animate-pulse" />
              <span className="text-slate-500 font-medium">{language === 'ar' ? 'الحالة:' : 'Status:'}</span>
              <span className="font-semibold text-slate-900">{tStatus('New')}</span>
            </div>
          </div>

          {/* Quick Chat Banner Callout */}
          <div className="p-3.5 rounded-lg bg-[#FAF5EB] border border-[#DFC58E] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-md bg-[#0B111F] text-[#C5A059] flex items-center justify-center shrink-0 border border-[#DFC58E]/50">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-900 block">
                  {language === 'ar' ? 'هل تود التواصل مباشرة مع مهندس الدعم الفني؟' : 'Need to speak directly with the IT technician?'}
                </span>
                <span className="text-[11px] text-slate-600 block mt-0.5">
                  {language === 'ar' ? 'لكل تذكرة قناة محادثة فورية مخصصة مع فريق الدعم.' : 'Every ticket has an instant real-time conversation line with IT Support.'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGoToChat(targetId)}
              className="h-8 px-3.5 rounded-md bg-[#0B111F] hover:bg-slate-800 text-[#C5A059] text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer border border-[#DFC58E]/50 shrink-0"
            >
              <span>{language === 'ar' ? 'فتح المحادثة' : 'Open Chat'}</span>
              <ArrowRight className={`w-3.5 h-3.5 ${isRTL ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Ticket Metadata Table */}
          <div className="rounded-md border border-slate-200 overflow-hidden text-xs">
            <table className="w-full text-left border-collapse">
              <tbody>
                <tr className="border-b border-slate-100 bg-white">
                  <td className="py-2.5 px-3.5 font-medium text-slate-500 w-36 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" /> 
                    <span>{t('report.emp_name')}</span>
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                    {reportData.emp_name}
                  </td>
                </tr>

                <tr className="border-b border-slate-100 bg-slate-50/50">
                  <td className="py-2.5 px-3.5 font-medium text-slate-500 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" /> 
                    <span>{t('report.department')}</span>
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                    {tDept(reportData.department)}
                  </td>
                </tr>

                <tr className="border-b border-slate-100 bg-white">
                  <td className="py-2.5 px-3.5 font-medium text-slate-500 flex items-center gap-1.5">
                    <Laptop className="w-3.5 h-3.5 text-slate-400" /> 
                    <span>{t('report.device_type')}</span>
                  </td>
                  <td className="py-2.5 px-3.5 font-medium text-slate-900">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{tDevice(reportData.device_type)}</span>
                      {reportData.asset_id && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono font-semibold text-[11px] bg-slate-100 text-slate-800 border border-slate-300 ltr-text">
                          <Tag className="w-3 h-3 text-slate-500" />
                          <span>Asset ID: {reportData.asset_id}</span>
                        </span>
                      )}
                    </div>
                  </td>
                </tr>

                <tr className="border-b border-slate-100 bg-slate-50/50">
                  <td className="py-2.5 px-3.5 font-medium text-slate-500 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-slate-400" /> 
                    <span>{t('report.priority')}</span>
                  </td>
                  <td className="py-2.5 px-3.5 font-medium text-slate-900">
                    <span className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold ${
                      reportData.priority === 'Urgent' 
                        ? 'bg-rose-50 text-rose-700 border border-rose-200' 
                        : reportData.priority === 'High'
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {tPriority(reportData.priority)}
                    </span>
                  </td>
                </tr>

                <tr className="border-b border-slate-100 bg-white">
                  <td className="py-2.5 px-3.5 font-medium text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" /> 
                    <span>{language === 'ar' ? 'تاريخ ووقت الإرسال' : 'Submitted at'}</span>
                  </td>
                  <td className="py-2.5 px-3.5 font-medium text-slate-800 font-mono ltr-text">
                    {reportData.date}
                  </td>
                </tr>

                <tr className="bg-slate-50/50">
                  <td className="py-2.5 px-3.5 font-medium text-slate-500 align-top flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-400" /> 
                    <span>{t('report.problem_title')}</span>
                  </td>
                  <td className="py-2.5 px-3.5 font-medium text-slate-900">
                    <div className="font-semibold text-slate-900">{reportData.problem_title}</div>
                    {reportData.problem_description && reportData.problem_description !== reportData.problem_title && (
                      <div className="text-slate-600 mt-1 whitespace-pre-line text-xs leading-relaxed bg-white p-2.5 rounded border border-slate-200">
                        {reportData.problem_description}
                      </div>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Broadcast confirmation note */}
          <p className="text-xs text-slate-500 leading-relaxed">
            {t('success.keep_ref')}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {t('brand.company')} • {t('brand.product')}
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onReportAnother}
              className="h-10 px-4 rounded-md bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 border border-slate-300 shadow-2xs transition-colors cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{t('success.report_another')}</span>
            </button>
            <button
              type="button"
              onClick={() => onGoToChat(targetId)}
              className="h-10 px-5 rounded-md bg-[#0B111F] hover:bg-slate-800 text-[#C5A059] text-xs font-bold inline-flex items-center justify-center gap-2 border border-[#DFC58E]/60 shadow-xs transition-colors cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-[#C5A059]" />
              <span>{t('success.view_tickets')}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

export default SuccessScreen;
