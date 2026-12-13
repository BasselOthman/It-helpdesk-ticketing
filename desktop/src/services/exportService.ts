import ExcelJS from 'exceljs';
import type { Task, WorkstationInfo, DeviceType, TaskStatus } from '../types';
import { getApiBaseUrl } from './apiClient';

/**
 * Escapes CSV cell values conforming to RFC 4180 standard.
 */
export const escapeCsvCell = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Triggers a browser file download directly onto the local workstation.
 */
export const triggerDeviceDownload = (blob: Blob, filename: string): void => {
  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', filename);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    window.URL.revokeObjectURL(blobUrl);
  }, 1500);
};

export interface ExportServiceOptions {
  getAuthHeaders: () => Record<string, string>;
  workstation: WorkstationInfo;
}

export interface ExportFilterOptions {
  department?: string;
  device?: string;
  employee?: string;
  handledBy?: string;
  dateFrom?: string;
  dateTo?: string;
}

const parseFilterDateTimeMs = (raw?: string, isEndOfBound = false): number | null => {
  if (!raw || !raw.trim()) return null;
  let str = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    str = isEndOfBound ? `${str}T23:59:59.999` : `${str}T00:00:00.000`;
  } else {
    str = str.replace(' ', 'T');
    if (isEndOfBound && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str)) {
      str = `${str}:59.999`;
    }
  }
  const ms = new Date(str).getTime();
  return Number.isNaN(ms) ? null : ms;
};

export const applyExportFilters = (taskList: Task[], filters?: ExportFilterOptions): Task[] => {
  if (!filters) return taskList;
  const fromMs = parseFilterDateTimeMs(filters.dateFrom, false);
  const toMs = parseFilterDateTimeMs(filters.dateTo, true);

  return taskList.filter(t => {
    if (filters.department && filters.department !== 'All') {
      if (t.department?.toLowerCase() !== filters.department.toLowerCase()) return false;
    }
    if (filters.device && filters.device !== 'All') {
      const d = filters.device.toLowerCase();
      const matchType = t.deviceType?.toLowerCase() === d;
      const matchName = t.deviceName?.toLowerCase() === d;
      if (!matchType && !matchName) return false;
    }
    if (filters.employee && filters.employee !== 'All') {
      if (t.deviceOwner?.toLowerCase() !== filters.employee.toLowerCase()) return false;
    }
    if (filters.handledBy && filters.handledBy !== 'All') {
      const cleanFilter = filters.handledBy.replace(/\s*\(Deactivated\)\s*/i, '').trim().toLowerCase();
      const handler = (t.handledBy || t.assignedTo || '').trim().toLowerCase();
      if (handler !== cleanFilter) return false;
    }
    if (fromMs !== null || toMs !== null) {
      const taskMs = parseFilterDateTimeMs(t.createdAt, false);
      if (taskMs === null) return false;
      if (fromMs !== null && taskMs < fromMs) return false;
      if (toMs !== null && taskMs > toMs) return false;
    }
    return true;
  });
};

export const buildExportQueryParams = (selectedColumns?: string[], filters?: ExportFilterOptions): string => {
  const params = new URLSearchParams();
  if (selectedColumns && selectedColumns.length > 0) {
    params.set('columns', selectedColumns.join(','));
  }
  if (filters) {
    if (filters.department && filters.department !== 'All') {
      params.set('department', filters.department);
    }
    if (filters.device && filters.device !== 'All') {
      params.set('device', filters.device);
    }
    if (filters.employee && filters.employee !== 'All') {
      params.set('employee', filters.employee);
    }
    if (filters.handledBy && filters.handledBy !== 'All') {
      const cleanFilter = filters.handledBy.replace(/\s*\(Deactivated\)\s*/i, '').trim();
      params.set('handled_by', cleanFilter);
    }
    if (filters.dateFrom && filters.dateFrom.trim()) {
      params.set('date_from', filters.dateFrom.trim());
    }
    if (filters.dateTo && filters.dateTo.trim()) {
      params.set('date_to', filters.dateTo.trim());
    }
  }
  const q = params.toString();
  return q ? `?${q}` : '';
};

