import { Employee } from '../types';

export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-admin',
    name: 'Admin',
    role: 'IT Administrator & Lead',
    department: 'IT Department',
    avatarInitials: 'AD',
    macAddress: '00:00:00:00:00:00',
    isActive: true,
    assignedTasksCount: 0,
    completedThisWeek: 0,
  },
];
