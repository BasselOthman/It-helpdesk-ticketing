import { Task } from '../types';

/**
 * Formats total duration seconds into readable HH:MM:SS
 * e.g., 4532 -> "01:15:32"
 */
export function formatDurationHMS(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (num: number) => num.toString().padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Formats duration into a compact human-friendly string
 * e.g., 75 minutes -> "1h 15m", 30 minutes -> "30m"
 */
export function formatDurationHuman(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds === 0) return '0m';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes > 0 ? `${minutes}m` : ''}`.trim();
  }
  return `${minutes}m`;
}

/**
 * Formats date string to friendly readable date
 */
export function formatDate(dateString?: string): string {
  if (!dateString) return '—';
  return dateString;
}

/**
 * Priority rank for sorting:
 * 1: Urgent
 * 2: High
 * 3: Normal / Medium / Low
 * 4: Other
 */
export function getUrgencyRank(priority?: string): number {
  const p = (priority || '').trim().toLowerCase();
  if (p === 'urgent') return 1;
  if (p === 'high') return 2;
  if (p === 'normal' || p === 'medium' || p === 'low') return 3;
  return 4;
}

/**
 * Sorts tickets strictly by urgency:
 * Urgent (first) -> High (second) -> Normal (third),
 * with newest tickets first for equal urgency.
 */
export function sortTasksByUrgency(taskList: Task[]): Task[] {
  return [...taskList].sort((a, b) => {
    const rankA = getUrgencyRank(a.priority);
    const rankB = getUrgencyRank(b.priority);
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    const numA = typeof a.taskNumber === 'number' ? a.taskNumber : parseInt(String(a.taskNumber || 0), 10) || 0;
    const numB = typeof b.taskNumber === 'number' ? b.taskNumber : parseInt(String(b.taskNumber || 0), 10) || 0;
    return numB - numA;
  });
}

