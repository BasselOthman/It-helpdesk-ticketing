import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { 
  Task, 
  Device, 
  Employee, 
  ActivityLog, 
  NotificationItem, 
  ServerNotification,
  WorkstationInfo, 
  Priority, 
  BackupRecord,
  AuthorizedDevice,
  DeviceVerifyResult,
  DeviceAsset,
  AuthSession,
} from '../types';
import { getApiBaseUrl, getWsBaseUrl } from '../services/apiClient';
import { sortTasksByUrgency } from '../utils/formatters';
import { 
  INITIAL_EMPLOYEES, 
} from '../data/mockData';
import { 
  exportTasksToCsv, 
  exportTasksToExcel, 
  parseTasksFromCsv,
  ExportFilterOptions 
} from '../services/exportService';
import { 
  useWorkstationAuth, 
  useAuthorizedDevices, 
  useBackups, 
  useAppWebSocket 
} from '../hooks';

export { getApiBaseUrl, getWsBaseUrl };

export type NavigationScreen = 
  | 'home' 
  | 'all-tasks' 
  | 'my-tasks' 
  | 'messages'
  | 'new-problem' 
  | 'task-details' 
  | 'team' 
  | 'settings';

export interface AppContextType {
  // Navigation
  currentScreen: NavigationScreen;
  setCurrentScreen: (screen: NavigationScreen) => void;
  selectedTaskId: string | null;
  openTaskDetails: (taskId: string) => void;
  
  // Data State
  tasks: Task[];
  devices: Device[];
  employees: Employee[];
  activityLogs: ActivityLog[];
  notifications: NotificationItem[];
  
  // Device Assets (Permanent Asset Inventory)
  deviceAssets: DeviceAsset[];
  fetchDeviceAssets: () => Promise<void>;

  // Workstation & MAC-based Zero Login
  workstation: WorkstationInfo;
  setActiveEmployee: (name: string) => void;
  mapMacToEmployee: (macAddress: string, employeeName: string) => void;
  connectionState: 'connected' | 'reconnecting' | 'disconnected';
  setConnectionState: (state: 'connected' | 'reconnecting' | 'disconnected') => void;
  
  // Operations (Matching the 10 Excel columns)
  createTask: (taskData: Omit<Task, 'id' | 'taskNumber' | 'createdAt' | 'totalDurationSeconds' | 'durationMins' | 'isTimerRunning' | 'version'>) => Promise<Task>;
  updateTask: (taskId: string, updates: Partial<Task>, editorName?: string) => void;
  startWorkSession: (taskId: string, employeeName: string) => { success: boolean; conflictWith?: string; syncedPromise?: Promise<boolean> };
  forceTakeoverWorkSession: (taskId: string, employeeName: string) => Promise<boolean>;
  pauseWorkSession: (taskId: string) => void;
  resumeWorkSession: (taskId: string) => void;
  completeTask: (
    taskId: string,
    handledBy: string,
    howItWasResolved?: string,
    resolutionAttachment?: { filename: string; path: string } | null
  ) => void;
  reopenTask: (taskId: string, reopenedBy: string, reason?: string) => void;
  deleteTask: (taskId: string) => Promise<{ success: boolean; error?: string }>;
  createDevice: (device: Omit<Device, 'id' | 'createdAt' | 'recordedIssuesCount'>) => Device;
  actionError: { id: string; message: string } | null;
  clearActionError: () => void;
  
  // Excel & CSV Import / Export matching exact 10 columns
  exportToCsv: (selectedColumns?: string[], customTasks?: Task[], filters?: ExportFilterOptions) => Promise<void>;
  exportToExcel: (selectedColumns?: string[], customTasks?: Task[], filters?: ExportFilterOptions) => Promise<void>;
  exportToExcelCsv: (selectedColumns?: string[], customTasks?: Task[], filters?: ExportFilterOptions) => void;
  importFromExcelCsv: (fileOrCsv: File | string) => Promise<{ importedCount: number; errors: string[] }>;

  // Backups & 5 PM Automated Fallback
  backups: BackupRecord[];
  fetchBackups: () => Promise<void>;
  createManualBackup: (note?: string) => Promise<boolean>;
  restoreFromBackup: (filename: string) => Promise<boolean>;

  // Authorized IT Devices & Workstation Access Control
  authorizedDevices: AuthorizedDevice[];
  authorizationStatus: DeviceVerifyResult | null;
  isAdmin: boolean;
  fetchAuthorizedDevices: () => Promise<void>;
  addAuthorizedDevice: (device: { device_name?: string; mac_address?: string; assigned_technician?: string; notes?: string }) => Promise<{ success: boolean; error?: string }>;
  removeAuthorizedDevice: (deviceId: string) => Promise<{ success: boolean; error?: string }>;
  checkDeviceAuthorization: (hostname?: string, mac?: string) => Promise<DeviceVerifyResult>;
  authorizeCurrentWorkstation: () => Promise<{ success: boolean; error?: string }>;

  // Search
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  markNotificationsAsRead: () => void;

