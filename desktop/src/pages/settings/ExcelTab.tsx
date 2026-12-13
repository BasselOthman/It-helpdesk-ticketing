import React, { useRef, useState, useMemo, useEffect } from 'react';
import { Download, Upload, Info, CheckSquare, Square, RotateCcw, Filter, FileSpreadsheet, Calendar } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getApiBaseUrl } from '../../services/apiClient';
import { ExportFilterOptions, applyExportFilters } from '../../services/exportService';
import { isEmployeeActive, isItMember } from '../../utils/teamUtils';

export interface ExportColumnOption {
  key: string;
  label: string;
  number: number;
}

export const ALL_EXPORT_COLUMNS: ExportColumnOption[] = [
  { number: 1, key: 'number', label: 'Ticket #' },
  { number: 2, key: 'date', label: 'Date & Time' },
  { number: 3, key: 'emp name', label: 'Employee Name' },
  { number: 4, key: 'department', label: 'Department' },
  { number: 5, key: 'device type', label: 'Equipment Type' },
  { number: 6, key: 'issue', label: 'Issue Description' },
  { number: 7, key: 'how it was resolved', label: 'Resolution Details' },
  { number: 8, key: 'status', label: 'Status' },
  { number: 9, key: 'handled by', label: 'Assigned Specialist' },
  { number: 10, key: 'task duration (mins)', label: 'Duration (Mins)' },
];

interface ExcelTabProps {
  exportToCsv: (selectedColumns?: string[], customTasks?: any[], filters?: ExportFilterOptions) => void;
  exportToExcel: (selectedColumns?: string[], customTasks?: any[], filters?: ExportFilterOptions) => void;
  importFromExcelCsv: (fileOrContent: File | string) => Promise<{ importedCount: number; errors: string[] }>;
  isAdmin?: boolean;
}