export const getExportFilename = (ext: 'xlsx' | 'csv', filters?: ExportFilterOptions): string => {
  const dateStr = new Date().toISOString().substring(0, 10);
  const parts = ['IT_Desk_Tickets'];
  if (filters?.department && filters.department !== 'All') {
    parts.push(filters.department.replace(/[^a-zA-Z0-9_\u0600-\u06FF]/g, '_'));
  }
  parts.push(dateStr);
  return `${parts.join('_')}.${ext}`;
};

export interface ExportColDef {
  key: string;
  title: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  extract: (t: any) => string | number;
}

const formatDateVal = (raw: any): string => {
  if (!raw) return '';
  const str = String(raw).trim();
  if (str.includes('T')) {
    return str.replace('T', ' ').substring(0, 19);
  }
  return str;
};

export const ALL_EXPORT_COLUMNS_DEF: ExportColDef[] = [
  {
    key: 'number',
    title: 'Ticket #',
    width: 14,
    align: 'center',
    extract: (t: any) => t.taskNumber ?? '',
  },
  {
    key: 'date',
    title: 'Date & Time',
    width: 20,
    align: 'center',
    extract: (t: any) => formatDateVal(t.createdAt),
  },
  {
    key: 'emp name',
    title: 'Employee Name',
    width: 24,
    align: 'left',
    extract: (t: any) => t.deviceOwner ?? '',
  },
  {
    key: 'department',
    title: 'Department',
    width: 26,
    align: 'left',
    extract: (t: any) => t.department ?? '',
  },
  {
    key: 'device type',
    title: 'Equipment Type',
    width: 20,
    align: 'left',
    extract: (t: any) => t.deviceType ?? '',
  },
  {
    key: 'issue',
    title: 'Issue Description',
    width: 45,
    align: 'left',
    extract: (t: any) => t.description || t.title || '',
  },
  {
    key: 'how it was resolved',
    title: 'Resolution Details',
    width: 45,
    align: 'left',
    extract: (t: any) => t.resolutionNotes || '',
  },
  {
    key: 'status',
    title: 'Status',
    width: 16,
    align: 'center',
    extract: (t: any) => t.status ?? 'New',
  },
  {
    key: 'handled by',
    title: 'Assigned Specialist',
    width: 24,
    align: 'left',
    extract: (t: any) => t.handledBy || t.assignedTo || '',
  },
  {
    key: 'task duration (mins)',
    title: 'Duration (Mins)',
    width: 18,
    align: 'right',
    extract: (t: any) => {
      const d = t.durationMins ?? (t.totalDurationSeconds ? Math.round(t.totalDurationSeconds / 60) : 0);
      const n = parseInt(d, 10);
      return isNaN(n) ? 0 : n;
    },
  },
];

const STATUS_STYLES: Record<string, { fill: string; font: string }> = {
  Completed: { fill: 'FFDCFCE7', font: 'FF15803D' },
  'In Progress': { fill: 'FFDBEAFE', font: 'FF1D4ED8' },
  New: { fill: 'FFFEF3C7', font: 'FFB45309' },
  'On Hold': { fill: 'FFF3E8FF', font: 'FF7E22CE' },
  Reopened: { fill: 'FFFFE4E6', font: 'FFBE123C' },
};

/**
 * Filter columns based on user selection. Matches keys, titles, and labels.
 */
export const getActiveColumns = (selectedColumns?: string[] | any): ExportColDef[] => {
  if (!selectedColumns || !Array.isArray(selectedColumns) || selectedColumns.length === 0) {
    return ALL_EXPORT_COLUMNS_DEF;
  }
  const filtered = ALL_EXPORT_COLUMNS_DEF.filter(c =>
    selectedColumns.some(sel =>
      typeof sel === 'string' && (
        sel.toLowerCase() === c.key.toLowerCase() ||
        sel.toLowerCase() === c.title.toLowerCase()
      )
    )
  );
  return filtered.length > 0 ? filtered : ALL_EXPORT_COLUMNS_DEF;
};

/**
 * Exports tasks to CSV matching standard columns.
 * Tries backend server generation first; falls back seamlessly to client-side generation.
 */
