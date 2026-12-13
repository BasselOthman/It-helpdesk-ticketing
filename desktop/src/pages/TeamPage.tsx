import React from 'react';
import { ShieldCheck, Plus, Laptop, Lock, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isEmployeeActive, isItMember } from '../utils/teamUtils';

export const TeamPage: React.FC = () => {
  const { employees, tasks, setCurrentScreen, workstation, isAdmin, session } = useApp();

  const currentUserName = session?.user.name || workstation.activeEmployee;

  const itMembers = employees.filter(e => isItMember(e) && isEmployeeActive(e));

  // Order administrators/leads first, then alphabetically by name
  const isRoleAdmin = (role?: string) => (role || '').toLowerCase().includes('admin');
  const sortedEmployees = [...itMembers].sort((a, b) => {
    const aAdmin = isRoleAdmin(a.role);
    const bAdmin = isRoleAdmin(b.role);
    if (aAdmin && !bAdmin) return -1;
    if (!aAdmin && bAdmin) return 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="p-10 space-y-8 max-w-5xl mx-auto overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">IT Department Team</h1>
          <p className="text-sm text-text-secondary mt-1">
            {itMembers.length === 1 
              ? '1 authorized IT department member managing operations.' 
              : `${itMembers.length} authorized IT department members managing operations.`}
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={() => setCurrentScreen('settings')}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#C5A059] hover:bg-[#B88D4B] active:bg-[#936E3A] text-slate-950 text-xs font-bold shadow-[0_2px_12px_rgba(197,160,89,0.3)] transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Authorize IT Device (MAC)</span>
          </button>
        )}
      </div>

      {/* Admin Security Banner */}
      <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DFC58E]/70 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0B111F] text-[#C5A059] border border-[#C5A059]/40 flex items-center justify-center font-bold text-xs shadow-xs">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900">Hardware-Locked Workstation Access</h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Workstation identity is locked to physical hardware (MAC: <code className="font-mono font-bold text-[#936E3A]">{workstation.macAddress}</code>). Random switching is strictly disabled.
            </p>
          </div>
        </div>

        <button
          onClick={() => setCurrentScreen('settings')}
          className="text-xs font-bold text-[#936E3A] hover:text-[#70532C] flex items-center gap-1 hover:underline shrink-0"
        >
          <span>Manage Access</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Team Member Cards */}
      <div className="grid grid-cols-2 gap-6">
        {sortedEmployees.map(member => {
          const isCurrentActive = currentUserName === member.name;
          const isAdminMember = isRoleAdmin(member.role) || (isCurrentActive && isAdmin);
          const assigned = tasks.filter(t => (t.handledBy === member.name || t.assignedTo === member.name) && t.status !== 'Completed');
          const activeWorking = tasks.find(t => t.activeEmployeeName === member.name && t.isTimerRunning);

          return (
            <div
              key={member.id}
              className={`bg-white rounded-2xl border p-6 shadow-xs space-y-5 transition-all ${
                isAdminMember
                  ? 'border-blue-200/90 shadow-[0_2px_12px_rgba(59,130,246,0.06)]'
                  : isCurrentActive 
                    ? 'border-primary ring-2 ring-primary/10' 
                    : 'border-border hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-base shadow-xs ${
                    isAdminMember
                      ? 'bg-[#0B111F] text-[#C5A059] border border-[#C5A059]/40'
                      : 'bg-[#FAF5EB] text-[#936E3A] border border-[#DFC58E]'
                  }`}>
                    {member.avatarInitials}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-text-primary">{member.name}</h3>
                      {isAdminMember && (
                        <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF5EB] text-[#936E3A] border border-[#DFC58E]">
                          <ShieldCheck className="w-3 h-3 text-[#C5A059]" />
                          <span>IT Admin</span>
                        </span>
                      )}
                      {isCurrentActive && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                          This Workstation
                        </span>
                      )}
                    </div>
                    <p className={`text-xs mt-0.5 font-medium ${isAdminMember ? 'text-blue-800 font-semibold' : 'text-text-secondary'}`}>
                      {isAdminMember ? 'IT Administrator & Lead' : (member.role || 'IT Support Specialist')}
                    </p>
                  </div>
                </div>

                {isCurrentActive ? (
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>Your Workstation</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-border/80 text-text-secondary text-xs font-medium shrink-0">
                    <span className={`w-1.5 h-1.5 rounded-full ${activeWorking ? 'bg-amber-500' : 'bg-slate-400'}`} />
                    <span>{activeWorking ? 'In Session' : 'Standby'}</span>
                  </div>
                )}
              </div>

              {/* Status */}
              <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-border/60 text-xs">
                {activeWorking ? (
                  <div className="flex items-center gap-2 text-amber-700 font-medium">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                    <span className="truncate">Working on {activeWorking.ticketCode || `#${activeWorking.taskNumber}`}: {activeWorking.title}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-emerald-700 font-medium">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>Available / Standby</span>
                  </div>
                )}
              </div>

              {/* Workload Stats */}
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border/80 text-xs">
                <div>
                  <span className="text-text-secondary block">Active Tasks:</span>
                  <strong className="text-text-primary text-sm mt-0.5 block">{assigned.length} tasks</strong>
                </div>
                <div>
                  <span className="text-text-secondary block">Completed:</span>
                  <strong className="text-emerald-600 text-sm mt-0.5 block">{member.completedThisWeek || 0} tasks</strong>
                </div>
              </div>
            </div>
          );
        })}

        {/* Empty placeholder card to invite Admin to add devices when only Admin is present */}
        {sortedEmployees.length === 1 && isAdmin && (
          <div
            onClick={() => setCurrentScreen('settings')}
            className="border-2 border-dashed border-slate-300 hover:border-primary rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all hover:bg-blue-50/30 group"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-primary-light text-slate-400 group-hover:text-primary flex items-center justify-center mb-3 transition-colors">
              <Laptop className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-text-primary group-hover:text-primary transition-colors">
              Add IT Workstation
            </h3>
            <p className="text-xs text-text-secondary max-w-xs mt-1">
              Register new team members by Hardware MAC Address and Device Name in Settings.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
