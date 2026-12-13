import React, { useRef, useEffect } from 'react';
import { 
  ArrowLeft, 
  RefreshCw, 
  MessageSquare, 
  Loader2, 
  AlertCircle, 
  Paperclip, 
  X, 
  Send,
  ExternalLink
} from 'lucide-react';
import { MyTicketItem, ChatMessage } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { ChatMessageItem } from './ChatMessageItem';

interface TicketChatViewProps {
  ticket: MyTicketItem | null;
  messages: ChatMessage[];
  isLoadingMessages: boolean;
  messageInput: string;
  isSending: boolean;
  attachedFile: File | null;
  chatError: string | null;
  apiBaseUrl: string;
  onBackToList: () => void;
  onRefreshMessages: () => void;
  onMessageInputChange: (val: string) => void;
  onFileSelect: (file: File | null) => void;
  onSendMessage: (e: React.FormEvent) => void;
  onClearError: () => void;
}

export const TicketChatView: React.FC<TicketChatViewProps> = ({
  ticket,
  messages,
  isLoadingMessages,
  messageInput,
  isSending,
  attachedFile,
  chatError,
  apiBaseUrl,
  onBackToList,
  onRefreshMessages,
  onMessageInputChange,
  onFileSelect,
  onSendMessage,
  onClearError,
}) => {
  const { language, isRTL, t, tDevice, tStatus } = useLanguage();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll messages to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <div
      className={`flex-1 flex flex-col bg-white overflow-hidden ${
        !ticket ? 'hidden lg:flex' : 'flex'
      }`}
    >
      {ticket ? (
        <>
          {/* Conversation Header */}
          <div className="p-3.5 sm:p-4 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={onBackToList}
                className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded cursor-pointer"
                title={t('action.back')}
              >
                <ArrowLeft className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 ltr-text">
                    {ticket.ticket_code || `#${ticket.task_number}`}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                      ticket.status === 'Completed'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : ticket.status === 'In Progress'
                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {tStatus(ticket.status)}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {tDevice(ticket.device_type)}{' '}
                    {ticket.asset_id ? `(${ticket.asset_id})` : ''}
                  </span>
                </div>

                <h1 className="text-sm font-bold text-slate-900 truncate mt-0.5">
                  {ticket.problem_title || ticket.issue}
                </h1>
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-2 text-right">
              <button
                onClick={onRefreshMessages}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                title={t('tickets.refresh')}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoadingMessages ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>

          {/* Problem Original Description Banner */}
          <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs text-slate-700 leading-relaxed space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  {language === 'ar' ? 'وصف المشكلة المسجل:' : 'Reported Issue:'}
                </span>
                <p className="line-clamp-2 text-slate-800">{ticket.issue}</p>
              </div>
              {ticket.status === 'Completed' && (
                <div className="shrink-0 bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded text-[11px] font-semibold border border-emerald-200">
                  &#10003; {language === 'ar' ? 'تم حل المشكلة وإغلاق التذكرة' : 'Issue Resolved'}
                </div>
              )}
            </div>

            {ticket.status === 'Completed' && (ticket.how_it_was_resolved || ticket.resolution_attachment_path) && (
              <div className="bg-emerald-50/90 border border-emerald-200 rounded-md p-2.5 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block">
                  {t('tickets.resolution_title')}:
                </span>
                {ticket.how_it_was_resolved && (
                  <p className="text-xs text-emerald-950 whitespace-pre-line">{ticket.how_it_was_resolved}</p>
                )}
                {ticket.resolution_attachment_path && (() => {
                  const fileUrl = `${apiBaseUrl}${ticket.resolution_attachment_path}`;
                  const isImage = /\.(png|jpe?g|gif|webp|bmp)$/i.test(ticket.resolution_attachment_path);
                  return (
                    <div className="pt-1 space-y-1.5">
                      {isImage && (
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block rounded overflow-hidden border border-emerald-200 bg-white hover:opacity-95"
                        >
                          <img
                            src={fileUrl}
                            alt={ticket.resolution_attachment_filename || 'Resolution attachment'}
                            className="max-h-36 w-auto object-contain"
                          />
                        </a>
                      )}
                      <div>
                        <a
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white text-emerald-800 border border-emerald-300 text-[11px] font-semibold hover:bg-emerald-100/60 transition-colors"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>{ticket.resolution_attachment_filename || (language === 'ar' ? 'معاينة مرفق الحل' : 'View Resolution File')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Message Stream */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF8F5]/40">
            {isLoadingMessages ? (
              <div className="h-full flex flex-col items-center justify-center text-xs text-slate-400 space-y-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#C5A059]" />
                <p>{t('chat.connecting')}</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                  <MessageSquare className="w-5 h-5 text-[#C5A059]" />
                </div>
                <h3 className="text-xs font-bold text-slate-800">{t('tickets.chat_heading')}</h3>
                <p className="text-xs text-slate-500 max-w-sm">
                  {t('chat.no_messages')}
                </p>
              </div>
            ) : (
              messages.map(msg => (
                <ChatMessageItem
                  key={msg.id || msg.client_message_id}
                  message={msg}
                  apiBaseUrl={apiBaseUrl}
                />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Error banner if message failed */}
          {chatError && (
            <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
              <span className="flex-1">{chatError}</span>
              <button onClick={onClearError} className="text-rose-500 hover:text-rose-800">
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Attached file chip */}
          {attachedFile && (
            <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2 truncate">
                <Paperclip className="w-3.5 h-3.5 text-[#C5A059]" />
                <span className="font-semibold text-slate-800 truncate">{attachedFile.name}</span>
                <span className="text-slate-500 text-[10px]">
                  ({Math.round(attachedFile.size / 1024)} KB)
                </span>
              </div>
              <button
                onClick={() => onFileSelect(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
                title={t('report.remove_file')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Message Input Box */}
          <form onSubmit={onSendMessage} className="p-3 border-t border-slate-200 bg-white shrink-0">
            <div className="flex items-center gap-2">
              <input
                type="file"
                ref={fileInputRef}
                onChange={e => {
                  if (e.target.files && e.target.files[0]) {
                    onFileSelect(e.target.files[0]);
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending}
                className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                title={t('report.attachment')}
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={messageInput}
                onChange={e => onMessageInputChange(e.target.value)}
                disabled={isSending}
                className="flex-1 bg-slate-50 border border-slate-300 rounded-md px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
              />

              <button
                type="submit"
                disabled={isSending || (!messageInput.trim() && !attachedFile)}
                className="px-3.5 py-2 bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 font-bold text-xs rounded-md shadow-xs transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className={`w-3.5 h-3.5 ${isRTL ? 'rotate-180' : ''}`} />
                )}
                <span>{t('tickets.send')}</span>
              </button>
            </div>
          </form>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
            <MessageSquare className="w-6 h-6 text-[#C5A059]" />
          </div>
          <h3 className="text-sm font-bold text-slate-700">{t('tickets.select_to_chat')}</h3>
          <p className="text-xs text-slate-500 max-w-sm mt-1">
            {language === 'ar'
              ? 'اختر أي تذكرة من القائمة الجانبية للتواصل فورياً مع فريق الدعم الفني ومتابعة الإجراءات.'
              : 'Choose any ticket from your queue to open an active direct dialogue with IT specialists.'}
          </p>
        </div>
      )}
    </div>
  );
};
