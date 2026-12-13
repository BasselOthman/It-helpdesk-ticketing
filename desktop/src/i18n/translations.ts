/**
 * Comprehensive Bilingual Localization Dictionary (English & Modern Standard Arabic)
 * IT Operations Desk
 * Professional corporate Arabic terminology (الفصحى المهنية المعتمدة)
 */

export type Language = 'en' | 'ar';

export interface Translations {
  [key: string]: {
    en: string;
    ar: string;
  };
}

export const TRANSLATIONS: Translations = {
  // Brand & Shell
  'brand.company': { en: 'Enterprise IT', ar: 'نفرتاري جي إم كيميت' },
  'brand.product': { en: 'Followup', ar: 'متابعة الدعم الفني' },
  'app.title': { en: 'Followup', ar: 'متابعة الدعم الفني' },
  'app.subtitle': { en: 'Enterprise Support & Ticket Management', ar: 'إدارة تذاكر الدعم الفني للمؤسسة' },
  'company.name': { en: 'Enterprise IT', ar: 'نفرتاري جي إم كيميت' },
  'nav.home': { en: 'Home', ar: 'الرئيسية' },
  'nav.all_tasks': { en: 'All Tasks', ar: 'كافة التذاكر' },
  'nav.my_tasks': { en: 'My Tasks', ar: 'مهامي' },
  'nav.my_queue': { en: 'My Queue', ar: 'قائمة مهامي' },
  'nav.messaging': { en: 'Messaging', ar: 'المحادثات' },
  'nav.new_problem': { en: 'New Problem', ar: 'تسجيل بلاغ جديد' },
  'nav.team': { en: 'Team & Staff', ar: 'فريق العمل والموظفين' },
  'nav.settings': { en: 'Settings', ar: 'الإعدادات' },
  'nav.devices': { en: 'Asset Inventory', ar: 'سجل الأجهزة والأصول' },
  'nav.logout': { en: 'Sign Out', ar: 'تسجيل الخروج' },
  'header.switch_user': { en: 'Switch User', ar: 'تبديل المستخدم' },
  'header.logout': { en: 'Log Out', ar: 'تسجيل الخروج' },
  'nav.admin_badge': { en: 'Admin', ar: 'مسؤول النظام' },
  'nav.tech_badge': { en: 'IT Staff', ar: 'دعم فني' },
  
  // Connection & System Status
  'status.lan_connected': { en: 'LAN Connected', ar: 'متصل بالشبكة المحلية' },
  'status.lan_disconnected': { en: 'LAN Disconnected', ar: 'غير متصل بالشبكة' },
  'status.offline': { en: 'Offline', ar: 'غير متصل' },
  'status.enterprise': { en: 'Enterprise', ar: 'المؤسسة' },
  'status.connecting': { en: 'Connecting...', ar: 'جاري الاتصال...' },
  'status.reconnecting': { en: 'Reconnecting to Server...', ar: 'جاري إعادة الاتصال بالخادم...' },

  // Header
  'header.search_placeholder': { en: 'Search tasks, staff, devices, tickets...', ar: 'بحث في التذاكر، الموظفين، الأجهزة...' },
  'header.new_ticket': { en: 'New Ticket', ar: 'تذكرة جديدة' },
  'header.notifications': { en: 'Notifications', ar: 'الإشعارات' },
  'header.unread': { en: 'unread', ar: 'غير مقروء' },
  'header.mark_all_read': { en: 'Mark all as read', ar: 'تحديد الكل كمقروء' },
  'header.acknowledge_all': { en: 'Acknowledge All', ar: 'تأكيد الكل' },
  'header.sound_on': { en: 'Sound On', ar: 'الصوت مفعل' },
  'header.sound_muted': { en: 'Muted', ar: 'مكتوم' },
  'header.mute_sound': { en: 'Mute alert sound', ar: 'كتم صوت الإشعارات' },
  'header.unmute_sound': { en: 'Unmute alert sound', ar: 'تشغيل صوت الإشعارات' },
  'header.no_notifications': { en: 'No pending notifications', ar: 'لا توجد إشعارات معلقة' },
  'header.active_user': { en: 'Active Technician', ar: 'الفني النشط' },
  'header.switch_language': { en: 'Language / اللغة', ar: 'اللغة / Language' },
  'header.switch_to_arabic': { en: 'العربية', ar: 'العربية' },
  'header.switch_to_english': { en: 'English', ar: 'English' },

  // Ticket Statuses
  'status.new': { en: 'New', ar: 'جديدة' },
  'status.in_progress': { en: 'In Progress', ar: 'قيد المعالجة' },
  'status.on_hold': { en: 'On Hold', ar: 'معلقة مؤقتاً' },
  'status.completed': { en: 'Completed', ar: 'مكتملة' },
  'status.reopened': { en: 'Reopened', ar: 'أعيد فتحها' },

  // Urgency / Priorities
  'priority.urgent': { en: 'Urgent', ar: 'عاجل جداً' },
  'priority.high': { en: 'High', ar: 'أولوية عالية' },
  'priority.normal': { en: 'Normal', ar: 'عادية' },
  'priority.medium': { en: 'Normal', ar: 'عادية' },
  'priority.low': { en: 'Normal', ar: 'عادية' },

  // Ticket Details & Fields
  'ticket.code': { en: 'Ticket Ref', ar: 'رقم التذكرة المرجعي' },
  'ticket.number': { en: 'Number', ar: 'رقم البلاغ' },
  'ticket.department': { en: 'Department', ar: 'القسم / الإدارة' },
  'ticket.employee': { en: 'Employee Name', ar: 'اسم الموظف' },
  'ticket.device_type': { en: 'Device Type', ar: 'نوع الجهاز' },
  'ticket.device_name': { en: 'Device Name / Hostname', ar: 'اسم الجهاز أو المعرف' },
  'ticket.asset_id': { en: 'Asset Tag', ar: 'رقم الأصل الثابت' },
  'ticket.location': { en: 'Location / Office', ar: 'الموقع / المكتب' },
  'ticket.issue': { en: 'Issue Description', ar: 'وصف المشكلة' },
  'ticket.problem_title': { en: 'Problem Title', ar: 'عنوان المشكلة' },
  'ticket.priority': { en: 'Priority', ar: 'درجة الأولوية' },
  'ticket.status': { en: 'Status', ar: 'حالة التذكرة' },
  'ticket.assigned_to': { en: 'Assigned To', ar: 'مسندة إلى' },
  'ticket.handled_by': { en: 'Handled By', ar: 'القائم بالمعالجة' },
  'ticket.created_at': { en: 'Reported At', ar: 'تاريخ الإبلاغ' },
  'ticket.resolved_at': { en: 'Resolved At', ar: 'تاريخ الإنجاز' },
  'ticket.duration': { en: 'Time Spent', ar: 'الوقت المستغرق' },
  'ticket.resolution': { en: 'Resolution Summary', ar: 'تفاصيل الحل والإجراءات' },
  'ticket.resolution_placeholder': { en: 'Describe how the problem was resolved...', ar: 'يرجى توضيح الخطوات والإجراءات المتبعة لحل المشكلة...' },
  'ticket.resolution_attachment': { en: 'Attach picture or file (Optional)', ar: 'إرفاق صورة أو ملف (اختياري)' },
  'ticket.resolution_attachment_label': { en: 'Resolution Attachment', ar: 'مرفق الحل' },
  'ticket.remove_file': { en: 'Remove', ar: 'إزالة' },
  'ticket.uploading_file': { en: 'Uploading...', ar: 'جاري الرفع...' },
  'ticket.view_file': { en: 'View File', ar: 'معاينة المرفق' },
  'ticket.timer_running': { en: 'Timer Active', ar: 'المؤقت نشط' },
  'ticket.timer_paused': { en: 'Timer Paused', ar: 'المؤقت متوقف مؤقتاً' },

  // Actions & Buttons
  'action.save': { en: 'Save', ar: 'حفظ' },
  'action.cancel': { en: 'Cancel', ar: 'إلغاء' },
  'action.delete': { en: 'Delete', ar: 'حذف' },
  'action.edit': { en: 'Edit', ar: 'تعديل' },
  'action.close': { en: 'Close', ar: 'إغلاق' },
  'action.back': { en: 'Back', ar: 'رجوع' },
  'action.refresh': { en: 'Refresh', ar: 'تحديث' },
  'action.submit': { en: 'Submit Ticket', ar: 'إرسال البلاغ' },
  'action.export_excel': { en: 'Export to Excel', ar: 'تصدير إلى إكسل' },
  'action.export_csv': { en: 'Export CSV', ar: 'تصدير CSV' },
  'action.import_excel': { en: 'Import from Excel', ar: 'استيراد من إكسل' },
  'action.start_work': { en: 'Start Working', ar: 'بدء المعالجة' },
  'action.pause_timer': { en: 'Pause Timer', ar: 'إيقاف المؤقت مؤقتاً' },
  'action.resume_timer': { en: 'Resume Timer', ar: 'استئناف المؤقت' },
  'action.takeover': { en: 'Take Over', ar: 'استلام المعالجة' },
  'action.complete': { en: 'Mark as Completed', ar: 'إتمام وإغلاق التذكرة' },
  'action.reopen': { en: 'Reopen Ticket', ar: 'إعادة فتح التذكرة' },
  'action.send': { en: 'Send', ar: 'إرسال' },
  'action.attach_file': { en: 'Attach File', ar: 'إرفاق ملف' },
  'action.download': { en: 'Download', ar: 'تنزيل' },
  'action.view_details': { en: 'View Details', ar: 'عرض التفاصيل' },
  'action.open_chat': { en: 'Open Chat', ar: 'فتح المحادثة' },

  // Dashboard / Home Page
  'home.welcome': { en: 'Welcome back', ar: 'مرحباً بك' },
  'home.subtitle': { en: 'Here is what is happening across the factory IT infrastructure today.', ar: 'إليك نظرة عامة على حالة البنية التحتية لتكنولوجيا المعلومات اليوم.' },
  'home.stat_active': { en: 'Active Issues', ar: 'البلاغات النشطة' },
  'home.stat_unassigned': { en: 'Unassigned', ar: 'غير مسندة' },
  'home.stat_urgent': { en: 'Urgent Attention', ar: 'حالات عاجلة' },
  'home.stat_resolved_today': { en: 'Resolved Today', ar: 'تم حلها اليوم' },
  'home.stat_avg_resolution': { en: 'Avg Resolution Time', ar: 'متوسط وقت الحل' },
  'home.stat_total_registered': { en: 'Total Tickets', ar: 'إجمالي التذاكر' },
  'home.recent_tickets': { en: 'Recent Support Tickets', ar: 'أحدث تذاكر الدعم الفني' },
  'home.active_sessions': { en: 'Active Technician Work Sessions', ar: 'جلسات العمل النشطة للفنيين' },
  'home.no_active_sessions': { en: 'No active timers running right now', ar: 'لا توجد مؤقتات عمل جارية حالياً' },
  'home.quick_actions': { en: 'Quick Actions', ar: 'إجراءات سريعة' },
  'home.system_health': { en: 'System & Database Health', ar: 'حالة النظام وقاعدة البيانات' },

  // Tasks Lists
  'tasks.all_title': { en: 'All Support Tickets', ar: 'سجل تذاكر الدعم الفني الكامل' },
  'tasks.all_subtitle': { en: 'Manage, assign, and track IT support across all factory departments.', ar: 'إدارة وتوزيع وتتبع تذاكر الدعم الفني عبر كافة أقسام ومصانع الشركة.' },
  'tasks.my_title': { en: 'My Work Queue', ar: 'قائمة مهامي المباشرة' },
  'tasks.my_subtitle': { en: 'Tickets assigned to or currently handled by you.', ar: 'التذاكر المسندة إليك أو التي تقوم بمعالجتها حالياً.' },
  'tasks.filter_all': { en: 'All Statuses', ar: 'كافة الحالات' },
  'tasks.filter_department': { en: 'All Departments', ar: 'كافة الأقسام' },
  'tasks.filter_priority': { en: 'All Priorities', ar: 'كافة الأولويات' },
  'tasks.empty_title': { en: 'No tickets found', ar: 'لا توجد تذاكر تطابق البحث' },
  'tasks.empty_desc': { en: 'Try adjusting your filters or search keywords.', ar: 'يرجى تجربة كلمات بحث أخرى أو تعديل التصفية.' },
  'tasks.col_ticket': { en: 'Ticket #', ar: 'رقم التذكرة' },
  'tasks.col_reporter': { en: 'Reporter & Dept', ar: 'مقدم البلاغ والقسم' },
  'tasks.col_issue': { en: 'Issue Summary', ar: 'ملخص المشكلة' },
  'tasks.col_device': { en: 'Equipment', ar: 'الجهاز / المعدة' },
  'tasks.col_priority': { en: 'Priority', ar: 'الأولوية' },
  'tasks.col_status': { en: 'Status', ar: 'الحالة' },
  'tasks.col_assigned': { en: 'Assigned Specialist', ar: 'الفني المختص' },
  'tasks.col_timer': { en: 'Working Time', ar: 'وقت العمل' },
  'tasks.col_actions': { en: 'Actions', ar: 'الإجراءات' },

  // New Problem Form
  'new_task.title': { en: 'Log New IT Support Ticket', ar: 'تسجيل تذكرة دعم فني جديدة' },
  'new_task.subtitle': { en: 'Direct manual ticket registration on behalf of an employee or workstation.', ar: 'تسجيل يدوي مباشر لتذكرة دعم فني نيابة عن موظف أو محطة عمل.' },
  'new_task.emp_name': { en: 'Employee Full Name', ar: 'اسم الموظف بالكامل' },
  'new_task.emp_placeholder': { en: 'e.g. Ahmed Mahmoud', ar: 'مثال: أحمد محمود' },
  'new_task.department': { en: 'Department / Section', ar: 'القسم / الإدارة' },
  'new_task.select_dept': { en: 'Select Department...', ar: 'اختر القسم...' },
  'new_task.device_type': { en: 'Equipment / Device Type', ar: 'نوع الجهاز أو المعدة' },
  'new_task.select_device': { en: 'Select Device Type...', ar: 'اختر نوع الجهاز...' },
  'new_task.device_name': { en: 'Device Name / Model (Optional)', ar: 'اسم الجهاز أو الطراز (اختياري)' },
  'new_task.asset_id': { en: 'Asset Tag (Optional)', ar: 'رقم الأصل الثابت (اختياري)' },
  'new_task.location': { en: 'Physical Location / Office', ar: 'الموقع الفعلي / المكتب' },
  'new_task.priority': { en: 'Urgency Level', ar: 'مستوى الأهمية' },
  'new_task.issue': { en: 'Detailed Problem Description', ar: 'وصف تفصيلي للمشكلة' },
  'new_task.issue_placeholder': { en: 'Provide exact symptoms, error messages, and what steps lead to the issue...', ar: 'يرجى تدوين تفاصيل المشكلة ورسائل الخطأ الظاهرة وسياق حدوثها بدقة...' },
  'new_task.assign_to': { en: 'Assign Directly To (Optional)', ar: 'إسناد مباشر إلى فني (اختياري)' },
  'new_task.unassigned': { en: 'Leave Unassigned (Queue)', ar: 'تركها في قائمة الانتظار العامة' },
  'new_task.submit_btn': { en: 'Create & Broadcast Ticket', ar: 'إنشاء التذكرة وبث الإشعار' },

  // Chat & Communication
  'chat.title': { en: 'Ticket Live Chat', ar: 'المحادثة الفورية للتذكرة' },
  'chat.placeholder': { en: 'Type your message to the department employee...', ar: 'اكتب رسالتك إلى الموظف هنا...' },
  'chat.connecting': { en: 'Connecting to ticket room...', ar: 'جاري الاتصال بغرفة المحادثة...' },
  'chat.no_messages': { en: 'No messages in this ticket yet. Start the conversation!', ar: 'لا توجد رسائل سابقة في هذه التذكرة. ابدأ المحادثة الآن!' },
  'chat.file_attached': { en: 'Attached file:', ar: 'الملف المرفق:' },
  'chat.uploading': { en: 'Uploading attachment...', ar: 'جاري رفع الملف المرفق...' },
  'chat.read_by': { en: 'Read', ar: 'تمت القراءة' },
  'chat.sent': { en: 'Delivered', ar: 'تم التسليم' },
  'chat.it_badge': { en: 'IT Specialist', ar: 'مسؤول الدعم الفني' },
  'chat.reporter_badge': { en: 'Department Employee', ar: 'موظف القسم' },

  // Team & Management
  'team.title': { en: 'IT Team & User Accounts', ar: 'فريق الدعم الفني وإدارة الحسابات' },
  'team.subtitle': { en: 'Manage IT technicians, department reporters, and access permissions.', ar: 'إدارة حسابات الفنيين ومسؤولي الأقسام وصلاحيات الدخول.' },
  'team.add_user': { en: 'Create New Account', ar: 'إنشاء حساب جديد' },
  'team.name': { en: 'Full Name', ar: 'الاسم الكامل' },
  'team.username': { en: 'Username', ar: 'اسم المستخدم' },
  'team.role': { en: 'System Role', ar: 'الدور والصلاحية' },
  'team.department': { en: 'Department', ar: 'القسم' },
  'team.status': { en: 'Account Status', ar: 'حالة الحساب' },
  'team.active': { en: 'Active', ar: 'نشط ومفعل' },
  'team.inactive': { en: 'Suspended', ar: 'معطل' },
  'team.active_accounts': { en: 'Active Accounts', ar: 'الحسابات النشطة' },
  'team.deactivated_accounts': { en: 'Deactivated Accounts', ar: 'الحسابات المعطلة' },
  'team.restore_account': { en: 'Restore Account', ar: 'استعادة وتفعيل الحساب' },
  'team.deactivate_account': { en: 'Deactivate Account', ar: 'تعطيل الحساب' },
  'team.actions': { en: 'Actions', ar: 'الإجراءات' },
  'team.role_admin': { en: 'System Administrator', ar: 'مدير النظام' },
  'team.role_tech': { en: 'IT Support Technician', ar: 'فني دعم تكنولوجيا المعلومات' },
  'team.role_reporter': { en: 'Department Employee', ar: 'موظف قسم' },
  'team.password': { en: 'Password', ar: 'كلمة المرور' },
  'team.confirm_password': { en: 'Confirm Password', ar: 'تأكيد كلمة المرور' },
  'team.reset_password': { en: 'Reset Password', ar: 'تعيين كلمة مرور جديدة' },

  // Settings & Configuration
  'settings.title': { en: 'System Configuration & Security', ar: 'إعدادات النظام والأمان' },
  'settings.subtitle': { en: 'Server endpoints, backup policies, email notifications, and audit records.', ar: 'نقاط اتصال الخادم، سياسات النسخ الاحتياطي، إشعارات البريد، وسجلات التدقيق.' },
  'settings.tab_general': { en: 'General & LAN', ar: 'العامة والشبكة المحلية' },
  'settings.tab_email': { en: 'Email & Management', ar: 'البريد الإلكتروني والإدارة' },
  'settings.tab_backups': { en: 'Database Backups', ar: 'النسخ الاحتياطي لقاعدة البيانات' },
  'settings.tab_security': { en: 'Security & Audit Logs', ar: 'الأمان وسجلات التدقيق' },
  'settings.tab_devices': { en: 'Authorized Workstations', ar: 'محطات العمل المصرح بها' },
  'settings.server_host': { en: 'Backend Server Host / IP', ar: 'عنوان أو اسم خادم التطبيق' },
  'settings.server_port': { en: 'Port', ar: 'المنفذ' },
  'settings.email_enabled': { en: 'Enable Management Resolution Emails', ar: 'تفعيل إرسال تقرير الإنجاز للإدارة عبر البريد' },
  'settings.mgmt_recipient': { en: 'Management Recipient Email', ar: 'البريد الإلكتروني المعتمد للإدارة' },
  'settings.backup_now': { en: 'Create Encrypted Backup Now', ar: 'إنشاء نسخة احتياطية مشفرة الآن' },
  'settings.restore_backup': { en: 'Restore Database', ar: 'استعادة قاعدة البيانات' },
  'settings.download_backup': { en: 'Download Archive', ar: 'تحميل ملف النسخة' },
  'settings.backup_notice': { en: 'Automated 5:00 PM daily encrypted backup is configured on the Windows Server.', ar: 'النسخ الاحتياطي المشفر اليومي مجدول تلقائياً في تمام الساعة 5:00 مساءً على الخادم.' },
  
  // Login Screen
  'login.title': { en: 'Enterprise IT', ar: 'نفرتاري جي إم كيميت' },
  'login.app_title': { en: 'IT Operations Desk', ar: 'مكتب إدارة عمليات الدعم الفني' },
  'login.subtitle': { en: 'Enter your employee credentials to access the support desk.', ar: 'أدخل بيانات تسجيل الدخول للوصول إلى لوحة الدعم الفني.' },
  'login.username': { en: 'Username', ar: 'اسم المستخدم' },
  'login.username_placeholder': { en: 'Enter corporate username', ar: 'أدخل اسم المستخدم المؤسسي' },
  'login.password': { en: 'Password', ar: 'كلمة المرور' },
  'login.password_placeholder': { en: 'Enter your password', ar: 'أدخل كلمة المرور الخاصة بك' },
  'login.remember_me': { en: 'Keep me signed in on this workstation', ar: 'تذكر تسجيل دخولي على محطة العمل هذه' },
  'login.submit_btn': { en: 'Sign In to Followup', ar: 'تسجيل الدخول للمنظومة' },
  'login.error_invalid': { en: 'Invalid username or password. Please try again.', ar: 'اسم المستخدم أو كلمة المرور غير صحيحة. يرجى المحاولة ثانية.' },
  'login.error_locked': { en: 'Account temporarily locked due to failed attempts. Please wait 15 minutes.', ar: 'تم قفل الحساب مؤقتاً لتكرار محاولات الدخول الخاطئة. يرجى الانتظار 15 دقيقة.' },
  'login.footer': { en: 'Internal Corporate Network — Authorized Personnel Only', ar: 'شبكة الشركة الداخلية — مخصص للاستخدام المصرح به فقط' },

  // Common Dialogs & Confirmation
  'dialog.confirm_title': { en: 'Confirm Action', ar: 'تأكيد الإجراء' },
  'dialog.complete_title': { en: 'Complete & Close Ticket', ar: 'إتمام وإغلاق التذكرة' },
  'dialog.complete_desc': { en: 'Please enter a summary of the fix before resolving this ticket.', ar: 'يرجى تدوين ملخص الإجراء المتخذ لحل المشكلة قبل الإغلاق.' },
  'dialog.reopen_title': { en: 'Reopen Ticket', ar: 'إعادة فتح التذكرة' },
  'dialog.reopen_desc': { en: 'Specify the reason for reopening this resolved ticket.', ar: 'يرجى تحديد سبب إعادة فتح هذه التذكرة المغلقة.' },
  'dialog.takeover_title': { en: 'Work Session Takeover', ar: 'استلام المعالجة من فني آخر' },
  'dialog.takeover_desc': { en: 'Another technician is currently working on this ticket. Do you want to take over?', ar: 'هناك فني آخر يقوم بالمعالجة حالياً. هل ترغب في تولي العمل وإيقاف جلسته؟' },
  'dialog.yes_takeover': { en: 'Yes, Take Over Ticket', ar: 'نعم، استلام التذكرة' },

  // Toast & Notifications
  'toast.ticket_created': { en: 'Ticket created and broadcast successfully', ar: 'تم إنشاء التذكرة وبث الإشعار بنجاح' },
  'toast.ticket_updated': { en: 'Ticket updated successfully', ar: 'تم تحديث بيانات التذكرة بنجاح' },
  'toast.ticket_resolved': { en: 'Ticket resolved. Management notification queued.', ar: 'تم حل التذكرة بنجاح وإرسال إشعار الإنجاز للإدارة.' },
  'toast.excel_exported': { en: 'Excel file exported successfully to your device', ar: 'تم تصدير ملف إكسل بنجاح على جهازك' },
  'toast.csv_exported': { en: 'CSV exported successfully to your device', ar: 'تم تصدير ملف CSV بنجاح على جهازك' },
  'toast.backup_success': { en: 'Encrypted backup created successfully', ar: 'تم إنشاء النسخة الاحتياطية المشفرة بنجاح' },
  'toast.backup_failed': { en: 'Failed to create backup', ar: 'فشل في إنشاء النسخة الاحتياطية' },

  // Remote Access & AnyDesk Integration
  'remote.title': { en: 'Remote Access', ar: 'الوصول عن بُعد' },
  'remote.connect_anydesk': { en: 'Connect via AnyDesk', ar: 'الاتصال عبر AnyDesk' },
  'remote.launching': { en: 'Launching AnyDesk...', ar: 'جاري تشغيل AnyDesk...' },
  'remote.ready': { en: 'AnyDesk Ready', ar: 'جاهز للاتصال' },
  'remote.not_registered': { en: 'ID Not Registered', ar: 'المعرف غير مسجل' },
  'remote.address_label': { en: 'AnyDesk Address / ID', ar: 'معرف AnyDesk' },
  'remote.device_name': { en: 'Device Name', ar: 'اسم الجهاز' },
  'remote.employee': { en: 'Target User', ar: 'المستخدم المستهدف' },
  'remote.register_btn': { en: 'Register AnyDesk ID', ar: 'تسجيل معرف AnyDesk' },
  'remote.edit_id': { en: 'Edit ID', ar: 'تعديل المعرف' },
  'remote.save_btn': { en: 'Save & Synchronize ID', ar: 'حفظ وتحديث المعرف' },
  'remote.authorized_only': { en: 'Authorized IT Staff Only', ar: 'مخصص لمسؤولي الدعم الفني فقط' },
  'remote.modal_title': { en: 'Configure AnyDesk Remote Access', ar: 'إعداد الوصول عن بُعد عبر AnyDesk' },
  'remote.modal_desc': { en: 'Associate the workstation AnyDesk ID with this device & employee for 1-click remote support.', ar: 'ربط معرف AnyDesk الخاص بجهاز الموظف لتمكين الدعم الفني عن بُعد بنقرة واحدة.' }
};

