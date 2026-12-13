/**
 * Department Reporter Bilingual Localization Dictionary
 * High-quality Modern Standard Arabic (الفصحى المهنية) & English
 * Department IT Support Reporter
 */

export type Language = 'en' | 'ar';

export interface Translations {
  [key: string]: {
    en: string;
    ar: string;
  };
}

export const TRANSLATIONS: Translations = {
  // Brand & Headers
  'brand.company': { en: 'Enterprise IT', ar: 'نفرتاري جي إم كيميت' },
  'brand.product': { en: 'IT Help Desk', ar: 'الدعم الفني IT' },
  'header.report_tab': { en: 'Report Problem', ar: 'تسجيل عطل' },
  'header.my_tickets_tab': { en: 'My Tickets & Chat', ar: 'تذاكري والمحادثات' },
  'header.switch_user': { en: 'Switch User', ar: 'مستخدم اخر' },
  'header.logout': { en: 'Sign Out', ar: 'تسجيل الخروج' },
  'header.logged_in_as': { en: 'Logged in as', ar: 'المستخدم الحالي' },
  'header.connected': { en: 'Connected', ar: 'متصل بالشبكة ' },
  'header.disconnected': { en: 'Disconnected', ar: 'غير متصل بالشبكة' },
  'header.language': { en: 'Language / اللغة', ar: 'اللغة / Language' },

  // Login Screen
  'login.title': { en: 'Sign In', ar: 'تسجيل الدخول' },
  'login.subtitle': { en: 'Sign in to report a problem or track your tickets.', ar: 'تسجيل دخول' },
  'login.username': { en: 'Username', ar: 'اسم المستخدم' },
  'login.username_placeholder': { en: 'Enter your username', ar: 'أدخل اسم المستخدم' },
  'login.password': { en: 'Password', ar: 'كلمة المرور' },
  'login.password_placeholder': { en: 'Enter your password', ar: 'أدخل كلمة المرور' },
  'login.remember_me': { en: 'Remember me', ar: 'تذكرني  ' },
  'login.submit': { en: 'Sign In', ar: 'تسجيل الدخول' },
  'login.logging_in': { en: 'Signing in...', ar: 'جاري الدخول...' },
  'login.invalid_credentials': { en: 'Wrong username or password.', ar: 'اسم المستخدم أو كلمة المرور غير صحيحة.' },
  'login.locked_account': { en: 'Too many failed attempts. Please wait 15 minutes.', ar: 'تم قفل الحساب مؤقتاً. يرجى الانتظار 15 دقيقة.' },
  'login.footer': { en: 'Enterprise IT', ar: 'نفرتاري جي إم كيميت' },

  // Report Problem Screen
  'report.title': { en: 'Report a Problem', ar: 'تقرير للمشكلة ' },
  'report.subtitle': { en: 'Your request goes directly to the IT team.', ar: 'سيتم إرسال بلاغك فوراً إلى فريق الدعم الفني.' },
  'report.step1_title': { en: '1. Your Info & Device', ar: '١. بيانات الموظف والجهاز' },
  'report.emp_name': { en: 'Your Name', ar: 'اسم الموظف' },
  'report.department': { en: 'Department', ar: 'القسم أو الإدارة' },
  'report.device_type': { en: 'What device has a problem?', ar: 'ما هو الجهاز الذي به المشكلة؟' },
  'report.device_name': { en: 'Computer Name (Optional)', ar: 'اسم الجهاز (اختياري)' },
  'report.asset_id': { en: 'Asset Tag (Optional)', ar: 'رقم الأصل (اختياري)' },
  'report.auto_detected': { en: 'Auto-detected', ar: 'تم التعرف عليه تلقائياً' },

  'report.step2_title': { en: '2. The Problem', ar: '٢. تفاصيل العطل' },
  'report.quick_select': { en: 'Quick Select', ar: 'اختيار المشكلة سريعاً' },
  'report.problem_title': { en: 'Problem', ar: 'نوع المشكلة' },
  'report.problem_title_placeholder': { en: 'e.g. Printer not printing, Slow PC...', ar: 'مثال: الطابعة لا تطبع، بطء الجهاز...' },
  'report.detailed_desc': { en: 'Details (Optional)', ar: 'تفاصيل إضافية (اختياري)' },
  'report.detailed_desc_placeholder': { en: 'Describe what happened or any error messages...', ar: 'يرجى كتابة أي تفاصيل إضافية  ...' },

  'report.step3_title': { en: '3. Priority & File', ar: '٣. درجة الأولوية والمرفقات' },
  'report.priority': { en: 'How urgent is this?', ar: 'ما مدى تأثير المشكلة على عملك؟' },
  'report.prio_urgent': { en: 'Urgent — Work completely stopped', ar: 'عاجل جداً — العمل متوقف تماماً' },
  'report.prio_high': { en: 'High — Important work is affected', ar: 'عالية — هناك عمل هام متأثر' },
  'report.prio_medium': { en: 'Normal — Can still do some work', ar: 'عادية — يمكن مواصلة بعض العمل' },
  'report.prio_low': { en: 'Low — Minor issue or question', ar: 'منخفضة — استفسار أو مشكلة بسيطة' },

  'report.attachment': { en: 'Attach picture or file (Optional)', ar: 'إرفاق صورة أو ملف (اختياري)' },
  'report.attach_btn': { en: 'Choose File...', ar: 'اختيار ملف...' },
  'report.file_selected': { en: 'Attached file:', ar: 'الملف المرفق:' },
  'report.remove_file': { en: 'Remove', ar: 'إزالة' },
  'report.submit_btn': { en: 'Send to IT team', ar: 'إرسال إلى الدعم الفني' },
  'report.submitting': { en: 'Sending...', ar: 'جاري الإرسال...' },
  'report.error_title': { en: 'Please choose or type a problem.', ar: 'يرجى اختيار أو كتابة المشكلة.' },

  // Success Screen
  'success.title': { en: 'Ticket Sent Successfully!', ar: 'تم إرسال بلاغك بنجاح!' },
  'success.subtitle': { en: 'The IT team has received your ticket and will work on it.', ar: 'تم استلام تذكرتك في لوحة الدعم الفني وجاري متابعتها.' },
  'success.ticket_code': { en: 'Ticket Number', ar: 'رقم التذكرة' },
  'success.keep_ref': { en: 'Use this ticket number if you need to follow up with IT.', ar: 'احتفظ بهذا الرقم المرجعي لمتابعة حالة البلاغ.' },
  'success.view_tickets': { en: 'View My Tickets', ar: 'متابعة تذاكري والمحادثة' },
  'success.report_another': { en: 'Report Another Problem', ar: 'تسجيل بلاغ آخر' },

  // My Tickets & Live Chat
  'tickets.title': { en: 'My Tickets', ar: 'سجل تذاكري' },
  'tickets.filter_all': { en: 'All', ar: 'الكل' },
  'tickets.filter_open': { en: 'Open', ar: 'مفتوحة' },
  'tickets.filter_resolved': { en: 'Resolved', ar: 'تم حلها' },
  'tickets.search_placeholder': { en: 'Search by ticket # or issue...', ar: 'ابحث برقم التذكرة أو المشكلة...' },
  'tickets.no_tickets': { en: 'No tickets found.', ar: 'لا توجد تذاكر.' },
  'tickets.select_to_chat': { en: 'Select a ticket to view details or chat with IT.', ar: 'اختر تذكرة لمتابعة حالتها أو التحدث مع فني الدعم.' },
  'tickets.assigned_specialist': { en: 'Assigned IT Tech', ar: 'فني الدعم المختص' },
  'tickets.unassigned': { en: 'Waiting for IT', ar: 'في انتظار فني الدعم' },
  'tickets.resolution_title': { en: 'How it was fixed', ar: 'تقرير الحل' },
  'tickets.chat_heading': { en: 'Chat with IT', ar: 'المحادثة مع فني الدعم' },
  'tickets.chat_placeholder': { en: 'Type your message to IT support...', ar: 'اكتب رسالتك لفريق الدعم الفني...' },
  'tickets.send': { en: 'Send', ar: 'إرسال' },
  'tickets.delivered': { en: 'Delivered', ar: 'تم التسليم' },
  'tickets.read': { en: 'Read', ar: 'تمت القراءة' },
  'tickets.refresh': { en: 'Refresh', ar: 'تحديث' }
};

