import React from 'react';
import { Laptop } from 'lucide-react';
import { MyTicketItem } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

interface TicketCardProps {
  ticket: MyTicketItem;
  isSelected: boolean;
  onClick: () => void;
}

export const TicketCard: React.FC<TicketCardProps> = ({
  ticket,
  isSelected,
  onClick,
}) => {
  const { language, isRTL, tDevice, tStatus } = useLanguage();
  const hasUnread = ticket.unread_messages > 0;
  const isResolved = ticket.status === 'Completed';

  return (
    <div
      onClick={onClick}
      className={`p-3.5 cursor-pointer transition-all ${
        isRTL ? 'border-r-3' : 'border-l-3'
      } ${isSelected ? 'bg-white border-[#C5A059] shadow-xs' : 'border-transparent hover:bg-slate-100/60'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 ltr-text">
            {ticket.ticket_code || `#${ticket.task_number}`}
          </span>
          {hasUnread && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#C5A059] text-slate-950 shadow-xs animate-pulse">
              {ticket.unread_messages} {language === 'ar' ? 'جديد' : 'new'}
            </span>
          )}
        </div>

        <span
          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
            isResolved
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : ticket.status === 'In Progress'
              ? 'bg-blue-50 text-blue-800 border border-blue-200'
              : 'bg-amber-50 text-amber-800 border border-amber-200'
          }`}
        >
          {tStatus(ticket.status)}
        </span>
      </div>

      <h3 className="text-xs font-bold text-slate-800 mt-1.5 line-clamp-1">
        {ticket.problem_title || ticket.issue}
      </h3>

      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2">
        <span className="flex items-center gap-1">
          <Laptop className="w-3 h-3 text-slate-400" />
          <span>{tDevice(ticket.device_type)}</span>
        </span>
        <span className="ltr-text">{ticket.date}</span>
      </div>

      {ticket.last_message && (
        <div className="mt-2 text-[11px] text-slate-600 line-clamp-1 italic bg-slate-50 px-2 py-1 rounded border border-slate-200/60 flex items-center gap-1">
          <span className="font-semibold text-slate-700 not-italic">
            {ticket.last_message.sender_type === 'it_staff'
              ? language === 'ar'
                ? 'الدعم الفني:'
                : 'IT Desk:'
              : language === 'ar'
              ? 'أنت:'
              : 'You:'}
          </span>
          <span>
            {ticket.last_message.message_content ||
              (language === 'ar' ? '[مرفق]' : '[Attachment]')}
          </span>
        </div>
      )}
    </div>
  );
};
