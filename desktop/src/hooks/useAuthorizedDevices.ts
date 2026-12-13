import { useState, useCallback } from 'react';
import { AuthorizedDevice, DeviceVerifyResult, WorkstationInfo } from '../types';
import { getApiBaseUrl } from '../services/apiClient';

export interface UseAuthorizedDevicesOptions {
  getAuthHeaders: () => Record<string, string>;
  workstation: WorkstationInfo;
  onTechnicianDetected?: (technician: string) => void;
}

export interface UseAuthorizedDevicesResult {
  authorizedDevices: AuthorizedDevice[];
  authorizationStatus: DeviceVerifyResult | null;
  fetchAuthorizedDevices: () => Promise<void>;
  checkDeviceAuthorization: (hostname?: string, mac?: string) => Promise<DeviceVerifyResult>;
  addAuthorizedDevice: (device: {
    device_name?: string;
    mac_address?: string;
    assigned_technician?: string;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  removeAuthorizedDevice: (deviceId: string) => Promise<{ success: boolean; error?: string }>;
  authorizeCurrentWorkstation: () => Promise<{ success: boolean; error?: string }>;
}

export const useAuthorizedDevices = (options: UseAuthorizedDevicesOptions): UseAuthorizedDevicesResult => {
  const { getAuthHeaders, workstation, onTechnicianDetected } = options;
  const [authorizedDevices, setAuthorizedDevices] = useState<AuthorizedDevice[]>([]);
  const [authorizationStatus, setAuthorizationStatus] = useState<DeviceVerifyResult | null>(null);

  // Fetch authorized devices list
  const fetchAuthorizedDevices = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/authorized-devices`, { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setAuthorizedDevices(data);
        }
      }
    } catch {}
  }, [getAuthHeaders]);

  // Verify authorization for current workstation
  const checkDeviceAuthorization = useCallback(async (
    hostname?: string,
    mac?: string
  ): Promise<DeviceVerifyResult> => {
    const host = hostname !== undefined ? hostname : workstation.hostname;
    const macAddr = mac !== undefined ? mac : workstation.macAddress;

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/authorized-devices/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostname: host, mac_address: macAddr })
      });
      if (res.ok) {
        const data: DeviceVerifyResult = await res.json();
        setAuthorizationStatus(data);
        if (data.device && data.device.assigned_technician && onTechnicianDetected) {
          onTechnicianDetected(data.device.assigned_technician);
        }
        return data;
      }
    } catch {}

    const fallback: DeviceVerifyResult = {
      is_authorized: true,
      status: 'authorized',
      message: 'LAN Offline mode'
    };
    setAuthorizationStatus(fallback);
    return fallback;
  }, [workstation.hostname, workstation.macAddress, onTechnicianDetected]);

  // Add authorized device
  const addAuthorizedDevice = useCallback(async (device: {
    device_name?: string;
    mac_address?: string;
    assigned_technician?: string;
    notes?: string;
  }) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/authorized-devices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(device)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { success: false, error: err.detail || 'Failed to add authorized device' };
      }
      await fetchAuthorizedDevices();
      await checkDeviceAuthorization();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while adding device' };
    }
  }, [getAuthHeaders, fetchAuthorizedDevices, checkDeviceAuthorization]);

  // Remove authorized device
  const removeAuthorizedDevice = useCallback(async (deviceId: string) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/authorized-devices/${deviceId}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { success: false, error: err.detail || 'Failed to remove device' };
      }
      await fetchAuthorizedDevices();
      await checkDeviceAuthorization();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while removing device' };
    }
  }, [getAuthHeaders, fetchAuthorizedDevices, checkDeviceAuthorization]);

  // 1-click authorize current workstation
  const authorizeCurrentWorkstation = useCallback(async () => {
    return addAuthorizedDevice({
      device_name: workstation.hostname,
      mac_address: workstation.macAddress,
      assigned_technician: workstation.activeEmployee,
      notes: 'Current Workstation'
    });
  }, [addAuthorizedDevice, workstation.hostname, workstation.macAddress, workstation.activeEmployee]);

  return {
    authorizedDevices,
    authorizationStatus,
    fetchAuthorizedDevices,
    checkDeviceAuthorization,
    addAuthorizedDevice,
    removeAuthorizedDevice,
    authorizeCurrentWorkstation,
  };
};