/**
 * Standard Modern Standard Arabic translations for Departments
 */
export const ARABIC_DEPARTMENTS: Record<string, string> = {
  'Administration': 'الشؤون الإدارية',
  'Business Development': 'تطوير الأعمال',
  'CEO': 'المدير التنفيذي للشركة',
  'Engineering Management': 'الإدارة الهندسية ',
  'Finance Management': 'الإدارة المالية ',
  'Fleet & Transportation': 'الحركة والنقل والأسطول',
  'Health & Safety': 'السلامة والصحة المهنية',
  'HR Management': 'إدارة الموارد البشرية',
  'Internal Audit': 'المراجعة الداخلية',
  'IT Management': 'إدارة نظم المعلومات',
  'Lab': 'المعامل ومراقبة الجودة',
  'Marketing': 'التسويق وتطوير الهوية',
  'Production Management': 'إدارة الإنتاج ',
  'Projects': 'إدارة المشروعات',
  'Quality Management': 'إدارة الجودة',
  'R&D': 'البحث والتطوير',
  'Sales Management': 'إدارة المبيعات ',
  'Supply Chain Management': 'الإمداد و التموين',
  'Top Management': 'الإدارة العليا',
  'Warehouse': 'المخازن ',
  'Operation Management': 'إدارة العمليات',
  'CFO': 'المدير المالي التنفيذي'
};

