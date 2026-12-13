import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { 
  MessageSquare, 
  Search, 
  RefreshCw, 
  User, 
  ExternalLink,
  Inbox,
  Plus,
  X,
  ChevronLeft
} from 'lucide-react';
import { useApp, getApiBaseUrl } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { TicketChat } from '../components/TicketChat';
import { PriorityBadge, StatusBadge } from '../components/common/Badge';
import { getUrgencyRank } from '../utils/formatters';
import { Priority, TaskStatus } from '../types';

interface ConversationItem {
  ticket_id: string;
  task_number: number;
  ticket_code: string;
  problem_title: string;
  department: string;
  reporter_name: string;
  device_type?: string;
  status: string;
  priority: string;
  handled_by?: string;
  assigned_to?: string;
  created_at?: string;
  total_messages: number;
  unread_messages: number;
  last_message_content?: string;
  last_message_time?: string;
  last_message_sender_name?: string;
  last_message_sender_type?: string;
}

export const MessagesPage: React.FC = () => {
  const { tasks, session, workstation, openTaskDetails, refreshChatUnreadCount, isAdmin } = useApp();
  const { language, isRTL, t, tDept } = useLanguage();
  const apiBase = getApiBaseUrl();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const selectedTicketIdRef = useRef<string | null>(null);
  selectedTicketIdRef.current = selectedTicketId;
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);
  const [pickerSearch, setPickerSearch] = useState<string>('');

  const activeTech = session?.user?.name || session?.user?.full_name || session?.user?.username || workstation.activeEmployee || 'IT Staff';

  const userIdentifiers = useMemo(() => {
    return [
      session?.user?.name,
      session?.user?.full_name,
      session?.user?.username,
      workstation.activeEmployee,
    ]
      .filter(Boolean)
      .map(v => v!.trim().toLowerCase());
  }, [session?.user?.name, session?.user?.full_name, session?.user?.username, workstation.activeEmployee]);

  const matchesCurrentUser = useCallback(
    (value?: string | null) => {
      const clean = (value || '').trim().toLowerCase();
      return Boolean(clean && userIdentifiers.includes(clean));
    },
    [userIdentifiers]
  );

  // Fetch active conversations from backend
  const fetchConversations = useCallback(async (silent: boolean = false) => {
    if (!silent && conversations.length === 0) setIsLoading(true);
    try {
      const headers: Record<string, string> = {
        'X-Technician-Name': activeTech,
      };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
      const res = await fetch(`${apiBase}/api/it-desk/conversations?tech_name=${encodeURIComponent(activeTech)}`, {
        headers
      });
      if (res.ok) {
        const data: ConversationItem[] = await res.json();
        const sorted = [...data].sort((a, b) => {
          if (a.unread_messages !== b.unread_messages) {
            return b.unread_messages - a.unread_messages;
          }
          if ((a.total_messages > 0) !== (b.total_messages > 0)) {
            return a.total_messages > 0 ? -1 : 1;
          }
          const rankA = getUrgencyRank(a.priority);
          const rankB = getUrgencyRank(b.priority);
          if (rankA !== rankB) return rankA - rankB;
          return (b.task_number || 0) - (a.task_number || 0);
        });
        setConversations(sorted);

        // Pre-select first conversation if none selected on desktop
        if (!selectedTicketIdRef.current && sorted.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 768) {
          setSelectedTicketId(sorted[0].ticket_id);
        }
      }
    } catch (err) {
      console.error('Failed to load IT Desk conversations:', err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [apiBase, session, activeTech]);

  useEffect(() => {
    fetchConversations(conversations.length > 0);
    const interval = setInterval(() => {
      fetchConversations(true);
      refreshChatUnreadCount();
    }, 4500);
    return () => clearInterval(interval);
  }, [fetchConversations, refreshChatUnreadCount]);

  // Conversations returned by /api/it-desk/conversations are already RBAC-filtered by the backend
  // (including tickets the technician handled, created, or previously participated in).
  const filteredConversations = useMemo(() => {
    if (!searchQuery.trim()) return conversations;
    const q = searchQuery.toLowerCase().trim();
    return conversations.filter(c => (
      (c.ticket_code && c.ticket_code.toLowerCase().includes(q)) ||
      String(c.task_number).includes(q) ||
      c.problem_title.toLowerCase().includes(q) ||
      c.reporter_name.toLowerCase().includes(q) ||
      c.department.toLowerCase().includes(q) ||
      (c.last_message_content && c.last_message_content.toLowerCase().includes(q))
    ));
  }, [conversations, searchQuery]);

  // Resolved active conversation or newly selected task
  const activeTicket = useMemo(() => {
    if (!selectedTicketId) return null;
    const conv = conversations.find(c => c.ticket_id === selectedTicketId);
    if (conv) return conv;

    const tItem = tasks.find(item => item.id === selectedTicketId);
    if (tItem) {
      return {
        ticket_id: tItem.id,
        task_number: tItem.taskNumber,
        ticket_code: tItem.ticketCode || `IT-${tItem.taskNumber}`,
        problem_title: tItem.title || tItem.description || 'Technical Incident',
        department: tItem.department || 'Department',
        reporter_name: tItem.deviceOwner || tItem.createdBy || 'Employee',
        status: tItem.status,
        priority: tItem.priority,
        handled_by: tItem.handledBy,
        total_messages: 0,
        unread_messages: 0,
      } as ConversationItem;
    }
    return null;
  }, [selectedTicketId, conversations, tasks]);

  // Filter tasks for the "+ New Message" picker (hide tickets belonging to other technicians)
  const filteredPickerTasks = useMemo(() => {
    let list = tasks;
    if (!isAdmin) {
      list = list.filter(tItem =>
        matchesCurrentUser(tItem.handledBy) ||
        matchesCurrentUser(tItem.assignedTo) ||
        matchesCurrentUser(tItem.activeEmployeeName) ||
        matchesCurrentUser(tItem.deviceOwner) ||
        matchesCurrentUser(tItem.createdBy)
      );
    }
    if (!pickerSearch.trim()) return list;
    const q = pickerSearch.toLowerCase().trim();
    return list.filter(tItem => (
      (tItem.ticketCode && tItem.ticketCode.toLowerCase().includes(q)) ||
      String(tItem.taskNumber).includes(q) ||
      (tItem.title && tItem.title.toLowerCase().includes(q)) ||
      (tItem.description && tItem.description.toLowerCase().includes(q)) ||
      (tItem.deviceOwner && tItem.deviceOwner.toLowerCase().includes(q)) ||
      (tItem.department && tItem.department.toLowerCase().includes(q))
    ));
  }, [tasks, pickerSearch, isAdmin, matchesCurrentUser]);

  return (
    <div className="flex h-full w-full overflow-hidden select-none bg-slate-50">
      {/* COLUMN 1: Simple Ticket Conversations List */}
      <div className={`w-full md:w-[360px] lg:w-[390px] bg-white flex flex-col shrink-0 ${
        isRTL ? 'md:border-l md:border-slate-200' : 'md:border-r md:border-slate-200'
      } ${selectedTicketId ? 'hidden md:flex' : 'flex'}`}>
        
        {/* Header */}
        <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#C5A059]" />
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                {t('nav.messaging')}
              </h2>
              {isAdmin ? (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-blue-50 text-blue-800 border border-blue-200" title={language === 'ar' ? 'عرض كافة المحادثات (صلاحية مسؤول)' : 'All ticket conversations visible (Administrator oversight)'}>
                  {language === 'ar' ? 'المسؤول' : 'Admin'}
                </span>
              ) : (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-slate-100 text-slate-700 border border-slate-200" title={language === 'ar' ? 'محادثات التذاكر المسندة إليك فقط' : 'Only your assigned ticket chats'}>
                  {language === 'ar' ? 'محادثاتي' : 'My Chats'}
                </span>
              )}
              {filteredConversations.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#FAF5EB] text-[#8C6228] border border-[#DFC58E] ltr-text">
                  {filteredConversations.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPickerSearch('');
                  setIsPickerOpen(true);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B111F] text-[#C5A059] hover:bg-[#1A2333] text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                title="Start a message on any ticket"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'جديد' : 'New'}</span>
              </button>

              <button
                onClick={() => fetchConversations()}
                disabled={isLoading}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                title={t('action.refresh')}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 ${isRTL ? 'right-2.5' : 'left-2.5'}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={language === 'ar' ? 'بحث في المحادثات...' : 'Search conversations...'}
              className={`w-full bg-slate-50 border border-slate-200 rounded-lg py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#C5A059] focus:bg-white ${
                isRTL ? 'pr-8 pl-3' : 'pl-8 pr-3'
              }`}
            />
          </div>
        </div>

        {/* Conversation List Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <Inbox className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-xs font-bold text-slate-700">
                {language === 'ar' ? 'لا توجد محادثات نشطة' : 'No active conversations'}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed max-w-[240px] mx-auto">
                {searchQuery 
                  ? t('tasks.empty_title')
                  : (language === 'ar' ? 'تظهر المحادثات عندما يراسل موظف الدعم الفني، أو عند الضغط على "جديد" بالأعلى.' : 'Conversations appear when an employee messages IT, or when you click "New" above.')}
              </p>
              {!searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setPickerSearch('');
                    setIsPickerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF5EB] text-[#8C6228] border border-[#DFC58E] hover:bg-[#F3EAD8] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'بدء محادثة' : 'Start a Conversation'}</span>
                </button>
              )}
            </div>
          ) : (
            filteredConversations.map(conv => {
              const isSelected = conv.ticket_id === selectedTicketId;
              const hasUnread = conv.unread_messages > 0;
              const timeDisplay = conv.last_message_time 
                ? (conv.last_message_time.split(' ')[1] || conv.last_message_time)
                : (conv.created_at ? conv.created_at.split(' ')[1] : '—');

              return (
                <div
                  key={conv.ticket_id}
                  onClick={() => setSelectedTicketId(conv.ticket_id)}
                  className={`p-3 cursor-pointer transition-all ${
                    isRTL ? 'border-r-3' : 'border-l-3'
                  } ${
                    isSelected 
                      ? 'bg-[#FAF5EB]/70 border-[#C5A059]' 
                      : 'border-transparent hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 truncate ltr-text">
                        {conv.ticket_code || `#${conv.task_number}`}
                      </span>
                      <PriorityBadge priority={conv.priority as Priority} />
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {hasUnread && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-red-600 text-white shadow-xs animate-pulse ltr-text">
                          {conv.unread_messages}
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400 font-mono ltr-text">
                        {timeDisplay}
                      </span>
                    </div>
                  </div>

                  {/* Problem Title */}
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {conv.problem_title}
                  </div>

                  {/* Employee & Department */}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                    <User className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-700 truncate">{conv.reporter_name}</span>
                    <span>•</span>
                    <span className="truncate">{tDept(conv.department)}</span>
                  </div>

                  {/* Last Message Snippet */}
                  {conv.last_message_content && (
                    <div className="mt-1 text-[11px] text-slate-600 line-clamp-1 italic bg-white/70 px-1.5 py-0.5 rounded border border-slate-100">
                      <strong className="font-semibold text-slate-700 not-italic">
                        {conv.last_message_sender_type === 'it_staff' ? (language === 'ar' ? 'الدعم الفني: ' : 'IT: ') : `${conv.last_message_sender_name}: `}
                      </strong>
                      {conv.last_message_content}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* COLUMN 2: Active Ticket Conversation Details */}
      <div className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-white ${
        !selectedTicketId ? 'hidden md:flex' : 'flex'
      }`}>
        {activeTicket ? (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            {/* Top Conversation Header */}
            <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-slate-200 bg-[#FAF8F5] flex items-center justify-between gap-2 sm:gap-4 shrink-0 shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                {/* Mobile Back Button */}
                <button
                  type="button"
                  onClick={() => setSelectedTicketId(null)}
                  className="md:hidden p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shrink-0 cursor-pointer transition-colors"
                  title={language === 'ar' ? 'الرجوع للمحادثات' : 'Back to conversations'}
                >
                  <ChevronLeft className={`w-4 h-4 ${isRTL ? 'rotate-180' : ''}`} />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[#0B111F] bg-white px-2 py-0.5 rounded border border-[#DFC58E]/70 shadow-2xs ltr-text">
                      {activeTicket.ticket_code || `#${activeTicket.task_number}`}
                    </span>
                    <StatusBadge status={activeTicket.status as TaskStatus} size="sm" />
                    <PriorityBadge priority={activeTicket.priority as Priority} />
                  </div>
                  <h1 className="text-xs sm:text-sm font-bold text-slate-900 truncate mt-1">
                    {activeTicket.problem_title}
                  </h1>
                  <p className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                    <span className="font-medium text-slate-800 truncate">{activeTicket.reporter_name}</span>
                    <span className="truncate">({tDept(activeTicket.department)})</span>
                    {activeTicket.handled_by && (
                      <span className="hidden sm:inline">• {language === 'ar' ? 'الفني:' : 'Tech:'} <strong className="text-slate-700">{activeTicket.handled_by}</strong></span>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openTaskDetails(activeTicket.ticket_id)}
                className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
              >
                <span className="hidden sm:inline">{t('action.view_details')}</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>

            {/* Embedded Real-Time Ticket Chat */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden p-2 sm:p-4">
              <TicketChat
                taskId={activeTicket.ticket_id}
                taskNumber={activeTicket.task_number}
                ticketCode={activeTicket.ticket_code}
                reporterName={activeTicket.reporter_name}
                department={activeTicket.department}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <MessageSquare className="w-6 h-6 text-[#C5A059]" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">{t('tickets.select_to_chat')}</h3>
            <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
              {language === 'ar' ? 'اختر محادثة نشطة من القائمة أو اضغط على "+ جديد" لمراسلة أي موظف بشأن تذكرة.' : 'Choose an active conversation from the left or click "+ New" to message an employee directly on any ticket.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setPickerSearch('');
                setIsPickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B111F] text-[#C5A059] hover:bg-[#1A2333] text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'اختيار تذكرة للمحادثة' : 'Select Ticket to Message'}</span>
            </button>
          </div>
        )}
      </div>

      {/* QUICK TICKET PICKER MODAL */}
      {isPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#C5A059]" />
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  {language === 'ar' ? 'اختيار تذكرة لبدء المحادثة' : 'Select Ticket to Message'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPickerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Picker Search */}
            <div className="p-3 border-b border-slate-100 bg-white">
              <div className="relative">
                <Search className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 ${isRTL ? 'right-2.5' : 'left-2.5'}`} />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={e => setPickerSearch(e.target.value)}
                  placeholder={language === 'ar' ? 'بحث برقم التذكرة أو الموظف أو المشكلة...' : 'Search tickets by ID, employee, or problem...'}
                  className={`w-full bg-slate-50 border border-slate-200 rounded-lg py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#C5A059] focus:bg-white ${
                    isRTL ? 'pr-8 pl-3' : 'pl-8 pr-3'
                  }`}
                />
              </div>
            </div>

            {/* Ticket List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
              {filteredPickerTasks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  {t('tasks.empty_title')}
                </div>
              ) : (
                filteredPickerTasks.map(tItem => (
                  <div
                    key={tItem.id}
                    onClick={() => {
                      setSelectedTicketId(tItem.id);
                      setIsPickerOpen(false);
                    }}
                    className="p-2.5 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 ltr-text">
                        {tItem.ticketCode || `#${tItem.taskNumber}`}
                      </span>
                      <StatusBadge status={tItem.status} size="sm" />
                    </div>
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {tItem.title || tItem.description || 'Technical Incident'}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <User className="w-3 h-3 text-slate-400" />
                      <span>{tItem.deviceOwner || tItem.createdBy || 'Employee'}</span>
                      <span>•</span>
                      <span>{tDept(tItem.department || 'Department')}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MessagesPage;
