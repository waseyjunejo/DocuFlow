import { useRef, useState } from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import type { DocuFlowDocument, DocuFlowFolder } from '../types/docuflow';
import { formatBytes, isSupportedFile } from '../lib/format';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  folders: DocuFlowFolder[];
  defaultFolderId: string | null;
  targetDocument?: DocuFlowDocument | null;
  onUpload: (params: {
    file: File;
    title: string;
    folderId: string | null;
    changeNote: string;
    autoAnalyze: boolean;
  }) => Promise<void>;
}

export function UploadModal({
  open,
  onClose,
  folders,
  defaultFolderId,
  targetDocument,
  onUpload,
}: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string>(defaultFolderId || '');
  const [changeNote, setChangeNote] = useState('');
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isNewVersion = Boolean(targetDocument);

  function handleFilePicked(file: File | undefined) {
    if (!file) return;
    if (!isSupportedFile(file)) {
      setError('Supported formats: PDF, PNG, JPEG, WebP, Markdown (.md), and text (.txt, .csv, .json).');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('File exceeds the 25 MB limit.');
      return;
    }
    setError(null);
    setSelectedFile(file);
    if (!isNewVersion && !title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile || submitting) return;
    if (!isNewVersion && !title.trim()) {
      setError('Please provide a document title.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onUpload({
        file: selectedFile,
        title: isNewVersion ? targetDocument!.title : title.trim(),
        folderId: folderId || null,
        changeNote: changeNote.trim() || (isNewVersion ? `Version ${targetDocument!.currentVersionNumber + 1}` : 'Initial upload'),
        autoAnalyze,
      });
      setSelectedFile(null);
      setTitle('');
      setChangeNote('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
        onClick={() => !submitting && onClose()}
      />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {isNewVersion
                ? `Upload New Version (v${targetDocument!.currentVersionNumber + 1})`
                : 'Upload Document'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isNewVersion
                ? `Adding a new revision to "${targetDocument!.title}"`
                : 'PDFs, scanned images, and Markdown or text files up to 25 MB'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close upload dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFilePicked(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-center transition-colors ${
              dragOver
                ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-slate-600'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.txt,.csv,.json,application/pdf,image/png,image/jpeg,image/webp,text/*"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0])}
            />
            <FileUp className="mb-2 h-6 w-6 text-blue-600 dark:text-blue-400" />
            {selectedFile ? (
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {selectedFile.name}
                </p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {formatBytes(selectedFile.size)} · Click to replace
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Drop file here or click to browse
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  PDF · PNG · JPEG · WebP · Markdown · TXT
                </p>
              </div>
            )}
          </div>

          {!isNewVersion && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Document Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  placeholder="Quarterly Compliance Report"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Folder
                </label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Unfiled</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Version Note
            </label>
            <input
              type="text"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              maxLength={400}
              placeholder={isNewVersion ? 'Updated clauses in section 3' : 'Initial upload'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoAnalyze}
              onChange={(e) => setAutoAnalyze(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Run Gemini OCR extraction & AI summary automatically
          </label>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedFile || submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              {submitting ? 'Uploading...' : isNewVersion ? 'Save Version' : 'Upload File'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
