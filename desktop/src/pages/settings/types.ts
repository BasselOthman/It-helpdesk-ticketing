export interface UserAccountItem {
  id: string;
  username: string;
  full_name: string;
  department: string;
  role: string;
  email?: string | null;
  anydesk_id?: string | null;
  device_name?: string | null;
  is_admin: boolean;
  is_active: boolean;
  created_at: string;
  last_login_at?: string | null;
  last_seen_at?: string | null;
}

export interface EmailOutboxItem {
  id: string;
  ticket_id: string;
  resolution_event_id: string;
  recipient_email: string;
  event_type?: string;
  subject: string;
  status: string;
  created_at: string;
  sent_at?: string | null;
  retry_count: number;
  max_retries: number;
  last_error?: string | null;
}

export interface FeedbackMessage {
  type: 'success' | 'error';
  message: string;
}

export type SettingsTabId = 'server' | 'users' | 'email' | 'backups' | 'excel' | 'password' | 'notifications';