export const exportTasksToCsv = async (
  tasks: Task[],
  options: ExportServiceOptions,
  selectedColumns?: string[] | any,
  filters?: ExportFilterOptions
): Promise<void> => {
  const { getAuthHeaders, workstation } = options;
  const validCols = Array.isArray(selectedColumns) ? selectedColumns : undefined;
  const filename = getExportFilename('csv', filters);

  try {
    const colParam = buildExportQueryParams(validCols, filters);

    // 1. Try backend CSV export endpoint first
    const hasDateFilter = Boolean(filters?.dateFrom?.trim() || filters?.dateTo?.trim());
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/export/csv${colParam}`, {
        headers: getAuthHeaders(),
      });
      if (res.ok && (!hasDateFilter || res.headers.get('X-Date-Filter-Applied') === '1')) {
        const blob = await res.blob();
        triggerDeviceDownload(blob, filename);
        return;
      }
    } catch (err) {
      console.warn('Backend CSV export error, falling back to client-side CSV generation:', err);
    }

    // 2. Client-side CSV generation fallback
    let currentTasks = tasks;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/tasks`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          currentTasks = data.map((item: any) => ({
            id: item.id,
            ticketCode: item.ticket_code,
            assetId: item.asset_id,
            taskNumber: item.task_number,
            createdAt: item.date,
            deviceOwner: item.emp_name,
            department: item.department,
            deviceType: item.device_type,
            deviceName: item.device_name || `${item.department}-${item.device_type.substring(0, 2).toUpperCase()}`,
            problemTitle: item.problem_title || (item.issue && item.issue.length > 50 ? item.issue.substring(0, 50) + '...' : item.issue),
            title: item.problem_title || (item.issue && item.issue.length > 50 ? item.issue.substring(0, 50) + '...' : item.issue),
            description: item.issue,
            resolutionNotes: item.how_it_was_resolved,
            status: item.status,
            handledBy: item.handled_by,
            assignedTo: item.handled_by,
            totalDurationSeconds: (item.duration_mins || 0) * 60,
            durationMins: item.duration_mins || 0,
            priority: 'Normal',
            createdBy: item.device_name || 'System',
            isTimerRunning: false,
            version: 1,
          }));
        }
      }
    } catch {
      // Fallback silently to in-memory tasks
    }

    // Apply filters client-side
    currentTasks = applyExportFilters(currentTasks, filters);

    const sortedTasks = [...currentTasks].sort((a, b) => a.taskNumber - b.taskNumber);
    const finalCols = getActiveColumns(validCols);
    const headers = finalCols.map(c => c.title);

    const rows = sortedTasks.map(task => {
      return finalCols.map(c => escapeCsvCell(c.extract(task))).join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\r\n');
    // Prepend UTF-8 BOM (\uFEFF) so Excel on Windows renders Arabic text natively
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });

    triggerDeviceDownload(blob, filename);

    // Audit log event
    fetch(`${getApiBaseUrl()}/api/security-audit`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'CSV_EXPORT',
        severity: 'Low',
        details: `Exported ${sortedTasks.length} tasks (${finalCols.length} columns) to CSV on workstation ${workstation.hostname}`
      })
    }).catch(() => {});
  } catch (err) {
    console.error('Failed to export CSV to device:', err);
  }
};

/**
 * Builds an executive-grade styled Excel workbook locally using ExcelJS.
 */
