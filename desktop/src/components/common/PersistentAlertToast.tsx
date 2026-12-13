import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  ExternalLink, 
  Clock, 
  User, 
  Building, 
  Laptop, 
  ChevronLeft, 
  ChevronRight,
  Move,
  Volume2,
  VolumeX,
  CheckCheck
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { playNotificationChime } from '../../utils/sound';

export const PersistentAlertToast: React.FC = () => {
  const { 
    serverNotifications, 
    acknowledgeNotification,
    acknowledgeAllNotifications,
    isNotificationSoundMuted,
    toggleNotificationSoundMuted,
    openTaskByNumber
  } = useApp();

  // Keep track of IDs dismissed locally in this session
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [currentIndex, setCurrentIndex] = useState(0);

  // Drag-and-drop state to freely move the notification card anywhere on screen
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0, mouseY: 0, startX: 0, startY: 0
  });
  const toastRef = useRef<HTMLElement | null>(null);

  // Filter for unacknowledged and not dismissed
  const activeAlerts = serverNotifications.filter(
    n => !n.is_acknowledged && !dismissedIds.has(n.id)
  );

  const handleMouseDown = (e: React.MouseEvent) => {
    // Only drag from header bar, ignoring button clicks
    if ((e.target as HTMLElement).closest('button')) return;
    
    const rect = toastRef.current?.getBoundingClientRect();
    if (!rect) return;

    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: rect.left,
      startY: rect.top,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      const newX = Math.max(12, Math.min(window.innerWidth - 450, dragStartRef.current.startX + deltaX));
      const newY = Math.max(12, Math.min(window.innerHeight - 250, dragStartRef.current.startY + deltaY));
      setPosition({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Play subtle beep sound when new alert appears (unless muted)
  useEffect(() => {
    if (activeAlerts.length > 0 && !isNotificationSoundMuted) {
      playNotificationChime();
    }
  }, [activeAlerts.length, isNotificationSoundMuted]);

  // Keep currentIndex bounded
  useEffect(() => {
    if (currentIndex >= activeAlerts.length && activeAlerts.length > 0) {
      setCurrentIndex(activeAlerts.length - 1);
    }
  }, [activeAlerts.length, currentIndex]);

  if (activeAlerts.length === 0) {
    return null;
  }

  const currentAlert = activeAlerts[Math.min(currentIndex, activeAlerts.length - 1)];
  if (!currentAlert) return null;

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idToDismiss = currentAlert.id;
    setDismissedIds(prev => new Set(prev).add(idToDismiss));
    acknowledgeNotification(idToDismiss);
  };

  const handleDismissAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDismissedIds(prev => {
      const next = new Set(prev);
      activeAlerts.forEach(a => next.add(a.id));
      return next;
    });
    acknowledgeAllNotifications();
  };

  const handleOpen = () => {
    const idToDismiss = currentAlert.id;
    setDismissedIds(prev => new Set(prev).add(idToDismiss));
    acknowledgeNotification(idToDismiss);
    openTaskByNumber(currentAlert.task_number);
  };

  const p = (currentAlert.priority || 'Normal').toLowerCase();
  const isUrgent = p === 'urgent';
  const isHigh = p === 'high';

  return (
    <aside 
      ref={toastRef}
      aria-label="High-Priority IT Notification Alert"
      style={position ? { left: `${position.x}px`, top: `${position.y}px`, bottom: 'auto', right: 'auto' } : undefined}
      className={`fixed z-50 w-[440px] max-w-[calc(100vw-1.5rem)] duration-200 select-none shadow-2xl ${
        !position ? 'bottom-18 md:bottom-6 right-3 md:right-6' : ''
      }`}
    >
      <div className={`rounded-2xl border-2 overflow-hidden bg-white shadow-elevated ${
        isUrgent 
          ? 'border-rose-500 shadow-rose-500/20' 
          : isHigh 
            ? 'border-amber-500 shadow-amber-500/20' 
            : 'border-blue-600 shadow-blue-600/20'
      }`}>
        {/* Header Bar - Draggable anywhere across screen */}
        <div 
          onMouseDown={handleMouseDown}
          title="Click and drag to move notification"
          className={`px-4 py-2.5 flex items-center justify-between text-white cursor-grab active:cursor-grabbing ${
            isUrgent 
              ? 'bg-rose-600' 
              : isHigh 
                ? 'bg-amber-600' 
                : 'bg-slate-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-2.5 w-2.5 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
            </span>
            <div className="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider">
              <Move className="w-3.5 h-3.5 opacity-80" />
              <span>New Ticket Reported</span>
            </div>
            {activeAlerts.length > 1 && (
              <span className="text-[10px] bg-black/30 text-white font-mono px-2 py-0.5 rounded-full font-bold ml-1">
                {currentIndex + 1} of {activeAlerts.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleNotificationSoundMuted();
              }}
              className="p-1 hover:bg-white/20 rounded transition-colors text-white cursor-pointer"
              title={isNotificationSoundMuted ? 'Unmute alert sound' : 'Mute alert sound'}
            >
              {isNotificationSoundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            {activeAlerts.length > 1 && (
              <div className="flex items-center gap-0.5 mr-1">
                <button
                  onClick={() => setCurrentIndex(prev => (prev - 1 + activeAlerts.length) % activeAlerts.length)}
                  className="p-1 hover:bg-white/20 rounded transition-colors text-white"
                  title="Previous Alert"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setCurrentIndex(prev => (prev + 1) % activeAlerts.length)}
                  className="p-1 hover:bg-white/20 rounded transition-colors text-white"
                  title="Next Alert"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Prominent X Close Button */}
            <button
              onClick={handleDismiss}
              title="Dismiss notification (X)"
              className="p-1 rounded-lg bg-black/20 hover:bg-black/40 text-white transition-all cursor-pointer flex items-center justify-center hover:scale-105 active:scale-95"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 space-y-3 bg-[#FDFEFE]">
          {/* Ticket Number & Urgency Badge */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold font-mono text-primary">
                {currentAlert.ticket_code || `#${currentAlert.task_number}`}
              </span>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                isUrgent
                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                  : isHigh
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-blue-100 text-blue-800 border border-blue-300'
              }`}>
                {currentAlert.priority === 'Low' || currentAlert.priority === 'Medium' ? 'Normal' : (currentAlert.priority || 'Normal')} Priority
              </span>
              {currentAlert.source === 'Department Reporter' && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">
                  Dept Report
                </span>
              )}
            </div>

            <span className="text-[11px] text-text-muted flex items-center gap-1 font-medium">
              <Clock className="w-3 h-3" />
              <span>{currentAlert.created_at ? currentAlert.created_at.substring(11, 16) : 'Just now'}</span>
            </span>
          </div>

          {/* Problem Title */}
          <div>
            <h4 className="text-sm font-bold text-text-primary leading-snug line-clamp-2">
              {currentAlert.title || currentAlert.description}
            </h4>
          </div>

          {/* Metadata Row */}
          <div className="p-2.5 rounded-xl bg-slate-50 border border-border/70 text-xs text-text-secondary space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-text-muted shrink-0" />
                <span className="text-text-primary font-semibold truncate max-w-[170px]">{currentAlert.emp_name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-text-muted shrink-0" />
                <span className="text-text-secondary truncate max-w-[150px]">{currentAlert.department}</span>
              </div>
            </div>

            {(currentAlert.device_type || currentAlert.device_name || currentAlert.asset_id) && (
              <div className="flex items-center gap-1.5 pt-1 border-t border-border/50 text-[11px]">
                <Laptop className="w-3.5 h-3.5 text-text-muted shrink-0" />
                <span className="text-text-primary font-mono font-medium">
                  {currentAlert.device_type} {currentAlert.device_name ? `• ${currentAlert.device_name}` : ''}
                </span>
                {currentAlert.asset_id && (
                  <span className="ml-auto font-mono text-[10px] bg-slate-200/80 text-slate-800 font-bold px-1.5 py-0.5 rounded">
                    Asset: {currentAlert.asset_id}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={handleOpen}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-[0.98]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Ticket {currentAlert.ticket_code || `#${currentAlert.task_number}`}</span>
            </button>

            <button
              onClick={handleDismiss}
              className="flex items-center gap-1 py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-300 transition-all cursor-pointer active:scale-[0.98]"
              title="Acknowledge and dismiss (X)"
            >
              <X className="w-3.5 h-3.5" />
              <span>Dismiss</span>
            </button>

            {activeAlerts.length > 1 && (
              <button
                onClick={handleDismissAll}
                className="flex items-center gap-1 py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold border border-amber-300 transition-all cursor-pointer active:scale-[0.98]"
                title="Acknowledge all pending alerts"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Ack All</span>
              </button>
            )}
          </div>
        </div>

        {/* Persistent Notice Footer */}
        <div className="px-4 py-1.5 bg-slate-100/90 border-t border-slate-200 text-center text-[10px] text-text-muted font-medium">
          Stays on screen until dismissed with <strong>✕</strong> or opened
        </div>
      </div>
    </aside>
  );
};
