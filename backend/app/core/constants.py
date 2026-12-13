import os
from typing import List, Dict

# Central directory references
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
UPLOADS_DIR = os.path.join(BACKEND_DIR, "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)

# Production Hardened CORS: allow localhost, local machine IPs, and LAN subnets
ALLOWED_ORIGIN_REGEX = r"^(http|https)://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$"

# Official Company Departments (20 Official Structure)
OFFICIAL_DEPARTMENTS: List[Dict[str, str]] = [
    {"name": "Administration", "code": "ADM", "desc": "Administration, Security & Facility Operations"},
    {"name": "Business Development", "code": "BD", "desc": "Business Development & Partnerships"},
    {"name": "CEO", "code": "CEO", "desc": "Executive Office of the CEO"},
    {"name": "Engineering Management", "code": "ENG", "desc": "Engineering & Systems Architecture"},
    {"name": "Finance Management", "code": "FIN", "desc": "Finance, Accounting & Treasury"},
    {"name": "Fleet & Transportation", "code": "FLT", "desc": "Fleet Management & Logistics Transportation"},
    {"name": "Health & Safety", "code": "HSE", "desc": "Occupational Health & Safety (HSE)"},
    {"name": "HR Management", "code": "HR", "desc": "Human Resources & Talent Management"},
    {"name": "Internal Audit", "code": "IA", "desc": "Internal Audit & Regulatory Compliance"},
    {"name": "IT Management", "code": "IT", "desc": "Information Technology, Software & Systems"},
    {"name": "Lab", "code": "LAB", "desc": "Quality Testing Laboratories"},
    {"name": "Marketing", "code": "MKT", "desc": "Marketing, Branding & Market Research"},
    {"name": "Production Management", "code": "PROD", "desc": "Production, Assembly & Floor Operations"},
    {"name": "Projects", "code": "PRJ", "desc": "Project Delivery & Industrial Implementations"},
    {"name": "Quality Management", "code": "QM", "desc": "Quality Assurance & Quality Control"},
    {"name": "R&D", "code": "RD", "desc": "Research & Product Innovation"},
    {"name": "Sales Management", "code": "SAL", "desc": "Enterprise & Corporate Sales"},
    {"name": "Supply Chain Management", "code": "SCM", "desc": "Supply Chain Management, Planning & Procurement"},
    {"name": "Top Management", "code": "TOP", "desc": "Executive Leadership & Board"},
    {"name": "Warehouse", "code": "WH", "desc": "Warehousing, Inventory Control & Dispatch"}
]

DEFAULT_DEPARTMENTS: List[str] = [
    "Administration",
    "Business Development",
    "CEO",
    "Engineering Management",
    "Finance Management",
    "Fleet & Transportation",
    "Health & Safety",
    "HR Management",
    "Internal Audit",
    "IT Management",
    "Lab",
    "Marketing",
    "Production Management",
    "Projects",
    "Quality Management",
    "R&D",
    "Sales Management",
    "Supply Chain Management",
    "Top Management",
    "Warehouse"
]

DEFAULT_DEVICE_TYPES: List[str] = [
    "Desktop PC",
    "Laptop",
    "Printer",
    "Monitor",
    "Network / Wi-Fi",
    "Software / App",
    "Barcode Scanner",
    "VoIP Desk Phone",
    "Email / Outlook",
    "Other"
]

DEFAULT_PRIORITIES: List[str] = ["Normal", "High", "Urgent"]

DEFAULT_COMMON_PROBLEMS: List[str] = [
    "Computer / Laptop: Will not turn on / No power",
    "Computer / Laptop: Windows is frozen / Not responding",
    "Computer / Laptop: Extremely slow performance / High CPU",
    "Computer / Laptop: Blue Screen error (BSOD)",
    "Computer / Laptop: Computer restarts or shuts down randomly",
    "Computer / Laptop: Cannot log into Windows / Password locked",
    "Printer: Printer is offline / Not responding",
    "Printer: Paper jam in printer tray",
    "Printer: Printer not printing (jobs stuck in queue)",
    "Printer: Toner / Ink replacement needed",
    "Printer / Scanner: Scanner not working / Cannot scan to folder",
    "Printer: Blank pages or smeared / faint printout",
    "Network / Internet: No internet connection / Network cable unplugged",
    "Network / Internet: Wi-Fi disconnected or cannot connect",
    "Network / Internet: VPN connection failed",
    "Network / Internet: Shared network drive / folder inaccessible",
    "Monitor / Display: Monitor is black / No signal",
    "Monitor / Display: Second screen / Dual monitor not working",
    "Monitor / Display: Screen flickering or distorted display",
    "Email & Software: Outlook disconnected / Password prompt loop",
    "Email & Software: Outlook not sending or receiving emails",
    "Email & Software: Microsoft Word / Excel crash or error",
    "Email & Software: ERP / Company software error or crash",
    "Peripherals: Mouse or Keyboard not working",
    "Peripherals: Barcode scanner not reading barcodes",
    "Peripherals: Desk phone no dial tone / Audio issue",
    "Peripherals: Headset / Sound not working",
    "Other Problem (Specify below)"
]
