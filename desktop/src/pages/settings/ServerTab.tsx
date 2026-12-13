import React from 'react';
import { CheckCircle2, RefreshCw, Save } from 'lucide-react';

interface ServerTabProps {
  serverHost: string;
  setServerHost: (host: string) => void;
  serverPort: string;
  setServerPort: (port: string) => void;
  connectionState: 'connected' | 'reconnecting' | 'disconnected';
  isTestingConnection: boolean;
  isSavingConnection: boolean;
  testResult: string | null;
  saveResult: string | null;
  isAdmin: boolean;
  onTestConnection: () => void;
  onSaveConnection: () => void;
}

export const ServerTab: React.FC<ServerTabProps> = ({
  serverHost,
  setServerHost,
  serverPort,
  setServerPort,
  connectionState,
  isTestingConnection,
  isSavingConnection,
  testResult,
  saveResult,
  isAdmin,
  onTestConnection,
  onSaveConnection,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-white p-4.5 rounded-lg border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Central IT Backend &amp; Database Connection
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold border ${
              connectionState === 'connected'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                connectionState === 'connected' ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            <span>{connectionState === 'connected' ? 'LAN Connected' : 'Offline / Disconnected'}</span>
          </span>
        </div>

        {isAdmin ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Server IP Address / Hostname
              </label>
              <input
                type="text"
                value={serverHost}
                onChange={e => setServerHost(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-xs font-mono text-slate-800 focus:outline-none focus:border-[#C5A059] focus:bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Backend API Port
              </label>
              <input
                type="text"
                value={serverPort}
                onChange={e => setServerPort(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded px-3 py-1.5 text-xs font-mono text-slate-800 focus:outline-none focus:border-[#C5A059] focus:bg-white"
              />
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <p className="text-xs font-bold text-slate-800">
              Central IT Server Connection
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Your workstation communicates with the central IT server for live ticket synchronization, employee updates, and system notifications. Click below to test and verify connectivity.
            </p>
          </div>
        )}

        {testResult && (
          <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{testResult}</span>
          </div>
        )}

        {saveResult && (
          <div className="p-3 rounded bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center gap-2">
            <Save className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{saveResult}</span>
          </div>
        )}

        {/* Technical Database Configuration Details (Admin Only) */}
        {isAdmin && (
          <div className="p-3.5 rounded bg-slate-50 border border-slate-200/80 space-y-2">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              PostgreSQL Operational Parameters:
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
              <div className="p-2 rounded bg-white border border-slate-200">
                <span className="text-[10px] text-slate-400 font-sans block">Database:</span>
                <strong className="text-slate-800">it_support_db</strong>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <span className="text-[10px] text-slate-400 font-sans block">Host:Port:</span>
                <strong className="text-slate-800">localhost:5432</strong>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <span className="text-[10px] text-slate-400 font-sans block">DB Engine:</span>
                <strong className="text-slate-800">PostgreSQL 18</strong>
              </div>
              <div className="p-2 rounded bg-white border border-slate-200">
                <span className="text-[10px] text-slate-400 font-sans block">Pool Mode:</span>
                <strong className="text-slate-800">QueuePool (20/10)</strong>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            Connection Protocol: <strong className="font-mono text-slate-700">HTTP REST + Persistent WebSocket (/ws)</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onTestConnection}
              disabled={isTestingConnection}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
              title="Test connection to server (Available to all users)"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTestingConnection ? 'animate-spin' : ''}`} />
              <span>{isTestingConnection ? 'Testing...' : 'Test Connection'}</span>
            </button>

            {isAdmin && (
              <button
                onClick={onSaveConnection}
                disabled={isSavingConnection}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                title="Save server host and port (Admin only)"
              >
                <Save className={`w-3.5 h-3.5 ${isSavingConnection ? 'animate-spin' : ''}`} />
                <span>{isSavingConnection ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