/**
 * Standard Modern Standard Arabic translations for Departments
 */
export const ARABIC_DEPARTMENTS: Record<string, string> = {
  // Official 23 Enterprise Departments
  'Administration & Security': 'الشؤون الإدارية والأمن',
  'Design': 'التصميم الفني والهندسي',
  'Executive Management': 'الإدارة التنفيذية العليا',
  'Finance': 'الإدارة المالية والحسابات',
  'Fleet & Transportation': 'الحركة والنقل والأسطول',
  'Health & Safety': 'السلامة والصحة المهنية',
  'Human Resources': 'إدارة الموارد البشرية',
  'IT & Information Systems': 'تكنولوجيا ونظم المعلومات',
  'Internal Audit': 'المراجعة والتدقيق الداخلي',
  'Maintenance': 'الصيانة الهندسية والتشغيل',
  'Manufacturing Projects': 'مشروعات التصنيع والإنشاءات',
  'Marketing': 'التسويق وتطوير الهوية',
  'Molds': 'القوالب والاسطمبات الصناعية',
  'Operations': 'إدارة العمليات الميدانية',
  'Planning': 'التخطيط والمتابعة الإنتاجية',
  'Procurement': 'المشتريات والتعاقدات',
  'Production': 'إدارة الإنتاج والتصنيع',
  'Projects Sales': 'مبيعات المشروعات والشركات',
  'Quality': 'توكيد ومراقبة الجودة',
  'Research & Development': 'البحث والتطوير والابتكار',
  'Supply Chain & Logistics': 'سلاسل الإمداد واللوجستيات',
  'Technical Office': 'المكتب الفني والدراسات',
  'Warehousing': 'المخازن وإدارة المستودعات',

  // Legacy mappings for historical tasks
  'Administration': 'الشؤون الإدارية',
  'Business Development': 'تطوير الأعمال',
  'Engineering Management': 'الإدارة الهندسية والصيانة',
  'Finance Management': 'الإدارة المالية والحسابات',
  'HR Management': 'إدارة الموارد البشرية',
  'IT Management': 'إدارة تكنولوجيا المعلومات',
  'Lab': 'المعامل ومراقبة الجودة',
  'Production Management': 'إدارة الإنتاج والعمليات',
  'Projects': 'إدارة المشروعات',
  'Quality Management': 'إدارة توكيد الجودة',
  'R&D': 'البحث والتطوير',
  'Sales Management': 'إدارة المبيعات والتسويق',
  'Supply Chain Management': 'سلاسل الإمداد واللوجستيات',
  'Top Management': 'الإدارة العليا',
  'Warehouse': 'المخازن والمستودعات',
  'CEO': 'المكتب التنفيذي للرئيس التنفيذي',
  'Operation Management': 'إدارة العمليات',
  'CFO': 'الإدارة المالية التنفيذية'
};

