import React from 'react';
import { TaskStatus, Priority } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

export const StatusBadge: React.FC<{ status: TaskStatus; isRunning?: boolean; size?: 'sm' | 'md' }> = ({ 
  status, 
  isRunning,
  size = 'md'
}) => {
  const { tStatus } = useLanguage();
  const pad = size === 'sm' ? 'px-1.5 py-0.2 text-[10px]' : 'px-2 py-0.5 text-[11px]';
  const dotSize = size === 'sm' ? 'w-1 h-1' : 'w-1.5 h-1.5';

  switch (status) {
    case 'New':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded font-semibold bg-[#FAF5EB] text-[#8C6228] border border-[#DFC58E] whitespace-nowrap ${pad}`}>
          <span className={`${dotSize} rounded-full bg-[#C5A059] shrink-0`} />
          <span>{tStatus('New')}</span>
        </span>
      );
    case 'In Progress':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 whitespace-nowrap ${pad}`}>
          <span className={`${dotSize} rounded-full bg-blue-600 shrink-0 ${isRunning ? 'animate-ping' : ''}`} />
          <span>{tStatus('In Progress')}</span>
        </span>
      );
    case 'On Hold':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap ${pad}`}>
          <span className={`${dotSize} rounded-full bg-slate-500 shrink-0`} />
          <span>{tStatus('On Hold')}</span>
        </span>
      );
    case 'Completed':
      return (
        <span className={`inline-flex items-center gap-1.5 rounded font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap ${pad}`}>
          <span className={`${dotSize} rounded-full bg-emerald-600 shrink-0`} />
          <span>{tStatus('Completed')}</span>
        </span>
      );
    default:
      return null;
  }
};

export const PriorityBadge: React.FC<{ priority: Priority }> = ({ priority }) => {
  const { tPriority } = useLanguage();
  switch (priority) {
    case 'Urgent':
      return (
        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
          {tPriority('Urgent')}
        </span>
      );
    case 'High':
      return (
        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
          {tPriority('High')}
        </span>
      );
    case 'Normal':
    case 'Medium':
    case 'Low':
      return (
        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-medium uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
          {tPriority('Normal')}
        </span>
      );
    default:
      return null;
  }
};
