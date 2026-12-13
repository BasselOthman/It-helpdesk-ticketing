import React from 'react';
import { Search, RefreshCw, MessageSquare, Loader2, X } from 'lucide-react';
import { MyTicketItem } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { TicketCard } from './TicketCard';

interface TicketListSidebarProps {
  tickets: MyTicketItem[];
  filteredTickets: MyTicketItem[];
  selectedTicketId: string | null;
  isLoadingTickets: boolean;
  searchQuery: string;
  statusFilter: 'all' | 'open' | 'resolved';
  onSelectTicket: (id: string) => void;
  onSearchChange: (query: string) => void;
  onFilterChange: (filter: 'all' | 'open' | 'resolved') => void;
  onRefresh: () => void;
  onOpenReportNew: () => void;
}

export const TicketListSidebar: React.FC<TicketListSidebarProps> = ({
  tickets,
  filteredTickets,
  selectedTicketId,
  isLoadingTickets,
  searchQuery,
  statusFilter,
  onSelectTicket,
  onSearchChange,
  onFilterChange,
  onRefresh,
  onOpenReportNew,
}) => {
  const { language, isRTL, t } = useLanguage();

  return (
    <div
      className={`w-full lg:w-96 flex flex-col border-r border-slate-200 bg-slate-50/50 ${
        selectedTicketId ? 'hidden lg:flex' : 'flex'
      }`}
    >
      {/* Top Control Bar */}
      <div className="p-4 border-b border-slate-200 space-y-3 bg-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#C5A059]" />
            <h2 className="text-sm font-bold text-slate-900 tracking-tight">
              {t('tickets.title')}
            </h2>
          </div>
          <button
            onClick={onRefresh}
            disabled={isLoadingTickets}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
            title={t('tickets.refresh')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTickets ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search
            className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 ${
              isRTL ? 'right-2.5' : 'left-2.5'
            }`}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={e => onSearchChange(e.target.value)}
            className={`w-full bg-slate-100/80 border border-slate-200 rounded-md py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#C5A059] focus:bg-white ${
              isRTL ? 'pr-8 pl-3' : 'pl-8 pr-3'
            }`}
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 ${
                isRTL ? 'left-2.5' : 'right-2.5'
              }`}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 pt-1 text-[11px] font-semibold">
          <button
            onClick={() => onFilterChange('all')}
            className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[#080C14] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {t('tickets.filter_all')} ({tickets.length})
          </button>
          <button
            onClick={() => onFilterChange('open')}
            className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
              statusFilter === 'open'
                ? 'bg-[#C5A059] text-slate-950 font-bold'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {t('tickets.filter_open')} ({tickets.filter(t => t.status !== 'Completed').length})
          </button>
          <button
            onClick={() => onFilterChange('resolved')}
            className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
              statusFilter === 'resolved'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {t('tickets.filter_resolved')} ({tickets.filter(t => t.status === 'Completed').length})
          </button>
        </div>
      </div>

      {/* Tickets Scroll List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {isLoadingTickets ? (
          <div className="p-8 text-center text-xs text-slate-400 space-y-2">
            <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#C5A059]" />
            <p>{language === 'ar' ? 'جاري تحميل التذاكر الخاصة بك...' : 'Loading your tickets...'}</p>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-xs text-slate-500">
              {searchQuery ? t('tasks.empty_title') : t('tickets.no_tickets')}
            </div>
            <button
              onClick={onOpenReportNew}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C5A059] text-slate-950 text-xs font-bold rounded shadow-xs hover:bg-[#B88D4B] transition-colors cursor-pointer"
            >
              <span>{t('header.report_tab')}</span>
            </button>
          </div>
        ) : (
          filteredTickets.map(tItem => (
            <TicketCard
              key={tItem.id}
              ticket={tItem}
              isSelected={tItem.id === selectedTicketId}
              onClick={() => onSelectTicket(tItem.id)}
            />
          ))
        )}
      </div>
    </div>
  );
};
