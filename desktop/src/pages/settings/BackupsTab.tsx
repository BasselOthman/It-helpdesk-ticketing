import React, { useState } from 'react';
import {
  Database,
  RotateCcw,
  HardDrive,
  FileCheck2,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { FeedbackMessage } from './types';

interface BackupsTabProps {
  serverHost: string;
  serverPort: string;
  backups: Array<{
    db_file: string;
    xlsx_file?: string | null;
    timestamp: string;
    size_kb: number;
    is_encrypted?: boolean;
  }>;
  createManualBackup: () => Promise<any>;
  restoreFromBackup: (filename: string) => Promise<boolean>;
  getAuthHeaders: () => Record<string, string>;
}

export const BackupsTab: React.FC<BackupsTabProps> = ({
  serverHost,
  serverPort,
  backups,
  createManualBackup,
  restoreFromBackup,
  getAuthHeaders,
}) => {
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [selectedBackupForRestore, setSelectedBackupForRestore] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<FeedbackMessage | null>(null);

  const handleCreateBackup = async () => {
    setIsBackingUp(true);
    try {
      const res = await createManualBackup();
      if (res) {
        setRestoreFeedback({ type: 'success', message: 'Manual backup snapshot created successfully!' });
      }
    } catch {
      setRestoreFeedback({ type: 'error', message: 'Failed to create manual backup.' });
    } finally {
      setIsBackingUp(false);
      setTimeout(() => setRestoreFeedback(null), 4000);
    }
  };

  const handleConfirmRestore = async () => {
    if (!selectedBackupForRestore) return;
    setIsRestoring(true);
    const ok = await restoreFromBackup(selectedBackupForRestore);
    setIsRestoring(false);
    setSelectedBackupForRestore(null);
    if (ok) {
      setRestoreFeedback({
        type: 'success',
        message: `Database successfully restored from ${selectedBackupForRestore}!`,
      });
    } else {
      setRestoreFeedback({ type: 'error', message: 'Failed to restore database from backup.' });
    }
    setTimeout(() => setRestoreFeedback(null), 5000);
  };

  const handleDownloadBackupFile = async (filename: string) => {
    try {
      const res = await fetch(`http://${serverHost}:${serverPort}/api/backups/download/${filename}`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const blob = await res.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', filename);
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1500);
      } else {
        setRestoreFeedback({ type: 'error', message: 'Failed to download backup file from server.' });
        setTimeout(() => setRestoreFeedback(null), 4000);
      }
    } catch {
      setRestoreFeedback({ type: 'error', message: 'Network error downloading backup file.' });
      setTimeout(() => setRestoreFeedback(null), 4000);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Automated Daily Backups &amp; Recovery
            </h2>
          </div>

          <button
            onClick={handleCreateBackup}
            disabled={isBackingUp}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Database className={`w-3.5 h-3.5 ${isBackingUp ? 'animate-spin' : ''}`} />
            <span>{isBackingUp ? 'Backing up...' : 'Create Snapshot Now'}</span>
          </button>
        </div>

        {restoreFeedback && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
              restoreFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-rose-50 text-rose-900 border border-rose-200'
            }`}
          >
            {restoreFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            )}
            <span>{restoreFeedback.message}</span>
          </div>
        )}

        {/* Backups Table */}
        {backups.length === 0 ? (
          <div className="p-8 text-center text-slate-500 space-y-1">
            <HardDrive className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">No backup snapshots stored yet</p>
            <p className="text-[11px] text-slate-400">Click Create Snapshot Now or wait for 5:00 PM automated backup.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-2 px-3">Snapshot File</th>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Size</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {backups.map(bk => (
                  <tr key={bk.db_file} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{bk.db_file}</td>
                    <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px]">{bk.timestamp}</td>
                    <td className="py-2.5 px-3 text-slate-600 font-mono">{bk.size_kb} KB</td>
                    <td className="py-2.5 px-3 text-right space-x-2">
                      {bk.xlsx_file && (
                        <button
                          type="button"
                          onClick={() => handleDownloadBackupFile(bk.xlsx_file!)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                          title="Download Excel backup to this device"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Excel</span>
                        </button>
                      )}
                      <button
                        onClick={() => setSelectedBackupForRestore(bk.db_file)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-amber-700" />
                        <span>Restore</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Restore Confirmation Modal */}
      <Modal
        isOpen={Boolean(selectedBackupForRestore)}
        onClose={() => setSelectedBackupForRestore(null)}
        title="Restore Database from Backup"
        subtitle="Emergency fallback restore"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Confirm Database Overwrite</span>
            </div>
            <p>
              Are you sure you want to restore the tasks database to snapshot:
              <br />
              <strong className="font-mono text-amber-800">{selectedBackupForRestore}</strong>?
            </p>
            <p className="text-[11px] text-amber-800">
              Current tasks will be replaced with this backup. A safety backup of your current database will be saved automatically before restoring.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              onClick={() => setSelectedBackupForRestore(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmRestore}
              disabled={isRestoring}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isRestoring ? 'Restoring...' : 'Yes, Restore Snapshot'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
