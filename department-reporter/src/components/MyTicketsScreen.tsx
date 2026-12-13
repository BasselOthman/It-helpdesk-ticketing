import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MyTicketItem, ChatMessage, UserSession } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { TicketListSidebar, TicketChatView } from './tickets';

interface MyTicketsScreenProps {
  apiBaseUrl: string;
  userSession: UserSession | null;
  onOpenReportNew: () => void;
  onLogout: () => void;
  initialTicketId?: string | null;
}

export const MyTicketsScreen: React.FC<MyTicketsScreenProps> = ({
  apiBaseUrl,
  userSession,
  onOpenReportNew,
  onLogout,
  initialTicketId,
}) => {
  const { language } = useLanguage();

  const [tickets, setTickets] = useState<MyTicketItem[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState<boolean>(true);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId || null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');

  // Conversation state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [messageInput, setMessageInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  const onLogoutRef = useRef(onLogout);
  useEffect(() => {
    onLogoutRef.current = onLogout;
  }, [onLogout]);

  const selectedTicketIdRef = useRef(selectedTicketId);
  useEffect(() => {
    selectedTicketIdRef.current = selectedTicketId;
  }, [selectedTicketId]);

  const selectedTicket = tickets.find(t => t.id === selectedTicketId) || null;

  // Resolve WS Base URL
  const getWsUrl = useCallback(() => {
    const tokenParam = userSession?.token ? `?token=${encodeURIComponent(userSession.token)}` : '';
    try {
      const url = new URL(apiBaseUrl);
      const protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${url.host}/ws${tokenParam}`;
    } catch {
      return `ws://localhost:8000/ws${tokenParam}`;
    }
  }, [apiBaseUrl, userSession?.token]);

  // Fetch submitted tickets for this employee
  const fetchMyTickets = useCallback(async (silent: boolean = false) => {
    if (!userSession || !userSession.token) {
      onLogoutRef.current();
      return;
    }
    if (!silent) setIsLoadingTickets(true);

    try {
      const empParam = userSession.name ? `?emp_name=${encodeURIComponent(userSession.name)}` : '';
      const res = await fetch(`${apiBaseUrl}/api/department-reporter/my-tickets${empParam}`, {
        headers: {
          'Authorization': `Bearer ${userSession.token}`,
        },
      });

      if (res.ok) {
        const data: MyTicketItem[] = await res.json();
        setTickets(data);
        setSelectedTicketId(prev => {
          if (initialTicketId) {
            const match = data.find(
              t =>
                t.id === initialTicketId ||
                t.ticket_code === initialTicketId ||
                String(t.task_number) === initialTicketId
            );
            if (match) return match.id;
          }
          if (!prev && data.length > 0) {
            return data[0].id;
          }
          return prev;
        });
      } else if (res.status === 401) {
        onLogoutRef.current();
      }
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      if (!silent) setIsLoadingTickets(false);
    }
  }, [apiBaseUrl, userSession?.token, userSession?.name, initialTicketId]);

  // Initial load
  useEffect(() => {
    fetchMyTickets(false);
  }, [fetchMyTickets]);

  // Fetch messages for selected ticket
  const fetchTicketMessages = useCallback(
    async (ticketId: string) => {
      if (!userSession) return;
      setIsLoadingMessages(true);
      setChatError(null);

      const empName = userSession.name || '';
      const authHeaders: Record<string, string> = {
        'X-Employee-Name': empName,
      };
      if (userSession.token) {
        authHeaders['Authorization'] = `Bearer ${userSession.token}`;
      }

      try {
        const res = await fetch(
          `${apiBaseUrl}/api/tasks/${ticketId}/messages?emp_name=${encodeURIComponent(empName)}`,
          {
            headers: authHeaders,
          }
        );

        if (res.ok) {
          const data: ChatMessage[] = await res.json();
          setMessages(data);

          // Mark as read immediately
          await fetch(
            `${apiBaseUrl}/api/tasks/${ticketId}/messages/read?emp_name=${encodeURIComponent(empName)}`,
            {
              method: 'POST',
              headers: {
                ...authHeaders,
                'Content-Type': 'application/json',
              },
            }
          ).catch(() => {});

          // Clear local unread badge on active ticket
          setTickets(prev =>
            prev.map(t => (t.id === ticketId ? { ...t, unread_messages: 0 } : t))
          );
        } else {
          const err = await res.json().catch(() => ({}));
          setChatError(
            err.detail ||
              (language === 'ar'
                ? 'تعذر تحميل سجل المحادثة.'
                : 'Could not load conversation history.')
          );
        }
      } catch {
        setChatError(
          language === 'ar'
            ? 'خطأ في شبكة الاتصال بخدمة المحادثة.'
            : 'Network error connecting to chat service.'
        );
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [apiBaseUrl, userSession, language]
  );

  useEffect(() => {
    if (selectedTicketId) {
      fetchTicketMessages(selectedTicketId);
    } else {
      setMessages([]);
    }
  }, [selectedTicketId, fetchTicketMessages]);

  // Real-time WebSocket sync for incoming messages
  useEffect(() => {
    let ws: WebSocket;
    let reconnectTimeout: any;

    const connect = () => {
      try {
        ws = new WebSocket(getWsUrl());
        wsRef.current = ws;

        ws.onmessage = event => {
          try {
            const payload = JSON.parse(event.data);
            const { event: eventName, data } = payload;
            const currentSelectedTicketId = selectedTicketIdRef.current;

            if (eventName === 'chat.message_created') {
              if (currentSelectedTicketId && data.ticket_id === currentSelectedTicketId) {
                setMessages(prev => {
                  if (
                    prev.some(
                      m =>
                        m.id === data.id ||
                        (m.client_message_id &&
                          m.client_message_id === data.client_message_id)
                    )
                  ) {
                    return prev.map(m =>
                      m.client_message_id === data.client_message_id ? data : m
                    );
                  }
                  return [...prev, data];
                });

                if (userSession?.name) {
                  fetch(
                    `${apiBaseUrl}/api/tasks/${currentSelectedTicketId}/messages/read?emp_name=${encodeURIComponent(
                      userSession.name
                    )}`,
                    {
                      method: 'POST',
                      headers: userSession.token
                        ? { Authorization: `Bearer ${userSession.token}` }
                        : {},
                    }
                  ).catch(() => {});
                }
              }

              // Update preview in tickets list
              setTickets(prev =>
                prev.map(t => {
                  if (t.id === data.ticket_id) {
                    const isCurrent = t.id === selectedTicketIdRef.current;
                    return {
                      ...t,
                      last_message: data,
                      unread_messages: isCurrent ? 0 : (t.unread_messages || 0) + 1,
                    };
                  }
                  return t;
                })
              );
            } else if (eventName === 'chat.messages_read') {
              if (currentSelectedTicketId && data.ticket_id === currentSelectedTicketId) {
                setMessages(prev =>
                  prev.map(m => (m.sender_type === 'employee' ? { ...m, is_read: true } : m))
                );
              }
            } else if (
              eventName === 'ticket.updated' ||
              eventName === 'task.updated' ||
              eventName === 'task.started' ||
              eventName === 'task.completed'
            ) {
              if (data && (data.id || data.task_id)) {
                const targetId = data.id || data.task_id;
                setTickets(prev =>
                  prev.map(t =>
                    t.id === targetId
                      ? {
                          ...t,
                          status: data.status || t.status,
                          handled_by: data.handled_by || data.assigned_to || t.handled_by,
                          how_it_was_resolved: data.how_it_was_resolved || t.how_it_was_resolved,
                          resolution_attachment_filename:
                            data.resolution_attachment_filename || t.resolution_attachment_filename,
                          resolution_attachment_path:
                            data.resolution_attachment_path || t.resolution_attachment_path,
                        }
                      : t
                  )
                );
              }
            }
          } catch (err) {
            console.error('WS parse error:', err);
          }
        };

        ws.onclose = () => {
          reconnectTimeout = setTimeout(connect, 3000);
        };
      } catch (e) {
        reconnectTimeout = setTimeout(connect, 3000);
      }
    };

    connect();

    return () => {
      clearTimeout(reconnectTimeout);
      if (wsRef.current) wsRef.current.close();
    };
  }, [getWsUrl, userSession?.token, userSession?.name, apiBaseUrl]);

  // Send message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedTicketId ||
      (!messageInput.trim() && !attachedFile) ||
      isSending ||
      !userSession
    )
      return;

    const content = messageInput.trim();
    const clientMsgId = `cl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const empName = userSession.name || 'Employee';

    setIsSending(true);
    setChatError(null);

    // Optimistic message
    const optimisticMessage: ChatMessage = {
      id: clientMsgId,
      ticket_id: selectedTicketId,
      sender_user_id: userSession.username || 'emp',
      sender_name: empName,
      sender_type: 'employee',
      message_content: content,
      created_at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      attachments: [],
      client_message_id: clientMsgId,
      status: 'sending',
    };

    setMessages(prev => [...prev, optimisticMessage]);
    setMessageInput('');

    try {
      let attachmentUrl: string | null = null;
      let originalFilename: string | null = null;
      let mimeType: string | null = null;
      let fileSize: number | null = null;

      if (attachedFile) {
        const formData = new FormData();
        formData.append('file', attachedFile);

        const uploadHeaders: Record<string, string> = {};
        if (userSession.token) {
          uploadHeaders['Authorization'] = `Bearer ${userSession.token}`;
        }

        const uploadRes = await fetch(
          `${apiBaseUrl}/api/tasks/${selectedTicketId}/messages/attachment`,
          {
            method: 'POST',
            headers: uploadHeaders,
            body: formData,
          }
        );

        if (!uploadRes.ok) {
          throw new Error(
            language === 'ar' ? 'فشل رفع الملف المرفق.' : 'Attachment upload failed.'
          );
        }

        const uploadData = await uploadRes.json();
        attachmentUrl = uploadData.url;
        originalFilename = uploadData.original_filename;
        mimeType = uploadData.mime_type;
        fileSize = uploadData.file_size;

        setAttachedFile(null);
      }

      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Employee-Name': empName,
      };
      if (userSession.token) {
        reqHeaders['Authorization'] = `Bearer ${userSession.token}`;
      }

      const res = await fetch(`${apiBaseUrl}/api/tasks/${selectedTicketId}/messages`, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          sender_name: empName,
          sender_type: 'employee',
          message_content: content,
          client_message_id: clientMsgId,
          attachment_url: attachmentUrl,
          original_filename: originalFilename,
          mime_type: mimeType,
          file_size: fileSize,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.detail ||
            (language === 'ar' ? 'فشل إرسال الرسالة.' : 'Failed to send message.')
        );
      }

      const confirmedMsg = await res.json();
      setMessages(prev =>
        prev.map(m => (m.client_message_id === clientMsgId ? confirmedMsg : m))
      );
    } catch (err: any) {
      setChatError(
        err.message ||
          (language === 'ar'
            ? 'تعذر إرسال الرسالة. يرجى المحاولة ثانية.'
            : 'Could not deliver message. Please retry.')
      );
      setMessages(prev =>
        prev.map(m =>
          m.client_message_id === clientMsgId ? { ...m, status: 'failed' } : m
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  // Filtered tickets
  const filteredTickets = tickets.filter(t => {
    if (statusFilter === 'open' && t.status === 'Completed') return false;
    if (statusFilter === 'resolved' && t.status !== 'Completed') return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (t.ticket_code && t.ticket_code.toLowerCase().includes(q)) ||
      (t.task_number && String(t.task_number).includes(q)) ||
      (t.problem_title && t.problem_title.toLowerCase().includes(q)) ||
      (t.issue && t.issue.toLowerCase().includes(q)) ||
      (t.device_type && t.device_type.toLowerCase().includes(q)) ||
      (t.status && t.status.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex-1 flex flex-col lg:flex-row h-full max-w-[1400px] w-full mx-auto overflow-hidden bg-white border-x border-slate-200">
      {/* LEFT COLUMN: Tickets Register & Search */}
      <TicketListSidebar
        tickets={tickets}
        filteredTickets={filteredTickets}
        selectedTicketId={selectedTicketId}
        isLoadingTickets={isLoadingTickets}
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        onSelectTicket={setSelectedTicketId}
        onSearchChange={setSearchQuery}
        onFilterChange={setStatusFilter}
        onRefresh={() => fetchMyTickets()}
        onOpenReportNew={onOpenReportNew}
      />

      {/* RIGHT COLUMN: Ticket Conversation & Details */}
      <TicketChatView
        ticket={selectedTicket}
        messages={messages}
        isLoadingMessages={isLoadingMessages}
        messageInput={messageInput}
        isSending={isSending}
        attachedFile={attachedFile}
        chatError={chatError}
        apiBaseUrl={apiBaseUrl}
        onBackToList={() => setSelectedTicketId(null)}
        onRefreshMessages={() => selectedTicketId && fetchTicketMessages(selectedTicketId)}
        onMessageInputChange={setMessageInput}
        onFileSelect={setAttachedFile}
        onSendMessage={handleSendMessage}
        onClearError={() => setChatError(null)}
      />
    </div>
  );
};

export default MyTicketsScreen;