export const ExcelTab: React.FC<ExcelTabProps> = ({
  exportToCsv,
  exportToExcel,
  importFromExcelCsv,
  isAdmin = false,
}) => {
  const { tasks, employees, devices, getAuthHeaders } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [companyStaff, setCompanyStaff] = useState<Array<{ name: string; is_active?: boolean }>>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${getApiBaseUrl()}/api/company-staff?include_inactive=true`, { headers: getAuthHeaders() })
      .then(res => (res.ok ? res.json() : []))
      .then(data => {
        if (!cancelled && Array.isArray(data)) {
          setCompanyStaff(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getAuthHeaders]);

  // Column selection state (defaults to all 10 columns selected)
  const [selectedColumns, setSelectedColumns] = useState<string[]>(() =>
    ALL_EXPORT_COLUMNS.map(col => col.key)
  );

  // Filter criteria state + deactivated accounts toggle + date/time range
  const [filterDepartment, setFilterDepartment] = useState<string>('All');
  const [filterDevice, setFilterDevice] = useState<string>('All');
  const [filterEmployee, setFilterEmployee] = useState<string>('All');
  const [filterHandledBy, setFilterHandledBy] = useState<string>('All');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [showDeactivated, setShowDeactivated] = useState<boolean>(false);

  // Standard hardware device categories
  const STANDARD_DEVICE_CATEGORIES = [
    'Desktop PC',
    'Laptop',
    'Printer',
    'Monitor',
    'Network device',
    'Scanner',
    'Server',
    'Other'
  ];

  // Derive distinct options for filter dropdowns
  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    tasks.forEach(t => { if (t.department?.trim()) set.add(t.department.trim()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const deviceOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_DEVICE_CATEGORIES);
    tasks.forEach(t => {
      if (t.deviceType?.trim()) set.add(t.deviceType.trim());
    });
    devices.forEach(d => {
      if (d.deviceType?.trim()) set.add(d.deviceType.trim());
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [tasks, devices]);

  const deactivatedNames = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (!isEmployeeActive(e) && e.name?.trim()) {
        set.add(e.name.trim().toLowerCase());
      }
    });
    companyStaff.forEach(s => {
      if (s.is_active === false && s.name?.trim()) {
        set.add(s.name.trim().toLowerCase());
      }
    });
    return set;
  }, [employees, companyStaff]);

  const employeeOptions = useMemo(() => {
    const set = new Set<string>();
    tasks.forEach(t => {
      const owner = t.deviceOwner?.trim();
      if (!owner) return;
      if (!showDeactivated && deactivatedNames.has(owner.toLowerCase())) return;
      set.add(owner);
    });
    employees.forEach(e => {
      const isActive = isEmployeeActive(e);
      if ((showDeactivated || isActive) && e.name?.trim()) {
        set.add(e.name.trim());
      }
    });
    companyStaff.forEach(s => {
      const isActive = s.is_active !== false;
      if ((showDeactivated || isActive) && s.name?.trim()) {
        set.add(s.name.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks, employees, companyStaff, deactivatedNames, showDeactivated]);

  const handledByOptions = useMemo(() => {
    const set = new Set<string>();
    // Collect strictly IT Specialists / IT Management staff
    employees.forEach(e => {
      const isActive = isEmployeeActive(e);
      if (!showDeactivated && !isActive) return;

      if (isItMember(e) && e.name?.trim()) {
        const label = !isActive ? `${e.name.trim()} (Deactivated)` : e.name.trim();
        set.add(label);
      }
    });

    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees, showDeactivated]);

  useEffect(() => {
    if (!showDeactivated) {
      if (filterEmployee !== 'All' && deactivatedNames.has(filterEmployee.toLowerCase())) {
        setFilterEmployee('All');
      }
      if (filterHandledBy !== 'All') {
        const cleanHandled = filterHandledBy.replace(/\s*\(Deactivated\)\s*/i, '').trim().toLowerCase();
        if (filterHandledBy.includes('(Deactivated)') || deactivatedNames.has(cleanHandled)) {
          setFilterHandledBy('All');
        }
      }
    }
  }, [showDeactivated, deactivatedNames, filterEmployee, filterHandledBy]);

  const activeFilters: ExportFilterOptions = useMemo(() => ({
    department: filterDepartment !== 'All' ? filterDepartment : undefined,
    device: filterDevice !== 'All' ? filterDevice : undefined,
    employee: filterEmployee !== 'All' ? filterEmployee : undefined,
    handledBy: filterHandledBy !== 'All' ? filterHandledBy : undefined,
    dateFrom: filterDateFrom || undefined,
    dateTo: filterDateTo || undefined,
  }), [filterDepartment, filterDevice, filterEmployee, filterHandledBy, filterDateFrom, filterDateTo]);

  const matchingTasks = useMemo(() => {
    return applyExportFilters(tasks, activeFilters);
  }, [tasks, activeFilters]);

  const hasActiveFilters =
    filterDepartment !== 'All' ||
    filterDevice !== 'All' ||
    filterEmployee !== 'All' ||
    filterHandledBy !== 'All' ||
    Boolean(filterDateFrom) ||
    Boolean(filterDateTo);

  const resetFilters = () => {
    setFilterDepartment('All');
    setFilterDevice('All');
    setFilterEmployee('All');
    setFilterHandledBy('All');
    setFilterDateFrom('');
    setFilterDateTo('');
  };

  const toggleColumn = (key: string) => {
    setSelectedColumns(prev => {
      if (prev.includes(key)) {
        return prev.filter(k => k !== key);
      } else {
        return [...prev, key];
      }
    });
  };

  const handleSelectAll = () => {
    setSelectedColumns(ALL_EXPORT_COLUMNS.map(col => col.key));
  };

  const handleSelectNone = () => {
    // Retain ticket number as the anchor
    setSelectedColumns(['number']);
  };

  const handleDeselectAll = () => {
    setSelectedColumns([]);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const res = await importFromExcelCsv(file);
    if (res.importedCount > 0) {
      setImportFeedback(`Successfully imported ${res.importedCount} tasks into the database.`);
    } else {
      setImportFeedback('Import failed: ' + (res.errors.join('; ') || 'No valid rows found.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-4.5 rounded-lg border border-slate-200 shadow-2xs space-y-4">
        <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Excel &amp; CSV Data Export
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Filter tickets and select which columns to include in your professional corporate spreadsheet export.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-[#8C6228] bg-[#FDF9F0] px-2.5 py-1 rounded border border-[#DFC58E]/60 font-semibold">
              {selectedColumns.length} of {ALL_EXPORT_COLUMNS.length} Columns
            </span>
            <span className="text-[10px] font-mono text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200 font-semibold">
              {matchingTasks.length} of {tasks.length} Tickets
            </span>
          </div>
        </div>

        {/* 1. Filter Export Data Section */}
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-[#8C6228]" />
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Filter Export Criteria:
              </span>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] text-[#8C6228] hover:text-[#704d1d] font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {/* Filter by Department */}
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                Department
              </label>
              <select
                value={filterDepartment}
                onChange={e => setFilterDepartment(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:ring-1 focus:ring-[#C5A059] focus:border-[#C5A059] outline-none cursor-pointer"
              >
                <option value="All">All Departments</option>
                {departmentOptions.map(dept => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>
            </div>

            {/* Filter by Devices / Equipment */}
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                Device / Equipment
              </label>
              <select
                value={filterDevice}
                onChange={e => setFilterDevice(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:ring-1 focus:ring-[#C5A059] focus:border-[#C5A059] outline-none cursor-pointer"
              >
                <option value="All">All Devices & Equipment</option>
                {deviceOptions.map(dev => (
                  <option key={dev} value={dev}>{dev}</option>
                ))}
              </select>
            </div>

            {/* Filter by Specific Employee */}
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                Specific Employee
              </label>
              <select
                value={filterEmployee}
                onChange={e => setFilterEmployee(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:ring-1 focus:ring-[#C5A059] focus:border-[#C5A059] outline-none cursor-pointer"
              >
                <option value="All">All Employees</option>
                {employeeOptions.map(emp => (
                  <option key={emp} value={emp}>{emp}</option>
                ))}
              </select>
            </div>

            {/* Filter by Resolved / Handled By */}
            <div>
              <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                Resolved / Handled By
              </label>
              <select
                value={filterHandledBy}
                onChange={e => setFilterHandledBy(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:ring-1 focus:ring-[#C5A059] focus:border-[#C5A059] outline-none cursor-pointer"
              >
                <option value="All">All Specialists (Anyone)</option>
                {handledByOptions.map(staff => (
                  <option key={staff} value={staff}>{staff}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Date & Time Range Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <label className="flex items-center gap-1 text-[10px] font-bold text-slate-600 uppercase mb-1">
                <Calendar className="w-3 h-3 text-[#8C6228]" />
                <span>From (Date &amp; Time)</span>
              </label>
              <input
                type="datetime-local"
                value={filterDateFrom}
                onChange={e => setFilterDateFrom(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:ring-1 focus:ring-[#C5A059] focus:border-[#C5A059] outline-none ltr-text"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[10px] font-bold text-slate-600 uppercase mb-1">
                <Calendar className="w-3 h-3 text-[#8C6228]" />
                <span>To (Date &amp; Time)</span>
              </label>
              <input
                type="datetime-local"
                value={filterDateTo}
                onChange={e => setFilterDateTo(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-slate-800 text-xs focus:ring-1 focus:ring-[#C5A059] focus:border-[#C5A059] outline-none ltr-text"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 text-[11px]">
            <span className="text-slate-500">
              {hasActiveFilters ? (
                <>Filtering active: <strong className="text-slate-800 font-bold">{matchingTasks.length}</strong> of {tasks.length} tickets match the criteria.</>
              ) : (
                <>No filters active. All <strong className="text-slate-800 font-bold">{tasks.length}</strong> tickets will be included in the report.</>
              )}
            </span>
            <label className="flex items-center gap-1.5 cursor-pointer select-none text-slate-600 hover:text-slate-800 font-medium">
              <input
                type="checkbox"
                checked={showDeactivated}
                onChange={e => setShowDeactivated(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-[#C5A059] focus:ring-[#C5A059] cursor-pointer"
              />
              <span>Include Deactivated Accounts</span>
            </label>
          </div>
        </div>

        {/* 2. Choose Export Columns */}
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
              Choose Export Columns:
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[11px] text-[#8C6228] hover:text-[#704d1d] font-bold underline cursor-pointer"
              >
                Select All
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={handleDeselectAll}
                className="text-[11px] text-slate-600 hover:text-slate-900 font-semibold underline cursor-pointer"
              >
                Deselect All
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={handleSelectNone}
                className="text-[11px] text-slate-600 hover:text-slate-900 font-semibold underline cursor-pointer"
              >
                Reset (Number Only)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            {ALL_EXPORT_COLUMNS.map(col => {
              const isChecked = selectedColumns.includes(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => toggleColumn(col.key)}
                  className={`flex items-center gap-2 p-2 rounded border cursor-pointer select-none transition-all text-left ${
                    isChecked
                      ? 'bg-white border-[#C5A059] shadow-2xs text-slate-900 ring-1 ring-[#C5A059]/30'
                      : 'bg-slate-100/70 border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                  }`}
                  aria-pressed={isChecked}
                >
                  {isChecked ? (
                    <CheckSquare className="w-4 h-4 text-[#8C6228] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-300 shrink-0" />
                  )}
                  <span className="truncate font-medium text-[11px]">
                    {col.number}. {col.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-4`}>
          {/* Export to Spreadsheet Card */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-[#8C6228]" />
              <span>Export to Spreadsheet</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Download formatted ticket report with selected columns directly onto this device. Available to all users.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => exportToCsv(selectedColumns, matchingTasks, activeFilters)}
                disabled={selectedColumns.length === 0 || matchingTasks.length === 0}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-slate-700 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                title={matchingTasks.length === 0 ? 'No tickets match the selected filters' : 'Export selected tickets to CSV'}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .csv ({matchingTasks.length} {matchingTasks.length === 1 ? 'ticket' : 'tickets'})</span>
              </button>
              <button
                onClick={() => exportToExcel(selectedColumns, matchingTasks, activeFilters)}
                disabled={selectedColumns.length === 0 || matchingTasks.length === 0}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
                title={matchingTasks.length === 0 ? 'No tickets match the selected filters' : 'Export selected tickets to Excel'}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .xlsx ({matchingTasks.length} {matchingTasks.length === 1 ? 'ticket' : 'tickets'})</span>
              </button>
            </div>
          </div>

          {/* Import Historical Spreadsheet Card (Admin Only) */}
          {isAdmin && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                <Upload className="w-4 h-4 text-emerald-600" />
                <span>Import Historical Spreadsheet</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Migrate historical records into PostgreSQL. Automatically maps columns and preserves ticket numbers. (Admin only)
              </p>
              <input
                type="file"
                ref={fileInputRef}
                accept=".csv, .txt, .xlsx"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Select File (.csv / .xlsx)</span>
              </button>
            </div>
          )}
        </div>

        {importFeedback && (
          <div className="p-3 rounded bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{importFeedback}</span>
          </div>
        )}
      </div>
    </div>
  );
};