/**
 * Standard Modern Standard Arabic translations for Equipment & Devices
 */
export const ARABIC_DEVICE_TYPES: Record<string, string> = {
  'Desktop PC': 'كمبيوتر مكتبي',
  'Laptop': 'لابتوب',
  'Printer': 'طابعة',
  'Monitor': 'شاشة عرض',
  'Network / Wi-Fi': 'شبكة/ واي فاي',
  'Software / App': 'برامج وأنظمة تشغيل',
  'Barcode Scanner': 'قارئ باركود',
  'VoIP Desk Phone': 'هاتف  المكتبي VoIP',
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
  'In Progress': 'قيد العمل',
  'On Hold': 'معلقة مؤقتاً',
  'Completed': 'مكتملة'
};

/**
 * Standard Modern Standard Arabic translations for common office problems per device
 */
export const ARABIC_COMMON_PROBLEMS: Record<string, string> = {
  // Desktop PC
  'Computer will not turn on / No power': 'الجهاز لا يعمل / لا يوجد تيار كهربائي',
  'Computer is frozen / Not responding': 'الجهاز متوقف تماماً / لا يستجيب',
  'Extremely slow performance / High CPU': 'بطء شديد في الأداء / استهلاك المعالج 100%',
  'Blue Screen error (BSOD)': 'ظهور شاشة الخطأ الزرقاء (BSOD)',
  'Computer restarts or shuts down unexpectedly': 'إعادة تشغيل أو إغلاق مفاجئ للجهاز',
  'Cannot log in / Windows password locked': 'تعذر تسجيل الدخول / كلمة مرور ويندوز مقفلة',
  'Mouse or keyboard not working': 'الفأرة أو لوحة المفاتيح لا تعمل',
  'Audio / Headset not working': 'سماعة الرأس أو الصوت لا يعمل',
  'USB port / Flash drive not recognized': 'منفذ USB / الفلاش ميموري لا يقرأ',
  'Other problem (specify below)': 'مشكلة أخرى (يرجى توضيحها بالأسفل)',

  // Laptop
  'Laptop will not turn on / Battery not charging': 'اللابتوب لا يعمل / البطارية لا تشحن',
  'Laptop is frozen / Not responding': 'اللابتوب متوقف تماماً / لا يستجيب',
  'Extremely slow performance / Overheating fan': 'بطء شديد / صوت المروحة مرتفع مع حرارة',
  'Laptop screen is black / Dim display': 'شاشة اللابتوب سوداء / إضاءة خافتة جداً',
  'Trackpad or keyboard not responding': 'لوحة اللمس أو لوحة المفاتيح لا تستجيب',
  'Wi-Fi disconnected or cannot connect': 'شبكة الواي فاي مقطوعة أو لا تتصل',
  'Docking station / External monitor not working': 'قاعدة التوصيل أو الشاشة الإضافية لا تعمل',
  'Audio / Webcam not working in meetings': 'الصوت أو الكاميرا لا تعمل أثناء الاجتماعات',

  // Printer
  'Printer is offline / Not responding': 'الطابعة غير متصلة / لا تستجيب',
  'Paper jam in printer': 'انحشار الورق داخل الطابعة',
  'Printer not printing (jobs stuck in queue)': 'أوامر الطباعة معلقة في قائمة الانتظار',
  'Toner or ink replacement needed': 'بحاجة لتغيير الحبر أو التونر',
  'Printing blank pages or smeared text': 'طباعة صفحات فارغة أو حبر باهت أو ملطخ',
  'Scanner not working / Cannot scan to folder': 'الماسح الضوئي لا يعمل / تعذر المسح للمجلد',
  'Printer making loud grinding noise': 'صوت احتكاك أو ضجيج غير طبيعي من الطابعة',
  'Printer tray broken or paper size error': 'درج الورق مكسور أو خطأ في مقاس الورق',

  // Monitor
  'Monitor is black / No display signal': 'الشاشة سوداء / لا توجد إشارة عرض',
  'Second monitor / Dual screen not detected': 'الشاشة الثانية لا تظهر / غير متصلة',
  'Screen flickering or distorted display': 'رعشة أو وميض أو تشويش في الشاشة',
  'Wrong screen resolution / Blurry display': 'دقة الشاشة غير صحيحة / الصورة غير واضحة',
  'Monitor power cable or HDMI/DP cable loose': 'كابل الشاشة أو كابل HDMI مفكوك',

  // Network
  'No Internet access (browser error)': 'لا يوجد اتصال بالإنترنت (خطأ بالمتصفح)',
  'Wi-Fi keeps dropping / Weak signal': 'الواي فاي يفصل باستمرار / إشارة ضعيفة',
  'Cannot access shared network drive / ERP': 'تعذر الوصول إلى المجلدات المشتركة أو نظام ERP',
  'Ethernet cable / wall port loose': 'كابل الشبكة أو المخرج الجداري مفكوك',
  'Very slow download / file transfer speed': 'بطء شديد في نقل الملفات أو التنزيل',

  // Software
  'Microsoft Excel / Word crashing or freezing': 'برنامج إكسل أو وورد يتعطل أو يغلق فجأة',
  'Outlook not sending/receiving emails': 'أوتلوك لا يرسل أو يستقبل البريد',
  'ERP system error / Cannot open ERP client': 'خطأ في نظام ERP / تعذر فتح البرنامج',
  'Browser error / Website not loading': 'خطأ في المتصفح / الصفحة لا تفتح',
  'Antivirus blocking an application': 'برنامج الحماية يحجب التطبيق',
  'Need software installation / license': 'طلب تثبيت برنامج جديد أو تجديد ترخيص',

  // Barcode Scanner
  'Scanner not reading / No laser or light': 'القارئ لا يمسح / لا يوجد شعاع ليزر',
  'Scanner beeps but does not type barcode': 'القارئ يصدر صوتاً ولكن لا يكتب الباركود',
  'USB connection loose / Disconnected': 'سلك الـ USB مفكوك أو غير متصل',
  'Wrong characters or garbled barcode scan': 'الباركود يُقرأ بحروف أو أرقام خاطئة',

  // VoIP
  'No dial tone on handset': 'لا توجد حرارة في الهاتف المكتبي',
  'Phone screen is off / No power': 'شاشة الهاتف مطفأة / لا توجد طاقة',
  'Cannot hear caller / Caller cannot hear me': 'تعذر سماع المتصل أو الصوت مقطوع',
  'Phone keeps rebooting / Network error': 'الهاتف يعيد التشغيل باستمرار / خطأ شبكة',
  'Extension / Speed dial not working': 'الرقم الداخلي أو الاتصال السريع لا يعمل',

  // Email
  'Outlook password prompt looping': 'مطالبة كلمة مرور أوتلوك تظهر وتتكرر باستمرار',
  'Mailbox storage full / Cannot receive mail': 'صندوق البريد ممتلئ / تعذر استقبال رسائل جديدة',
  'Emails stuck in Outbox': 'الرسائل معلقة في صندوق الصادر Outbox',
  'Cannot open email attachment': 'تعذر فتح أو معاينة المرفق',
  'Spam / Phishing email received': 'استلام رسالة مشبوهة أو تصيد احتيالي',

  // Other
  'General hardware issue': 'عطل عام في الأجهزة والمعدات',
  'General software or configuration issue': 'مشكلة عامة في البرامج أو الإعدادات',
  'Cable, power, or adapter issue': 'مشكلة في التوصيلات أو محول الكهرباء',
  'Other technical issue (specify below)': 'مشكلة تقنية أخرى (يرجى كتابتها بالأسفل)'
};
