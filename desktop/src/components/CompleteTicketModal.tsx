import React, { useState, useRef, useEffect } from 'react';
import { Paperclip, X, Loader2, FileText } from 'lucide-react';
import { Modal } from './common/Modal';
import { useApp, getApiBaseUrl } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';

export interface ResolutionAttachmentData {
  filename: string;
  path: string;
}

interface CompleteTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (resolutionNotes: string, attachment: ResolutionAttachmentData | null) => void;
  handledByName?: string;
}

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

export const CompleteTicketModal: React.FC<CompleteTicketModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  handledByName,
}) => {
  const { getAuthHeaders } = useApp();
  const { language, t } = useLanguage();

  const [resolutionNotes, setResolutionNotes] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadedAttachment, setUploadedAttachment] = useState<ResolutionAttachmentData | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const revokePreview = (url: string | null) => {
    if (url) {
      URL.revokeObjectURL(url);
    }
  };

  const resetAttachment = () => {
    revokePreview(previewUrl);
    setAttachmentFile(null);
    setPreviewUrl(null);
    setUploadedAttachment(null);
    setUploadError(null);
    setIsUploading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    setResolutionNotes('');
    resetAttachment();
    onClose();
  };

  useEffect(() => {
    return () => {
      revokePreview(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_ATTACHMENT_BYTES) {
      setUploadError(
        language === 'ar'
          ? 'حجم الملف يتجاوز الحد الأقصى المسموح (15 ميجابايت).'
          : 'File size exceeds maximum limit of 15 MB.'
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    revokePreview(previewUrl);
    const localPreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;

    setAttachmentFile(file);
    setPreviewUrl(localPreview);
    setUploadedAttachment(null);
    setUploadError(null);
    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${getApiBaseUrl()}/api/tasks/upload`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.detail ||
            (language === 'ar' ? 'فشل رفع الملف إلى الخادم.' : 'Failed to upload attachment to server.')
        );
      }

      const data = await res.json();
      setUploadedAttachment({
        filename: data.original_name || file.name || data.filename,
        path: data.url || `/api/uploads/${data.filename}`,
      });
    } catch (err: any) {
      revokePreview(localPreview);
      setPreviewUrl(null);
      setAttachmentFile(null);
      setUploadedAttachment(null);
      setUploadError(
        err?.message || (language === 'ar' ? 'خطأ أثناء رفع الملف' : 'Error uploading file')
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = () => {
    if (!resolutionNotes.trim() || isUploading) return;
    onConfirm(resolutionNotes.trim(), uploadedAttachment);
    setResolutionNotes('');
    resetAttachment();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('dialog.complete_title')}
      subtitle={t('dialog.complete_desc')}
    >
      <div className="space-y-4">
        {handledByName && (
          <div>
            <label className="block text-xs font-semibold text-slate-900 mb-1">
              {t('ticket.handled_by')}
            </label>
            <div className="p-2.5 rounded-xl bg-[#F8FAFD] border border-[#E8ECF2] text-xs font-bold text-slate-900">
              {handledByName}
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {t('ticket.resolution')} <span className="text-rose-500">*</span>
          </label>
          <textarea
            value={resolutionNotes}
            onChange={e => setResolutionNotes(e.target.value)}
            placeholder={t('ticket.resolution_placeholder')}
            rows={4}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#C5A059] focus:bg-white resize-none"
          />
        </div>

        {/* Optional Picture / File Attachment (matches ticket upload UX) */}
        <div className="space-y-2">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,.pdf,.txt,.log,.docx,.xlsx,.csv,.zip"
          />

          {!attachmentFile ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 hover:border-slate-400 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5 text-slate-500" />
              <span>{t('ticket.resolution_attachment')}</span>
            </button>
          ) : (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={attachmentFile.name}
                      className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span className="font-medium truncate">{attachmentFile.name}</span>
                  <span className="text-[11px] text-slate-500 shrink-0 ltr-text">
                    ({Math.max(1, Math.round(attachmentFile.size / 1024))} KB)
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isUploading && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#936E3A]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('ticket.uploading_file')}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={resetAttachment}
                    className="text-slate-400 hover:text-rose-600 p-0.5 rounded cursor-pointer transition-colors"
                    title={t('ticket.remove_file')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {uploadError && (
            <p className="text-[11px] text-rose-600 font-medium">{uploadError}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
          >
            {t('action.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!resolutionNotes.trim() || isUploading}
            className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
          >
            {t('action.complete')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