  // Department Reports & Live Notifications
  serverNotifications: ServerNotification[];
  unreadNotificationsCount: number;
  chatUnreadCount: number;
  refreshChatUnreadCount: () => Promise<void>;
  fetchNotifications: () => Promise<void>;
  acknowledgeNotification: (notificationId: string) => Promise<void>;
  acknowledgeAllNotifications: () => Promise<void>;
  isNotificationSoundMuted: boolean;
  setNotificationSoundMuted: (muted: boolean) => void;
  toggleNotificationSoundMuted: () => void;
  openTaskByNumber: (taskNumber: number) => void;

  // Authenticated User Session (Windows DPAPI Persistent Login)
  session: AuthSession | null;
  getAuthHeaders: () => Record<string, string>;
  isAuthLoading: boolean;
  login: (session: AuthSession) => Promise<void>;
  logout: () => Promise<void>;
  switchAccount: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // ----------------- NAVIGATION STATE -----------------
  const [currentScreen, setCurrentScreenState] = useState<NavigationScreen>(() => {
    try {
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const screenParam = urlParams.get('screen');
        if (screenParam) return screenParam as NavigationScreen;
        const hash = window.location.hash.replace('#', '');
        if (hash) return hash as NavigationScreen;
      }
      const saved = localStorage.getItem('it_desk_active_screen');
      if (saved) return saved as NavigationScreen;
    } catch {}
    return 'home';
  });

  const setCurrentScreen = useCallback((screen: NavigationScreen) => {
    setCurrentScreenState(screen);
    try {
      localStorage.setItem('it_desk_active_screen', screen);
    } catch {}
  }, []);

  const [selectedTaskId, setSelectedTaskIdState] = useState<string | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const taskParam = urlParams.get('taskId');
        if (taskParam) return taskParam;
      }
      return localStorage.getItem('it_desk_selected_task_id');
    } catch {}
    return null;
  });

  const openTaskDetails = useCallback((taskId: string) => {
    setSelectedTaskIdState(taskId);
    try {
      localStorage.setItem('it_desk_selected_task_id', taskId);
    } catch {}
    setCurrentScreen('task-details');
  }, [setCurrentScreen]);

  const [searchQuery, setSearchQuery] = useState('');
  const [connectionState, setConnectionState] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');

  // ----------------- CORE DATA STATE -----------------
  const CACHE_SCHEMA_VERSION = 'v4';
  const ensureCacheSchema = () => {
    try {
      if (typeof window !== 'undefined' && localStorage.getItem('it_desk_cache_schema_version') !== CACHE_SCHEMA_VERSION) {
        localStorage.removeItem('it_desk_cached_tasks');
        localStorage.removeItem('it_desk_cached_logs');
        localStorage.removeItem('it_desk_cached_devices');
        localStorage.removeItem('it_desk_cached_employees');
        localStorage.removeItem('it_desk_selected_task_id');
        localStorage.setItem('it_desk_cache_schema_version', CACHE_SCHEMA_VERSION);
        return false;
      }
      return true;
    } catch {
      return false;
    }
  };

  const [tasks, setTasks] = useState<Task[]>(() => {
    try {
      if (!ensureCacheSchema()) return [];
      const cached = localStorage.getItem('it_desk_cached_tasks');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return sortTasksByUrgency(parsed);
      }
    } catch {}
    return [];
  });

  const [devices, setDevices] = useState<Device[]>(() => {
    try {
      const cached = localStorage.getItem('it_desk_cached_devices');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [employees, setEmployees] = useState<Employee[]>(() => {
    try {
      const cached = localStorage.getItem('it_desk_cached_employees');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((e: any) => ({
            ...e,
            isActive: Boolean(e.isActive) && e.isActive !== 0 && e.is_active !== 0 && e.isActive !== false && e.is_active !== false,
          }));
        }
      }
    } catch {}
    return INITIAL_EMPLOYEES;
  });

  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(() => {
    try {
      const cached = localStorage.getItem('it_desk_cached_logs');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);
  const actionErrorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearActionError = useCallback(() => {
    if (actionErrorTimerRef.current) {
      clearTimeout(actionErrorTimerRef.current);
      actionErrorTimerRef.current = null;
    }
    setActionError(null);
  }, []);
  const reportActionError = useCallback((message: string) => {
    if (actionErrorTimerRef.current) {
      clearTimeout(actionErrorTimerRef.current);
    }
    setActionError({ id: `err-${Date.now()}`, message });
    actionErrorTimerRef.current = setTimeout(() => {
      setActionError(null);
      actionErrorTimerRef.current = null;
    }, 6000);
  }, []);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [serverNotifications, setServerNotifications] = useState<ServerNotification[]>([]);
  const [deviceAssets, setDeviceAssets] = useState<DeviceAsset[]>([]);
  const [chatUnreadCount, setChatUnreadCount] = useState<number>(0);
  const [isNotificationSoundMuted, setIsNotificationSoundMutedState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('it_desk_notification_sound_muted') === 'true';
    } catch {
      return false;
    }
  });

  const setNotificationSoundMuted = useCallback((muted: boolean) => {
    setIsNotificationSoundMutedState(muted);
    try {
      localStorage.setItem('it_desk_notification_sound_muted', String(muted));
    } catch {}
  }, []);

  const toggleNotificationSoundMuted = useCallback(() => {
    setIsNotificationSoundMutedState(prev => {
      const next = !prev;
      try {
        localStorage.setItem('it_desk_notification_sound_muted', String(next));
      } catch {}
      return next;
    });
  }, []);

  // ----------------- MODULAR HOOKS -----------------
  // 1. Workstation & Authentication State
  const auth = useWorkstationAuth();

  // 2. Authorized Devices & Workstation Access Control
  const authorized = useAuthorizedDevices({
    getAuthHeaders: auth.getAuthHeaders,
    workstation: auth.workstation,
    onTechnicianDetected: (tech) => {
      auth.setWorkstation(prev => ({ ...prev, activeEmployee: tech }));
    }
  });

  // 3. Backups & Restoration
  const backupsHook = useBackups({
    getAuthHeaders: auth.getAuthHeaders,
    onBackupSuccess: () => {
      addNotification('Local backup snapshot created successfully', 'completed');
    },
    onRestoreSuccess: (filename) => {
      fetchTasksFromServer();
      fetchLogsFromServer();
      addNotification(`Database restored from ${filename}`, 'reopened');
    }
  });

  // ----------------- SERVER DATA FETCHING -----------------
  const mapServerTask = useCallback((item: any): Task => ({
    id: item.id,
    ticketCode: item.ticket_code,
    assetId: item.asset_id,
    taskNumber: item.task_number,
    createdAt: item.date,
    deviceOwner: item.emp_name,
    department: item.department,
    role: item.role || item.emp_role,
    deviceType: item.device_type,
    deviceName: item.device_name || `${item.department}-${(item.device_type || '').substring(0, 2).toUpperCase()}`,
    problemTitle: item.problem_title || (item.issue && item.issue.length > 50 ? item.issue.substring(0, 50) + '...' : item.issue),
    title: item.problem_title || (item.issue && item.issue.length > 50 ? item.issue.substring(0, 50) + '...' : item.issue),
    description: item.issue,
    resolutionNotes: item.how_it_was_resolved,
    status: item.status,
    handledBy: item.handled_by,
    assignedTo: item.handled_by,
    totalDurationSeconds: item.total_duration_seconds || 0,
    durationMins: item.duration_mins || 0,
    priority: ((item.priority === 'Low' || item.priority === 'Medium') ? 'Normal' : (item.priority || 'Normal')) as Priority,
    createdBy: item.created_by || 'IT Staff',
    source: item.source || 'IT Staff',
    location: item.location,
    contactInfo: item.contact_info,
    attachmentFilename: item.attachment_filename,
    attachmentPath: item.attachment_path,
    resolutionAttachmentFilename: item.resolution_attachment_filename,
    resolutionAttachmentPath: item.resolution_attachment_path,
    isTimerRunning: item.is_timer_running || false,
    activeEmployeeName: item.active_employee_name,
    ipAddress: item.ip_address,
    anydeskId: item.anydesk_id,
    remoteProvider: item.remote_provider || 'anydesk',
    version: item.version || 1,
  }), []);

  const fetchTasksFromServer = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/tasks`, { headers: auth.getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const mapped: Task[] = data.map(mapServerTask);
          setTasks(sortTasksByUrgency(mapped));

          // Synchronize hardware assets directly from department reports
          const derivedDevices: Device[] = [];
          const seenKeys = new Set<string>();
          mapped.forEach(t => {
            const key = `${t.deviceOwner}-${t.deviceType}-${t.department}`.toLowerCase();
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              derivedDevices.push({
                id: `dev-${derivedDevices.length + 1}`,
                deviceName: t.deviceName || `${t.department} - ${t.deviceType}`,
                deviceType: t.deviceType,
                assignedEmployee: t.deviceOwner,
                department: t.department,
                location: t.location || `${t.department} Office`,
                recordedIssuesCount: mapped.filter(x => x.deviceOwner === t.deviceOwner && x.deviceType === t.deviceType).length,
                lastReportedDate: t.createdAt,
                createdAt: t.createdAt,
              });
            }
          });
          setDevices(derivedDevices);

          try {
            localStorage.setItem('it_desk_cached_tasks', JSON.stringify(mapped));
            localStorage.setItem('it_desk_cached_devices', JSON.stringify(derivedDevices));
          } catch {}
          setConnectionState('connected');
        }
      }
    } catch {}
  }, [auth.getAuthHeaders]);

  const fetchEmployeesFromServer = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/employees`, { headers: auth.getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const mapped: Employee[] = data.map((item: any) => ({
            id: item.id,
            name: item.name,
            role: item.role,
            department: item.department,
            avatarInitials: item.avatar_initials,
            macAddress: item.mac_address,
            isActive: Boolean(item.is_active) && item.is_active !== 0 && item.is_active !== false,
          }));
          setEmployees(mapped);
          try {
            localStorage.setItem('it_desk_cached_employees', JSON.stringify(mapped));
          } catch {}
        }
      }
    } catch {}
  }, [auth.getAuthHeaders]);

  const fetchLogsFromServer = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/activity-logs`, { headers: auth.getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const mapped: ActivityLog[] = data.map((item: any) => ({
            id: item.id,
            taskId: item.task_id,
            employeeName: item.employee_name,
            workstation: item.workstation || 'PC',
            action: item.action as any,
            description: item.description,
            timestamp: item.timestamp,
          }));
          setActivityLogs(mapped);
          try {
            localStorage.setItem('it_desk_cached_logs', JSON.stringify(mapped));
          } catch {}
        }
      }
    } catch {}
  }, [auth.getAuthHeaders]);

  const fetchDeviceAssets = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/device-assets`, { headers: auth.getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setDeviceAssets(data);
        }
      }
    } catch {}
  }, [auth.getAuthHeaders]);

  const fetchNotifications = useCallback(async () => {
    try {
      const wsId = auth.workstation.hostname || 'IT-PC';
      const res = await fetch(`${getApiBaseUrl()}/api/notifications?workstation_id=${encodeURIComponent(wsId)}&limit=50`, { headers: auth.getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setServerNotifications(data);
        }
      }
    } catch {}
  }, [auth.workstation.hostname, auth.getAuthHeaders]);

  const acknowledgeNotification = useCallback(async (notificationId: string) => {
    const wsId = auth.workstation.hostname || 'IT-PC';
    setServerNotifications(prev =>
      prev.map(n => n.id === notificationId ? { ...n, is_acknowledged: true, acknowledged_by: auth.workstation.activeEmployee } : n)
    );
    try {
      await fetch(`${getApiBaseUrl()}/api/notifications/${notificationId}/acknowledge`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...auth.getAuthHeaders()
        },
        body: JSON.stringify({
          workstation_id: wsId,
          acknowledged_by: auth.workstation.activeEmployee || 'IT Staff'
        }),
      });
    } catch {}
  }, [auth.workstation.hostname, auth.workstation.activeEmployee, auth.getAuthHeaders]);

  const acknowledgeAllNotifications = useCallback(async () => {
    const wsId = auth.workstation.hostname || 'IT-PC';
    const ackBy = auth.workstation.activeEmployee || 'IT Staff';
    const unreadIds = serverNotifications.filter(n => !n.is_acknowledged).map(n => n.id);
    if (unreadIds.length === 0) return;

    setServerNotifications(prev =>
      prev.map(n => n.is_acknowledged ? n : { ...n, is_acknowledged: true, acknowledged_by: ackBy })
    );

    try {
      await Promise.allSettled(
        unreadIds.map(id =>
          fetch(`${getApiBaseUrl()}/api/notifications/${id}/acknowledge`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...auth.getAuthHeaders()
            },
            body: JSON.stringify({
              workstation_id: wsId,
              acknowledged_by: ackBy
            }),
          })
        )
      );
    } catch {}
  }, [serverNotifications, auth.workstation.hostname, auth.workstation.activeEmployee, auth.getAuthHeaders]);

  // Synchronize clean production data immediately when user session is authenticated
  useEffect(() => {
    if (auth.session?.access_token) {
      fetchTasksFromServer();
      fetchLogsFromServer();
      backupsHook.fetchBackups();
      fetchNotifications();
      fetchDeviceAssets();
      fetchEmployeesFromServer();
    }
  }, [auth.session?.access_token, fetchTasksFromServer, fetchLogsFromServer, backupsHook.fetchBackups, fetchNotifications, fetchDeviceAssets, fetchEmployeesFromServer]);

  // ----------------- WEBSOCKET INTEGRATION -----------------
  useAppWebSocket({
    onTasksUpdated: () => {
      fetchTasksFromServer();
    },
    onLogsUpdated: () => {
      fetchLogsFromServer();
    },
    onBackupsUpdated: () => {
      backupsHook.fetchBackups();
    },
    onNotificationsUpdated: () => {
      fetchNotifications();
    },
    onAuthorizedDevicesUpdated: () => {
      authorized.fetchAuthorizedDevices();
      authorized.checkDeviceAuthorization();
    },
    onDeviceAssetsUpdated: () => {
      fetchDeviceAssets();
    },
    onEmployeesUpdated: () => {
      fetchEmployeesFromServer();
    },
    setConnectionState,
    onForceLogout: () => {
      auth.setSession(null);
    }
  });

  const refreshFnsRef = useRef({
    fetchTasksFromServer,
    fetchEmployeesFromServer,
    fetchLogsFromServer,
    fetchBackups: backupsHook.fetchBackups,
    fetchNotifications,
    fetchDeviceAssets,
  });
  refreshFnsRef.current = {
    fetchTasksFromServer,
    fetchEmployeesFromServer,
    fetchLogsFromServer,
    fetchBackups: backupsHook.fetchBackups,
    fetchNotifications,
    fetchDeviceAssets,
  };

  // Background LAN connection monitor: checks every 3.5 seconds
  useEffect(() => {
    let isCancelled = false;

    const checkServerConnection = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${getApiBaseUrl()}/api/health`, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!isCancelled && res.ok) {
          setConnectionState(prev => {
            if (prev !== 'connected') {
              setTimeout(() => {
                const fns = refreshFnsRef.current;
                fns.fetchTasksFromServer();
                fns.fetchEmployeesFromServer();
                fns.fetchLogsFromServer();
                fns.fetchBackups();
                fns.fetchNotifications();
                fns.fetchDeviceAssets();
              }, 0);
            }
            return 'connected';
          });
          return true;
        }
      } catch {
        if (!isCancelled) {
          setConnectionState('disconnected');
        }
      }
      return false;
    };

    checkServerConnection();
    const interval = setInterval(checkServerConnection, 3500);

    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, []);

  // Live timer interval for tasks that have active timers running
  useEffect(() => {
    const timer = setInterval(() => {
      setTasks(prevTasks =>
        prevTasks.map(t => {
          if (t.isTimerRunning) {
            const nextSecs = t.totalDurationSeconds + 1;
            return {
              ...t,
              totalDurationSeconds: nextSecs,
              durationMins: Math.max(1, Math.round(nextSecs / 60)),
            };
          }
          return t;
        })
      );
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Update employee task counts dynamically
  useEffect(() => {
    setEmployees(prev =>
      prev.map(emp => {
        const activeAssigned = tasks.filter(t => (t.assignedTo === emp.name || t.handledBy === emp.name) && t.status !== 'Completed');
        const activeWorking = tasks.find(t => t.activeEmployeeName === emp.name && t.isTimerRunning);
        return {
          ...emp,
          assignedTasksCount: activeAssigned.length,
          currentTaskTitle: activeWorking ? activeWorking.title : undefined,
        };
      })
    );
  }, [tasks]);

  const addActivityLog = (taskId: string, action: ActivityLog['action'], description: string, employeeName?: string) => {
    const newLog: ActivityLog = {
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      taskId,
      employeeName: employeeName || auth.workstation.activeEmployee,
      workstation: auth.workstation.hostname,
      action,
      description,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
    };
    setActivityLogs(prev => [newLog, ...prev]);
  };

  const addNotification = (message: string, eventType: NotificationItem['eventType'], taskId?: string) => {
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}`,
      taskId,
      message,
      eventType,
      timestamp: 'Just now',
      isRead: false,
    };
    setNotifications(prev => [newNotif, ...prev]);
  };

  const markNotificationsAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
  };

  // ----------------- TICKET ACTIONS -----------------
  const extractApiError = async (res: Response, fallback: string): Promise<string> => {
    try {
      const err = await res.json();
      if (typeof err?.detail === 'string' && err.detail.trim()) return err.detail;
      if (Array.isArray(err?.detail) && err.detail[0]?.msg) return String(err.detail[0].msg);
    } catch {}
    return fallback;
  };

  const syncTaskMutation = (
    taskId: string,
    previousTask: Task | undefined,
    requestFn: () => Promise<Response>,
    fallbackError: string
  ): Promise<boolean> => {
    return (async () => {
      try {
        const res = await requestFn();
        if (res.ok) {
          const updatedJson = await res.json().catch(() => null);
          if (updatedJson && updatedJson.id) {
            const mapped = mapServerTask(updatedJson);
            setTasks(prev => sortTasksByUrgency(prev.map(t => (t.id === taskId ? mapped : t))));
          }
          return true;
        }
        const message = await extractApiError(res, fallbackError);
        if (previousTask) {
          setTasks(prev => sortTasksByUrgency(prev.map(t => (t.id === taskId ? previousTask : t))));
        }
        reportActionError(message);
        fetchTasksFromServer();
        return false;
      } catch {
        if (previousTask) {
          setTasks(prev => sortTasksByUrgency(prev.map(t => (t.id === taskId ? previousTask : t))));
        }
        reportActionError(fallbackError);
        return false;
      }
    })();
  };

  const createTask = async (taskData: Omit<Task, 'id' | 'taskNumber' | 'createdAt' | 'totalDurationSeconds' | 'durationMins' | 'isTimerRunning' | 'version'>): Promise<Task> => {
    const res = await fetch(`${getApiBaseUrl()}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth.getAuthHeaders() },
      body: JSON.stringify({
        emp_name: taskData.deviceOwner,
        department: taskData.department,
        device_type: taskData.deviceType,
        device_name: taskData.deviceName,
        asset_id: taskData.assetId,
        problem_title: taskData.title,
        issue: taskData.description,
        priority: taskData.priority,
        handled_by: taskData.handledBy,
        created_by: taskData.createdBy,
        source: taskData.source || 'IT Staff',
      }),
    });

    if (!res.ok) {
      const message = await extractApiError(res, 'Failed to create ticket on server.');
      reportActionError(message);
      throw new Error(message);
    }

    const createdJson = await res.json();
    const serverTask = mapServerTask(createdJson);

    setTasks(prev => sortTasksByUrgency([serverTask, ...prev.filter(t => t.id !== serverTask.id)]));

    addActivityLog(
      serverTask.id,
      'Task Created',
      `Registered problem #${serverTask.taskNumber} "${serverTask.title}" for ${serverTask.deviceOwner}`,
      taskData.createdBy
    );

    addNotification(
      `New problem #${serverTask.taskNumber} logged by ${taskData.createdBy}`,
      'created',
      serverTask.id
    );

    return serverTask;
  };

  const updateTask = (taskId: string, updates: Partial<Task>, editorName?: string) => {
    const previousTask = tasks.find(t => t.id === taskId);
    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          return { ...t, ...updates, version: t.version + 1 };
        }
        return t;
      })
    );

    syncTaskMutation(
      taskId,
      previousTask,
      () => fetch(`${getApiBaseUrl()}/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...auth.getAuthHeaders() },
        body: JSON.stringify({
          emp_name: updates.deviceOwner,
          department: updates.department,
          device_type: updates.deviceType,
          issue: updates.description,
          priority: updates.priority,
          handled_by: updates.handledBy || updates.assignedTo,
          how_it_was_resolved: updates.resolutionNotes,
        }),
      }),
      'Failed to save ticket changes on the server.'
    );

    if (updates.assignedTo || updates.handledBy) {
      const tech = updates.assignedTo || updates.handledBy;
      addActivityLog(taskId, 'Assignment Changed', `Handled by / assigned to ${tech}`, editorName);
      addNotification(`Task reassigned to ${tech}`, 'assigned', taskId);
    } else {
      addActivityLog(taskId, 'Notes Added', `Updated task details`, editorName);
    }
  };

  const startWorkSession = (taskId: string, employeeName: string): { success: boolean; conflictWith?: string; syncedPromise?: Promise<boolean> } => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return { success: false };

    if (task.isTimerRunning && task.activeEmployeeName && task.activeEmployeeName !== employeeName) {
      return { success: false, conflictWith: task.activeEmployeeName };
    }

    const now = new Date().toISOString().replace('T', ' ').substring(0, 16);
    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'In Progress',
            isTimerRunning: true,
            activeSessionStartedAt: now,
            activeEmployeeName: employeeName,
            handledBy: employeeName,
            assignedTo: employeeName,
            startedAt: t.startedAt || now,
            version: t.version + 1,
          };
        }
        return t;
      })
    );

    const syncedPromise = syncTaskMutation(
      taskId,
      task,
      () => fetch(`${getApiBaseUrl()}/api/tasks/${taskId}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth.getAuthHeaders() },
        body: JSON.stringify({ employee_name: employeeName, workstation: auth.workstation.hostname, force_takeover: false }),
      }),
      'Failed to start work session on the server.'
    );

    addActivityLog(taskId, 'Work Started', `${employeeName} started work session`, employeeName);
    return { success: true, syncedPromise };
  };

  const forceTakeoverWorkSession = (taskId: string, employeeName: string): Promise<boolean> => {
    const now = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const task = tasks.find(t => t.id === taskId);
    const previous = task?.activeEmployeeName || 'Previous technician';

    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'In Progress',
            isTimerRunning: true,
            activeSessionStartedAt: now,
            activeEmployeeName: employeeName,
            handledBy: employeeName,
            assignedTo: employeeName,
            version: t.version + 1,
          };
        }
        return t;
      })
    );

    const syncedPromise = syncTaskMutation(
      taskId,
      task,
      () => fetch(`${getApiBaseUrl()}/api/tasks/${taskId}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth.getAuthHeaders() },
        body: JSON.stringify({ employee_name: employeeName, workstation: auth.workstation.hostname, force_takeover: true }),
      }),
      'Failed to take over work session on the server.'
    );

    addActivityLog(taskId, 'Work Resumed', `${employeeName} took over session from ${previous}`, employeeName);
    return syncedPromise;
  };

  const pauseWorkSession = (taskId: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'On Hold',
            isTimerRunning: false,
            activeSessionStartedAt: undefined,
            version: t.version + 1,
          };
        }
        return t;
      })
    );

    syncTaskMutation(
      taskId,
      task,
      () => fetch(`${getApiBaseUrl()}/api/tasks/${taskId}/pause`, {
        method: 'POST',
        headers: { ...auth.getAuthHeaders() }
      }),
      'Failed to pause work session on the server.'
    );

    addActivityLog(taskId, 'Work Paused', `${task.activeEmployeeName || auth.workstation.activeEmployee} paused work`);
  };

  const resumeWorkSession = (taskId: string) => {
    startWorkSession(taskId, auth.workstation.activeEmployee);
  };

  const completeTask = (
    taskId: string,
    handledBy: string,
    howItWasResolved?: string,
    resolutionAttachment?: { filename: string; path: string } | null
  ) => {
    const previousTask = tasks.find(t => t.id === taskId);
    const now = new Date().toISOString().replace('T', ' ').substring(0, 16);

    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          const finalMins = Math.max(1, Math.round(t.totalDurationSeconds / 60));
          return {
            ...t,
            status: 'Completed',
            isTimerRunning: false,
            handledBy,
            completedAt: now,
            durationMins: finalMins,
            resolutionNotes: howItWasResolved || t.resolutionNotes,
            resolutionAttachmentFilename: resolutionAttachment?.filename || t.resolutionAttachmentFilename,
            resolutionAttachmentPath: resolutionAttachment?.path || t.resolutionAttachmentPath,
            version: t.version + 1,
          };
        }
        return t;
      })
    );

    syncTaskMutation(
      taskId,
      previousTask,
      () => fetch(`${getApiBaseUrl()}/api/tasks/${taskId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth.getAuthHeaders() },
        body: JSON.stringify({
          handled_by: handledBy,
          how_it_was_resolved: howItWasResolved || 'Resolved',
          workstation: auth.workstation.hostname,
          resolution_attachment_filename: resolutionAttachment?.filename || undefined,
          resolution_attachment_path: resolutionAttachment?.path || undefined,
        }),
      }),
      'Failed to complete ticket on the server.'
    );

    addActivityLog(
      taskId, 
      'Task Completed', 
      `Completed by ${handledBy}. Resolution: ${howItWasResolved || 'Resolved'}.`, 
      handledBy
    );

    addNotification(`Task #${previousTask?.taskNumber} resolved by ${handledBy}`, 'completed', taskId);
  };

  const reopenTask = (taskId: string, reopenedBy: string, reason?: string) => {
    const previousTask = tasks.find(t => t.id === taskId);
    setTasks(prev =>
      prev.map(t => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'In Progress',
            isTimerRunning: false,
            version: t.version + 1,
          };
        }
        return t;
      })
    );

    syncTaskMutation(
      taskId,
      previousTask,
      () => fetch(`${getApiBaseUrl()}/api/tasks/${taskId}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth.getAuthHeaders() },
        body: JSON.stringify({ reopened_by: reopenedBy, reason, workstation: auth.workstation.hostname }),
      }),
      'Failed to reopen ticket on the server.'
    );

    addActivityLog(
      taskId, 
      'Task Reopened', 
      `Reopened by ${reopenedBy}${reason ? `: ${reason}` : ''}. Previous duration preserved.`, 
      reopenedBy
    );

    addNotification(`Task reopened by ${reopenedBy}`, 'reopened', taskId);
  };

  const deleteTask = async (taskId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/tasks/${taskId}?confirm_permanent_delete=true`, {
        method: 'DELETE',
        headers: auth.getAuthHeaders(),
      });
      if (res.ok) {
        setTasks(prev => prev.filter(t => t.id !== taskId && String(t.taskNumber) !== String(taskId)));
        fetchTasksFromServer();
        fetchLogsFromServer();
        fetchNotifications();
        return { success: true };
      } else {
        const err = await res.json().catch(() => ({}));
        return { success: false, error: err.detail || 'Failed to delete ticket.' };
      }
    } catch (error: any) {
      return { success: false, error: error.message || 'Network error deleting ticket.' };
    }
  };

  const createDevice = (deviceData: Omit<Device, 'id' | 'createdAt' | 'recordedIssuesCount'>): Device => {
    const newDevice: Device = {
      ...deviceData,
      id: `dev-${Date.now()}`,
      recordedIssuesCount: 0,
      createdAt: new Date().toISOString().substring(0, 10),
    };
    setDevices(prev => [newDevice, ...prev]);
    return newDevice;
  };

  // ----------------- IMPORT / EXPORT -----------------
  const exportToCsv = useCallback(async (selectedColumns?: string[] | any, customTasks?: Task[], filters?: ExportFilterOptions) => {
    const cols = Array.isArray(selectedColumns) ? selectedColumns : undefined;
    const taskList = Array.isArray(customTasks) && customTasks.length > 0 ? customTasks : tasks;
    await exportTasksToCsv(taskList, { getAuthHeaders: auth.getAuthHeaders, workstation: auth.workstation }, cols, filters);
  }, [tasks, auth.getAuthHeaders, auth.workstation]);

  const exportToExcel = useCallback(async (selectedColumns?: string[] | any, customTasks?: Task[], filters?: ExportFilterOptions) => {
    const cols = Array.isArray(selectedColumns) ? selectedColumns : undefined;
    const taskList = Array.isArray(customTasks) && customTasks.length > 0 ? customTasks : tasks;
    await exportTasksToExcel(taskList, { getAuthHeaders: auth.getAuthHeaders, workstation: auth.workstation }, cols, filters);
  }, [tasks, auth.getAuthHeaders, auth.workstation]);

  const exportToExcelCsv = useCallback((selectedColumns?: string[] | any, customTasks?: Task[], filters?: ExportFilterOptions) => {
    const cols = Array.isArray(selectedColumns) ? selectedColumns : undefined;
    exportToExcel(cols, customTasks, filters);
  }, [exportToExcel]);

  const importFromExcelCsv = useCallback(async (fileOrCsv: File | string): Promise<{ importedCount: number; errors: string[] }> => {
    if (typeof fileOrCsv !== 'string') {
      try {
        const formData = new FormData();
        formData.append('file', fileOrCsv);
        const res = await fetch(`${getApiBaseUrl()}/api/import/excel`, {
          method: 'POST',
          headers: auth.getAuthHeaders(),
          body: formData,
        });
        if (res.ok) {
          const data = await res.json();
          await fetchTasksFromServer();
          return { importedCount: Number(data.imported_count || 0), errors: [] };
        }
        const errData = await res.json().catch(() => ({}));
        return { importedCount: 0, errors: [errData.detail || `Server returned ${res.status}`] };
      } catch (err: any) {
        if (fileOrCsv.name.toLowerCase().endsWith('.xlsx') || fileOrCsv.name.toLowerCase().endsWith('.xls')) {
          return { importedCount: 0, errors: [err?.message || 'Unable to reach backend server to import Excel file.'] };
        }
        const csvText = await fileOrCsv.text();
        const { importedTasks, errors } = parseTasksFromCsv(csvText);
        if (importedTasks.length > 0) {
          setTasks(prev => [...importedTasks, ...prev]);
        }
        return { importedCount: importedTasks.length, errors };
      }
    }

    const { importedTasks, errors } = parseTasksFromCsv(fileOrCsv);
    if (importedTasks.length > 0) {
      setTasks(prev => [...importedTasks, ...prev]);
    }
    return { importedCount: importedTasks.length, errors };
  }, [auth.getAuthHeaders, fetchTasksFromServer]);

  // ----------------- NOTIFICATIONS & DEEP LINKING -----------------
  const openTaskByNumber = useCallback((taskNumber: number) => {
    const found = tasks.find(t => t.taskNumber === taskNumber);
    if (found) {
      openTaskDetails(found.id);
    } else {
      fetchTasksFromServer().then(() => {
        setTasks(latest => {
          const reFound = latest.find(t => t.taskNumber === taskNumber);
          if (reFound) openTaskDetails(reFound.id);
          return latest;
        });
      });
    }
  }, [tasks, openTaskDetails, fetchTasksFromServer]);

  useEffect(() => {
    const checkPendingNavigation = async () => {
      try {
        const res = await fetch('http://127.0.0.1:8888/api/pending-navigation');
        if (res.ok) {
          const data = await res.json();
          if (data && data.ticket && data.ticket > 0) {
            openTaskByNumber(data.ticket);
          }
        }
      } catch {}
    };

    const navInterval = setInterval(checkPendingNavigation, 1000);
    return () => clearInterval(navInterval);
  }, [openTaskByNumber]);

  const refreshChatUnreadCount = useCallback(async () => {
    try {
      const activeTech = auth.session?.user.name || auth.workstation.activeEmployee || 'Admin';
      const tokenHeader: Record<string, string> = {};
      if (auth.session?.access_token) {
        tokenHeader['Authorization'] = `Bearer ${auth.session.access_token}`;
      }
      const apiBase = getApiBaseUrl();
      const res = await fetch(`${apiBase}/api/it-desk/unread-messages-count?tech_name=${encodeURIComponent(activeTech)}`, {
        headers: tokenHeader
      });
      if (res.ok) {
        const data = await res.json();
        setChatUnreadCount(data.total_unread || 0);
      }
    } catch {}
  }, [auth.session, auth.workstation.activeEmployee]);

  useEffect(() => {
    refreshChatUnreadCount();
    const interval = setInterval(refreshChatUnreadCount, 4000);
    return () => clearInterval(interval);
  }, [refreshChatUnreadCount]);

  return (
    <AppContext.Provider
      value={{
        currentScreen,
        setCurrentScreen,
        selectedTaskId,
        openTaskDetails,
        tasks,
        devices,
        deviceAssets,
        fetchDeviceAssets,
        employees,
        activityLogs,
        notifications,
        serverNotifications,
        unreadNotificationsCount: serverNotifications.filter(n => !n.is_acknowledged).length,
        chatUnreadCount,
        refreshChatUnreadCount,
        fetchNotifications,
        acknowledgeNotification,
        acknowledgeAllNotifications,
        isNotificationSoundMuted,
        setNotificationSoundMuted,
        toggleNotificationSoundMuted,
        openTaskByNumber,
        workstation: auth.workstation,
        setActiveEmployee: auth.setActiveEmployee,
        mapMacToEmployee: auth.mapMacToEmployee,
        connectionState,
        setConnectionState,
        createTask,
        updateTask,
        startWorkSession,
        forceTakeoverWorkSession,
        pauseWorkSession,
        resumeWorkSession,
        completeTask,
        reopenTask,
        deleteTask,
        createDevice,
        actionError,
        clearActionError,
        exportToCsv,
        exportToExcel,
        exportToExcelCsv,
        importFromExcelCsv,
        backups: backupsHook.backups,
        fetchBackups: backupsHook.fetchBackups,
        createManualBackup: backupsHook.createManualBackup,
        restoreFromBackup: backupsHook.restoreFromBackup,
        authorizedDevices: authorized.authorizedDevices,
        authorizationStatus: authorized.authorizationStatus,
        isAdmin: auth.isAdmin,
        fetchAuthorizedDevices: authorized.fetchAuthorizedDevices,
        addAuthorizedDevice: authorized.addAuthorizedDevice,
        removeAuthorizedDevice: authorized.removeAuthorizedDevice,
        checkDeviceAuthorization: authorized.checkDeviceAuthorization,
        authorizeCurrentWorkstation: authorized.authorizeCurrentWorkstation,
        searchQuery,
        setSearchQuery,
        markNotificationsAsRead,
        session: auth.session,
        getAuthHeaders: auth.getAuthHeaders,
        isAuthLoading: auth.isAuthLoading,
        login: auth.login,
        logout: auth.logout,
        switchAccount: auth.switchAccount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
