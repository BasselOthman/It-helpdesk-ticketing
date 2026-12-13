import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  MessageSquare, 
  Send, 
  Paperclip, 
  X, 
  FileText, 
  Download, 
  Loader2, 
  AlertCircle, 
  RefreshCw,
  CheckCheck,
  User,
  Shield
} from 'lucide-react';
import { ChatMessage } from '../types';
import { useApp, getApiBaseUrl } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';

interface TicketChatProps {
  taskId: string;
  taskNumber: number;
  ticketCode?: string;
  reporterName?: string;
  department?: string;
  handledBy?: string;
  syncKey?: number;
}

export const TicketChat: React.FC<TicketChatProps> = ({
  taskId,
  reporterName = 'Department Employee',
  department = 'Department',
  handledBy,
  syncKey,
}) => {
  const { workstation, session } = useApp();
  const { language, isRTL, t, tDept } = useLanguage();
  const apiBase = getApiBaseUrl();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [messageInput, setMessageInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const hasLoadedRef = useRef<boolean>(false);

  const activeTechName = session?.user?.name || session?.user?.full_name || workstation.activeEmployee || 'IT Staff';

  // Auth token header helper
  const getAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'X-Technician-Name': activeTechName,
    };
    if (session && session.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    }
    return headers;
  }, [session, activeTechName]);

  // Fetch messages from central backend
  const fetchMessages = useCallback(async (silent: boolean = false) => {
    if (!silent && !hasLoadedRef.current) setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`${apiBase}/api/tasks/${taskId}/messages?tech_name=${encodeURIComponent(activeTechName)}`, {
        headers: getAuthHeaders(),
      });

      if (res.ok) {
        const data: ChatMessage[] = await res.json();
        setMessages(data);
        setIsForbidden(false);
        hasLoadedRef.current = true;

        // Acknowledge read status
        await fetch(`${apiBase}/api/tasks/${taskId}/messages/read?tech_name=${encodeURIComponent(activeTechName)}`, {
          method: 'POST',
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json',
          },
        }).catch(() => {});
      } else {
        const err = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setIsForbidden(true);
          setErrorMsg(null);
        } else {
          setErrorMsg(err.detail || (language === 'ar' ? 'تعذر تحميل سجل المحادثة.' : 'Could not load conversation history.'));
        }
      }
    } catch {
      setErrorMsg(language === 'ar' ? 'خطأ في شبكة الاتصال بخدمة المحادثة.' : 'Network error connecting to chat service.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiBase, taskId, getAuthHeaders, activeTechName, language]);

  // Reset loaded state when switching tickets
  useEffect(() => {
    hasLoadedRef.current = false;
    setMessages([]);
    setIsForbidden(false);
    setErrorMsg(null);
  }, [taskId]);

  // Load on mount or when assignment / syncKey changes
  useEffect(() => {
    fetchMessages();
  }, [fetchMessages, handledBy, syncKey]);

  // Auto-scroll
  const prevCountRef = useRef<number>(0);
  useEffect(() => {
    if (messages.length > prevCountRef.current || prevCountRef.current === 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages]);

  // WebSocket Live Updates
  useEffect(() => {
    let ws: WebSocket;
    let reconnectTimeout: any;

    const resolveWsUrl = () => {
      try {
        const url = new URL(apiBase);
        const protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${protocol}//${url.host}/ws`;
      } catch {
        return 'ws://localhost:8000/ws';
      }
    };

    const connect = () => {
      try {
        ws = new WebSocket(resolveWsUrl());
        wsRef.current = ws;

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            const { event: eventName, data } = payload;

            if (eventName === 'chat.message_created') {
              if (data.ticket_id === taskId) {
                setMessages(prev => {
                  if (prev.some(m => m.id === data.id || (m.client_message_id && m.client_message_id === data.client_message_id))) {
                    return prev.map(m => (m.client_message_id === data.client_message_id ? data : m));
                  }
                  return [...prev, data];
                });

                // Auto mark read if we are in this ticket
                fetch(`${apiBase}/api/tasks/${taskId}/messages/read?tech_name=${encodeURIComponent(activeTechName)}`, {
                  method: 'POST',
                  headers: {
                    ...getAuthHeaders(),
                    'Content-Type': 'application/json',
                  },
                }).catch(() => {});
              }
            } else if (eventName === 'chat.messages_read') {
              if (data.ticket_id === taskId) {
                setMessages(prev =>
                  prev.map(m => (m.sender_type === 'it_staff' ? { ...m, is_read: true } : m))
                );
              }
            }
          } catch (err) {
            console.error('WS message error:', err);
          }
        };

        ws.onclose = () => {
          reconnectTimeout = setTimeout(connect, 3000);
        };
      } catch (err) {
        reconnectTimeout = setTimeout(connect, 3000);
      }
    };

    connect();

    return () => {
      clearTimeout(reconnectTimeout);
      if (wsRef.current) wsRef.current.close();
    };
  }, [apiBase, taskId, getAuthHeaders, activeTechName]);

  // Send message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageInput.trim() && !attachedFile) || isSending) return;

    const text = messageInput.trim();
    const clientMsgId = `cl_tech_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    setIsSending(true);
    setErrorMsg(null);

    // Optimistic IT message
    const optimisticMsg: ChatMessage = {
      id: clientMsgId,
      ticket_id: taskId,
      sender_user_id: session?.user?.username || 'admin',
      sender_name: activeTechName,
      sender_type: 'it_staff',
      message_content: text,
      created_at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: [],
      client_message_id: clientMsgId,
      status: 'sending',
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setMessageInput('');

    try {
      let attachmentIds: string[] = [];

      // Upload attachment if present
      if (attachedFile) {
        const formData = new FormData();
        formData.append('file', attachedFile);

        const uploadRes = await fetch(`${apiBase}/api/tasks/${taskId}/messages/upload?tech_name=${encodeURIComponent(activeTechName)}`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: formData,
        });

        if (!uploadRes.ok) {
          const errData = await uploadRes.json().catch(() => ({}));
          throw new Error(errData.detail || (language === 'ar' ? 'فشل رفع الملف المرفق.' : 'File upload failed'));
        }

        const uploadedAttachment = await uploadRes.json();
        attachmentIds.push(uploadedAttachment.id);
        setAttachedFile(null);
      }

      // Save message in PostgreSQL
      const res = await fetch(`${apiBase}/api/tasks/${taskId}/messages?tech_name=${encodeURIComponent(activeTechName)}`, {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message_content: text,
          client_message_id: clientMsgId,
          attachment_ids: attachmentIds,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || (language === 'ar' ? 'فشل إرسال الرسالة إلى الخادم.' : 'Failed to submit message to server'));
      }

      const confirmedMsg: ChatMessage = await res.json();
      setMessages(prev => prev.map(m => (m.client_message_id === clientMsgId ? confirmedMsg : m)));
    } catch (err: any) {
      setErrorMsg(err.message || (language === 'ar' ? 'تعذر إرسال الرسالة.' : 'Message could not be sent.'));
      setMessages(prev => prev.map(m => (m.client_message_id === clientMsgId ? { ...m, status: 'failed' } : m)));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden flex flex-col h-full flex-1 min-h-0">
      
      {/* Header */}
      <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-[#FAF5EB] border border-[#DFC58E] flex items-center justify-center text-[#8C6228]">
            <MessageSquare className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                {t('chat.title')}
              </h3>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>LAN Live</span>
              </span>
            </div>
            <span className="text-[11px] text-slate-500 block">
              {t('ticket.employee')}: <strong className="text-slate-800">{reporterName}</strong> ({tDept(department)})
            </span>
          </div>
        </div>

        <button
          onClick={() => fetchMessages()}
          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded transition-colors cursor-pointer"
          title={t('action.refresh')}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5 bg-[#FAF8F5]/30 min-h-0">
        {isLoading ? (
          <div className="h-full flex flex-col items-center justify-center text-xs text-slate-400 space-y-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#C5A059]" />
            <p>{t('chat.connecting')}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
            <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <MessageSquare className="w-4 h-4 text-[#C5A059]" />
            </div>
            <h4 className="text-xs font-bold text-slate-800">{t('chat.no_messages')}</h4>
            <p className="text-[11px] text-slate-500 max-w-sm">
              {language === 'ar' ? 'استخدم هذه المحادثة لطلب توضيحات أو صور من الموظف وإطلاعه على خطوات الإصلاح.' : `Use this conversation to request clarification, ask for screenshots, or inform ${reporterName} of technical steps.`}
            </p>
          </div>
        ) : (
          messages.map(msg => {
            const isIt = msg.sender_type === 'it_staff';

            return (
              <div
                key={msg.id || msg.client_message_id}
                className={`flex flex-col ${isIt ? 'items-end' : 'items-start'}`}
              >
                {/* Sender badge & timestamp */}
                <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-500">
                  {isIt ? (
                    <span className="font-bold text-[#8C6228] bg-[#FAF5EB] px-1.5 py-0.2 rounded text-[10px] border border-[#DFC58E]/60 flex items-center gap-1">
                      <Shield className="w-2.5 h-2.5" />
                      <span>{t('chat.it_badge')}</span>
                    </span>
                  ) : (
                    <span className="font-bold text-purple-700 bg-purple-50 px-1.5 py-0.2 rounded text-[10px] border border-purple-200 flex items-center gap-1">
                      <User className="w-2.5 h-2.5" />
                      <span>{t('chat.reporter_badge')}</span>
                    </span>
                  )}
                  <span className="font-semibold text-slate-800">{msg.sender_name}</span>
                  <span>&bull;</span>
                  <span className="text-slate-400 font-mono text-[10px] ltr-text">
                    {msg.created_at.includes(' ') ? msg.created_at.split(' ')[1].substring(0, 5) : msg.created_at}
                  </span>
                </div>

                {/* Message Bubble */}
                <div
                  className={`max-w-[85%] sm:max-w-[75%] p-3 rounded-lg shadow-2xs text-xs leading-relaxed break-words ${
                    isIt
                      ? isRTL
                        ? 'bg-[#080C14] text-white rounded-tl-none border border-slate-800'
                        : 'bg-[#080C14] text-white rounded-tr-none border border-slate-800'
                      : isRTL
                      ? 'bg-white text-slate-900 rounded-tr-none border border-slate-200'
                      : 'bg-white text-slate-900 rounded-tl-none border border-slate-200'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.message_content}</p>

                  {/* Attachments inside bubble */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mt-2 space-y-1.5 border-t pt-1.5 border-slate-200/40">
                      {msg.attachments.map(att => {
                        const isImage = att.mime_type.startsWith('image/');
                        const fileUrl = `${apiBase}${att.url}`;

                        return (
                          <div key={att.id} className="pt-1">
                            {isImage ? (
                              <a
                                href={fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block rounded overflow-hidden border border-slate-700 hover:opacity-95"
                              >
                                <img
                                  src={fileUrl}
                                  alt={att.original_filename}
                                  className="max-h-48 w-auto rounded object-contain bg-black/10"
                                />
                              </a>
                            ) : (
                              <a
                                href={fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`flex items-center gap-2 p-2 rounded text-xs font-semibold ${isIt ? 'bg-white/10 hover:bg-white/15 text-slate-100' : 'bg-slate-100 hover:bg-slate-200 text-slate-800'}`}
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

                {/* Status indicator */}
                {isIt && (
                  <div className="flex items-center gap-1 mt-0.5 px-1 text-[10px] text-slate-400">
                    {msg.status === 'sending' ? (
                      <span className="flex items-center gap-1 text-slate-400">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        <span>{language === 'ar' ? 'جاري الإرسال للموظف...' : 'Sending to employee...'}</span>
                      </span>
                    ) : msg.status === 'failed' ? (
                      <span className="text-rose-600 font-semibold flex items-center gap-1">
                        <AlertCircle className="w-2.5 h-2.5" />
                        <span>{language === 'ar' ? 'فشل الحفظ' : 'Failed to save'}</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-slate-500 font-mono">
                        <CheckCheck className="w-3 h-3 text-[#B88D4B]" />
                        <span>{t('chat.sent')}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error alert */}
      {errorMsg && (
        <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 text-rose-700 text-xs flex items-center gap-2 shrink-0">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
          <span className="flex-1">{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-800 cursor-pointer">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Attached file preview */}
      {attachedFile && (
        <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2 truncate">
            <Paperclip className="w-3.5 h-3.5 text-[#C5A059]" />
            <span className="font-semibold text-slate-800 truncate">{attachedFile.name}</span>
            <span className="text-slate-500 text-[10px] ltr-text">({Math.round(attachedFile.size / 1024)} KB)</span>
          </div>
          <button
            onClick={() => setAttachedFile(null)}
            className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            title={t('action.cancel')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Restricted Access Banner */}
      {isForbidden && (
        <div className="p-3 bg-amber-50 border-t border-amber-200 text-amber-900 text-xs flex items-center gap-2.5 shrink-0">
          <Shield className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="font-medium">
            {language === 'ar' 
              ? 'محادثة هذه التذكرة مقصورة على مسؤول النظام والفني المكلف بها فقط.' 
              : 'This conversation is private and restricted to the IT Administrator and the assigned technician.'}
          </span>
        </div>
      )}

      {/* Input bar */}
      <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-2">
          <input
            type="file"
            ref={fileInputRef}
            disabled={isForbidden}
            onChange={e => {
              if (e.target.files && e.target.files[0]) {
                setAttachedFile(e.target.files[0]);
              }
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSending || isForbidden}
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer disabled:opacity-40"
            title={t('chat.file_attached')}
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={messageInput}
            onChange={e => setMessageInput(e.target.value)}
            placeholder={
              isForbidden 
                ? (language === 'ar' ? 'المحادثة متاحة للمسؤول والفني المكلف فقط...' : 'Chat restricted to assigned specialist & admin...')
                : (language === 'ar' ? `اكتب رداً إلى ${reporterName} بصفتك ${activeTechName}...` : `Reply to ${reporterName} as ${activeTechName}...`)
            }
            disabled={isSending || isForbidden}
            className="flex-1 bg-slate-50 border border-slate-300 rounded-md px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#C5A059] focus:bg-white disabled:opacity-50 disabled:bg-slate-100"
          />

          <button
            type="submit"
            disabled={isSending || isForbidden || (!messageInput.trim() && !attachedFile)}
            className="px-3.5 py-2 bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 font-bold text-xs rounded-md shadow-xs transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            {isSending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className={`w-3.5 h-3.5 ${isRTL ? 'rotate-180' : ''}`} />
            )}
            <span>{t('action.send')}</span>
          </button>
        </div>
      </form>

    </div>
  );
};

export default TicketChat;
