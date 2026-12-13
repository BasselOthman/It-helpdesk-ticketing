import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  Clock, 
  Play, 
  Pause, 
  CheckCircle2, 
  RotateCcw, 
  Edit3, 
  AlertCircle, 
  ExternalLink, 
  Trash2, 
  Loader2, 
  AlertTriangle,
  Monitor,
  Plus,
  Shield,
  Check,
  Wifi,
  Paperclip
} from 'lucide-react';
import { useApp, getApiBaseUrl } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { StatusBadge, PriorityBadge } from '../components/common/Badge';
import { formatDurationHMS } from '../utils/formatters';
import { Modal } from '../components/common/Modal';
import { CompleteTicketModal, ResolutionAttachmentData } from '../components/CompleteTicketModal';
import { Priority, RemoteAccessInfo } from '../types';
import { TicketChat } from '../components/TicketChat';
import { isEmployeeActive, isItMember } from '../utils/teamUtils';
import {
  fetchRemoteAccessInfo,
  updateRemoteAccessInfo,
  launchRemoteSession,
  formatAnyDeskId,
  cleanAnyDeskId
} from '../services/remoteAccessService';

export const TaskDetailsPage: React.FC = () => {
  const { 
    selectedTaskId, 
    tasks, 
    employees,
    activityLogs, 
    workstation, 
    setCurrentScreen, 
    startWorkSession, 
    forceTakeoverWorkSession,
    pauseWorkSession, 
    completeTask, 
    reopenTask, 
    deleteTask,
    updateTask,
    isAdmin,
    session,
    getAuthHeaders
  } = useApp();

  const { language, isRTL, t, tDept, tPriority } = useLanguage();
  const isArabic = language === 'ar';

  const task = tasks.find(t => t.id === selectedTaskId || String(t.taskNumber) === String(selectedTaskId)) || tasks[0];

  const teamList = employees.filter(e => isItMember(e) && (isEmployeeActive(e) || e.name === task?.handledBy || e.name === task?.assignedTo)).map(e => e.name);

  const currentUserName = session?.user?.name || session?.user?.full_name || session?.user?.username || workstation.activeEmployee || 'IT Staff';
  const userIdentifiers = [
    session?.user?.name,
    session?.user?.full_name,
    session?.user?.username,
    workstation.activeEmployee,
  ]
    .filter(Boolean)
    .map(v => v!.trim().toLowerCase());

  const matchesCurrentUser = (value?: string | null) => {
    const clean = (value || '').trim().toLowerCase();
    return Boolean(clean && userIdentifiers.includes(clean));
  };

  const isHandledByOther = Boolean(
    task?.isTimerRunning &&
    task?.activeEmployeeName &&
    !matchesCurrentUser(task.activeEmployeeName)
  );

  const isAssignedToMe = Boolean(
    task && (
      matchesCurrentUser(task.handledBy) ||
      matchesCurrentUser(task.assignedTo) ||
      matchesCurrentUser(task.activeEmployeeName)
    )
  );
  const isTicketParty = Boolean(
    task && (
      matchesCurrentUser(task.deviceOwner) ||
      matchesCurrentUser(task.createdBy)
    )
  );
  const canAccessChat = Boolean(isAdmin || isAssignedToMe || isTicketParty);

  const [isSyncingStartWork, setIsSyncingStartWork] = useState(false);
  const [chatSyncKey, setChatSyncKey] = useState(0);

  const handleStartWork = async () => {
    if (!task) return;
    setIsSyncingStartWork(true);
    try {
      const res = startWorkSession(task.id, currentUserName);
      if (res.syncedPromise) {
        await res.syncedPromise;
      }
      setChatSyncKey(prev => prev + 1);
    } finally {
      setIsSyncingStartWork(false);
    }
  };

  const handleForceTakeover = async () => {
    if (!task) return;
    setIsSyncingStartWork(true);
    try {
      await forceTakeoverWorkSession(task.id, currentUserName);
      setChatSyncKey(prev => prev + 1);
    } finally {
      setIsSyncingStartWork(false);
    }
  };

  // Authorized IT Staff Verification
  const isAuthorizedIT = Boolean(
    isAdmin || 
    session?.user?.role?.toLowerCase().includes('it') || 
    session?.user?.role?.toLowerCase().includes('admin') || 
    session?.user?.department?.toLowerCase().includes('it') ||
    workstation?.activeEmployee
  );

  // Remote Access (AnyDesk) State
  const [remoteInfo, setRemoteInfo] = useState<RemoteAccessInfo | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [registerAnyDeskId, setRegisterAnyDeskId] = useState('');
  const [registerIpAddress, setRegisterIpAddress] = useState('');
  const [registerDeviceName, setRegisterDeviceName] = useState('');
  const [isSavingRemote, setIsSavingRemote] = useState(false);
  const [saveRemoteError, setSaveRemoteError] = useState<string | null>(null);
  const [showInlineAnyDeskInput, setShowInlineAnyDeskInput] = useState(false);
  const [inlineAnyDeskId, setInlineAnyDeskId] = useState('');

  // Sync Remote Access details for this ticket
  useEffect(() => {
    if (!task) return;

    // Seed initial state immediately from task
    setRemoteInfo({
      task_id: task.id,
      task_number: task.taskNumber,
      ticket_code: task.ticketCode,
      employee_name: task.deviceOwner,
      department: task.department,
      device_name: task.deviceName,
      asset_id: task.assetId,
      device_type: task.deviceType,
      ip_address: task.ipAddress,
      anydesk_id: task.anydeskId,
      provider: task.remoteProvider || 'anydesk',
      has_registered_id: Boolean(task.anydeskId && task.anydeskId.trim()),
      can_connect: Boolean((task.anydeskId && task.anydeskId.trim()) || (task.ipAddress && task.ipAddress.trim())),
    });

    let isCancelled = false;
    fetchRemoteAccessInfo(task.id, getAuthHeaders ? getAuthHeaders() : {})
      .then(info => {
        if (!isCancelled && info) {
          setRemoteInfo(info);
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, [task?.id, task?.anydeskId, task?.ipAddress, task?.deviceName]);

  const resolvedAnyDeskId = (remoteInfo?.anydesk_id || task?.anydeskId || '').trim();
  const resolvedIpAddress = (remoteInfo?.ip_address || task?.ipAddress || '').trim();

  const handleConnectViaIp = async () => {
    if (!resolvedIpAddress) return;
    setIsConnecting(true);
    setLaunchFeedback(null);
    try {
      const res = await launchRemoteSession(remoteInfo?.provider || 'anydesk', resolvedIpAddress);
      if (res.success) {
        setLaunchFeedback({
          success: true,
          message: language === 'ar'
            ? `تم فتح AnyDesk بنجاح عبر عنوان الشبكة (${resolvedIpAddress}). جاري إنشاء الاتصال...`
            : `AnyDesk launched for LAN IP (${resolvedIpAddress}). Initiating direct network connection...`,
        });
      } else {
        setLaunchFeedback({
          success: false,
          message: res.error || (language === 'ar'
            ? 'تعذر تشغيل AnyDesk. يرجى التأكد من تثبيت AnyDesk على جهازك.'
            : 'Could not launch AnyDesk. Please verify AnyDesk is installed on your workstation.'),
        });
      }
    } catch (err: any) {
      setLaunchFeedback({
        success: false,
        message: err?.message || 'Error launching AnyDesk via IP',
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleConnectAnyDesk = async () => {
    const targetId = remoteInfo?.anydesk_id || task?.anydeskId;
    if (!targetId || !targetId.trim()) {
      // User requirement: If the account has no ID, open AnyDesk app and show inline ID input
      setIsConnecting(true);
      setLaunchFeedback(null);
      try {
        await launchRemoteSession('anydesk', '');
        setShowInlineAnyDeskInput(true);
        setLaunchFeedback({
          success: true,
          message: language === 'ar'
            ? 'تم فتح تطبيق AnyDesk بنجاح. أدخل معرف AnyDesk الخاص بالموظف في الحقل أدناه للاتصال به وحفظه على حسابه.'
            : 'AnyDesk launched. Enter employee AnyDesk ID below to connect and save to their account.',
        });
      } catch (err: any) {
        setShowInlineAnyDeskInput(true);
        setLaunchFeedback({
          success: false,
          message: err?.message || 'AnyDesk launched. Enter ID below.',
        });
      } finally {
        setIsConnecting(false);
      }
      return;
    }

    setIsConnecting(true);
    setLaunchFeedback(null);
    try {
      const res = await launchRemoteSession(remoteInfo?.provider || 'anydesk', targetId);
      if (res.success) {
        setLaunchFeedback({
          success: true,
          message: language === 'ar'
            ? `تم فتح AnyDesk بنجاح (${formatAnyDeskId(targetId)}). جاري إنشاء الاتصال...`
            : `AnyDesk launched for ID (${formatAnyDeskId(targetId)}). Initiating remote connection...`,
        });
      } else {
        setLaunchFeedback({
          success: false,
          message: res.error || (language === 'ar'
            ? 'تعذر تشغيل AnyDesk. يرجى التأكد من تثبيت AnyDesk على جهازك.'
            : 'Could not launch AnyDesk. Please verify AnyDesk is installed on your workstation.'),
        });
      }
    } catch (err: any) {
      setLaunchFeedback({
        success: false,
        message: err?.message || 'Error launching remote access session',
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleInlineConnectAndSave = async () => {
    const cleanId = cleanAnyDeskId(inlineAnyDeskId);
    if (!cleanId) {
      setLaunchFeedback({
        success: false,
        message: language === 'ar' ? 'يرجى إدخال معرف AnyDesk صحيح.' : 'Please enter a valid AnyDesk ID.',
      });
      return;
    }
    setIsSavingRemote(true);
    try {
      // 1. Immediately launch AnyDesk with the entered ID
      await launchRemoteSession('anydesk', cleanId);

      // 2. Persist to ticket, device asset, department staff, and user account
      const updated = await updateRemoteAccessInfo(
        task.id,
        {
          anydesk_id: cleanId,
          device_name: remoteInfo?.device_name || task.deviceName || undefined,
          provider: 'anydesk',
        },
        getAuthHeaders ? getAuthHeaders() : {}
      );
      setRemoteInfo(updated);
      setShowInlineAnyDeskInput(false);
      setInlineAnyDeskId('');
      setLaunchFeedback({
        success: true,
        message: language === 'ar'
          ? `تم الاتصال وحفظ معرف AnyDesk بنجاح (${formatAnyDeskId(cleanId)}).`
          : `Connected and saved AnyDesk ID (${formatAnyDeskId(cleanId)}) to account.`,
      });
    } catch (err: any) {
      setLaunchFeedback({
        success: false,
        message: err?.message || 'Failed to save AnyDesk ID.',
      });
    } finally {
      setIsSavingRemote(false);
    }
  };

  const handleSaveRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = cleanAnyDeskId(registerAnyDeskId);
    const cleanIp = registerIpAddress.trim();
    if (!cleanId && !cleanIp) {
      setSaveRemoteError(
        language === 'ar'
          ? 'يرجى إدخال معرف AnyDesk أو عنوان IP الخاص بالجهاز على الأقل.'
          : 'Please enter at least an AnyDesk ID or a Device LAN IP address.'
      );
      return;
    }
    setIsSavingRemote(true);
    setSaveRemoteError(null);
    try {
      const updated = await updateRemoteAccessInfo(
        task.id,
        {
          anydesk_id: cleanId || undefined,
          ip_address: cleanIp || undefined,
          device_name: registerDeviceName.trim() || undefined,
          provider: 'anydesk',
        },
        getAuthHeaders ? getAuthHeaders() : {}
      );
      setRemoteInfo(updated);
      setIsRegisterModalOpen(false);
      const savedLabel = [
        cleanId ? formatAnyDeskId(cleanId) : null,
        cleanIp ? `IP: ${cleanIp}` : null,
      ].filter(Boolean).join(' • ');
      setLaunchFeedback({
        success: true,
        message: language === 'ar'
          ? `تم حفظ بيانات الوصول عن بُعد بنجاح (${savedLabel}).`
          : `Remote access info (${savedLabel}) saved and synchronized successfully.`,
      });
    } catch (err: any) {
      setSaveRemoteError(err?.message || 'Failed to save remote access info.');
    } finally {
      setIsSavingRemote(false);
    }
  };

  // Modals & Forms
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editIssue, setEditIssue] = useState('');
  const [editEmpName, setEditEmpName] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editPriority, setEditPriority] = useState<Priority>('Normal');
  const [editHandledBy, setEditHandledBy] = useState('');

  // Complete modal
  const [isCompleteModalOpen, setIsCompleteModalOpen] = useState(false);

  // Reopen modal
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  // Delete modal (Admin Only)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (!task) return;
    setIsDeleting(true);
    setDeleteError(null);
    const res = await deleteTask(task.id);
    setIsDeleting(false);
    if (res.success) {
      setIsDeleteModalOpen(false);
      setCurrentScreen('all-tasks');
    } else {
      setDeleteError(res.error || 'Failed to delete ticket.');
    }
  };

  if (!task) {
    return (
      <div className="p-12 text-center max-w-md mx-auto space-y-3">
        <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-sm font-bold text-slate-800">{language === 'ar' ? 'التذكرة غير موجودة' : 'Ticket not found'}</h2>
        <p className="text-xs text-slate-500">{language === 'ar' ? 'ربما تم نقل أو إغلاق التذكرة المطلوبة.' : 'The requested ticket may have been moved or removed.'}</p>
        <button
          onClick={() => setCurrentScreen('all-tasks')}
          className="mt-2 px-4 py-2 bg-[#C5A059] text-slate-950 text-xs font-bold rounded hover:bg-[#B88D4B] transition-colors cursor-pointer"
        >
          {language === 'ar' ? 'العودة لسجل التذاكر' : 'Return to Ticket Register'}
        </button>
      </div>
    );
  }

  const taskLogs = activityLogs.filter(log => log.taskId === task.id);
  const mins = task.durationMins || Math.max(1, Math.round(task.totalDurationSeconds / 60));

  const handleOpenEdit = () => {
    setEditIssue(task.description || task.title);
    setEditEmpName(task.deviceOwner);
    setEditDepartment(task.department);
    setEditPriority(task.priority);
    setEditHandledBy(task.handledBy || task.assignedTo || workstation.activeEmployee || 'Admin');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = () => {
    updateTask(task.id, {
      title: editIssue.length > 50 ? editIssue.substring(0, 50) + '...' : editIssue,
      description: editIssue,
      deviceOwner: editEmpName,
      department: editDepartment,
      priority: editPriority,
      handledBy: editHandledBy,
      assignedTo: editHandledBy,
    });
    setIsEditModalOpen(false);
  };

  const handleConfirmComplete = (notes: string, attachment: ResolutionAttachmentData | null) => {
    completeTask(task.id, currentUserName, notes, attachment);
    setIsCompleteModalOpen(false);
  };

  const handleConfirmReopen = () => {
    reopenTask(task.id, currentUserName, reopenReason);
    setIsReopenModalOpen(false);
    setReopenReason('');
  };

  return (
    <div className="p-3 sm:p-6 lg:p-8 space-y-4 max-w-6xl mx-auto overflow-y-auto">
      {/* 1. Breadcrumb Bar */}
      <div className="flex items-center justify-between pb-1">
        <button
          onClick={() => setCurrentScreen('all-tasks')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <ArrowLeft className={`w-3.5 h-3.5 ${isRTL ? 'rotate-180' : ''}`} />
          <span>{language === 'ar' ? 'الرجوع إلى كافة التذاكر' : 'Back to All Tickets'}</span>
        </button>

        <span className="text-[11px] font-mono text-slate-500 ltr-text">
          {t('ticket.created_at')}: {task.createdAt}
        </span>
      </div>

      {/* 2. Top Ticket Summary Bar */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 ltr-text">
              {task.ticketCode || `#${task.taskNumber}`}
            </span>
            <PriorityBadge priority={task.priority} />
            <StatusBadge status={task.status} isRunning={task.isTimerRunning} />
            {task.source === 'Department Reporter' ? (
              <span className="text-[10px] font-bold uppercase tracking-wider bg-purple-50 text-purple-700 px-2 py-0.5 rounded border border-purple-200/60">
                {language === 'ar' ? 'بوابة الأقسام' : 'Department Portal'}
              </span>
            ) : (
              <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-200">
                {language === 'ar' ? 'إدخال داخلي' : 'IT Staff'}
              </span>
            )}
          </div>

          <h1 className="text-base font-bold text-slate-900 leading-snug">
            {task.title || task.description}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleOpenEdit}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-slate-500" />
            <span>{t('action.edit')}</span>
          </button>
        </div>
      </div>

      {/* 3. Main Operational Two Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        
        {/* Left Column (8 cols): Work Timer & Problem Details */}
        <div className="lg:col-span-8 space-y-4">
          
          {/* Real-time Collision Banner if another technician took the task */}
          {isHandledByOther && (
            <div className="bg-amber-50 border-l-4 border-amber-500 p-3.5 rounded-r-lg shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="relative flex h-3 w-3 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-600"></span>
                </span>
                <div>
                  <p className="text-xs font-bold text-amber-950">
                    {language === 'ar'
                      ? `⚠️ تنبيه: الفني (${task.activeEmployeeName}) يعمل حالياً على هذه التذكرة`
                      : `⚠️ Active Work in Progress: (${task.activeEmployeeName}) is currently working on this ticket`}
                  </p>
                  <p className="text-[11px] text-amber-800">
                    {language === 'ar'
                      ? 'تم قفل بدء العمل لتجنب تكرار المجهود على نفس الجهاز.'
                      : 'Work timer is active on their machine. Avoid duplicating work on the same PC.'}
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  onClick={handleForceTakeover}
                  className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded shadow-2xs transition-colors shrink-0 cursor-pointer"
                >
                  {language === 'ar' ? 'استلام جبري (مشرف)' : 'Take Over Session (Admin)'}
                </button>
              )}
            </div>
          )}

          {/* Work Session & Duration Panel */}
          <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#8C6228]" />
                <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  {language === 'ar' ? 'مؤقت جلسة العمل' : 'Session Work Timer'}
                </span>
              </div>
              <div className="text-xs">
                {task.isTimerRunning ? (
                  <span className="text-amber-800 font-semibold flex items-center gap-1.5 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60 text-[11px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                    {language === 'ar' ? 'المؤقت نشط الآن' : 'Timer running'} ({task.activeEmployeeName || workstation.activeEmployee})
                  </span>
                ) : task.status === 'Completed' ? (
                  <span className="text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60 text-[11px]">
                    {language === 'ar' ? `مكتملة ومغلقة (${mins} دقيقة إجمالياً)` : `Resolved (${mins} mins total)`}
                  </span>
                ) : (
                  <span className="text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                    {t('ticket.timer_paused')}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-1">
              <div>
                <span className="text-[11px] font-medium text-slate-500 block">{t('ticket.duration')}</span>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-mono font-extrabold text-slate-900 ltr-text">
                    {mins} <span className="text-xs font-sans font-semibold text-slate-500">{language === 'ar' ? 'دقيقة' : 'mins'}</span>
                  </span>
                  <span className="text-xs font-mono text-slate-500 ltr-text">
                    ({formatDurationHMS(task.totalDurationSeconds)})
                  </span>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                {task.status === 'New' && (
                  <button
                    onClick={handleStartWork}
                    disabled={isSyncingStartWork}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t('action.start_work')}</span>
                  </button>
                )}

                {task.status === 'In Progress' && (
                  <>
                    {task.isTimerRunning ? (
                      <button
                        onClick={() => pauseWorkSession(task.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5 fill-current" />
                        <span>{t('action.pause_timer')}</span>
                      </button>
                    ) : (
                      <button
                        onClick={handleStartWork}
                        disabled={isSyncingStartWork}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{t('action.resume_timer')}</span>
                      </button>
                    )}

                    <button
                      onClick={() => setIsCompleteModalOpen(true)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('action.complete')}</span>
                    </button>
                  </>
                )}

                {task.status === 'On Hold' && (
                  <>
                    <button
                      onClick={handleStartWork}
                      disabled={isSyncingStartWork}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t('action.resume_timer')}</span>
                    </button>
                    <button
                      onClick={() => setIsCompleteModalOpen(true)}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('action.complete')}</span>
                    </button>
                  </>
                )}

                {task.status === 'Completed' && (
                  <button
                    onClick={() => setIsReopenModalOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                    <span>{t('action.reopen')}</span>
                  </button>
                )}

                {/* Admin Only Delete Action */}
                {isAdmin && (
                  <button
                    onClick={() => {
                      setDeleteError(null);
                      setIsDeleteModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition-colors cursor-pointer"
                    title={language === 'ar' ? 'حذف التذكرة نهائياً (للمسؤول فقط)' : 'Permanently remove ticket (Admin Only)'}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                    <span>{language === 'ar' ? 'حذف التذكرة' : 'Delete Ticket'}</span>
                  </button>
                )}

                {/* Prominent AnyDesk Remote Access Buttons */}
                {isAuthorizedIT && (
                  <>
                    {resolvedAnyDeskId ? (
                      <>
                        <button
                          onClick={handleConnectAnyDesk}
                          disabled={isConnecting}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                          title={language === 'ar' ? 'فتح جلسة تحكم عن بُعد عبر AnyDesk' : 'Open AnyDesk Remote Desktop session'}
                        >
                          {isConnecting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5" />
                          )}
                          <span>{language === 'ar' ? 'اتصال عبر AnyDesk' : 'Connect via AnyDesk'}</span>
                        </button>
                        {resolvedIpAddress && (
                          <button
                            onClick={handleConnectViaIp}
                            disabled={isConnecting}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50 ltr-text"
                            title={language === 'ar' ? `الاتصال المباشر عبر IP الشبكة (${resolvedIpAddress})` : `Connect via device LAN IP (${resolvedIpAddress})`}
                          >
                            <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{language === 'ar' ? `اتصال عبر IP (${resolvedIpAddress})` : `Connect via IP (${resolvedIpAddress})`}</span>
                          </button>
                        )}
                      </>
                    ) : resolvedIpAddress ? (
                      <button
                        onClick={handleConnectViaIp}
                        disabled={isConnecting}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50 ltr-text"
                        title={language === 'ar' ? `الاتصال المباشر عبر IP الجهاز (${resolvedIpAddress}) بدون الحاجة لمعرف AnyDesk` : `Connect directly via device LAN IP (${resolvedIpAddress}) without AnyDesk ID`}
                      >
                        {isConnecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wifi className="w-3.5 h-3.5" />
                        )}
                        <span>{language === 'ar' ? `اتصال عبر IP (${resolvedIpAddress})` : `Connect via IP (${resolvedIpAddress})`}</span>
                      </button>
                    ) : (
                      <button
                        onClick={handleConnectAnyDesk}
                        disabled={isConnecting}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                        title={language === 'ar' ? 'فتح جلسة تحكم عن بُعد عبر AnyDesk' : 'Open AnyDesk Remote Desktop session'}
                      >
                        {isConnecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Monitor className="w-3.5 h-3.5" />
                        )}
                        <span>{language === 'ar' ? 'اتصال عبر AnyDesk' : 'Connect via AnyDesk'}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* AnyDesk & Device IP Status Pill & Quick Info */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    {language === 'ar' ? 'معرف AnyDesk:' : 'AnyDesk ID:'}
                  </span>
                  {resolvedAnyDeskId ? (
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                        {formatAnyDeskId(resolvedAnyDeskId)}
                      </span>
                      {(remoteInfo?.device_name || task.deviceName) && (
                        <span className="text-slate-500 text-[11px] font-mono">
                          ({remoteInfo?.device_name || task.deviceName})
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400 italic text-[11px]">
                      {resolvedIpAddress
                        ? (language === 'ar' ? 'غير مسجل (متاح عبر IP)' : 'Not registered (IP available)')
                        : (language === 'ar' ? 'غير مسجل (سيتم فتح التطبيق وإدخاله يدوياً)' : 'Not registered (opens app for manual input)')}
                    </span>
                  )}
                </div>

                {resolvedIpAddress && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      {language === 'ar' ? 'عنوان IP:' : 'Device IP:'}
                    </span>
                    <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 ltr-text">
                      {resolvedIpAddress}
                    </span>
                  </div>
                )}
              </div>

              {isAuthorizedIT && (
                <button
                  type="button"
                  onClick={() => {
                    setRegisterAnyDeskId(resolvedAnyDeskId);
                    setRegisterIpAddress(resolvedIpAddress);
                    setRegisterDeviceName(remoteInfo?.device_name || task.deviceName || task.assetId || '');
                    setSaveRemoteError(null);
                    setIsRegisterModalOpen(true);
                  }}
                  className="text-[11px] text-[#C5A059] hover:text-[#B88D4B] font-semibold underline cursor-pointer"
                >
                  {resolvedAnyDeskId
                    ? (language === 'ar' ? 'تعديل المعرف / IP' : 'Change ID / IP')
                    : (language === 'ar' ? '+ تسجيل معرف AnyDesk' : '+ Register ID')}
                </button>
              )}
            </div>

            {/* Launch Feedback Banner */}
            {launchFeedback && (
              <div
                className={`p-2.5 rounded-lg text-xs flex items-center justify-between gap-2 animate-in fade-in ${
                  launchFeedback.success
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : 'bg-rose-50 text-rose-900 border border-rose-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {launchFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{launchFeedback.message}</span>
                </div>
                <button
                  onClick={() => setLaunchFeedback(null)}
                  className="text-slate-400 hover:text-slate-700 text-xs px-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Inline Manual AnyDesk Entry when no ID is set or when user clicks connect */}
            {showInlineAnyDeskInput && (
              <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-in fade-in">
                <div className="flex items-center gap-2 text-amber-950 font-medium">
                  <Monitor className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    {language === 'ar'
                      ? `تم فتح AnyDesk. أدخل معرف AnyDesk للموظف (${task.deviceOwner}):`
                      : `AnyDesk opened. Enter AnyDesk ID for (${task.deviceOwner}):`}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={inlineAnyDeskId}
                    onChange={e => setInlineAnyDeskId(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleInlineConnectAndSave()}
                    placeholder="123 456 789"
                    className="w-36 bg-white border border-amber-300 rounded px-2.5 py-1.5 font-mono font-bold text-slate-900 focus:outline-none focus:border-rose-500"
                    autoFocus
                  />
                  <button
                    onClick={handleInlineConnectAndSave}
                    disabled={!inlineAnyDeskId.trim() || isSavingRemote}
                    className="flex items-center gap-1 px-3 py-1.5 bg-[#EF4444] hover:bg-[#DC2626] text-white font-bold rounded shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSavingRemote ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Check className="w-3 h-3" />
                    )}
                    <span>{language === 'ar' ? 'اتصال وحفظ' : 'Connect & Save'}</span>
                  </button>
                  <button
                    onClick={() => setShowInlineAnyDeskInput(false)}
                    className="px-2 py-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {language === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Issue Description Block */}
          <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-2xs space-y-3">
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
              {t('ticket.issue')}
            </span>
            <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-line bg-slate-50/70 p-3.5 rounded border border-slate-200 font-sans">
              {task.description || task.title}
            </div>

            {task.attachmentPath && (
              <div className="pt-1 space-y-1.5">
                <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                  {language === 'ar' ? 'الملف المرفق' : 'Attachment'}
                </span>
                <a
                  href={`${getApiBaseUrl()}${task.attachmentPath}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold hover:bg-blue-100 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'معاينة المرفق' : 'View File'}</span>
                </a>
              </div>
            )}

            {/* Resolution Section */}
            <div className="pt-2 space-y-1.5">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                {t('ticket.resolution')}
              </span>
              {task.resolutionNotes ? (
                <div className="text-xs text-emerald-900 bg-emerald-50/80 p-3 rounded border border-emerald-200 leading-relaxed space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-800 mb-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{language === 'ar' ? 'تم الحل بواسطة' : 'Resolved by'} {task.handledBy || (language === 'ar' ? 'مسؤول الدعم الفني' : 'IT Technician')}</span>
                  </div>
                  <div className="whitespace-pre-line">{task.resolutionNotes}</div>

                  {task.resolutionAttachmentPath && (() => {
                    const fileUrl = `${getApiBaseUrl()}${task.resolutionAttachmentPath}`;
                    const isImage = /\.(png|jpe?g|gif|webp|bmp)$/i.test(task.resolutionAttachmentPath);
                    return (
                      <div className="pt-2 border-t border-emerald-200/80 space-y-1.5">
                        <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
                          {t('ticket.resolution_attachment_label')}
                        </span>
                        {isImage && (
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block rounded-md overflow-hidden border border-emerald-200 bg-white hover:opacity-95 transition-opacity"
                          >
                            <img
                              src={fileUrl}
                              alt={task.resolutionAttachmentFilename || 'Resolution attachment'}
                              className="max-h-56 w-auto object-contain"
                            />
                          </a>
                        )}
                        <div>
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-emerald-800 border border-emerald-300 text-xs font-semibold hover:bg-emerald-100/60 transition-colors"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>{task.resolutionAttachmentFilename || t('ticket.view_file')}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded border border-slate-200">
                  {language === 'ar' ? 'التذكرة مفتوحة حالياً. سيتم تسجيل تقرير الحل والإجراءات المتبعة عند إتمام المعالجة.' : 'Ticket is currently open. Resolution description will be documented upon completion.'}
                </div>
              )}
            </div>
          </div>

          {/* Real-Time Live Ticket Chat (shown only to authorized ticket owner/admin; other technicians' chats are hidden) */}
          {canAccessChat ? (
            isSyncingStartWork ? (
              <div className="bg-white rounded-lg border border-slate-200 shadow-2xs p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#C5A059]" />
                <span>{language === 'ar' ? 'جاري فتح محادثة التذكرة...' : 'Opening ticket conversation...'}</span>
              </div>
            ) : (
              <TicketChat
                taskId={task.id}
                taskNumber={task.taskNumber}
                ticketCode={task.ticketCode}
                reporterName={task.deviceOwner}
                department={task.department}
                handledBy={task.handledBy}
                syncKey={chatSyncKey}
              />
            )
          ) : !task.handledBy && !task.assignedTo ? (
            <div className="bg-white rounded-lg border border-slate-200 shadow-2xs p-4 flex items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                {language === 'ar'
                  ? 'ابدأ العمل على هذه التذكرة لفتح المحادثة المباشرة مع الموظف.'
                  : 'Start work on this ticket to open the live chat with the employee.'}
              </span>
              <button
                onClick={handleStartWork}
                disabled={isSyncingStartWork}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0 disabled:opacity-60"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>{t('action.start_work')}</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Right Column (4 cols): Remote Access & Timeline */}
        <div className="lg:col-span-4 space-y-4">
          
          {/* Remote Access (AnyDesk) Panel */}
          <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-2xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-rose-50 border border-rose-200/80 flex items-center justify-center text-rose-600">
                  <Monitor className="w-3.5 h-3.5" />
                </span>
                <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  {language === 'ar' ? 'الوصول عن بُعد' : 'Remote Access'}
                </span>
              </div>
              <div>
                {resolvedAnyDeskId ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {language === 'ar' ? 'AnyDesk جاهز' : 'AnyDesk Ready'}
                  </span>
                ) : resolvedIpAddress ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                    {language === 'ar' ? 'جاهز عبر IP' : 'LAN IP Ready'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                    <AlertCircle className="w-3 h-3 text-amber-600" />
                    {language === 'ar' ? 'المعرف غير مسجل' : 'ID Missing'}
                  </span>
                )}
              </div>
            </div>

            {/* Device & Remote Access Information */}
            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">{language === 'ar' ? 'اسم الجهاز:' : 'Device:'}</span>
                <span className="text-slate-900 font-mono text-[11px] font-semibold ltr-text">
                  {remoteInfo?.device_name || task.deviceName || task.assetId || (language === 'ar' ? 'غير محدد' : 'Unassigned')}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">{language === 'ar' ? 'الموظف والقسم:' : 'User / Dept:'}</span>
                <span className="text-slate-800 font-medium truncate max-w-[170px]" title={`${task.deviceOwner} (${tDept(task.department)})`}>
                  {task.deviceOwner} ({tDept(task.department)})
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">{language === 'ar' ? 'عنوان IP للجهاز:' : 'Device LAN IP:'}</span>
                {resolvedIpAddress ? (
                  <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-mono text-[11px] font-bold ltr-text select-all">
                    {resolvedIpAddress}
                  </span>
                ) : (
                  <span className="text-slate-400 italic text-[11px]">
                    {language === 'ar' ? 'غير متوفر' : 'Not captured'}
                  </span>
                )}
              </div>

              {/* AnyDesk ID / LAN IP Connection Section */}
              {resolvedAnyDeskId ? (
                <div className="pt-1 space-y-2.5">
                  <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block">
                        {language === 'ar' ? 'معرف AnyDesk' : 'AnyDesk Address'}
                      </span>
                      <span className="font-mono text-sm font-extrabold text-slate-900 ltr-text tracking-wider select-all">
                        {formatAnyDeskId(resolvedAnyDeskId)}
                      </span>
                    </div>
                    {isAuthorizedIT && (
                      <button
                        onClick={() => {
                          setRegisterAnyDeskId(resolvedAnyDeskId);
                          setRegisterIpAddress(resolvedIpAddress);
                          setRegisterDeviceName(remoteInfo?.device_name || task.deviceName || '');
                          setSaveRemoteError(null);
                          setIsRegisterModalOpen(true);
                        }}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded transition-colors cursor-pointer"
                        title={language === 'ar' ? 'تحديث المعرف أو IP' : 'Update ID or IP'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Connect via AnyDesk ID Button */}
                  {isAuthorizedIT ? (
                    <div className="space-y-2">
                      <button
                        onClick={handleConnectAnyDesk}
                        disabled={isConnecting}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#EF4444] hover:bg-[#DC2626] active:bg-[#B91C1C] text-white text-xs font-bold shadow-xs hover:shadow transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
                      >
                        {isConnecting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{language === 'ar' ? 'جاري فتح AnyDesk...' : 'Launching AnyDesk...'}</span>
                          </>
                        ) : (
                          <>
                            <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                              <path d="M8.5 2C4.9 2 2 4.9 2 8.5c0 1.9.8 3.6 2.1 4.8l4.4 4.4c.4.4 1 .4 1.4 0l4.4-4.4c1.3-1.2 2.1-2.9 2.1-4.8C16.4 4.9 13.5 2 9.9 2h-1.4zm6.5 6.5c0 .7-.1 1.4-.4 2l4.9 4.9c.4.4 1 .4 1.4 0l1.1-1.1c.4-.4.4-1 0-1.4l-4.9-4.9c.4-.9.6-1.9.6-3 0-3.6-2.9-6.5-6.5-6.5-.4 0-.8 0-1.2.1 3 1.1 5 4 5 7.9z" />
                            </svg>
                            <span>{language === 'ar' ? 'الاتصال عبر AnyDesk' : 'Connect via AnyDesk'}</span>
                          </>
                        )}
                      </button>

                      {resolvedIpAddress && (
                        <button
                          onClick={handleConnectViaIp}
                          disabled={isConnecting}
                          className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-75 ltr-text"
                        >
                          <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{language === 'ar' ? `الاتصال عبر IP (${resolvedIpAddress})` : `Connect via IP (${resolvedIpAddress})`}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="p-2 bg-slate-50 rounded border border-slate-200 text-center text-[11px] text-slate-500">
                      {language === 'ar' ? 'الاتصال عن بُعد متاح فقط لفريق الدعم الفني' : 'Remote desktop access is restricted to IT technicians'}
                    </div>
                  )}
                </div>
              ) : resolvedIpAddress ? (
                /* LAN IP Direct Connection Option when AnyDesk ID is not yet registered */
                <div className="pt-1 space-y-2.5">
                  <div className="flex items-center justify-between p-2.5 bg-blue-50/60 border border-blue-200 rounded-md">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-blue-700 block">
                        {language === 'ar' ? 'عنوان IP على الشبكة (تلقائي)' : 'Auto-Detected LAN IP'}
                      </span>
                      <span className="font-mono text-sm font-extrabold text-slate-900 ltr-text tracking-wider select-all">
                        {resolvedIpAddress}
                      </span>
                    </div>
                    {isAuthorizedIT && (
                      <button
                        onClick={() => {
                          setRegisterAnyDeskId('');
                          setRegisterIpAddress(resolvedIpAddress);
                          setRegisterDeviceName(remoteInfo?.device_name || task.deviceName || '');
                          setSaveRemoteError(null);
                          setIsRegisterModalOpen(true);
                        }}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-blue-100/70 rounded transition-colors cursor-pointer"
                        title={language === 'ar' ? 'إضافة معرف AnyDesk أو تعديل IP' : 'Add AnyDesk ID or Edit IP'}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {isAuthorizedIT ? (
                    <div className="space-y-2">
                      <button
                        onClick={handleConnectViaIp}
                        disabled={isConnecting}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#EF4444] hover:bg-[#DC2626] active:bg-[#B91C1C] text-white text-xs font-bold shadow-xs hover:shadow transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed ltr-text"
                      >
                        {isConnecting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{language === 'ar' ? 'جاري فتح AnyDesk...' : 'Launching AnyDesk...'}</span>
                          </>
                        ) : (
                          <>
                            <Wifi className="w-4 h-4 shrink-0" />
                            <span>{language === 'ar' ? `الاتصال عبر AnyDesk (${resolvedIpAddress})` : `Connect via IP (${resolvedIpAddress})`}</span>
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => {
                          setRegisterAnyDeskId('');
                          setRegisterIpAddress(resolvedIpAddress);
                          setRegisterDeviceName(remoteInfo?.device_name || task.deviceName || task.assetId || '');
                          setSaveRemoteError(null);
                          setIsRegisterModalOpen(true);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-slate-500" />
                        <span>{language === 'ar' ? 'تسجيل معرف AnyDesk (اختياري)' : 'Register AnyDesk ID (Optional)'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="p-2 bg-slate-50 rounded border border-slate-200 text-center text-[11px] text-slate-500">
                      {language === 'ar' ? 'الاتصال عن بُعد متاح فقط لفريق الدعم الفني' : 'Remote desktop access is restricted to IT technicians'}
                    </div>
                  )}
                </div>
              ) : (
                /* Missing Both ID & IP Graceful View */
                <div className="pt-1 space-y-2">
                  <div className="bg-amber-50/70 border border-amber-200/80 rounded-md p-3 text-xs space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <p className="font-bold text-amber-950">
                          {language === 'ar' ? 'لا يوجد معرف AnyDesk أو IP مسجل' : 'No AnyDesk ID or IP Registered'}
                        </p>
                        <p className="text-[11px] text-amber-800 leading-relaxed">
                          {language === 'ar'
                            ? 'لم يتم تسجيل معرف AnyDesk أو IP لهذا الجهاز. يمكنك تسجيل أحدهما الآن لتمكين الاتصال المباشر بنقرة واحدة.'
                            : 'This device has no registered AnyDesk ID or IP. Register either one to enable 1-click remote support.'}
                        </p>
                      </div>
                    </div>

                    {isAuthorizedIT && (
                      <button
                        onClick={() => {
                          setRegisterAnyDeskId('');
                          setRegisterIpAddress('');
                          setRegisterDeviceName(remoteInfo?.device_name || task.deviceName || task.assetId || '');
                          setSaveRemoteError(null);
                          setIsRegisterModalOpen(true);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-white hover:bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-amber-700" />
                        <span>{language === 'ar' ? 'تسجيل معرف AnyDesk أو IP' : 'Register AnyDesk ID / IP'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Status & Feedback banner */}
              {launchFeedback && (
                <div
                  className={`p-2 rounded text-xs leading-relaxed flex items-start gap-1.5 ${
                    launchFeedback.success
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {launchFeedback.success ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{launchFeedback.message}</span>
                </div>
              )}
            </div>
          </div>

          {/* Timeline / Audit Trail */}
          <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-2xs space-y-2.5">
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block pb-2 border-b border-slate-100">
              {language === 'ar' ? 'سجل العمليات والنشاط' : 'Audit Timeline'}
            </span>

            {taskLogs.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-3 text-center">{language === 'ar' ? 'لا توجد سجلات بعد.' : 'No logs recorded yet.'}</p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {taskLogs.map(log => (
                  <div key={log.id} className={`text-xs relative space-y-0.5 ${isRTL ? 'pr-3 border-r-2 border-[#C5A059]/40' : 'pl-3 border-l-2 border-[#C5A059]/40'}`}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-800">{log.action}</span>
                      <span className="text-slate-400 font-mono text-[10px] ltr-text">
                        {log.timestamp.split(' ')[1] || log.timestamp}
                      </span>
                    </div>
                    <p className="text-slate-600 text-[11px] leading-tight">{log.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

      </div>

      {/* Complete Modal */}
      <CompleteTicketModal
        isOpen={isCompleteModalOpen}
        onClose={() => setIsCompleteModalOpen(false)}
        onConfirm={handleConfirmComplete}
      />

      {/* Reopen Modal */}
      <Modal
        isOpen={isReopenModalOpen}
        onClose={() => setIsReopenModalOpen(false)}
        title={t('dialog.reopen_title')}
        subtitle={t('dialog.reopen_desc')}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {language === 'ar' ? 'سبب إعادة فتح التذكرة' : 'Reason for Reopening'} <span className="text-rose-500">*</span>
            </label>
            <textarea
              value={reopenReason}
              onChange={e => setReopenReason(e.target.value)}
              placeholder={language === 'ar' ? 'ما هي الأسباب أو الملاحظات التي تستدعي إعادة الفتح؟' : 'Why does this incident need further technical attention?'}
              rows={3}
              className="w-full bg-slate-50 border border-slate-300 rounded p-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              onClick={() => setIsReopenModalOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              onClick={handleConfirmReopen}
              disabled={!reopenReason.trim()}
              className="px-4 py-1.5 rounded bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              {t('action.reopen')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Details Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={t('action.edit') + ' ' + t('ticket.code')}
        subtitle={language === 'ar' ? 'تعديل بيانات البلاغ وتوزيع الفني المختص' : 'Update incident information and technician assignment'}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('ticket.employee')}</label>
            <input
              type="text"
              value={editEmpName}
              onChange={e => setEditEmpName(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('ticket.department')}</label>
            <input
              type="text"
              value={editDepartment}
              onChange={e => setEditDepartment(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('ticket.priority')}</label>
            <select
              value={editPriority}
              onChange={e => setEditPriority(e.target.value as Priority)}
              className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
            >
              <option value="Urgent">{tPriority('Urgent')}</option>
              <option value="High">{tPriority('High')}</option>
              <option value="Normal">{tPriority('Normal')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('ticket.assigned_to')}</label>
            <select
              value={editHandledBy}
              onChange={e => setEditHandledBy(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white cursor-pointer"
            >
              {teamList.map(member => (
                <option key={member} value={member}>{member}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{t('ticket.issue')}</label>
            <textarea
              value={editIssue}
              onChange={e => setEditIssue(e.target.value)}
              rows={4}
              className="w-full bg-slate-50 border border-slate-300 rounded p-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              onClick={() => setIsEditModalOpen(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              onClick={handleSaveEdit}
              className="px-4 py-1.5 rounded bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              {t('action.save')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal (Admin Only) */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isDeleting && setIsDeleteModalOpen(false)}
        title={language === 'ar' ? 'تأكيد حذف التذكرة' : 'Confirm Ticket Deletion'}
        subtitle={language === 'ar' ? 'إجراء إداري دائم لا يمكن التراجع عنه' : 'Permanent administrative action'}
      >
        <div className="space-y-4">
          {deleteError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{deleteError}</span>
            </div>
          )}

          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-slate-900">
                {language === 'ar' 
                  ? `هل أنت متأكد من حذف التذكرة رقم ${task.ticketCode || `#${task.taskNumber}`} نهائياً؟` 
                  : `Are you sure you want to permanently delete ticket ${task.ticketCode || `#${task.taskNumber}`}?`}
              </p>
              <p className="text-slate-700 leading-relaxed">
                {language === 'ar'
                  ? 'سيتم حذف التذكرة وكافة جلسات العمل وسجلات النشاط ومحادثات الدعم والمرفقات المرتبطة بها نهائياً من قاعدة البيانات. لن يمكن استرجاع هذه البيانات بعد الحذف.'
                  : 'This will permanently remove the ticket, work sessions, chat messages, attachments, and activity logs from the database. This action cannot be undone.'}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setIsDeleteModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              {language === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{language === 'ar' ? 'جارٍ الحذف...' : 'Deleting...'}</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'نعم، حذف التذكرة نهائياً' : 'Yes, Delete Permanently'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>
      {/* Remote Access (AnyDesk) Registration / Update Modal */}
      <Modal
        isOpen={isRegisterModalOpen}
        onClose={() => !isSavingRemote && setIsRegisterModalOpen(false)}
        title={language === 'ar' ? 'تسجيل وتحديث معرف AnyDesk' : 'Register AnyDesk Remote Access'}
        subtitle={language === 'ar' ? `الموظف: ${task.deviceOwner} • ${task.department}` : `Employee: ${task.deviceOwner} • ${task.department}`}
      >
        <form onSubmit={handleSaveRemote} className="space-y-4">
          {saveRemoteError && (
            <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{saveRemoteError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              {language === 'ar' ? 'معرف AnyDesk (AnyDesk Address / ID)' : 'AnyDesk Address / ID'}
            </label>
            <input
              type="text"
              value={registerAnyDeskId}
              onChange={e => setRegisterAnyDeskId(e.target.value)}
              placeholder="e.g. 123 456 789 or 987654321"
              autoFocus
              className="w-full bg-slate-50 border border-slate-300 rounded p-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-red-500 focus:bg-white ltr-text"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {language === 'ar'
                ? 'أدخل المعرف المكون من 9 أو 10 أرقام الظاهر في واجهة AnyDesk على جهاز الموظف (اختياري إذا كنت تستخدم عنوان IP).'
                : 'Enter the 9 or 10-digit address displayed on the employee’s AnyDesk client (optional if using LAN IP).'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              {language === 'ar' ? 'عنوان IP للجهاز على الشبكة (LAN IP)' : 'Device LAN IP Address'}
            </label>
            <input
              type="text"
              value={registerIpAddress}
              onChange={e => setRegisterIpAddress(e.target.value)}
              placeholder="e.g. 127.0.0.1"
              className="w-full bg-slate-50 border border-slate-300 rounded p-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-500 focus:bg-white ltr-text"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {language === 'ar'
                ? 'يتم التقاطه تلقائياً عند إرسال التذكرة من الجهاز، ويمكنك تعديله للاتصال المباشر عبر AnyDesk على الشبكة المحلية.'
                : 'Auto-detected when the ticket is submitted from the employee PC; allows direct AnyDesk LAN connection without an ID.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {language === 'ar' ? 'اسم الجهاز (Hostname / Device Name)' : 'Device Hostname / PC Name'}
            </label>
            <input
              type="text"
              value={registerDeviceName}
              onChange={e => setRegisterDeviceName(e.target.value)}
              placeholder="e.g. FIN-PC-01 or LAP-001"
              className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white ltr-text"
            />
          </div>

          <div className="p-3 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <Shield className="w-3.5 h-3.5 text-emerald-600" />
              <span>{language === 'ar' ? 'معايير الأمان المؤسسي' : 'Enterprise Security Standards'}</span>
            </div>
            <p>
              {language === 'ar'
                ? 'لا يتم حفظ أو تخزين كلمات المرور. يتم الاتصال عبر بروتوكول AnyDesk الرسمي، مع مراعاة أذونات القبول على جهاز الموظف.'
                : 'No unattended passwords are saved or stored. Connection is initiated through the official AnyDesk protocol handler, requiring standard authorization on the target PC.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={isSavingRemote}
              onClick={() => setIsRegisterModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
            >
              {language === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSavingRemote || (!registerAnyDeskId.trim() && !registerIpAddress.trim())}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-bold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isSavingRemote ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{language === 'ar' ? 'جاري الحفظ...' : 'Saving...'}</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'حفظ المعرف وتفعيله' : 'Save & Enable AnyDesk'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default TaskDetailsPage;
