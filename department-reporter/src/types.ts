export type Screen = 'home' | 'report' | 'success' | 'about';

export interface DepartmentReportData {
  emp_name: string;
  department: string;
  custom_department?: string;
  device_type: string;
  custom_device_type?: string;
  device_name?: string;
  asset_id?: string;
  problem_title: string;
  problem_description?: string;
  additional_context?: string;
  custom_problem?: string;
  priority: 'Normal' | 'High' | 'Urgent' | 'Low' | 'Medium';
  attachment_filename?: string;
  attachment_path?: string;
  idempotency_key: string;
}

export interface DepartmentReportSuccess {
  task_number: number;
  ticket_code?: string;
  asset_id?: string;
  task_id: string;
  date: string;
  emp_name: string;
  department: string;
  device_type: string;
  problem_title: string;
  problem_description?: string;
  priority: string;
}

export interface DepartmentStaff {
  id: string;
  name: string;
  department: string;
  title?: string;
  email?: string;
}

export interface DeviceAsset {
  id: string;
  asset_id: string;
  device_type: string;
  brand_model?: string;
  serial_number?: string;
  assigned_employee?: string;
  department?: string;
  location?: string;
  status: string;
}

export interface UserSession {
  username?: string;
  name: string;
  department: string;
  title?: string;
  role?: string;
  isAdmin?: boolean;
  token?: string;
  loginTime: string;
}

export interface DepartmentConfig {
  departments: string[];
  device_types: string[];
  priorities: string[];
  common_problems?: string[];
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

export interface MyTicketItem {
  id: string;
  task_number: number;
  ticket_code?: string;
  date: string;
  created_at?: string;
  emp_name: string;
  department: string;
  device_type: string;
  device_name?: string;
  asset_id?: string;
  problem_title?: string;
  issue: string;
  priority: string;
  status: string;
  handled_by?: string;
  how_it_was_resolved?: string;
  attachment_filename?: string;
  attachment_path?: string;
  resolution_attachment_filename?: string;
  resolution_attachment_path?: string;
  unread_messages: number;
  last_message?: ChatMessage | null;
}
