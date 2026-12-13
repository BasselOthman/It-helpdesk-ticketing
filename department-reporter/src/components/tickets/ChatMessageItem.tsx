import React from 'react';
import { 
  FileText, 
  Download, 
  Loader2, 
  AlertCircle, 
  CheckCheck 
} from 'lucide-react';
import { ChatMessage } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

interface ChatMessageItemProps {
  message: ChatMessage;
  apiBaseUrl: string;
}

export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({
  message,
  apiBaseUrl,
}) => {
  const { language, isRTL, t } = useLanguage();
  const isMe = message.sender_type === 'employee';

  return (
    <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
      <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-500">
        {!isMe && (
          <span className="font-bold text-slate-900 bg-slate-200/80 px-1.5 py-0.2 rounded text-[10px] text-[#080C14]">
            {t('chat.it_badge')}
          </span>
        )}
        <span className="font-semibold text-slate-800">
          {isMe ? (language === 'ar' ? 'أنت' : 'You') : message.sender_name}
        </span>
        <span>&bull;</span>
        <span className="text-slate-400 font-mono text-[10px] ltr-text">
          {message.created_at.includes(' ')
            ? message.created_at.split(' ')[1].substring(0, 5)
            : message.created_at}
        </span>
      </div>

      {/* Bubble */}
      <div
        className={`max-w-[85%] sm:max-w-[70%] p-3 rounded-lg shadow-2xs text-xs leading-relaxed break-words ${
          isMe
            ? isRTL
              ? 'bg-[#C5A059] text-slate-950 font-medium rounded-tl-none'
              : 'bg-[#C5A059] text-slate-950 font-medium rounded-tr-none'
            : isRTL
            ? 'bg-[#080C14] text-white rounded-tr-none border border-slate-800'
            : 'bg-[#080C14] text-white rounded-tl-none border border-slate-800'
        }`}
      >
        <p className="whitespace-pre-line">{message.message_content}</p>

        {/* Attachments inside bubble */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="mt-2 space-y-1.5 border-t pt-1.5 border-black/10">
            {message.attachments.map(att => {
              const isImage = att.mime_type.startsWith('image/');
              const fileUrl = `${apiBaseUrl}${att.url}`;

              return (
                <div key={att.id} className="pt-1">
                  {isImage ? (
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded overflow-hidden border border-black/20 hover:opacity-95"
                    >
                      <img
                        src={fileUrl}
                        alt={att.original_filename}
                        className="max-h-48 w-auto rounded object-contain bg-black/5"
                      />
                    </a>
                  ) : (
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`flex items-center gap-2 p-2 rounded text-xs font-semibold ${
                        isMe
                          ? 'bg-black/10 hover:bg-black/15 text-slate-900'
                          : 'bg-white/10 hover:bg-white/15 text-slate-100'
                      }`}
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span className="truncate flex-1">{att.original_filename}</span>
                      <Download className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Message Status indicator */}
      {isMe && (
        <div className="flex items-center gap-1 mt-0.5 px-1 text-[10px] text-slate-400">
          {message.status === 'sending' ? (
            <span className="flex items-center gap-1 text-slate-400">
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
              <span>{language === 'ar' ? 'جاري الإرسال...' : 'Sending...'}</span>
            </span>
          ) : message.status === 'failed' ? (
            <span className="text-rose-600 font-semibold flex items-center gap-1">
              <AlertCircle className="w-2.5 h-2.5" />
              <span>{language === 'ar' ? 'تعذر الإرسال' : 'Failed to deliver'}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1 text-slate-500 font-mono">
              <CheckCheck className="w-3 h-3 text-[#B88D4B]" />
              <span>{t('tickets.delivered')}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
