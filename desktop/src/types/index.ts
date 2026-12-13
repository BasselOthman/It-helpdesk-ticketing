export type TaskStatus = 'New' | 'In Progress' | 'On Hold' | 'Completed';

export type Priority = 'Normal' | 'High' | 'Urgent' | 'Low' | 'Medium';

export type DeviceType = 
  | 'Desktop PC' 
  | 'Laptop' 
  | 'Printer' 
  | 'Monitor' 
  | 'Network device' 
  | 'Other'
  | string;

export interface Employee {
  id: string;
  name: string;
  role: string;
  department: string;
  avatarInitials: string;
  macAddress?: string; // Mapped MAC address for zero-login auto-recognition
  isActive: boolean;
  assignedTasksCount?: number;
  completedThisWeek?: number;
  currentTaskTitle?: string;
}

export interface Device {
  id: string;
  deviceName: string;
  assetId?: string;
  deviceType: DeviceType;
  assignedEmployee: string;
  department: string;
  location?: string;
  notes?: string;
  recordedIssuesCount: number;
  lastReportedDate?: string;
  createdAt: string;
}

/**
 * Task entity directly matching the company's 10 Excel columns:
 * 1. number
 * 2. date
 * 3. emp name (empName)
 * 4. department
 * 5. device type (deviceType)
 * 6. issue
 * 7. how it was resolved (howItWasResolved)
 * 8. status
 * 9. handled by (handledBy)
 * 10. task duration (mins) (durationMins)
 */
export interface Task {
  id: string;
  
  // Intelligent Ticket Reference (e.g. IT-FIN-20261110-0042)
  ticketCode?: string;
  assetId?: string;
  
  // 1. number
  taskNumber: number; // e.g. 1042
  
  // 2. date
  createdAt: string; // Date logged / reported
  
  // 3. emp name (the one who has the issue)
  deviceOwner: string; // Employee experiencing the problem
  
  // 4. department
  department: string;
  role?: string;
  
  // 5. device type
  deviceType: DeviceType;
  deviceName?: string; // PC Name / Asset Tag (e.g. FIN-PC-01)
  
  // 6. issue
  title: string; // Short issue title
  description: string; // Full issue details
  
  // 7. how it was resolved
  resolutionNotes?: string;
  
  // 8. status
  status: TaskStatus;
  
  // 9. handled by (who finished/worked on it)
  handledBy?: string; // Name of IT team member
  completedBy?: string; // Alias for handledBy
  resolvedBy?: string; // Name of resolving technician
  assignedTo?: string; // Currently assigned technician
  
  // 10. task duration (mins)
  totalDurationSeconds: number; // Stored in seconds for live accuracy
  durationMins?: number; // Rounded duration in minutes for Excel
  
  // Operational helpers
  priority: Priority;
  location?: string;
  deviceId?: string;
  ipAddress?: string;
  anydeskId?: string;
  remoteProvider?: string;
  createdBy: string;
  startedAt?: string;
  completedAt?: string;
  isTimerRunning: boolean;
  activeSessionStartedAt?: string;
  activeEmployeeName?: string;
  additionalNotes?: string;
  version: number;
  source?: string;
  problemTitle?: string;
  contactInfo?: string;
  attachmentFilename?: string;
  attachmentPath?: string;
  resolutionAttachmentFilename?: string;
  resolutionAttachmentPath?: string;
}

export interface ServerNotification {
  id: string;
  task_id: string;
  task_number: number;
  ticket_code?: string;
  asset_id?: string;
  event_type: string;
  title: string;
  description?: string;
  emp_name: string;
  department: string;
  device_type: string;
  device_name?: string;
  priority: Priority;
  source: string;
  created_at: string;
  is_acknowledged: boolean;
  acknowledged_at?: string;
  acknowledged_by?: string;
}

