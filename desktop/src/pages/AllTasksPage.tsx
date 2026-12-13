import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  ChevronRight, 
  Download,
  Paperclip
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { TaskStatus } from '../types';
import { StatusBadge, PriorityBadge } from '../components/common/Badge';
import { sortTasksByUrgency } from '../utils/formatters';
import { isEmployeeActive, isItMember } from '../utils/teamUtils';

export const AllTasksPage: React.FC = () => {
  const { 
    tasks, 
    employees, 
    searchQuery, 
    setCurrentScreen, 
    openTaskDetails, 
    exportToCsv,
    exportToExcel 
  } = useApp();

  const { language, isRTL, t, tDept, tDevice, tPriority, tStatus } = useLanguage();

  const [activeTab, setActiveTab] = useState<'All' | TaskStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [sourceFilter, setSourceFilter] = useState<string>('All');
  const [handledByFilter, setHandledByFilter] = useState<string>('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');

  const tabCounts = useMemo(() => {
    return {
      All: tasks.length,
      New: tasks.filter(t => t.status === 'New').length,
      'In Progress': tasks.filter(t => t.status === 'In Progress').length,
      'On Hold': tasks.filter(t => t.status === 'On Hold').length,
      Completed: tasks.filter(t => t.status === 'Completed').length,
    };
  }, [tasks]);

  const departments = useMemo(() => {
    const set = new Set(tasks.map(t => t.department));
    return Array.from(set).filter(Boolean);
  }, [tasks]);

  const teamList = employees.filter(e => isEmployeeActive(e) && isItMember(e)).map(e => e.name);

  // Filtered tasks sorted strictly by urgency (Urgent -> High -> Normal)
  const filteredTasks = useMemo(() => {
    const list = tasks.filter(task => {
      if (activeTab !== 'All' && task.status !== activeTab) return false;
      if (priorityFilter !== 'All') {
        if (priorityFilter === 'Normal') {
          if (task.priority !== 'Normal' && task.priority !== 'Medium' && task.priority !== 'Low') return false;
        } else if (task.priority !== priorityFilter) {
          return false;
        }
      }
      if (handledByFilter !== 'All') {
        const handler = task.handledBy || task.assignedTo || '';
        if (handledByFilter === 'Unassigned' && handler) return false;
        if (handledByFilter !== 'Unassigned' && handler !== handledByFilter) return false;
      }
      if (departmentFilter !== 'All' && task.department !== departmentFilter) return false;
      if (sourceFilter !== 'All') {
        if (sourceFilter === 'Department Reporter' && task.source !== 'Department Reporter') return false;
        if (sourceFilter === 'IT Staff' && task.source === 'Department Reporter') return false;
      }

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesId = (task.ticketCode || '').toLowerCase().includes(query) || `#${task.taskNumber}`.includes(query) || task.taskNumber.toString().includes(query);
        const matchesIssue = (task.description || task.title).toLowerCase().includes(query);
        const matchesOwner = task.deviceOwner.toLowerCase().includes(query);
        const matchesDevice = (task.deviceType || '').toLowerCase().includes(query);
        const matchesHandler = (task.handledBy || task.assignedTo || '').toLowerCase().includes(query);
        if (!matchesId && !matchesIssue && !matchesOwner && !matchesDevice && !matchesHandler) {
          return false;
        }
      }

      return true;
    });

    return sortTasksByUrgency(list);
  }, [tasks, activeTab, priorityFilter, handledByFilter, departmentFilter, sourceFilter, searchQuery]);

  const hasActiveFilters = priorityFilter !== 'All' || sourceFilter !== 'All' || handledByFilter !== 'All' || departmentFilter !== 'All';

  const resetFilters = () => {
    setPriorityFilter('All');
    setSourceFilter('All');
    setHandledByFilter('All');
    setDepartmentFilter('All');
    setActiveTab('All');
  };

  return (
    <div className="p-3 sm:p-6 lg:p-8 space-y-4 max-w-7xl mx-auto overflow-y-auto">
      {/* 1. Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {t('tasks.all_title')}
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 ltr-text">
              {filteredTasks.length} {language === 'ar' ? 'تذكرة' : (filteredTasks.length === 1 ? 'ticket' : 'tickets')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => exportToExcel(undefined, filteredTasks)}
            title={t('action.export_excel')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-white" />
            <span>{t('action.export_excel')} (.xlsx)</span>
          </button>

          <button
            onClick={() => exportToCsv(undefined, filteredTasks)}
            title={t('action.export_csv')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>CSV</span>
          </button>

          <button
            onClick={() => setCurrentScreen('new-problem')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{t('header.new_ticket')}</span>
          </button>
        </div>
      </div>

      {/* 2. Operational Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs">
        
        {/* Status Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto">
          {(['All', 'New', 'In Progress', 'On Hold', 'Completed'] as const).map(tab => {
            const count = tabCounts[tab];
            const isActive = activeTab === tab;
            const tabLabel = tab === 'All' ? t('tasks.filter_all') : tStatus(tab);
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#C5A059] text-slate-950 font-bold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span>{tabLabel}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ltr-text ${
                    isActive ? 'bg-slate-900/15 text-slate-950' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Dropdown Filters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={handledByFilter}
            onChange={e => setHandledByFilter(e.target.value)}
            className="text-xs font-medium bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
          >
            <option value="All">{language === 'ar' ? 'كافة الفنيين' : 'All Technicians'}</option>
            {teamList.map(member => (
              <option key={member} value={member}>{member}</option>
            ))}
            <option value="Unassigned">{language === 'ar' ? 'غير مسندة' : 'Unassigned'}</option>
          </select>

          {departments.length > 0 && (
            <select
              value={departmentFilter}
              onChange={e => setDepartmentFilter(e.target.value)}
              className="text-xs font-medium bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
            >
              <option value="All">{t('tasks.filter_department')}</option>
              {departments.map(dept => (
                <option key={dept} value={dept}>{tDept(dept)}</option>
              ))}
            </select>
          )}

          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            className="text-xs font-medium bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
          >
            <option value="All">{t('tasks.filter_priority')}</option>
            <option value="Urgent">{tPriority('Urgent')}</option>
            <option value="High">{tPriority('High')}</option>
            <option value="Normal">{tPriority('Normal')}</option>
          </select>

          <select
            value={sourceFilter}
            onChange={e => setSourceFilter(e.target.value)}
            className="text-xs font-medium bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
          >
            <option value="All">{language === 'ar' ? 'كافة المصادر' : 'All Sources'}</option>
            <option value="Department Reporter">{language === 'ar' ? 'بوابة الأقسام' : 'Department Portal'}</option>
            <option value="IT Staff">{language === 'ar' ? 'إدخال فني داخلي' : 'IT Internal'}</option>
          </select>

          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="text-xs text-slate-500 hover:text-slate-800 underline px-1 py-1 cursor-pointer"
            >
              {language === 'ar' ? 'إعادة تعيين' : 'Reset'}
            </button>
          )}
        </div>
      </div>

      {/* 3. Enterprise Data Register Table */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white rounded-lg border border-slate-200 p-10 text-center shadow-2xs space-y-1.5">
          <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Search className="w-4 h-4" />
          </div>
          <h3 className="text-xs font-bold text-slate-800">{t('tasks.empty_title')}</h3>
          <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
            {t('tasks.empty_desc')}
          </p>
          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="mt-2 text-xs font-bold text-[#8C6228] hover:underline cursor-pointer"
            >
              {language === 'ar' ? 'مسح كافة التصفيات النشطة' : 'Clear all active filters'}
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 px-3">{t('tasks.col_ticket')}</th>
                  <th className="py-2.5 px-3">{t('ticket.created_at')}</th>
                  <th className="py-2.5 px-3">{t('ticket.employee')}</th>
                  <th className="py-2.5 px-3">{t('ticket.department')}</th>
                  <th className="py-2.5 px-3">{t('tasks.col_device')}</th>
                  <th className="py-2.5 px-3">{t('tasks.col_issue')}</th>
                  <th className="py-2.5 px-2.5">{t('tasks.col_priority')}</th>
                  <th className="py-2.5 px-2.5 text-center">{t('tasks.col_status')}</th>
                  <th className="py-2.5 px-3">{t('tasks.col_assigned')}</th>
                  <th className="py-2.5 px-3 text-right">{t('tasks.col_timer')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTasks.map(task => {
                  const handler = task.handledBy || task.assignedTo || (language === 'ar' ? 'غير مسندة' : 'Unassigned');
                  const mins = task.durationMins || Math.max(1, Math.round(task.totalDurationSeconds / 60));
                  const datePart = task.createdAt ? task.createdAt.split(' ')[0] : '—';
                  const assetDisplay = task.assetId ? ` [${task.assetId}]` : (task.deviceName ? ` (${task.deviceName})` : '');

                  return (
                    <tr
                      key={task.id}
                      onClick={() => openTaskDetails(task.id)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                    >
                      {/* Ticket Code */}
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800 group-hover:text-[#8C6228] whitespace-nowrap ltr-text">
                        {task.ticketCode || `#${task.taskNumber}`}
                      </td>

                      {/* Date */}
                      <td className="py-2.5 px-3 text-[11px] font-mono text-slate-500 whitespace-nowrap ltr-text">
                        {datePart}
                      </td>

                      {/* Employee Name */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{task.deviceOwner}</div>
                        {task.source === 'Department Reporter' && (
                          <span className="text-[9px] font-bold uppercase text-purple-700 bg-purple-50 px-1 py-0.2 rounded border border-purple-200/60 inline-block mt-0.5">
                            {language === 'ar' ? 'البوابة' : 'Portal'}
                          </span>
                        )}
                      </td>

                      {/* Department */}
                      <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                        {tDept(task.department)}
                      </td>

                      {/* Equipment / Asset */}
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                        <span>{tDevice(task.deviceType)}</span>
                        <span className="text-slate-400 ltr-text">{assetDisplay}</span>
                      </td>

                      {/* Issue */}
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">
                          {task.title || task.description}
                        </div>
                        {task.resolutionNotes && (
                          <div className="text-[10px] text-emerald-700 truncate mt-0.5 flex items-center gap-1">
                            <span className="truncate">✓ {task.resolutionNotes}</span>
                            {task.resolutionAttachmentPath && (
                              <Paperclip className="w-2.5 h-2.5 shrink-0 text-emerald-600" />
                            )}
                          </div>
                        )}
                      </td>

                      {/* Priority */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <PriorityBadge priority={task.priority} />
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                        <StatusBadge status={task.status} isRunning={task.isTimerRunning} size="sm" />
                      </td>

                      {/* Technician */}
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

                      {/* Duration */}
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono text-xs font-bold text-slate-800 ltr-text">
                        {mins}m
                        <ChevronRight className={`w-3 h-3 text-slate-300 inline-block ml-1 group-hover:text-[#8C6228] transition-all ${isRTL ? 'rotate-180' : 'group-hover:translate-x-0.5'}`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AllTasksPage;