/**
 * Standard Modern Standard Arabic translations for Equipment & Devices
 */
export const ARABIC_DEVICE_TYPES: Record<string, string> = {
  'Desktop PC': 'كمبيوتر مكتبي',
  'Laptop': 'كمبيوتر محمول (لابتوب)',
  'Printer': 'طابعة / ماسح ضوئي',
  'Monitor': 'شاشة عرض',
  'Network / Wi-Fi': 'شبكة داخلية / واي فاي',
  'Network device': 'جهاز شبكة وتوصيل',
  'Software / App': 'برامج وأنظمة تشغيل',
  'Barcode Scanner': 'قارئ باركود',
  'VoIP Desk Phone': 'هاتف شبكي مكتبي VoIP',
  'Email / Outlook': 'البريد الإلكتروني / أوتلوك',
  'Other': 'أجهزة ومعدات أخرى'
};

/**
 * Standard Modern Standard Arabic translations for Priorities
 */
export const ARABIC_PRIORITIES: Record<string, string> = {
  'Urgent': 'عاجل جداً',
  'High': 'أولوية عالية',
  'Normal': 'عادية',
  'Medium': 'عادية',
  'Low': 'عادية'
};

/**
 * Standard Modern Standard Arabic translations for Statuses
 */
export const ARABIC_STATUSES: Record<string, string> = {
  'New': 'جديدة',
  'In Progress': 'قيد المعالجة',
  'On Hold': 'معلقة مؤقتاً',
  'Completed': 'مكتملة'
};
