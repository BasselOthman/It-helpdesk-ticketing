import React, { useState } from 'react';
import { 
  Plus, 
  ChevronRight,
  CheckCircle2,
  MessageSquare
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { StatusBadge, PriorityBadge } from '../components/common/Badge';
import { formatDurationHMS, sortTasksByUrgency } from '../utils/formatters';

export const HomePage: React.FC = () => {
  const { 
    tasks, 
    workstation, 
    setCurrentScreen, 
    openTaskDetails,
    pauseWorkSession,
    session,
    chatUnreadCount
  } = useApp();

  const { language, isRTL, t, tDept, tDevice, tStatus } = useLanguage();

  const activeName = session?.user?.name || workstation.activeEmployee;
  const [tableFilter, setTableFilter] = useState<'all' | 'New' | 'In Progress' | 'On Hold' | 'Completed'>('all');

  // Summary counts
  const newTasks = tasks.filter(t => t.status === 'New');
  const inProgressTasks = tasks.filter(t => t.status === 'In Progress');
  const onHoldTasks = tasks.filter(t => t.status === 'On Hold');
  const completedTasks = tasks.filter(t => t.status === 'Completed');

  // Active running timer task across the department
  const activeRunningTask = tasks.find(t => t.isTimerRunning);

  // Filtered tickets sorted strictly by urgency for the operational table
  const recentTickets = sortTasksByUrgency(
    tasks.filter(t => tableFilter === 'all' || t.status === tableFilter)
  ).slice(0, 10);

  return (
    <div className="p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-5 max-w-7xl mx-auto overflow-y-auto">
      {/* 1. Header & Live Operations Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {t('app.title')}
            </h1>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 uppercase tracking-wider">
              {language === 'ar' ? 'لوحة التحكم الفورية' : 'Live Console'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {language === 'ar' ? 'تم تسجيل الدخول باسم' : 'Logged in as'}{' '}
            <strong className="text-slate-800 font-semibold">{activeName}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setCurrentScreen('messages')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 transition-colors cursor-pointer relative"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>{t('nav.messaging')}</span>
            {chatUnreadCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-red-600 text-white shadow-xs animate-pulse ltr-text">
                {chatUnreadCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setCurrentScreen('all-tasks')}
            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
          >
            {t('nav.all_tasks')} ({tasks.length})
          </button>
        </div>
      </div>

      {/* 2. Compact 4-Segment Unified Operations KPI Strip */}
      <div className="border border-slate-200 rounded-lg bg-white overflow-hidden grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 shadow-2xs">
        {/* Metric 1: New */}
        <div 
          onClick={() => setTableFilter(tableFilter === 'New' ? 'all' : 'New')}
          className={`p-3.5 transition-colors cursor-pointer select-none ${
            tableFilter === 'New' 
              ? 'bg-amber-50/60 ring-1 ring-inset ring-amber-400' 
              : 'hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {tStatus('New')}
            </span>
            <span className="w-2 h-2 rounded-full bg-[#C5A059]" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-slate-900 font-mono tracking-tight ltr-text">
              {newTasks.length}
            </span>
            <span className="text-[10px] font-medium text-amber-800 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200/60">
              {language === 'ar' ? 'بانتظار الاستلام' : 'Awaiting'}
            </span>
          </div>
        </div>

        {/* Metric 2: In Progress */}
        <div 
          onClick={() => setTableFilter(tableFilter === 'In Progress' ? 'all' : 'In Progress')}
          className={`p-3.5 transition-colors cursor-pointer select-none ${
            tableFilter === 'In Progress' 
              ? 'bg-blue-50/60 ring-1 ring-inset ring-blue-400' 
              : 'hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {tStatus('In Progress')}
            </span>
            <span className={`w-2 h-2 rounded-full bg-blue-600 ${inProgressTasks.some(t => t.isTimerRunning) ? 'animate-ping' : ''}`} />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-slate-900 font-mono tracking-tight ltr-text">
              {inProgressTasks.length}
            </span>
            <span className="text-[10px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200/60">
              {language === 'ar' ? 'عمل جاري' : 'Active Work'}
            </span>
          </div>
        </div>

        {/* Metric 3: On Hold */}
        <div 
          onClick={() => setTableFilter(tableFilter === 'On Hold' ? 'all' : 'On Hold')}
          className={`p-3.5 transition-colors cursor-pointer select-none ${
            tableFilter === 'On Hold' 
              ? 'bg-slate-100/70 ring-1 ring-inset ring-slate-400' 
              : 'hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {tStatus('On Hold')}
            </span>
            <span className="w-2 h-2 rounded-full bg-slate-500" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-slate-900 font-mono tracking-tight ltr-text">
              {onHoldTasks.length}
            </span>
            <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200">
              {language === 'ar' ? 'معلقة مؤقتاً' : 'Waiting / Paused'}
            </span>
          </div>
        </div>

        {/* Metric 4: Completed */}
        <div 
          onClick={() => setTableFilter(tableFilter === 'Completed' ? 'all' : 'Completed')}
          className={`p-3.5 transition-colors cursor-pointer select-none ${
            tableFilter === 'Completed' 
              ? 'bg-emerald-50/60 ring-1 ring-inset ring-emerald-400' 
              : 'hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {tStatus('Completed')}
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-extrabold text-slate-900 font-mono tracking-tight ltr-text">
              {completedTasks.length}
            </span>
            <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200/60">
              {language === 'ar' ? 'مكتملة ومغلقة' : 'Completed'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Live Active Work Session Banner (if timer is active) */}
      {activeRunningTask && (
        <div className="p-3 rounded-lg bg-[#FAF5EB] border border-[#DFC58E] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#C5A059] animate-ping shrink-0" />
            <span className="text-xs font-bold text-[#8C6228] uppercase tracking-wider shrink-0">
              {language === 'ar' ? 'جلسة عمل نشطة حالياً:' : 'Live Work Session:'}
            </span>
            <span className="font-mono text-xs font-bold text-slate-900 truncate ltr-text">
              {activeRunningTask.ticketCode || `#${activeRunningTask.taskNumber}`}
            </span>
            <span className="text-xs text-slate-700 truncate font-medium">
              — {activeRunningTask.title || activeRunningTask.description}
            </span>
            <span className="text-xs text-slate-500 hidden md:inline truncate">
              ({activeRunningTask.activeEmployeeName || activeName})
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono font-bold text-[#8C6228] px-2 py-0.5 rounded bg-white border border-[#DFC58E] ltr-text">
              {formatDurationHMS(activeRunningTask.totalDurationSeconds)}
            </span>
            <button
              onClick={() => pauseWorkSession(activeRunningTask.id)}
              className="px-2.5 py-1 text-xs font-semibold rounded bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {t('action.pause_timer')}
            </button>
            <button
              onClick={() => openTaskDetails(activeRunningTask.id)}
              className="px-2.5 py-1 text-xs font-bold rounded bg-[#C5A059] text-slate-950 hover:bg-[#B88D4B] transition-colors cursor-pointer"
            >
              {t('action.view_details')}
            </button>
          </div>
        </div>
      )}

      {/* 4. Main Incident Register Table (Full Width) */}
      <div className="w-full bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
          
          {/* Table Header Controls */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                {language === 'ar' ? 'أحدث البلاغات المسجلة' : 'Recent Incident Register'}
              </h2>
              {tableFilter !== 'all' && (
                <span className="text-[10px] font-semibold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200 flex items-center gap-1">
                  <span>{language === 'ar' ? 'تصفية:' : 'Filtered:'} {tStatus(tableFilter)}</span>
                  <button 
                    onClick={() => setTableFilter('all')} 
                    className="ml-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                    title="Clear filter"
                  >
                    ✕
                  </button>
                </span>
              )}
            </div>

            <button
              onClick={() => setCurrentScreen('all-tasks')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>{language === 'ar' ? 'عرض السجل الكامل' : 'View full register'} ({tasks.length})</span>
              <ChevronRight className={`w-3.5 h-3.5 text-slate-400 ${isRTL ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Table Content */}
          {recentTickets.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <h3 className="text-xs font-bold text-slate-800">
                {tableFilter === 'all' ? t('tasks.empty_title') : (language === 'ar' ? `لا توجد تذاكر بحالة ${tStatus(tableFilter)}` : `No ${tableFilter.toLowerCase()} tickets`)}
              </h3>
              <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                {tableFilter === 'all' 
                  ? t('tasks.empty_desc')
                  : (language === 'ar' ? 'جرب اختيار الكل من شريط المؤشرات لعرض باقي التذاكر.' : 'Try selecting All from the metric strip to view other records.')}
              </p>
              {tableFilter === 'all' && (
                <button
                  onClick={() => setCurrentScreen('new-problem')}
                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#C5A059] text-slate-950 text-xs font-bold hover:bg-[#B88D4B] transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t('header.new_ticket')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-3">{t('tasks.col_ticket')}</th>
                    <th className="py-2.5 px-3">{t('tasks.col_issue')}</th>
                    <th className="py-2.5 px-3">{t('ticket.department')}</th>
                    <th className="py-2.5 px-3">{t('tasks.col_device')}</th>
                    <th className="py-2.5 px-2.5">{t('tasks.col_priority')}</th>
                    <th className="py-2.5 px-3">{t('tasks.col_assigned')}</th>
                    <th className="py-2.5 px-2.5 text-center">{t('tasks.col_status')}</th>
                    <th className="py-2.5 px-3 text-right">{t('tasks.col_timer')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentTickets.map(task => {
                    const handler = task.handledBy || task.assignedTo || (language === 'ar' ? 'غير مسندة' : 'Unassigned');
                    const timeStr = task.createdAt ? (task.createdAt.split(' ')[1] || task.createdAt) : '—';
                    const assetDisplay = task.assetId ? ` [${task.assetId}]` : (task.deviceName ? ` (${task.deviceName})` : '');

                    return (
                      <tr 
                        key={task.id}
                        onClick={() => openTaskDetails(task.id)}
                        className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                      >
                        {/* Reference */}
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800 whitespace-nowrap group-hover:text-[#8C6228] ltr-text">
                          {task.ticketCode || `#${task.taskNumber}`}
                        </td>

                        {/* Title & Reporter */}
                        <td className="py-2.5 px-3 max-w-[210px]">
                          <div className="font-medium text-slate-900 truncate">
                            {task.title || task.description}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate flex items-center gap-1.5 mt-0.5">
                            <span>{task.deviceOwner}</span>
                            {task.source === 'Department Reporter' && (
                              <span className="text-[9px] font-bold uppercase text-purple-700 bg-purple-50 px-1 py-0.2 rounded border border-purple-200/60">
                                {language === 'ar' ? 'البوابة' : 'Portal'}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Department */}
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-800">
                          {tDept(task.department)}
                        </td>

                        {/* Device / Asset */}
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                          <span>{tDevice(task.deviceType)}</span>
                          <span className="text-slate-400 ltr-text">{assetDisplay}</span>
                        </td>

                        {/* Priority */}
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <PriorityBadge priority={task.priority} />
                        </td>

                        {/* Assigned Technician */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {task.status === 'In Progress' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-300 shadow-2xs">
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600"></span>
                              </span>
                              <span>{task.activeEmployeeName || handler} (Working)</span>
                            </span>
                          ) : task.status === 'On Hold' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                              <span>{task.activeEmployeeName || handler} (Paused)</span>
                            </span>
                          ) : (
                            <span className={`text-[11px] font-medium ${handler === 'Unassigned' || handler === 'غير مسندة' ? 'text-amber-800 italic' : 'text-slate-800'}`}>
                              {handler}
                            </span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                          <StatusBadge status={task.status} isRunning={task.isTimerRunning} size="sm" />
                        </td>

                        {/* Time */}
                        <td className="py-2.5 px-3 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap ltr-text">
                          {timeStr}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
  );
};

export default HomePage;
