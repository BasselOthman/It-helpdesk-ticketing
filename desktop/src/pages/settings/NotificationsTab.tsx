import React, { useState } from 'react';
import { Bell, Volume2, VolumeX, CheckCheck, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useLanguage } from '../../context/LanguageContext';
import { playNotificationChime } from '../../utils/sound';

export const NotificationsTab: React.FC = () => {
  const {
    isNotificationSoundMuted,
    setNotificationSoundMuted,
    unreadNotificationsCount,
    acknowledgeAllNotifications,
  } = useApp();

  const { language, isRTL } = useLanguage();
  const isArabic = language === 'ar';
  const [ackFeedback, setAckFeedback] = useState(false);

  const handleAcknowledgeAll = async () => {
    await acknowledgeAllNotifications();
    setAckFeedback(true);
    setTimeout(() => setAckFeedback(false), 3000);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-lg border border-slate-200 shadow-2xs space-y-5">
        <div className={`flex items-center justify-between pb-3 border-b border-slate-100 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <div className={`flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <Bell className="w-4 h-4 text-[#C5A059]" />
            <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              {isArabic ? 'إعدادات جرس الإشعارات والصوت' : 'Notification Bell & Alert Sound'}
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
              isNotificationSoundMuted
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {isNotificationSoundMuted ? (
              <>
                <VolumeX className="w-3 h-3 text-rose-600" />
                <span>{isArabic ? 'الصوت مكتوم' : 'Sound Muted'}</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3 h-3 text-emerald-600" />
                <span>{isArabic ? 'التنبيه الصوتي مفعل' : 'Alert Sound Enabled'}</span>
              </>
            )}
          </span>
        </div>

        {/* Sound Mute Toggle */}
        <div className={`p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${isRTL ? 'sm:flex-row-reverse' : ''}`}>
          <div className="space-y-1">
            <h3 className="text-xs font-bold text-slate-900">
              {isArabic ? 'كتم صوت تنبيهات التذاكر الجديدة' : 'Mute Incoming Ticket Alert Sound'}
            </h3>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {isArabic
                ? 'عند تفعيل كتم الصوت، ستستمر الإشعارات بالظهور في جرس التنبيهات وعلى الشاشة بدون إصدار صوت تنبيه.'
                : 'When muted, new ticket alerts still appear in the Notification Bell and toast card without playing an audio chime.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isNotificationSoundMuted && (
              <button
                type="button"
                onClick={playNotificationChime}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                {isArabic ? 'تجربة الصوت' : 'Test Sound'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotificationSoundMuted(!isNotificationSoundMuted)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer shadow-2xs ${
                isNotificationSoundMuted
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {isNotificationSoundMuted ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{isArabic ? 'إلغاء الكتم (تشغيل)' : 'Unmute Sound'}</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>{isArabic ? 'كتم الصوت' : 'Mute Sound'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Acknowledge All Pending Notifications */}
        <div className={`p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${isRTL ? 'sm:flex-row-reverse' : ''}`}>
          <div className="space-y-1">
            <div className={`flex items-center gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <h3 className="text-xs font-bold text-slate-900">
                {isArabic ? 'تأكيد استلام كافة الإشعارات المعلقة' : 'Acknowledge All Pending Notifications'}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-100 text-amber-900 border border-amber-200 ltr-text">
                {unreadNotificationsCount} {isArabic ? 'غير مقروء' : 'unread'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {isArabic
                ? 'تأكيد كافة التنبيهات غير المقروءة لهذا الجهاز دفعة واحدة (لا يؤثر على الأجهزة الأخرى أو حالة التذاكر).'
                : 'Clear all unacknowledged alerts for this workstation in one click without affecting other IT machines or ticket statuses.'}
            </p>
          </div>

          <button
            type="button"
            disabled={unreadNotificationsCount === 0}
            onClick={handleAcknowledgeAll}
            className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#C5A059] hover:bg-[#B88D4B] disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition-all cursor-pointer shadow-2xs shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>{isArabic ? 'تأكيد الكل' : 'Acknowledge All'}</span>
          </button>
        </div>

        {ackFeedback && (
          <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {isArabic
                ? 'تم تأكيد استلام كافة الإشعارات لهذا الجهاز بنجاح.'
                : 'All pending notifications have been acknowledged for this workstation.'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
