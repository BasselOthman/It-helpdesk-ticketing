using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace ITDeskNotificationAgent
{
    /// <summary>
    /// Represents a ticket notification event received via WebSocket or REST catch-up polling.
    /// Maps to backend NotificationEvent model and supports per-workstation persistent acknowledgment.
    /// </summary>
    public class NotificationItem
    {
        public string id { get; set; }
        public string task_id { get; set; }
        public int task_number { get; set; }
        public string ticket_code { get; set; }
        public string asset_id { get; set; }
        public string title { get; set; }
        public string problem_title { get; set; }
        public string description { get; set; }
        public string issue { get; set; }
        public string emp_name { get; set; }
        public string department { get; set; }
        public string device_type { get; set; }
        public string device_name { get; set; }
        public string priority { get; set; }
        public string source { get; set; }
        public string created_at { get; set; }
        public string notification_id { get; set; }
    }

    public class AgentConfig
    {
        public string ServerHost { get; set; }
        public int ServerPort { get; set; }
        public bool SoundEnabled { get; set; }
        public string WorkstationId { get; set; }
        public string TechnicianName { get; set; }
        public string Language { get; set; }

        public AgentConfig()
        {
            ServerHost = "localhost";
            ServerPort = 8000;
            SoundEnabled = true;
            TechnicianName = "IT Staff";
            Language = "en";
        }
    }

    // Windows API for window focus & management
    static class Win32
    {
        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr OpenDesktop(string lpszDesktop, uint dwFlags, bool fInherit, uint dwDesiredAccess);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetThreadDesktop(IntPtr hDesktop);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool MessageBeep(uint uType);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        public static extern int SendMessage(IntPtr hWnd, int Msg, int wParam, int lParam);

        public const int WM_NCLBUTTONDOWN = 0xA1;
        public const int HTCAPTION = 0x2;

        public const int SW_RESTORE = 9;
        public const int SW_SHOW = 5;
        public const uint DESKTOP_ALL = 0x01FF;

        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_SHOWWINDOW = 0x0040;
    }

    /// <summary>
    /// Persistent high-visibility topmost alert window.
    /// Features:
    /// - Non-stealing focus topmost presentation (stays visible until acknowledged)
    /// - Queue management for multiple incoming tickets with prev/next navigation
    /// - Audio alert chime with mute option
    /// - Bilingual Arabic / English RTL support
    /// - One-click deep link to open ticket directly in IT Desk
    /// </summary>
    public class AlertWindow : Form
    {
        private List<NotificationItem> _queue = new List<NotificationItem>();
        private int _currentIndex = 0;
        private AgentConfig _config;
        private Action<string, string> _onAcknowledge;
        private Action<int> _onOpenTicket;
        private string _language = "en";
        private bool _userMoved = false;

        private void DragWindow(MouseEventArgs e)
        {
            if (e.Button == MouseButtons.Left)
            {
                Win32.ReleaseCapture();
                Win32.SendMessage(this.Handle, Win32.WM_NCLBUTTONDOWN, Win32.HTCAPTION, 0);
            }
        }

        protected override void OnMove(EventArgs e)
        {
            base.OnMove(e);
            if (this.Visible) _userMoved = true;
        }

        // UI Controls
        private Label lblHeaderTitle;
        private Label lblTicketNumber;
        private Label lblPriority;
        private Label lblTitle;
        private Label lblReporter;
        private Label lblDepartment;
        private Label lblDevice;
        private Label lblTime;
        private Label lblQueueCounter;
        private Button btnPrev;
        private Button btnNext;
        private Button btnOpenTicket;
        private Button btnAcknowledge;

        public AlertWindow(AgentConfig config, Action<string, string> onAcknowledge, Action<int> onOpenTicket)
        {
            _config = config;
            _onAcknowledge = onAcknowledge;
            _onOpenTicket = onOpenTicket;

            InitializeUI();
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= 0x00000008; // WS_EX_TOPMOST
                return cp;
            }
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        private void InitializeUI()
        {
            this.Text = "High-Priority Alert";
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.MinimizeBox = false;
            this.TopMost = true;
            this.StartPosition = FormStartPosition.Manual;
            this.ClientSize = new Size(520, 380);
            this.BackColor = Color.FromArgb(248, 250, 252); // light slate background
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            this.ShowInTaskbar = true;

            // Header Banner - Click and drag to move notification window
            Panel headerPanel = new Panel();
            headerPanel.Dock = DockStyle.Top;
            headerPanel.Height = 60;
            headerPanel.BackColor = Color.FromArgb(11, 17, 31); // corporate obsidian
            headerPanel.Padding = new Padding(16, 12, 16, 12);
            headerPanel.Cursor = Cursors.SizeAll;
            headerPanel.MouseDown += (s, e) => DragWindow(e);
            this.Controls.Add(headerPanel);

            lblHeaderTitle = new Label();
            lblHeaderTitle.Text = "🚨  IT TICKET ALERT";
            lblHeaderTitle.ForeColor = Color.FromArgb(197, 160, 89); // Egyptian Royal Gold
            lblHeaderTitle.Font = new Font("Segoe UI", 11.5f, FontStyle.Bold);
            lblHeaderTitle.Dock = DockStyle.Left;
            lblHeaderTitle.AutoSize = true;
            lblHeaderTitle.Cursor = Cursors.SizeAll;
            lblHeaderTitle.MouseDown += (s, e) => DragWindow(e);
            headerPanel.Controls.Add(lblHeaderTitle);

            Button btnHeaderClose = new Button();
            btnHeaderClose.Text = "✕";
            btnHeaderClose.ForeColor = Color.White;
            btnHeaderClose.BackColor = Color.FromArgb(51, 65, 85);
            btnHeaderClose.FlatStyle = FlatStyle.Flat;
            btnHeaderClose.FlatAppearance.BorderSize = 0;
            btnHeaderClose.Font = new Font("Segoe UI", 10.0f, FontStyle.Bold);
            btnHeaderClose.Size = new Size(32, 32);
            btnHeaderClose.Dock = DockStyle.Right;
            btnHeaderClose.Cursor = Cursors.Hand;
            btnHeaderClose.Click += (s, e) => {
                if (_queue.Count > 0)
                {
                    NotificationItem item = _queue[_currentIndex];
                    string notifId = item.id;
                    if (_onAcknowledge != null) _onAcknowledge(notifId, _config.TechnicianName);
                    RemoveItem(notifId);
                }
                else
                {
                    this.Hide();
                }
            };
            headerPanel.Controls.Add(btnHeaderClose);

            lblQueueCounter = new Label();
            lblQueueCounter.ForeColor = Color.FromArgb(148, 163, 184);
            lblQueueCounter.Font = new Font("Segoe UI", 9.0f, FontStyle.Bold);
            lblQueueCounter.Dock = DockStyle.Right;
            lblQueueCounter.TextAlign = ContentAlignment.MiddleRight;
            lblQueueCounter.AutoSize = true;
            headerPanel.Controls.Add(lblQueueCounter);

            // Main Card Panel
            Panel cardPanel = new Panel();
            cardPanel.Location = new Point(16, 74);
            cardPanel.Size = new Size(488, 230);
            cardPanel.BackColor = Color.White;
            cardPanel.BorderStyle = BorderStyle.FixedSingle;
            cardPanel.Cursor = Cursors.Hand;
            cardPanel.Click += BtnOpenTicket_Click;
            this.Controls.Add(cardPanel);

            // Ticket Number & Priority Badge row
            lblTicketNumber = new Label();
            lblTicketNumber.Location = new Point(16, 14);
            lblTicketNumber.AutoSize = true;
            lblTicketNumber.Font = new Font("Segoe UI", 15.0f, FontStyle.Bold);
            lblTicketNumber.ForeColor = Color.FromArgb(37, 99, 235); // soft blue
            lblTicketNumber.Text = "Ticket #----";
            lblTicketNumber.Cursor = Cursors.Hand;
            lblTicketNumber.Click += BtnOpenTicket_Click;
            cardPanel.Controls.Add(lblTicketNumber);

            lblPriority = new Label();
            lblPriority.Location = new Point(360, 14);
            lblPriority.Size = new Size(110, 26);
            lblPriority.TextAlign = ContentAlignment.MiddleCenter;
            lblPriority.Font = new Font("Segoe UI", 9.0f, FontStyle.Bold);
            lblPriority.BackColor = Color.FromArgb(254, 226, 226);
            lblPriority.ForeColor = Color.FromArgb(185, 28, 28);
            lblPriority.Text = "HIGH";
            cardPanel.Controls.Add(lblPriority);

            // Problem Title
            lblTitle = new Label();
            lblTitle.Location = new Point(16, 52);
            lblTitle.Size = new Size(454, 46);
            lblTitle.Font = new Font("Segoe UI", 11.0f, FontStyle.Bold);
            lblTitle.ForeColor = Color.FromArgb(15, 23, 42);
            lblTitle.Text = "Problem summary title";
            lblTitle.Cursor = Cursors.Hand;
            lblTitle.Click += BtnOpenTicket_Click;
            cardPanel.Controls.Add(lblTitle);

            // Separator line
            Panel sep = new Panel();
            sep.Location = new Point(16, 106);
            sep.Size = new Size(454, 1);
            sep.BackColor = Color.FromArgb(226, 232, 240);
            cardPanel.Controls.Add(sep);

            // Reporter & Department
            lblReporter = new Label();
            lblReporter.Location = new Point(16, 118);
            lblReporter.Size = new Size(220, 22);
            lblReporter.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            lblReporter.ForeColor = Color.FromArgb(51, 65, 85);
            cardPanel.Controls.Add(lblReporter);

            lblDepartment = new Label();
            lblDepartment.Location = new Point(244, 118);
            lblDepartment.Size = new Size(226, 22);
            lblDepartment.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            lblDepartment.ForeColor = Color.FromArgb(51, 65, 85);
            cardPanel.Controls.Add(lblDepartment);

            // Device & Time
            lblDevice = new Label();
            lblDevice.Location = new Point(16, 146);
            lblDevice.Size = new Size(220, 22);
            lblDevice.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            lblDevice.ForeColor = Color.FromArgb(51, 65, 85);
            cardPanel.Controls.Add(lblDevice);

            lblTime = new Label();
            lblTime.Location = new Point(244, 146);
            lblTime.Size = new Size(226, 22);
            lblTime.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            lblTime.ForeColor = Color.FromArgb(100, 116, 139);
            cardPanel.Controls.Add(lblTime);

            // Queue navigation buttons inside card
            btnPrev = new Button();
            btnPrev.Text = "◀ Previous";
            btnPrev.Location = new Point(16, 185);
            btnPrev.Size = new Size(95, 30);
            btnPrev.FlatStyle = FlatStyle.Flat;
            btnPrev.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            btnPrev.Font = new Font("Segoe UI", 8.5f, FontStyle.Bold);
            btnPrev.ForeColor = Color.FromArgb(71, 85, 105);
            btnPrev.Cursor = Cursors.Hand;
            btnPrev.Click += (s, e) => NavigateQueue(-1);
            cardPanel.Controls.Add(btnPrev);

            btnNext = new Button();
            btnNext.Text = "Next ▶";
            btnNext.Location = new Point(118, 185);
            btnNext.Size = new Size(85, 30);
            btnNext.FlatStyle = FlatStyle.Flat;
            btnNext.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            btnNext.Font = new Font("Segoe UI", 8.5f, FontStyle.Bold);
            btnNext.ForeColor = Color.FromArgb(71, 85, 105);
            btnNext.Cursor = Cursors.Hand;
            btnNext.Click += (s, e) => NavigateQueue(1);
            cardPanel.Controls.Add(btnNext);

            // Action Buttons Panel (Bottom)
            btnOpenTicket = new Button();
            btnOpenTicket.Text = "🚀  OPEN IN IT DESK";
            btnOpenTicket.Location = new Point(16, 318);
            btnOpenTicket.Size = new Size(270, 46);
            btnOpenTicket.BackColor = Color.FromArgb(197, 160, 89); // Egyptian Royal Gold
            btnOpenTicket.ForeColor = Color.FromArgb(11, 17, 31); // Corporate Obsidian
            btnOpenTicket.FlatStyle = FlatStyle.Flat;
            btnOpenTicket.FlatAppearance.BorderSize = 0;
            btnOpenTicket.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
            btnOpenTicket.Cursor = Cursors.Hand;
            btnOpenTicket.Click += BtnOpenTicket_Click;
            this.Controls.Add(btnOpenTicket);

            btnAcknowledge = new Button();
            btnAcknowledge.Text = "✓  ACKNOWLEDGE";
            btnAcknowledge.Location = new Point(296, 318);
            btnAcknowledge.Size = new Size(208, 46);
            btnAcknowledge.BackColor = Color.White;
            btnAcknowledge.ForeColor = Color.FromArgb(30, 41, 59);
            btnAcknowledge.FlatStyle = FlatStyle.Flat;
            btnAcknowledge.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            btnAcknowledge.Font = new Font("Segoe UI", 10.0f, FontStyle.Bold);
            btnAcknowledge.Cursor = Cursors.Hand;
            btnAcknowledge.Click += BtnAcknowledge_Click;
            this.Controls.Add(btnAcknowledge);

            // Position at bottom-right of primary screen
            Rectangle workingArea = Screen.PrimaryScreen.WorkingArea;
            this.Location = new Point(workingArea.Right - this.Width - 24, workingArea.Bottom - this.Height - 24);

            // Eagerly force the creation of the Win32 window handle so BeginInvoke/Invoke is always valid
            var forceHandle = this.Handle;
        }

        public void SetLanguage(string lang)
        {
            _language = string.IsNullOrEmpty(lang) ? "en" : lang;
            bool isAr = (_language == "ar");
            this.Text = isAr ? "نيفيرتاري جي إم كيميت — تنبيه عاجل" : "High-Priority Alert";
            if (lblHeaderTitle != null)
                lblHeaderTitle.Text = isAr ? "🚨  نيفيرتاري جي إم كيميت — تنبيه بلاغ فني جديد" : "🚨  IT TICKET ALERT";
            if (btnOpenTicket != null)
                btnOpenTicket.Text = isAr ? "🚀  فتح التذكرة في النظام" : "🚀  OPEN IN IT DESK";
            if (btnAcknowledge != null)
                btnAcknowledge.Text = isAr ? "✓  تأكيد الاستلام" : "✓  ACKNOWLEDGE";
            if (btnPrev != null)
                btnPrev.Text = isAr ? "السابق ◀" : "◀ Previous";
            if (btnNext != null)
                btnNext.Text = isAr ? "التالي ▶" : "Next ▶";

            if (lblTitle != null)
                lblTitle.TextAlign = isAr ? ContentAlignment.TopRight : ContentAlignment.TopLeft;
            if (lblReporter != null)
                lblReporter.TextAlign = isAr ? ContentAlignment.MiddleRight : ContentAlignment.MiddleLeft;
            if (lblDepartment != null)
                lblDepartment.TextAlign = isAr ? ContentAlignment.MiddleRight : ContentAlignment.MiddleLeft;
            if (lblDevice != null)
                lblDevice.TextAlign = isAr ? ContentAlignment.MiddleRight : ContentAlignment.MiddleLeft;
            if (lblTime != null)
                lblTime.TextAlign = isAr ? ContentAlignment.MiddleRight : ContentAlignment.MiddleLeft;

            RefreshCurrentItem();
        }

        public void SetQueue(List<NotificationItem> items)
        {
            _queue = new List<NotificationItem>(items);
            if (_currentIndex >= _queue.Count) _currentIndex = Math.Max(0, _queue.Count - 1);
            RefreshCurrentItem();
        }

        public void AddOrUpdateItem(NotificationItem item)
        {
            int existingIndex = _queue.FindIndex(q => q.id == item.id || q.task_number == item.task_number);
            if (existingIndex >= 0)
            {
                _queue[existingIndex] = item;
            }
            else
            {
                _queue.Insert(0, item);
                _currentIndex = 0;
            }
            RefreshCurrentItem();
        }

        public void EnsureVisibleAndTopMost()
        {
            try
            {
                Rectangle workingArea = Screen.PrimaryScreen.WorkingArea;
                if (!_userMoved)
                {
                    this.Location = new Point(workingArea.Right - this.Width - 24, workingArea.Bottom - this.Height - 24);
                }
                if (!this.Visible)
                {
                    this.Show();
                }
                this.WindowState = FormWindowState.Normal;
                this.BringToFront();
                this.TopMost = true;
                Win32.ShowWindow(this.Handle, Win32.SW_SHOW);
                Win32.SetWindowPos(this.Handle, Win32.HWND_TOPMOST, this.Location.X, this.Location.Y, this.Width, this.Height, Win32.SWP_SHOWWINDOW);
                Win32.SetForegroundWindow(this.Handle);
            }
            catch { }
        }

        public void RemoveItem(string notifId)
        {
            if (string.IsNullOrEmpty(notifId)) return;
            _queue.RemoveAll(q => q.id == notifId || q.task_id == notifId || q.notification_id == notifId);
            if (_queue.Count == 0)
            {
                this.Hide();
            }
            else
            {
                if (_currentIndex >= _queue.Count) _currentIndex = _queue.Count - 1;
                RefreshCurrentItem();
            }
        }

        public void RemoveTask(string taskId, int taskNumber)
        {
            _queue.RemoveAll(q =>
                (!string.IsNullOrEmpty(taskId) && (q.id == taskId || q.task_id == taskId)) ||
                (taskNumber > 0 && q.task_number == taskNumber)
            );
            if (_queue.Count == 0)
            {
                this.Hide();
            }
            else
            {
                if (_currentIndex >= _queue.Count) _currentIndex = _queue.Count - 1;
                RefreshCurrentItem();
            }
        }

        private void NavigateQueue(int delta)
        {
            if (_queue.Count == 0) return;
            _currentIndex = (_currentIndex + delta + _queue.Count) % _queue.Count;
            RefreshCurrentItem();
        }

        private void RefreshCurrentItem()
        {
            if (_queue.Count == 0)
            {
                this.Hide();
                return;
            }

            bool isAr = (_language == "ar");
            NotificationItem item = _queue[_currentIndex];
            lblTicketNumber.Text = string.IsNullOrEmpty(item.ticket_code) ? 
                (isAr ? string.Format("تذكرة #{0}", item.task_number) : string.Format("Ticket #{0}", item.task_number)) : 
                item.ticket_code;
            lblTitle.Text = string.IsNullOrEmpty(item.title) ? item.description : item.title;
            lblReporter.Text = (isAr ? "المُبلّغ: " : "Reporter: ") + (item.emp_name ?? (isAr ? "غير محدد" : "Unknown"));
            lblDepartment.Text = (isAr ? "القسم: " : "Dept: ") + (item.department ?? (isAr ? "عام" : "General"));
            string assetTag = string.IsNullOrEmpty(item.asset_id) ? "" : (isAr ? " [أصل: " + item.asset_id + "]" : " [Asset: " + item.asset_id + "]");
            lblDevice.Text = (isAr ? "الجهاز: " : "Device: ") + (item.device_type ?? (isAr ? "معدة" : "Equipment")) + assetTag + (string.IsNullOrEmpty(item.device_name) ? "" : " (" + item.device_name + ")");
            lblTime.Text = (isAr ? "الوقت: " : "Time: ") + (item.created_at ?? DateTime.Now.ToString("HH:mm"));

            // Priority badge styling
            string p = (item.priority ?? "Medium").ToUpper();
            if (isAr)
            {
                if (p == "URGENT") lblPriority.Text = "عاجل جداً";
                else if (p == "HIGH") lblPriority.Text = "عاجل";
                else if (p == "LOW") lblPriority.Text = "منخفض";
                else lblPriority.Text = "متوسط";
            }
            else
            {
                lblPriority.Text = p;
            }

            if (p == "URGENT")
            {
                lblPriority.BackColor = Color.FromArgb(254, 226, 226);
                lblPriority.ForeColor = Color.FromArgb(185, 28, 28);
            }
            else if (p == "HIGH")
            {
                lblPriority.BackColor = Color.FromArgb(254, 243, 199);
                lblPriority.ForeColor = Color.FromArgb(180, 83, 9);
            }
            else
            {
                lblPriority.BackColor = Color.FromArgb(239, 246, 255);
                lblPriority.ForeColor = Color.FromArgb(29, 78, 216);
            }

            lblQueueCounter.Text = isAr ? 
                string.Format("تنبيه {0} من {1}", _currentIndex + 1, _queue.Count) : 
                string.Format("Alert {0} of {1}", _currentIndex + 1, _queue.Count);
            btnPrev.Visible = _queue.Count > 1;
            btnNext.Visible = _queue.Count > 1;

            EnsureVisibleAndTopMost();
        }

        private void BtnOpenTicket_Click(object sender, EventArgs e)
        {
            if (_queue.Count == 0) return;
            NotificationItem item = _queue[_currentIndex];
            string notifId = item.id;
            int taskNum = item.task_number;
            if (_onOpenTicket != null) _onOpenTicket(taskNum);
            if (_onAcknowledge != null) _onAcknowledge(notifId, _config.TechnicianName);
            RemoveItem(notifId);
        }

        private void BtnAcknowledge_Click(object sender, EventArgs e)
        {
            if (_queue.Count == 0) return;
            NotificationItem item = _queue[_currentIndex];
            string notifId = item.id;
            if (_onAcknowledge != null) _onAcknowledge(notifId, _config.TechnicianName);
            RemoveItem(notifId);
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // When user clicks 'X', acknowledge current item and dismiss
            if (e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                if (_queue.Count > 0)
                {
                    NotificationItem item = _queue[_currentIndex];
                    string notifId = item.id;
                    if (_onAcknowledge != null) _onAcknowledge(notifId, _config.TechnicianName);
                    RemoveItem(notifId);
                }
                else
                {
                    this.Hide();
                }
            }
            base.OnFormClosing(e);
        }
    }

    /// <summary>
    /// System tray application context for the independent notification agent.
    /// Operates continuously in the background, surviving application restarts.
    /// Manages:
    /// 1. System notification tray icon and context menu
    /// 2. Persistent WebSocket connection to backend /ws with automatic reconnection
    /// 3. Offline catch-up via REST API (/api/notifications/pending)
    /// 4. Per-workstation acknowledgment (/api/notifications/{id}/acknowledge)
    /// 5. Visual alert window orchestration and sound chimes
    /// </summary>
    public class NotificationAgentContext : ApplicationContext
    {
        private NotifyIcon _notifyIcon;
        private ContextMenu _contextMenu;
        private MenuItem _statusMenuItem;
        private MenuItem _pendingMenuItem;
        private MenuItem _soundMenuItem;
        private MenuItem _startupMenuItem;
        private MenuItem _openAppItem;
        private MenuItem _langMenu;
        private MenuItem _langEnItem;
        private MenuItem _langArItem;

        private AgentConfig _config;
        private AlertWindow _alertWindow;
        private List<NotificationItem> _pendingQueue = new List<NotificationItem>();
        private ClientWebSocket _wsClient;
        private CancellationTokenSource _cts = new CancellationTokenSource();
        private bool _isConnected = false;
        private JavaScriptSerializer _serializer = new JavaScriptSerializer();
        private SynchronizationContext _syncContext;
        private Icon _connectedIcon;
        private Icon _disconnectedIcon;

        public NotificationAgentContext()
        {
            try
            {
                _syncContext = WindowsFormsSynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
                WindowsFormsSynchronizationContext.SetSynchronizationContext(_syncContext);

                LoadConfiguration();
                InitializeTray();

                _alertWindow = new AlertWindow(_config, AcknowledgeNotification, OpenTicketInITDesk);
                _alertWindow.SetLanguage(_config.Language);
                var forceHandle = _alertWindow.Handle;
                UpdateLanguageUI();

                EnsureStartupRegistration();
                RegisterWorkstationWithBackend();
                Task.Run(() => ConnectAndListenLoop());
                Task.Run(() => SupervisorAndPollingLoop());

                Log("IT Desk Notification Agent started successfully for workstation: " + _config.WorkstationId);
            }
            catch (Exception ex)
            {
                Log("CRASH in NotificationAgentContext constructor: " + ex.ToString());
            }
        }

        private void LoadConfiguration()
        {
            _config = new AgentConfig();
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string itDeskDir = Path.Combine(appData, "IT_Desk");
            Directory.CreateDirectory(itDeskDir);

            // 1. Workstation ID
            string wsFile = Path.Combine(itDeskDir, "workstation_id.txt");
            if (File.Exists(wsFile))
            {
                _config.WorkstationId = File.ReadAllText(wsFile).Trim();
            }
            if (string.IsNullOrEmpty(_config.WorkstationId))
            {
                string host = Environment.MachineName.ToUpper();
                _config.WorkstationId = string.Format("IT-{0}-{1}", host, Guid.NewGuid().ToString().Substring(0, 8).ToUpper());
                try { File.WriteAllText(wsFile, _config.WorkstationId); } catch { }
            }

            // 2. Settings
            string configFile = Path.Combine(itDeskDir, "agent_config.json");
            if (File.Exists(configFile))
            {
                try
                {
                    string json = File.ReadAllText(configFile);
                    var loaded = _serializer.Deserialize<AgentConfig>(json);
                    if (loaded != null)
                    {
                        if (!string.IsNullOrEmpty(loaded.ServerHost)) _config.ServerHost = loaded.ServerHost;
                        if (loaded.ServerPort > 0) _config.ServerPort = loaded.ServerPort;
                        _config.SoundEnabled = loaded.SoundEnabled;
                        if (!string.IsNullOrEmpty(loaded.TechnicianName)) _config.TechnicianName = loaded.TechnicianName;
                        if (!string.IsNullOrEmpty(loaded.Language)) _config.Language = loaded.Language;
                    }
                }
                catch { }
            }

            // Check if server_config.json exists next to agent or in base directory
            try
            {
                string jsonConfig = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "server_config.json");
                if (File.Exists(jsonConfig))
                {
                    string txt = File.ReadAllText(jsonConfig);
                    int idx = txt.IndexOf("\"server_host\"", StringComparison.OrdinalIgnoreCase);
                    if (idx >= 0)
                    {
                        int colon = txt.IndexOf(':', idx);
                        if (colon >= 0)
                        {
                            int q1 = txt.IndexOf('"', colon);
                            if (q1 >= 0)
                            {
                                int q2 = txt.IndexOf('"', q1 + 1);
                                if (q2 > q1)
                                {
                                    string host = txt.Substring(q1 + 1, q2 - q1 - 1).Trim();
                                    if (!string.IsNullOrEmpty(host)) _config.ServerHost = host;
                                }
                            }
                        }
                    }
                }
            }
            catch { }

            // Check if server host was saved in desktop localStorage or env
            string savedHost = Environment.GetEnvironmentVariable("IT_DESK_SERVER_HOST");
            if (!string.IsNullOrEmpty(savedHost)) _config.ServerHost = savedHost;
        }

        private void SaveConfiguration()
        {
            try
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string itDeskDir = Path.Combine(appData, "IT_Desk");
                Directory.CreateDirectory(itDeskDir);
                string configFile = Path.Combine(itDeskDir, "agent_config.json");
                string json = _serializer.Serialize(_config);
                File.WriteAllText(configFile, json);
            }
            catch { }
        }

        private void InitializeTray()
        {
            _contextMenu = new ContextMenu();

            MenuItem titleItem = new MenuItem("IT Desk Notification Agent");
            titleItem.Enabled = false;
            _contextMenu.MenuItems.Add(titleItem);

            _statusMenuItem = new MenuItem("Status: Connecting to LAN Server...");
            _statusMenuItem.Enabled = false;
            _contextMenu.MenuItems.Add(_statusMenuItem);

            MenuItem wsItem = new MenuItem(string.Format("Workstation: {0}", _config.WorkstationId));
            wsItem.Enabled = false;
            _contextMenu.MenuItems.Add(wsItem);

            _contextMenu.MenuItems.Add("-");

            _openAppItem = new MenuItem("Open Enterprise IT IT Desk", (s, e) => OpenTicketInITDesk(-1));
            _openAppItem.DefaultItem = true;
            _contextMenu.MenuItems.Add(_openAppItem);

            _pendingMenuItem = new MenuItem("View Pending Alerts (0)", (s, e) => ShowPendingAlerts());
            _contextMenu.MenuItems.Add(_pendingMenuItem);

            _langMenu = new MenuItem("Language / اللغة");
            _langEnItem = new MenuItem("English", (s, e) => SwitchLanguage("en"));
            _langArItem = new MenuItem("العربية (الفصحى المهنية)", (s, e) => SwitchLanguage("ar"));
            _langMenu.MenuItems.Add(_langEnItem);
            _langMenu.MenuItems.Add(_langArItem);
            _contextMenu.MenuItems.Add(_langMenu);

            _soundMenuItem = new MenuItem("Sound Alerts", (s, e) => ToggleSound());
            _soundMenuItem.Checked = _config.SoundEnabled;
            _contextMenu.MenuItems.Add(_soundMenuItem);

            _startupMenuItem = new MenuItem("Start Automatically with Windows", (s, e) => ToggleStartup());
            _startupMenuItem.Checked = IsStartupEnabled();
            _contextMenu.MenuItems.Add(_startupMenuItem);

            _contextMenu.MenuItems.Add("-");

            MenuItem exitItem = new MenuItem("Exit Notification Agent", (s, e) => ExitAgent());
            _contextMenu.MenuItems.Add(exitItem);

            _connectedIcon = CreateAgentIcon(Color.FromArgb(16, 185, 129));
            _disconnectedIcon = CreateAgentIcon(Color.FromArgb(245, 158, 11));

            _notifyIcon = new NotifyIcon();
            _notifyIcon.Text = "IT Desk Agent — Initializing...";
            _notifyIcon.Icon = _disconnectedIcon;
            _notifyIcon.ContextMenu = _contextMenu;
            _notifyIcon.Visible = true;

            _notifyIcon.DoubleClick += (s, e) => ShowPendingAlerts();
            _notifyIcon.BalloonTipClicked += (s, e) => ShowPendingAlerts();
        }

        private Icon CreateAgentIcon(Color accentColor)
        {
            using (Bitmap bmp = new Bitmap(16, 16))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.Clear(Color.Transparent);

                    // Shield / Monitor body
                    using (SolidBrush brush = new SolidBrush(Color.FromArgb(15, 23, 42)))
                    {
                        g.FillRectangle(brush, 1, 1, 14, 10);
                    }
                    using (Pen pen = new Pen(accentColor, 1.5f))
                    {
                        g.DrawRectangle(pen, 1, 1, 14, 10);
                        // Stand
                        g.DrawLine(pen, 8, 11, 8, 14);
                        g.DrawLine(pen, 4, 14, 12, 14);
                    }
                    // Status dot
                    using (SolidBrush dotBrush = new SolidBrush(accentColor))
                    {
                        g.FillEllipse(dotBrush, 10, 2, 4, 4);
                    }
                }
                return Icon.FromHandle(bmp.GetHicon());
            }
        }

        private bool IsStartupEnabled()
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", false))
                {
                    return rk != null && rk.GetValue("ITDeskNotificationAgent") != null;
                }
            }
            catch { return false; }
        }

        private void EnsureStartupRegistration()
        {
            try
            {
                string exePath = Application.ExecutablePath;

                // 1. Windows Startup Registry (HKCU\Run)
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (rk != null)
                    {
                        rk.SetValue("ITDeskNotificationAgent", string.Format("\"{0}\"", exePath));
                    }
                }

                // 2. Windows Task Scheduler (Guarantees auto-start on logon across restarts without Session 0 limits)
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo("schtasks.exe");
                    psi.Arguments = string.Format("/create /tn \"ITDeskNotificationAgent\" /tr \"\\\"{0}\\\"\" /sc onlogon /rl limited /f", exePath);
                    psi.CreateNoWindow = true;
                    psi.UseShellExecute = false;
                    using (var p = Process.Start(psi))
                    {
                        p.WaitForExit(3000);
                    }
                }
                catch { }

                // 3. Windows User Startup Folder (Guarantees logon auto-start without administrative elevation)
                try
                {
                    string startupFolder = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                    string shortcutPath = Path.Combine(startupFolder, "ITDeskNotificationAgent.lnk");
                    if (!File.Exists(shortcutPath))
                    {
                        Type t = Type.GetTypeFromProgID("WScript.Shell");
                        if (t != null)
                        {
                            dynamic shell = Activator.CreateInstance(t);
                            dynamic shortcut = shell.CreateShortcut(shortcutPath);
                            shortcut.TargetPath = exePath;
                            shortcut.WorkingDirectory = Path.GetDirectoryName(exePath);
                            shortcut.Save();
                        }
                    }
                }
                catch { }
            }
            catch (Exception ex)
            {
                Log("EnsureStartupRegistration note: " + ex.Message);
            }
        }

        private void ToggleStartup()
        {
            try
            {
                using (RegistryKey rk = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (rk != null)
                    {
                        if (IsStartupEnabled())
                        {
                            rk.DeleteValue("ITDeskNotificationAgent", false);
                            _startupMenuItem.Checked = false;
                        }
                        else
                        {
                            rk.SetValue("ITDeskNotificationAgent", string.Format("\"{0}\"", Application.ExecutablePath));
                            _startupMenuItem.Checked = true;
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not update Windows startup setting:\n" + ex.Message, "IT Desk Notification Agent", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void ToggleSound()
        {
            _config.SoundEnabled = !_config.SoundEnabled;
            _soundMenuItem.Checked = _config.SoundEnabled;
            SaveConfiguration();
        }

        private void ShowPendingAlerts()
        {
            if (_pendingQueue.Count > 0)
            {
                _alertWindow.SetQueue(_pendingQueue);
                _alertWindow.Show();
                _alertWindow.BringToFront();
            }
            else
            {
                OpenTicketInITDesk(-1);
            }
        }

        private void RegisterWorkstationWithBackend()
        {
            try
            {
                string url = string.Format("http://{0}:{1}/api/workstation/register", _config.ServerHost, _config.ServerPort);
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "POST";
                req.ContentType = "application/json";
                req.Timeout = 3000;

                var body = new
                {
                    workstation_id = _config.WorkstationId,
                    hostname = Environment.MachineName,
                    assigned_tech = _config.TechnicianName
                };
                string json = _serializer.Serialize(body);
                byte[] bytes = Encoding.UTF8.GetBytes(json);
                req.ContentLength = bytes.Length;
                using (var stream = req.GetRequestStream())
                {
                    stream.Write(bytes, 0, bytes.Length);
                }
                using (var res = (HttpWebResponse)req.GetResponse()) { }
            }
            catch { }
        }

        // Persistent WebSocket Connection & Catch-Up Loop
        private async Task ConnectAndListenLoop()
        {
            int backoffSeconds = 2;

            while (!_cts.IsCancellationRequested)
            {
                try
                {
                    string wsUrl = string.Format("ws://{0}:{1}/ws", _config.ServerHost, _config.ServerPort);
                    _wsClient = new ClientWebSocket();
                    _wsClient.Options.KeepAliveInterval = TimeSpan.FromSeconds(15);

                    UpdateStatus(false, "Connecting to " + wsUrl);

                    using (var connectCts = new CancellationTokenSource(TimeSpan.FromSeconds(5)))
                    {
                        await _wsClient.ConnectAsync(new Uri(wsUrl), connectCts.Token);
                    }

                    if (_wsClient.State == WebSocketState.Open)
                    {
                        _isConnected = true;
                        backoffSeconds = 2; // Reset backoff on successful connect
                        UpdateStatus(true, "Connected to LAN Server");

                        // CATCH-UP: Retrieve any notifications that were missed while offline/closed!
                        CatchUpMissedNotifications();

                        // Receive loop
                        byte[] buffer = new byte[16384];
                        while (_wsClient.State == WebSocketState.Open && !_cts.IsCancellationRequested)
                        {
                            var result = await _wsClient.ReceiveAsync(new ArraySegment<byte>(buffer), _cts.Token);
                            if (result.MessageType == WebSocketMessageType.Close)
                            {
                                await _wsClient.CloseAsync(WebSocketCloseStatus.NormalClosure, "Closing", CancellationToken.None);
                                break;
                            }
                            else if (result.MessageType == WebSocketMessageType.Text)
                            {
                                string msg = Encoding.UTF8.GetString(buffer, 0, result.Count);
                                ProcessIncomingMessage(msg);
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    Log("Connection error: " + ex.Message);
                }

                _isConnected = false;
                UpdateStatus(false, string.Format("Offline. Retrying in {0}s...", backoffSeconds));

                try
                {
                    await Task.Delay(backoffSeconds * 1000, _cts.Token);
                }
                catch { }

                // Exponential backoff up to 15s
                backoffSeconds = Math.Min(15, backoffSeconds * 2);
            }
        }

        private void SafeShowAlertWindow(Action action)
        {
            try
            {
                if (_alertWindow == null || _alertWindow.IsDisposed)
                {
                    _alertWindow = new AlertWindow(_config, AcknowledgeNotification, OpenTicketInITDesk);
                    var h = _alertWindow.Handle;
                }

                if (_alertWindow.InvokeRequired)
                {
                    _alertWindow.BeginInvoke(action);
                }
                else
                {
                    action();
                }
            }
            catch (Exception ex)
            {
                Log("SafeShowAlertWindow invoke error: " + ex.Message);
                if (_syncContext != null)
                {
                    _syncContext.Post(_ => {
                        try { action(); } catch (Exception innerEx) { Log("SyncContext fallback error: " + innerEx.Message); }
                    }, null);
                }
            }
        }

        private void CatchUpMissedNotifications()
        {
            try
            {
                string url = string.Format("http://{0}:{1}/api/notifications/pending?workstation_id={2}",
                    _config.ServerHost, _config.ServerPort, Uri.EscapeDataString(_config.WorkstationId));

                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 4000;

                using (var res = (HttpWebResponse)req.GetResponse())
                using (var stream = res.GetResponseStream())
                using (var reader = new StreamReader(stream))
                {
                    string json = reader.ReadToEnd();
                    var items = _serializer.Deserialize<List<NotificationItem>>(json);
                    if (items != null && items.Count > 0)
                    {
                        Log(string.Format("Retrieved {0} missed/pending notifications on catch-up", items.Count));
                        foreach (var it in items)
                        {
                            if (string.IsNullOrEmpty(it.id))
                            {
                                it.id = !string.IsNullOrEmpty(it.notification_id) ? it.notification_id : (it.task_id ?? Guid.NewGuid().ToString());
                            }
                            if (string.IsNullOrEmpty(it.title))
                            {
                                it.title = !string.IsNullOrEmpty(it.problem_title) ? it.problem_title : (!string.IsNullOrEmpty(it.issue) ? it.issue : "IT Support Incident");
                            }
                            if (string.IsNullOrEmpty(it.description))
                            {
                                it.description = !string.IsNullOrEmpty(it.issue) ? it.issue : it.title;
                            }

                            if (!_pendingQueue.Exists(q => q.id == it.id || q.task_number == it.task_number))
                            {
                                _pendingQueue.Add(it);
                            }
                        }
                        UpdatePendingCountUI();

                        // Present alert window on UI thread safely
                        SafeShowAlertWindow(() =>
                        {
                            Log(string.Format("Displaying caught-up alerts ({0} in queue)...", _pendingQueue.Count));
                            _alertWindow.SetQueue(_pendingQueue);
                            _alertWindow.EnsureVisibleAndTopMost();
                            string catchUpPrio = _pendingQueue.Count > 0 ? _pendingQueue[0].priority : "Medium";
                            PlayAlertSound(catchUpPrio);
                            Log("Caught-up alerts presented successfully on screen.");
                        });
                    }
                }
            }
            catch (Exception ex)
            {
                Log("CatchUpMissedNotifications failed: " + ex.Message);
            }
        }

        private void DismissNotification(string notifId, string taskId, int taskNumber)
        {
            try
            {
                int removed = _pendingQueue.RemoveAll(q =>
                    (!string.IsNullOrEmpty(notifId) && (q.id == notifId || q.notification_id == notifId)) ||
                    (!string.IsNullOrEmpty(taskId) && (q.id == taskId || q.task_id == taskId)) ||
                    (taskNumber > 0 && q.task_number == taskNumber)
                );

                if (removed > 0)
                {
                    Log(string.Format("Auto-dismissed {0} alert(s) locally. Remaining in queue: {1}", removed, _pendingQueue.Count));
                    UpdatePendingCountUI();
                    SafeShowAlertWindow(() =>
                    {
                        if (!string.IsNullOrEmpty(taskId) || taskNumber > 0)
                        {
                            _alertWindow.RemoveTask(taskId, taskNumber);
                        }
                        if (!string.IsNullOrEmpty(notifId))
                        {
                            _alertWindow.RemoveItem(notifId);
                        }
                    });
                }
            }
            catch (Exception ex)
            {
                Log("DismissNotification error: " + ex.Message);
            }
        }

        private async Task SupervisorAndPollingLoop()
        {
            int healthCounter = 0;
            while (!_cts.IsCancellationRequested)
            {
                try
                {
                    healthCounter++;
                    if (healthCounter >= 3)
                    {
                        healthCounter = 0;
                        CheckAndSuperviseBackendServer();
                    }

                    SyncPendingNotifications();
                }
                catch (Exception ex)
                {
                    Log("Supervisor loop tick error: " + ex.Message);
                }

                try
                {
                    await Task.Delay(3000, _cts.Token);
                }
                catch { break; }
            }
        }

        private void CheckAndSuperviseBackendServer()
        {
            if (_config.ServerHost != "localhost" && _config.ServerHost != "127.0.0.1") return;

            bool isHealthy = false;
            try
            {
                string url = string.Format("http://127.0.0.1:{0}/api/health", _config.ServerPort);
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 1500;
                using (var res = (HttpWebResponse)req.GetResponse())
                {
                    if (res.StatusCode == HttpStatusCode.OK) isHealthy = true;
                }
            }
            catch { isHealthy = false; }

            if (!isHealthy)
            {
                Log("Backend server port 8000 is not responding. 24/7 supervisor is launching backend...");
                try
                {
                    string baseDir = AppDomain.CurrentDomain.BaseDirectory;
                    string runScript = Path.Combine(baseDir, "backend", "run_server.py");
                    string venvPythonw = Path.Combine(baseDir, "backend", "venv", "Scripts", "pythonw.exe");
                    string venvPython = Path.Combine(baseDir, "backend", "venv", "Scripts", "python.exe");

                    string exeToRun = File.Exists(venvPythonw) ? venvPythonw : (File.Exists(venvPython) ? venvPython : "python");
                    if (File.Exists(runScript))
                    {
                        ProcessStartInfo psi = new ProcessStartInfo(exeToRun, "\"" + runScript + "\"");
                        psi.WorkingDirectory = Path.Combine(baseDir, "backend");
                        psi.CreateNoWindow = true;
                        psi.WindowStyle = ProcessWindowStyle.Hidden;
                        psi.UseShellExecute = false;
                        Process.Start(psi);
                        Log("24/7 supervisor successfully started backend via " + exeToRun);
                    }
                }
                catch (Exception ex)
                {
                    Log("Failed to supervise/start backend: " + ex.Message);
                }
            }
        }

        private void SyncPendingNotifications()
        {
            try
            {
                string url = string.Format("http://{0}:{1}/api/notifications/pending?workstation_id={2}",
                    _config.ServerHost, _config.ServerPort, Uri.EscapeDataString(_config.WorkstationId));

                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 2500;

                using (var res = (HttpWebResponse)req.GetResponse())
                using (var stream = res.GetResponseStream())
                using (var reader = new StreamReader(stream))
                {
                    string json = reader.ReadToEnd();
                    var items = _serializer.Deserialize<List<NotificationItem>>(json) ?? new List<NotificationItem>();

                    foreach (var it in items)
                    {
                        if (string.IsNullOrEmpty(it.id)) it.id = !string.IsNullOrEmpty(it.notification_id) ? it.notification_id : (it.task_id ?? Guid.NewGuid().ToString());
                        if (string.IsNullOrEmpty(it.title)) it.title = !string.IsNullOrEmpty(it.problem_title) ? it.problem_title : (!string.IsNullOrEmpty(it.issue) ? it.issue : "IT Support Incident");
                        if (string.IsNullOrEmpty(it.description)) it.description = !string.IsNullOrEmpty(it.issue) ? it.issue : it.title;
                    }

                    // 1. Check for resolved or acknowledged items that were in local queue but are NO LONGER in pending list
                    var serverTaskNumbers = new HashSet<int>(items.Select(x => x.task_number));
                    var serverTaskIds = new HashSet<string>(items.Select(x => x.task_id).Where(x => !string.IsNullOrEmpty(x)));
                    var serverNotifIds = new HashSet<string>(items.Select(x => x.id).Where(x => !string.IsNullOrEmpty(x)));

                    var resolvedItems = _pendingQueue.Where(q => 
                        !serverTaskNumbers.Contains(q.task_number) &&
                        (string.IsNullOrEmpty(q.task_id) || !serverTaskIds.Contains(q.task_id)) &&
                        (string.IsNullOrEmpty(q.id) || !serverNotifIds.Contains(q.id))
                    ).ToList();

                    if (resolvedItems.Count > 0)
                    {
                        foreach (var resItem in resolvedItems)
                        {
                            Log(string.Format("Ticket #{0} was resolved or acknowledged on server. Auto-removing alert popup...", resItem.task_number));
                            DismissNotification(resItem.id, resItem.task_id, resItem.task_number);
                        }
                    }

                    // 2. Discover new pending items not yet in local queue
                    bool hasNew = false;
                    foreach (var it in items)
                    {
                        if (!_pendingQueue.Exists(q => q.id == it.id || q.task_number == it.task_number))
                        {
                            _pendingQueue.Insert(0, it);
                            hasNew = true;
                            Log(string.Format("Sync found incoming ticket alert #{0} ({1}): '{2}'", it.task_number, it.ticket_code, it.title));
                        }
                    }

                    if (hasNew)
                    {
                        UpdatePendingCountUI();
                        string syncPrio = _pendingQueue.Count > 0 ? _pendingQueue[0].priority : "Medium";
                        PlayAlertSound(syncPrio);
                        SafeShowAlertWindow(() =>
                        {
                            _alertWindow.SetQueue(_pendingQueue);
                            _alertWindow.EnsureVisibleAndTopMost();
                        });
                    }
                }
            }
            catch { }
        }

        private void ProcessIncomingMessage(string rawJson)
        {
            try
            {
                var dict = _serializer.Deserialize<Dictionary<string, object>>(rawJson);
                if (dict == null || !dict.ContainsKey("event")) return;

                string eventName = dict["event"].ToString();
                object dataObj = dict.ContainsKey("data") ? dict["data"] : null;

                if (eventName == "task.created" || eventName == "notification.created")
                {
                    string dataJson = _serializer.Serialize(dataObj);
                    var item = _serializer.Deserialize<NotificationItem>(dataJson);
                    if (item != null)
                    {
                        if (!string.IsNullOrEmpty(item.notification_id))
                        {
                            item.id = item.notification_id;
                        }
                        else if (string.IsNullOrEmpty(item.id))
                        {
                            if (dict.ContainsKey("notification_id")) item.id = dict["notification_id"].ToString();
                            else if (!string.IsNullOrEmpty(item.task_id)) item.id = item.task_id;
                            else item.id = Guid.NewGuid().ToString();
                        }

                        if (string.IsNullOrEmpty(item.title))
                        {
                            if (!string.IsNullOrEmpty(item.problem_title)) item.title = item.problem_title;
                            else if (!string.IsNullOrEmpty(item.issue)) item.title = item.issue.Length > 50 ? item.issue.Substring(0, 50) + "..." : item.issue;
                            else if (!string.IsNullOrEmpty(item.description)) item.title = item.description.Length > 50 ? item.description.Substring(0, 50) + "..." : item.description;
                            else item.title = "New IT Support Incident";
                        }

                        if (string.IsNullOrEmpty(item.description))
                        {
                            item.description = !string.IsNullOrEmpty(item.issue) ? item.issue : item.title;
                        }

                        HandleNewTicketAlert(item);
                    }
                }
                else if (eventName == "notification.acknowledged")
                {
                    var dataDict = dataObj as Dictionary<string, object>;
                    if (dataDict != null)
                    {
                        string notifId = dataDict.ContainsKey("notification_id") ? dataDict["notification_id"].ToString() : "";
                        string taskId = dataDict.ContainsKey("task_id") ? dataDict["task_id"].ToString() : "";
                        int taskNum = 0;
                        if (dataDict.ContainsKey("task_number")) int.TryParse(dataDict["task_number"].ToString(), out taskNum);
                        string ackBy = dataDict.ContainsKey("acknowledged_by") ? dataDict["acknowledged_by"].ToString() : "team member";
                        Log(string.Format("Notification acknowledged by {0}. Auto-dismissing alert popup across all workstations...", ackBy));
                        DismissNotification(notifId, taskId, taskNum);
                    }
                }
                else if (eventName == "task.completed")
                {
                    var dataDict = dataObj as Dictionary<string, object>;
                    if (dataDict != null)
                    {
                        string taskId = dataDict.ContainsKey("id") ? dataDict["id"].ToString() : (dataDict.ContainsKey("task_id") ? dataDict["task_id"].ToString() : "");
                        int taskNum = 0;
                        if (dataDict.ContainsKey("task_number")) int.TryParse(dataDict["task_number"].ToString(), out taskNum);
                        string handledBy = dataDict.ContainsKey("handled_by") ? dataDict["handled_by"].ToString() : "team member";
                        Log(string.Format("Ticket #{0} was resolved/completed by {1}. Automatically dismissing notification popup across all workstations...", taskNum, handledBy));
                        DismissNotification(null, taskId, taskNum);
                    }
                }
                else if (eventName == "task.updated")
                {
                    var dataDict = dataObj as Dictionary<string, object>;
                    if (dataDict != null && dataDict.ContainsKey("status") && dataDict["status"].ToString().ToLower() == "completed")
                    {
                        string taskId = dataDict.ContainsKey("id") ? dataDict["id"].ToString() : "";
                        int taskNum = 0;
                        if (dataDict.ContainsKey("task_number")) int.TryParse(dataDict["task_number"].ToString(), out taskNum);
                        Log(string.Format("Ticket #{0} status changed to Completed. Automatically dismissing notification popup...", taskNum));
                        DismissNotification(null, taskId, taskNum);
                    }
                }
            }
            catch (Exception ex)
            {
                Log("ProcessIncomingMessage error: " + ex.Message);
            }
        }

        private void HandleNewTicketAlert(NotificationItem item)
        {
            Log(string.Format("Received incoming ticket alert #{0} ({1}): '{2}'", item.task_number, item.ticket_code, item.title));
            // Deduplicate
            if (_pendingQueue.Exists(q => q.id == item.id || q.task_number == item.task_number))
            {
                Log(string.Format("Ticket #{0} is already in pending queue, skipping duplicate.", item.task_number));
                return;
            }

            _pendingQueue.Insert(0, item);
            UpdatePendingCountUI();

            // 1. Play soft or urgent sound based on ticket priority
            PlayAlertSound(item.priority);

            // 2. Native Windows Notification (Balloon)
            string balloonTitle = string.IsNullOrEmpty(item.ticket_code) 
                ? string.Format("NEW IT TICKET #{0}", item.task_number) 
                : string.Format("NEW TICKET {0}", item.ticket_code);
            string balloonText = string.Format("{0}\nReported by: {1} ({2})\nDevice: {3}",
                item.title, item.emp_name, item.department, item.device_type);

            try
            {
                _notifyIcon.ShowBalloonTip(5000, balloonTitle, balloonText, ToolTipIcon.Warning);
            }
            catch { }

            // 3. Persistent Visual Alert Window (stays open until acknowledged!)
            SafeShowAlertWindow(() =>
            {
                Log(string.Format("Displaying AlertWindow for ticket #{0} on screen...", item.task_number));
                _alertWindow.AddOrUpdateItem(item);
                _alertWindow.EnsureVisibleAndTopMost();
                Log(string.Format("AlertWindow successfully presented for ticket #{0}", item.task_number));
            });
        }

        private void PlayAlertSound(string priority = "Medium")
        {
            if (!_config.SoundEnabled) return;
            bool isUrgent = !string.IsNullOrEmpty(priority) && (priority.ToUpper() == "URGENT" || priority.ToUpper() == "CRITICAL");

            if (isUrgent)
            {
                Log("Playing URGENT priority alert sound...");
                try
                {
                    System.Media.SystemSounds.Exclamation.Play();
                }
                catch { }
                try
                {
                    Win32.MessageBeep(0x00000030); // MB_ICONEXCLAMATION
                }
                catch { }
            }
            else
            {
                Log("Playing gentle soft notification chime (priority: " + priority + ")...");
                try
                {
                    // Soft, subtle single standard Windows notification chime (Asterisk)
                    System.Media.SystemSounds.Asterisk.Play();
                }
                catch
                {
                    try { System.Media.SystemSounds.Beep.Play(); } catch { }
                }
            }
        }

        private void AcknowledgeNotification(string notifId, string technician)
        {
            _pendingQueue.RemoveAll(q => q.id == notifId);
            UpdatePendingCountUI();

            // Call Central Backend Acknowledge Endpoint for this workstation
            Task.Run(() =>
            {
                try
                {
                    string url = string.Format("http://{0}:{1}/api/notifications/{2}/acknowledge",
                        _config.ServerHost, _config.ServerPort, notifId);

                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.Method = "POST";
                    req.ContentType = "application/json";
                    req.Timeout = 4000;

                    var body = new
                    {
                        workstation_id = _config.WorkstationId,
                        acknowledged_by = technician
                    };
                    string json = _serializer.Serialize(body);
                    byte[] bytes = Encoding.UTF8.GetBytes(json);
                    req.ContentLength = bytes.Length;
                    using (var stream = req.GetRequestStream())
                    {
                        stream.Write(bytes, 0, bytes.Length);
                    }
                    using (var res = (HttpWebResponse)req.GetResponse()) { }
                }
                catch (Exception ex)
                {
                    Log("Acknowledge HTTP call error: " + ex.Message);
                }
            });
        }

        private void OpenTicketInITDesk(int taskNumber)
        {
            try
            {
                Log(string.Format("OpenTicketInITDesk called for ticket #{0}", taskNumber));
                string baseDir = AppDomain.CurrentDomain.BaseDirectory;
                string itDeskExe = Path.Combine(baseDir, "IT_Desk.exe");

                // Check if IT_Desk process is running
                Process[] procs = Process.GetProcessesByName("IT_Desk");
                if (procs.Length == 0 && File.Exists(itDeskExe))
                {
                    string args = taskNumber > 0 ? string.Format("--ticket {0}", taskNumber) : "";
                    Process.Start(itDeskExe, args);
                    return;
                }

                // If running, send deep-link signal to port 8888
                if (taskNumber > 0)
                {
                    SendNavigateCommand(taskNumber);
                }

                // Ensure the browser window opens directly to the ticket URL
                string url = taskNumber > 0 
                    ? string.Format("http://127.0.0.1:8888/?screen=task-details&taskId={0}", taskNumber)
                    : "http://127.0.0.1:8888/";

                string edgePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe");
                if (!File.Exists(edgePath)) edgePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe");
                string chromePath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe");

                string browserExe = File.Exists(edgePath) ? edgePath : (File.Exists(chromePath) ? chromePath : null);
                bool launched = false;
                if (browserExe != null)
                {
                    try
                    {
                        ProcessStartInfo psi = new ProcessStartInfo(browserExe, string.Format("--app=\"{0}\"", url));
                        psi.UseShellExecute = false;
                        Process.Start(psi);
                        launched = true;
                    }
                    catch { }
                }

                if (!launched)
                {
                    Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                }
            }
            catch (Exception ex)
            {
                Log("OpenTicketInITDesk error: " + ex.Message);
            }
        }

        private void SendNavigateCommand(int taskNumber)
        {
            try
            {
                string url = string.Format("http://127.0.0.1:8888/api/navigate?ticket={0}", taskNumber);
                var req = (HttpWebRequest)WebRequest.Create(url);
                req.Method = "GET";
                req.Timeout = 1000;
                using (var res = (HttpWebResponse)req.GetResponse()) { }
            }
            catch { }
        }

        private void SwitchLanguage(string lang)
        {
            _config.Language = string.IsNullOrEmpty(lang) ? "en" : lang;
            SaveConfiguration();
            UpdateLanguageUI();
            if (_alertWindow != null)
            {
                _alertWindow.SetLanguage(_config.Language);
            }
        }

        private void UpdateLanguageUI()
        {
            bool isAr = (_config.Language == "ar");
            if (_langEnItem != null) _langEnItem.Checked = !isAr;
            if (_langArItem != null) _langArItem.Checked = isAr;
            if (_openAppItem != null) _openAppItem.Text = isAr ? "فتح شاشة الدعم الفني (IT Desk)" : "Open Enterprise IT IT Desk";
            if (_soundMenuItem != null) _soundMenuItem.Text = isAr ? "التنبيهات الصوتية" : "Sound Alerts";
            if (_startupMenuItem != null) _startupMenuItem.Text = isAr ? "التشغيل التلقائي مع بدء ويندوز" : "Start Automatically with Windows";
            UpdatePendingCountUI();
        }

        private void UpdatePendingCountUI()
        {
            Action act = () =>
            {
                try
                {
                    int count = _pendingQueue.Count;
                    bool isAr = (_config.Language == "ar");
                    if (_pendingMenuItem != null)
                    {
                        _pendingMenuItem.Text = isAr 
                            ? string.Format("البلاغات الفنية المعلقة ({0})", count) 
                            : string.Format("View Pending Alerts ({0})", count);
                    }
                    if (_notifyIcon != null)
                    {
                        string status = _isConnected 
                            ? (isAr ? "متصل" : "Connected") 
                            : (isAr ? "غير متصل" : "Offline");
                        _notifyIcon.Text = isAr 
                            ? string.Format("تنبيهات الدعم الفني — {0} ({1} معلق)", status, count) 
                            : string.Format("IT Desk Agent — {0} ({1} pending)", status, count);
                    }
                }
                catch { }
            };

            if (_syncContext != null)
            {
                _syncContext.Post(_ => act(), null);
            }
            else
            {
                act();
            }
        }

        private void UpdateStatus(bool connected, string message)
        {
            _isConnected = connected;
            if (_syncContext != null)
            {
                _syncContext.Post(_ =>
                {
                    try
                    {
                        if (_statusMenuItem != null)
                        {
                            bool isAr = (_config.Language == "ar");
                            if (isAr)
                            {
                                if (connected) _statusMenuItem.Text = "الحالة: متصل بخادم الدعم الفني";
                                else if (message != null && message.IndexOf("Connecting", StringComparison.OrdinalIgnoreCase) >= 0) _statusMenuItem.Text = "الحالة: جارِ الاتصال بالخادم...";
                                else _statusMenuItem.Text = "الحالة: غير متصل";
                            }
                            else
                            {
                                _statusMenuItem.Text = "Status: " + message;
                            }
                        }
                        if (_notifyIcon != null)
                        {
                            _notifyIcon.Icon = connected ? (_connectedIcon ?? CreateAgentIcon(Color.FromArgb(16, 185, 129))) : (_disconnectedIcon ?? CreateAgentIcon(Color.FromArgb(245, 158, 11)));
                            UpdatePendingCountUI();
                        }
                    }
                    catch { }
                }, null);
            }
        }

        private void ExitAgent()
        {
            _cts.Cancel();
            if (_notifyIcon != null)
            {
                _notifyIcon.Visible = false;
                _notifyIcon.Dispose();
            }
            Application.Exit();
        }

        private static void Log(string msg)
        {
            try
            {
                string logFile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "it_desk_notification_agent.log");
                File.AppendAllText(logFile, string.Format("[{0}] {1}\r\n", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"), msg));
            }
            catch { }
        }

        [STAThread]
        static void Main(string[] args)
        {
            try
            {
                Win32.SetProcessDPIAware();
            }
            catch { }

            try
            {
                IntPtr hDesk = Win32.OpenDesktop("Default", 0, false, Win32.DESKTOP_ALL);
                if (hDesk != IntPtr.Zero)
                {
                    Win32.SetThreadDesktop(hDesk);
                }
            }
            catch { }

            Log("==================================================");
            Log("Starting IT Desk Notification Agent...");

            // Process-level unhandled exception guards to prevent unexpected termination
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (s, e) => {
                Log("ThreadException: " + e.Exception.ToString());
            };
            AppDomain.CurrentDomain.UnhandledException += (s, e) => {
                Log("AppDomain UnhandledException: " + e.ExceptionObject.ToString());
            };

            bool createdNew = true;
            Mutex singleInstanceMutex = null;

            try
            {
                singleInstanceMutex = new Mutex(true, "Local\\IT_Desk_Notification_Agent_SingleInstance_Mutex_v1", out createdNew);
            }
            catch
            {
                createdNew = true;
            }

            if (!createdNew)
            {
                Log("Another Notification Agent instance is already running in this session.");
                return;
            }

            try
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new NotificationAgentContext());
            }
            catch (Exception ex)
            {
                Log("CRASH in Main: " + ex.ToString());
            }
            finally
            {
                if (singleInstanceMutex != null)
                {
                    try { singleInstanceMutex.ReleaseMutex(); } catch { }
                    try { singleInstanceMutex.Close(); } catch { }
                }
            }
        }
    }
}