export const buildExcelWorkbookLocally = async (
  tasks: Task[],
  selectedColumns?: string[] | any
): Promise<Blob> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Enterprise IT Support';
  workbook.lastModifiedBy = 'Enterprise IT Support';
  workbook.created = new Date();
  workbook.modified = new Date();

  const worksheet = workbook.addWorksheet('IT Support Tickets', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
  });

  const validCols = Array.isArray(selectedColumns) ? selectedColumns : undefined;
  const finalCols = getActiveColumns(validCols);
  const sortedTasks = [...(tasks || [])].sort((a, b) => a.taskNumber - b.taskNumber);

  // 1. Header row
  const headerRow = worksheet.getRow(1);
  headerRow.height = 28;
  finalCols.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.title;
    cell.font = {
      name: 'Segoe UI',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' }, // Executive Navy #1E3A8A
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: 'center',
      wrapText: true,
    };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } }, // Egyptian Gold accent #C5A059
      top: { style: 'thin', color: { argb: 'FF2563EB' } },
      left: { style: 'thin', color: { argb: 'FF2563EB' } },
      right: { style: 'thin', color: { argb: 'FF2563EB' } },
    };
  });

  // 2. Data rows
  sortedTasks.forEach((task, rowIdx) => {
    const rowNumber = rowIdx + 2;
    const row = worksheet.getRow(rowNumber);
    row.height = 22;
    const isEven = rowNumber % 2 === 0;
    const rowBgColor = isEven ? 'FFFFFFFF' : 'FFF8FAFC'; // Zebra striping

    finalCols.forEach((col, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      const rawVal = col.extract(task);
      cell.value = rawVal;

      cell.font = {
        name: 'Segoe UI',
        size: 10,
        color: { argb: 'FF1E293B' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.align || 'left',
        wrapText: col.key === 'issue' || col.key === 'how it was resolved',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (col.key === 'number') {
        cell.numFmt = '#,##0';
        cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      } else if (col.key === 'task duration (mins)') {
        cell.numFmt = '#,##0';
      }

      if (col.key === 'status') {
        const st = String(rawVal);
        const stStyle = STATUS_STYLES[st];
        if (stStyle) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: stStyle.fill },
          };
          cell.font = {
            name: 'Segoe UI',
            size: 10,
            bold: true,
            color: { argb: stStyle.font },
          };
        } else {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: rowBgColor },
          };
        }
      } else {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: rowBgColor },
        };
      }
    });
  });

  // 3. AutoFilter
  if (finalCols.length > 0) {
    const endRow = Math.max(sortedTasks.length + 1, 1);
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: endRow, column: finalCols.length },
    };
  }

  // 4. Auto-fit column widths with safety margins
  finalCols.forEach((col, colIdx) => {
    let maxLen = col.title.length;
    sortedTasks.forEach(task => {
      const val = String(col.extract(task) ?? '');
      const lines = val.split('\n');
      for (const line of lines) {
        if (line.length > maxLen) {
          maxLen = line.length;
        }
      }
    });
    const autoWidth = Math.min(Math.max(maxLen + 4, col.width), 60);
    worksheet.getColumn(colIdx + 1).width = autoWidth;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
};

/**
 * Exports tasks to genuine Excel (.xlsx) directly onto the local workstation.
 * Tries backend Excel endpoint; falls back seamlessly to client-side styled ExcelJS generation.
 */
export const exportTasksToExcel = async (
  tasks: Task[],
  options: ExportServiceOptions,
  selectedColumns?: string[] | any,
  filters?: ExportFilterOptions
): Promise<void> => {
  const { getAuthHeaders, workstation } = options;
  const validCols = Array.isArray(selectedColumns) ? selectedColumns : undefined;
  const filename = getExportFilename('xlsx', filters);

  try {
    const colParam = buildExportQueryParams(validCols, filters);
    const hasDateFilter = Boolean(filters?.dateFrom?.trim() || filters?.dateTo?.trim());
    const res = await fetch(`${getApiBaseUrl()}/api/export/excel${colParam}`, {
      headers: getAuthHeaders(),
    });
    if (res.ok && (!hasDateFilter || res.headers.get('X-Date-Filter-Applied') === '1')) {
      const blob = await res.blob();
      triggerDeviceDownload(blob, filename);

      fetch(`${getApiBaseUrl()}/api/security-audit`, {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_type: 'EXCEL_EXPORT',
          severity: 'Low',
          details: `Exported Excel spreadsheet via backend on workstation ${workstation.hostname}`,
        }),
      }).catch(() => {});
      return;
    }
  } catch (err) {
    console.warn('Backend Excel export unreachable, building styled .xlsx client-side:', err);
  }

  // Fallback: Build professional styled .xlsx in browser using ExcelJS
  try {
    // If memory tasks are empty, try fetching from /api/tasks first
    let exportTasks: any[] = tasks;
    if (!exportTasks || exportTasks.length === 0) {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/tasks`, { headers: getAuthHeaders() });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            exportTasks = data.map((item: any) => ({
              id: item.id,
              taskNumber: item.task_number,
              createdAt: item.date,
              deviceOwner: item.emp_name,
              department: item.department,
              deviceType: item.device_type,
              description: item.issue,
              resolutionNotes: item.how_it_was_resolved,
              status: item.status,
              handledBy: item.handled_by,
              durationMins: item.duration_mins,
            }));
          }
        }
      } catch {}
    }

    // Apply filters client-side
    exportTasks = applyExportFilters(exportTasks, filters);

    const blob = await buildExcelWorkbookLocally(exportTasks, validCols);
    triggerDeviceDownload(blob, filename);

    fetch(`${getApiBaseUrl()}/api/security-audit`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'EXCEL_EXPORT',
        severity: 'Low',
        details: `Exported Excel spreadsheet client-side on workstation ${workstation.hostname}`,
      }),
    }).catch(() => {});
  } catch (clientErr) {
    console.error('Client-side Excel generation error:', clientErr);
  }
};

/**
 * Parses and imports tasks from CSV text conforming to RFC 4180.
 * Tolerates both legacy and modern formatted column headers.
 */
export const parseTasksFromCsv = (csvText: string): { importedTasks: Task[]; errors: string[] } => {
  const errors: string[] = [];
  const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) {
    return { importedTasks: [], errors: ['File is empty or missing headers.'] };
  }

  const headerLine = lines[0].replace(/^\uFEFF/, '');
  const headerCols = headerLine.split(',').map(s => s.trim().replace(/^"|"$/g, '').toLowerCase());

  const findCol = (aliases: string[]): number => {
    return headerCols.findIndex(h => aliases.some(a => h.includes(a)));
  };

  const idxNumber = findCol(['ticket', 'number', 'num']);
  const idxDate = findCol(['date', 'time']);
  const idxEmp = findCol(['emp', 'employee', 'owner', 'name']);
  const idxDept = findCol(['depart', 'dept']);
  const idxDevType = findCol(['device', 'equip', 'type']);
  const idxIssue = findCol(['issue', 'problem', 'desc']);
  const idxResolved = findCol(['resolv', 'how']);
  const idxStatus = findCol(['status']);
  const idxHandledBy = findCol(['handled', 'specialist', 'assign']);
  const idxMins = findCol(['duration', 'mins', 'min']);

  const importedTasks: Task[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const cols = line.split(',').map(s => s.trim().replace(/^"|"$/g, ''));
    if (cols.length >= 4) {
      const num = parseInt(cols[idxNumber >= 0 ? idxNumber : 0], 10) || (1042 + i);
      const date = cols[idxDate >= 0 ? idxDate : 1] || new Date().toISOString().substring(0, 10);
      const empName = cols[idxEmp >= 0 ? idxEmp : 2] || 'Employee';
      const dept = cols[idxDept >= 0 ? idxDept : 3] || 'General';
      const devType = (cols[idxDevType >= 0 ? idxDevType : 4] as DeviceType) || 'Desktop PC';
      const issue = cols[idxIssue >= 0 ? idxIssue : 5] || 'Unspecified issue';
      const resolved = (idxResolved >= 0 ? cols[idxResolved] : cols[6]) || '';
      const status = ((idxStatus >= 0 ? cols[idxStatus] : cols[7]) as TaskStatus) || (resolved ? 'Completed' : 'New');
      const handledBy = (idxHandledBy >= 0 ? cols[idxHandledBy] : cols[8]) || 'Admin';
      const mins = parseInt(cols[idxMins >= 0 ? idxMins : 9], 10) || 0;

      importedTasks.push({
        id: `task-import-${num}`,
        taskNumber: num,
        createdAt: date,
        deviceOwner: empName,
        department: dept,
        deviceType: devType,
        deviceName: `${dept}-PC-${num % 20}`,
        title: issue.length > 50 ? issue.substring(0, 50) + '...' : issue,
        description: issue,
        resolutionNotes: resolved,
        status,
        handledBy,
        assignedTo: handledBy,
        totalDurationSeconds: mins * 60,
        durationMins: mins,
        priority: 'Normal',
        createdBy: 'Excel Import',
        isTimerRunning: false,
        version: 1,
      });
    }
  }

  return { importedTasks, errors };
};

