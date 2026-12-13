import React, { useState } from 'react';
import {
  Fingerprint,
  Plus,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { FeedbackMessage } from './types';

interface SecurityTabProps {
  workstation: {
    macAddress: string;
    hostname: string;
    activeEmployee: string;
  };
  authorizedDevices: Array<{
    id: string;
    device_name?: string | null;
    mac_address?: string | null;
    assigned_technician?: string | null;
    notes?: string | null;
  }>;
  isAdmin: boolean;
  addAuthorizedDevice: (device: {
    device_name?: string;
    mac_address?: string;
    assigned_technician?: string;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  removeAuthorizedDevice: (id: string) => Promise<{ success: boolean; error?: string }>;
}

export const SecurityTab: React.FC<SecurityTabProps> = ({
  workstation,
  authorizedDevices,
  isAdmin,
  addAuthorizedDevice,
  removeAuthorizedDevice,
}) => {
  // Modal states
  const [isAddDeviceOpen, setIsAddDeviceOpen] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceMac, setNewDeviceMac] = useState('');
  const [newDeviceTech, setNewDeviceTech] = useState('');
  const [newDeviceNotes, setNewDeviceNotes] = useState('');
  const [isAddingDevice, setIsAddingDevice] = useState(false);
  const [deviceActionFeedback, setDeviceActionFeedback] = useState<FeedbackMessage | null>(null);

  // Revoke device modal
  const [deviceToDelete, setDeviceToDelete] = useState<{
    id: string;
    device_name?: string | null;
    mac_address?: string | null;
  } | null>(null);
  const [isDeletingDevice, setIsDeletingDevice] = useState(false);

  const handleAddDeviceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeviceName.trim() && !newDeviceMac.trim()) {
      setDeviceActionFeedback({ type: 'error', message: 'Either Device Name or MAC Address is required.' });
      return;
    }

    setIsAddingDevice(true);
    const res = await addAuthorizedDevice({
      device_name: newDeviceName.trim() || undefined,
      mac_address: newDeviceMac.trim() || undefined,
      assigned_technician: newDeviceTech.trim() || undefined,
      notes: newDeviceNotes.trim() || undefined,
    });
    setIsAddingDevice(false);

    if (res.success) {
      setIsAddDeviceOpen(false);
      setNewDeviceName('');
      setNewDeviceMac('');
      setNewDeviceTech('');
      setNewDeviceNotes('');
      setDeviceActionFeedback({ type: 'success', message: 'Workstation successfully authorized for IT Desk access.' });
    } else {
      setDeviceActionFeedback({ type: 'error', message: res.error || 'Failed to authorize workstation.' });
    }
    setTimeout(() => setDeviceActionFeedback(null), 5000);
  };

  const handleConfirmDeleteDevice = async () => {
    if (!deviceToDelete) return;
    setIsDeletingDevice(true);
    const res = await removeAuthorizedDevice(deviceToDelete.id);
    setIsDeletingDevice(false);
    setDeviceToDelete(null);

    if (res.success) {
      setDeviceActionFeedback({ type: 'success', message: 'Workstation access revoked.' });
    } else {
      setDeviceActionFeedback({ type: 'error', message: res.error || 'Failed to revoke device access.' });
    }
    setTimeout(() => setDeviceActionFeedback(null), 5000);
  };

  return (
    <div className="space-y-4">
      {/* Workstation Identity Card */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-[#936E3A]" />
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Local Workstation Hardware Identity
            </h2>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded">
            Zero-Login Active
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <span className="text-[11px] text-slate-500 block">MAC Address:</span>
            <strong className="text-slate-900 font-mono text-sm mt-0.5 block">{workstation.macAddress}</strong>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <span className="text-[11px] text-slate-500 block">Device Name (Hostname):</span>
            <strong className="text-slate-900 font-mono text-sm mt-0.5 block">{workstation.hostname}</strong>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <span className="text-[11px] text-slate-500 block">Active Technician:</span>
            <strong className="text-[#936E3A] text-sm mt-0.5 block">{workstation.activeEmployee}</strong>
          </div>
        </div>
      </div>

      {/* Authorized IT Devices Table */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Authorized IT Department Workstations
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Only hardware registered here can access the IT Desk management portal.
            </p>
          </div>

          {isAdmin && (
            <button
              onClick={() => setIsAddDeviceOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C5A059] text-slate-950 text-xs font-bold hover:bg-[#B88D4B] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Authorize New Device</span>
            </button>
          )}
        </div>

        {deviceActionFeedback && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
              deviceActionFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-rose-50 text-rose-900 border border-rose-200'
            }`}
          >
            {deviceActionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            )}
            <span>{deviceActionFeedback.message}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-2 px-3">Device Name</th>
                <th className="py-2 px-3">MAC Address</th>
                <th className="py-2 px-3">Assigned Tech</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {authorizedDevices.map(d => (
                <tr key={d.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{d.device_name || 'Generic PC'}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{d.mac_address || '—'}</td>
                  <td className="py-2.5 px-3 text-slate-700">{d.assigned_technician || 'General IT'}</td>
                  <td className="py-2.5 px-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Authorized
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {isAdmin && d.assigned_technician !== 'Admin' && (
                      <button
                        onClick={() => setDeviceToDelete(d)}
                        className="text-xs text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                    {d.assigned_technician === 'Admin' && (
                      <span className="text-[10px] text-slate-400 italic">Primary Admin</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Authorized Device Modal */}
      <Modal
        isOpen={isAddDeviceOpen}
        onClose={() => setIsAddDeviceOpen(false)}
        title="Authorize New IT Device"
        subtitle="Grant IT Desk access to an approved machine"
      >
        <form onSubmit={handleAddDeviceSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Device Name (Hostname)
            </label>
            <input
              type="text"
              value={newDeviceName}
              onChange={e => setNewDeviceName(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Hardware MAC Address
            </label>
            <input
              type="text"
              value={newDeviceMac}
              onChange={e => setNewDeviceMac(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Assigned IT Technician
            </label>
            <input
              type="text"
              value={newDeviceTech}
              onChange={e => setNewDeviceTech(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsAddDeviceOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isAddingDevice}
              className="px-4 py-2 rounded-lg bg-[#C5A059] hover:bg-[#B88D4B] text-slate-950 text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isAddingDevice ? 'Saving...' : 'Authorize Device'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Revoke Authorized Device Modal */}
      <Modal
        isOpen={Boolean(deviceToDelete)}
        onClose={() => setDeviceToDelete(null)}
        title="Revoke Workstation Access"
        subtitle="Remove authorized IT device"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Confirm Revoke Access</span>
            </div>
            <p>
              Are you sure you want to revoke IT Desk access for:
              <br />
              <strong className="font-mono text-rose-900">
                {deviceToDelete?.device_name || 'Device'}{' '}
                {deviceToDelete?.mac_address ? `(${deviceToDelete.mac_address})` : ''}
              </strong>
              ?
            </p>
            <p className="text-[11px] text-rose-800">
              This computer will no longer be permitted to launch or use the IT Desk application.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              onClick={() => setDeviceToDelete(null)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirmDeleteDevice}
              disabled={isDeletingDevice}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isDeletingDevice ? 'Revoking...' : 'Yes, Revoke Access'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
