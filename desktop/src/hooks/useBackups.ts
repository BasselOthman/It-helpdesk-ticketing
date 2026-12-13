import { useState, useCallback } from 'react';
import { BackupRecord } from '../types';
import { getApiBaseUrl } from '../services/apiClient';

export interface UseBackupsOptions {
  getAuthHeaders: () => Record<string, string>;
  onBackupSuccess?: () => void;
  onRestoreSuccess?: (filename: string) => void;
}

export interface UseBackupsResult {
  backups: BackupRecord[];
  fetchBackups: () => Promise<void>;
  createManualBackup: (note?: string) => Promise<boolean>;
  restoreFromBackup: (filename: string) => Promise<boolean>;
}

export const useBackups = (options: UseBackupsOptions): UseBackupsResult => {
  const { getAuthHeaders, onBackupSuccess, onRestoreSuccess } = options;
  const [backups, setBackups] = useState<BackupRecord[]>([]);

  // Fetch backups list from server
  const fetchBackups = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/backups`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setBackups(data);
        }
      }
    } catch {}
  }, [getAuthHeaders]);

  const createManualBackup = useCallback(async (note: string = 'Manual Backup'): Promise<boolean> => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/backups/create?note=${encodeURIComponent(note)}`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (res.ok) {
        await fetchBackups();
        if (onBackupSuccess) onBackupSuccess();
        return true;
      }
    } catch {}
    return false;
  }, [getAuthHeaders, fetchBackups, onBackupSuccess]);

  const restoreFromBackup = useCallback(async (filename: string): Promise<boolean> => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/backups/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ filename }),
      });
      if (res.ok) {
        await fetchBackups();
        if (onRestoreSuccess) onRestoreSuccess(filename);
        return true;
      }
    } catch {}
    return false;
  }, [getAuthHeaders, fetchBackups, onRestoreSuccess]);

  return {
    backups,
    fetchBackups,
    createManualBackup,
    restoreFromBackup,
  };
};