export interface ActivityLog {
  id: string;
  taskId: string;
  employeeName: string;
  workstation: string;
  action: 
    | 'Task Created' 
    | 'Assignment Changed' 
    | 'Work Started' 
    | 'Work Paused' 
    | 'Work Resumed' 
    | 'Status Changed' 
    | 'Priority Changed' 
    | 'Task Completed' 
    | 'Task Reopened' 
    | 'Notes Added';
  description: string;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  taskId?: string;
  message: string;
  eventType: 'created' | 'status_change' | 'assigned' | 'completed' | 'reopened';
  timestamp: string;
  isRead: boolean;
}

export interface WorkstationInfo {
  hostname: string;
  os: string;
  ipAddress: string;
  macAddress: string;
  activeEmployee: string; // Auto-matched by MAC or self-reported
}

export interface BackupRecord {
  id: string;
  timestamp: string;
  date: string;
  db_file: string;
  xlsx_file: string;
  size_kb: number;
  task_count: number;
  is_auto_5pm: boolean;
  note: string;
}

export interface AuthorizedDevice {
  id: string;
  device_name?: string | null;
  mac_address?: string | null;
  assigned_technician?: string | null;
  notes?: string | null;
  is_authorized: boolean;
  created_at: string;
  last_seen_at?: string | null;
}

export interface DeviceVerifyResult {
  is_authorized: boolean;
  status: 'authorized' | 'unauthorized' | 'bootstrap';
  matched_by?: string | null;
  message: string;
  device?: AuthorizedDevice | null;
}

export interface DeviceAsset {
  id: string;
  asset_id: string;
  device_type: string;
  brand_model?: string;
  serial_number?: string;
  assigned_employee?: string;
  department?: string;
  device_name?: string;
  ip_address?: string;
  anydesk_id?: string;
  remote_provider?: string;
  location?: string;
  status: string;
  notes?: string;
  repair_count?: number;
  created_at: string;
}

export interface RemoteAccessInfo {
  task_id: string;
  task_number: number;
  ticket_code?: string;
  employee_name: string;
  department: string;
  device_name?: string;
  asset_id?: string;
  device_type?: string;
  ip_address?: string;
  anydesk_id?: string;
  provider: string;
  device_asset_id?: string;
  has_registered_id: boolean;
  can_connect: boolean;
}

declare global {
  interface Window {
    electronAPI?: {
      getWorkstationInfo: () => Promise<any>;
      launchRemoteDesktop?: (params: { provider?: string; target: string }) => Promise<{ success: boolean; url?: string; error?: string }>;
      platform?: string;
    };
  }
}

export interface UserProfile {
  username?: string;
  name: string;
  full_name?: string;
  department: string;
  role: string;
  is_admin: boolean;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_at: string;
  user: UserProfile;
}

export interface ChatAttachment {
  id: string;
  message_id: string;
  ticket_id: string;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  file_size: number;
  uploaded_at?: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  ticket_id: string;
  sender_user_id: string;
  sender_name: string;
  sender_type: 'employee' | 'it_staff';
  sender_department?: string;
  message_content: string;
  client_message_id?: string;
  created_at: string;
  edited_at?: string;
  attachments: ChatAttachment[];
  status?: 'sending' | 'sent' | 'failed';
}

export interface EmailConfig {
  id: string;
  smtp_host: string;
  smtp_port: number;
  smtp_security: string;
  smtp_username?: string | null;
  has_password: boolean;
  from_name: string;
  from_email: string;
  management_recipient_email?: string | null;
  is_enabled: boolean;
  last_tested_at?: string | null;
  last_test_status?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

export interface EmailNotificationItem {
  id: string;
  ticket_id: string;
  resolution_event_id: string;
  recipient_email: string;
  event_type?: string;
  subject: string;
  status: 'pending' | 'sent' | 'failed' | 'failed_permanently';
  created_at: string;
  sent_at?: string | null;
  retry_count: number;
  max_retries: number;
  last_error?: string | null;
}



