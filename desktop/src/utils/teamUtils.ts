import { Employee } from '../types';

/**
 * Checks whether an Employee record is currently active, handling boolean or numeric DB flags.
 */
export const isEmployeeActive = (e: Employee): boolean => {
  const raw = e as unknown as Record<string, unknown>;
  return Boolean(e.isActive) && raw.isActive !== 0 && raw.is_active !== 0 && raw.isActive !== false && raw.is_active !== false;
};

/**
 * Checks whether an Employee record belongs to the IT department or holds an IT support/admin role.
 */
export const isItMember = (e: Employee): boolean => {
  const dept = (e.department || '').trim().toLowerCase();
  const role = (e.role || '').toLowerCase();
  const isItDept =
    dept === 'it' ||
    dept === 'it department' ||
    dept === 'it management' ||
    dept.startsWith('it ') ||
    dept.includes('information technology') ||
    dept.includes('information systems');
  const isItRole =
    role.includes('it ') ||
    role.startsWith('it') ||
    role.includes('support') ||
    role.includes('technician') ||
    role.includes('helpdesk') ||
    role.includes('software') ||
    role.includes('admin');
  return (isItDept || isItRole) && !dept.includes('quality') && !dept.includes('audit') && !dept.includes('security');
};
