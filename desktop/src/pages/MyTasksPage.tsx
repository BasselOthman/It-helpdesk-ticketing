import React, { useState } from 'react';
import { 
  Play, 
  Pause, 
  CheckCircle2, 
  Clock, 
  ArrowRight,
  UserCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { StatusBadge, PriorityBadge } from '../components/common/Badge';
import { formatDurationHMS, sortTasksByUrgency } from '../utils/formatters';
import { CompleteTicketModal, ResolutionAttachmentData } from '../components/CompleteTicketModal';
import { Task } from '../types';

type MyTasksFilter = 'active' | 'In Progress' | 'On Hold' | 'Completed' | 'all';

export const MyTasksPage: React.FC = () => {
  const { 
    tasks, 
    workstation, 
    openTaskDetails, 
    setCurrentScreen, 
    startWorkSession, 
    pauseWorkSession, 
    completeTask,
    session 
  } = useApp();

  const { language, isRTL, t, tDept, tDevice } = useLanguage();

  const activeName = session?.user?.name || session?.user?.username || workstation.activeEmployee;

  // Exact & partial matching across user name, username, and active workstation identity
  const userIdentifiers = [
    session?.user?.name,
    session?.user?.username,
    workstation.activeEmployee
  ].filter(Boolean).map(n => n!.trim().toLowerCase());

  const isTaskTakenByMe = (t: Task) => {
    const handledBy = (t.handledBy || '').trim().toLowerCase();
    const assignedTo = (t.assignedTo || '').trim().toLowerCase();
    const activeEmp = (t.activeEmployeeName || '').trim().toLowerCase();
    const resolvedBy = (t.resolvedBy || '').trim().toLowerCase();
    return userIdentifiers.some(id => 
      id && (
        (handledBy && (handledBy === id || handledBy.includes(id) || id.includes(handledBy))) ||
        (assignedTo && (assignedTo === id || assignedTo.includes(id) || id.includes(assignedTo))) ||
        (activeEmp && (activeEmp === id || activeEmp.includes(id) || id.includes(activeEmp))) ||
        (resolvedBy && (resolvedBy === id || resolvedBy.includes(id) || id.includes(resolvedBy)))
      )
    );
  };

  const [statusFilter, setStatusFilter] = useState<MyTasksFilter>('active');
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);

  // All tasks taken by this specific employee
  const myTasks = tasks.filter(isTaskTakenByMe);

  const activeCount = myTasks.filter(t => t.status !== 'Completed').length;
  const inProgressCount = myTasks.filter(t => t.status === 'In Progress').length;
  const onHoldCount = myTasks.filter(t => t.status === 'On Hold').length;
  const completedCount = myTasks.filter(t => t.status === 'Completed').length;

  const assignedTasks = sortTasksByUrgency(
    myTasks.filter(t => {
      if (statusFilter === 'active') return t.status !== 'Completed';
      if (statusFilter === 'all') return true;
      return t.status === statusFilter;
    })
  );

  const handleConfirmComplete = (notes: string, attachment: ResolutionAttachmentData | null) => {
    if (completingTaskId) {
      completeTask(completingTaskId, activeName, notes, attachment);
      setCompletingTaskId(null);
    }
  };

  return (
    <div className="p-6 md:p-10 space-y-6 max-w-6xl mx-auto overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-[#C5A059]" />
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
              {language === 'ar' ? 'مهامي' : 'My Tasks'}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {language === 'ar' 
              ? 'عرض حصري للتذاكر التي تم استلامها والعمل عليها من قبلك فقط.' 
              : 'Showing only tasks taken and handled by you.'}
          </p>
        </div>

        {/* Bound Technician Indicator */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white border border-[#E8ECF2] shadow-xs text-xs font-semibold text-slate-900 self-start sm:self-auto">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>{language === 'ar' ? 'الموظف المسؤول:' : 'Technician:'} <strong className="text-[#8C6228] font-bold">{activeName}</strong></span>
          <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-mono font-bold">
            {activeCount} {language === 'ar' ? 'نشطة' : 'active'}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
        <button
          onClick={() => setStatusFilter('active')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
            statusFilter === 'active'
              ? 'bg-[#C5A059] text-slate-950 shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>{language === 'ar' ? 'المهام النشطة' : 'Active Tasks'}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/10">
            {activeCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter('In Progress')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            statusFilter === 'In Progress'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>{language === 'ar' ? 'قيد التنفيذ' : 'In Progress'}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/10">
            {inProgressCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter('On Hold')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            statusFilter === 'On Hold'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>{language === 'ar' ? 'معلقة / انتظار' : 'On Hold'}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/10">
            {onHoldCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter('Completed')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            statusFilter === 'Completed'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>{language === 'ar' ? 'المنجزة' : 'Completed'}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/10">
            {completedCount}
          </span>
        </button>

        <button
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
            statusFilter === 'all'
              ? 'bg-[#C5A059] text-slate-950 font-bold shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>{language === 'ar' ? 'كافة المهام' : 'All Taken'}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-black/10">
            {myTasks.length}
          </span>
        </button>
      </div>

      {/* Tasks Grid */}
      <div className="space-y-4">
        {assignedTasks.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E8ECF2] p-12 text-center shadow-xs">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-900">
              {language === 'ar' 
                ? `لا توجد مهام مطابقة للموظف ${activeName}` 
                : `No matching tasks taken by ${activeName}`}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {language === 'ar' 
                ? 'يمكنك استلام تذكرة جديدة من قائمة كافة التذاكر لبدء العمل عليها.' 
                : 'You can pick and take an open ticket from All Tasks to start work.'}
            </p>
            <button
              onClick={() => setCurrentScreen('all-tasks')}
              className="mt-4 px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold hover:bg-slate-200 cursor-pointer transition-colors"
            >
              {t('nav.all_tasks')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignedTasks.map(task => (
              <div
                key={task.id}
                className="bg-white rounded-xl border border-[#E8ECF2] p-5 shadow-xs flex flex-col justify-between space-y-4 hover:border-[#C5A059]/50 hover:shadow-sm transition-all"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500 ltr-text">{task.ticketCode || `#${task.taskNumber}`}</span>
                      <PriorityBadge priority={task.priority} />
                      <StatusBadge status={task.status} isRunning={task.isTimerRunning} />
                    </div>
                    <button
                      onClick={() => openTaskDetails(task.id)}
                      className="text-xs font-semibold text-[#8C6228] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>{t('action.view_details')}</span>
                      <ArrowRight className={`w-3.5 h-3.5 ${isRTL ? 'rotate-180' : ''}`} />
                    </button>
                  </div>

                  <h3 
                    onClick={() => openTaskDetails(task.id)}
                    className="text-sm font-bold text-slate-900 mt-2.5 cursor-pointer hover:text-[#8C6228] transition-colors truncate"
                  >
                    {task.title || task.description}
                  </h3>

                  <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                    {task.description}
                  </p>

                  <div className="mt-3 text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-slate-800">{task.deviceOwner}</span>
                    <span>•</span>
                    <span>{tDept(task.department)}</span>
                    <span>•</span>
                    <span className="font-medium text-slate-700">{tDevice(task.deviceType)}</span>
                  </div>
                </div>

                {/* Bottom Bar: Timer & Actions */}
                <div className="pt-3 border-t border-[#E8ECF2] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className={`w-4 h-4 ${task.isTimerRunning ? 'text-amber-500 animate-spin' : 'text-slate-400'}`} />
                    <span className="font-mono text-sm font-bold text-slate-900 ltr-text">
                      {formatDurationHMS(task.totalDurationSeconds)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {task.status !== 'Completed' && (
                      <>
                        {task.isTimerRunning ? (
                          <button
                            onClick={() => pauseWorkSession(task.id)}
                            className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Pause className="w-3 h-3 fill-current" />
                            <span>{t('action.pause_timer')}</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => startWorkSession(task.id, activeName)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>{task.totalDurationSeconds > 0 ? t('action.resume_timer') : t('action.start_work')}</span>
                          </button>
                        )}

                        <button
                          onClick={() => setCompletingTaskId(task.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                        >
                          {t('action.complete')}
                        </button>
                      </>
                    )}
                    {task.status === 'Completed' && (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>{language === 'ar' ? 'مكتملة' : 'Resolved'}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Completion Modal */}
      <CompleteTicketModal
        isOpen={!!completingTaskId}
        onClose={() => setCompletingTaskId(null)}
        onConfirm={handleConfirmComplete}
        handledByName={activeName}
      />
    </div>
  );
};

export default MyTasksPage;
