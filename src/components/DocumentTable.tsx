import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  FileImage,
  FileText,
  Loader2,
  Minus,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DocuFlowDocument, DocuFlowFolder, WorkspaceView } from '../types/docuflow';
import { formatBytes, formatShortDate, getFileCategory } from '../lib/format';

interface DocumentTableProps {
  documents: DocuFlowDocument[];
  folders: DocuFlowFolder[];
  loading: boolean;
  activeView: WorkspaceView;
  hasActiveSearch: boolean;
  onSelectDocument: (doc: DocuFlowDocument) => void;
  onToggleStar: (doc: DocuFlowDocument) => Promise<void>;
  onOpenShare: (doc: DocuFlowDocument) => void;
  onMoveToTrash: (doc: DocuFlowDocument) => Promise<void>;
  onRestoreFromTrash: (doc: DocuFlowDocument) => Promise<void>;
  onDeletePermanent: (doc: DocuFlowDocument) => Promise<void>;
  onOpenUpload: () => void;
  onCreateSamplePdf: () => Promise<void>;
  creatingSample: boolean;
}

function renderTypeIcon(mimeType: string, extension: string) {
  const category = getFileCategory(mimeType, extension);
  if (category === 'pdf') {
    return <FileText className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />;
  }
  if (category === 'image') {
    return <FileImage className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />;
  }
  return <FileCode2 className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400" />;
}

function renderOcrState(status: DocuFlowDocument['ocrStatus']) {
  switch (status) {
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          Extracted
        </span>
      );
    case 'processing':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          Processing
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-red-700 dark:text-red-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Minus className="h-3.5 w-3.5 shrink-0" />
          Pending
        </span>
      );
  }
}

export function DocumentTable({
  documents,
  folders,
  loading,
  activeView,
  hasActiveSearch,
  onSelectDocument,
  onToggleStar,
  onOpenShare,
  onMoveToTrash,
  onRestoreFromTrash,
  onDeletePermanent,
  onOpenUpload,
  onCreateSamplePdf,
  creatingSample,
}: DocumentTableProps) {
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));

  if (loading) {
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex h-11 items-center gap-4 px-4">
              <div className="h-4 w-4 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-56 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="ml-auto h-3.5 w-24 rounded bg-slate-100 dark:bg-slate-800/80" />
              <div className="h-3.5 w-16 rounded bg-slate-100 dark:bg-slate-800/80" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <FileText className="h-5 w-5" />
        </div>
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          {hasActiveSearch
            ? 'No matching documents'
            : activeView === 'trash'
              ? 'Trash is empty'
              : activeView === 'shared'
                ? 'No shared documents yet'
                : activeView === 'starred'
                  ? 'No starred documents'
                  : 'No documents in this view'}
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          {hasActiveSearch
            ? 'Try adjusting your search keywords or clearing the file format filter.'
            : activeView === 'shared'
              ? 'Documents shared with you via email invite or link will appear here.'
              : activeView === 'trash'
                ? 'Trashed documents appear here so you can restore or permanently remove them.'
                : 'Upload a PDF, scanned image, or Markdown file to extract OCR text, generate AI summaries, and track versions.'}
        </p>
        {!hasActiveSearch && activeView !== 'trash' && activeView !== 'shared' && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              Upload Document
            </button>
            <button
              type="button"
              onClick={onCreateSamplePdf}
              disabled={creatingSample}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              {creatingSample ? 'Creating sample PDF...' : 'Load Sample Agreement PDF'}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
            <th className="py-2.5 pl-4 pr-3">Document</th>
            <th className="hidden px-3 py-2.5 md:table-cell">
              {activeView === 'shared' ? 'Shared By / Access' : 'Folder'}
            </th>
            <th className="hidden px-3 py-2.5 sm:table-cell">Format & Size</th>
            <th className="px-3 py-2.5">Version</th>
            <th className="hidden px-3 py-2.5 lg:table-cell">OCR Status</th>
            <th className="hidden px-3 py-2.5 xl:table-cell">Updated</th>
            <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
          {documents.map((doc) => {
            const folderName = doc.folderId ? folderMap.get(doc.folderId) : null;
            const isShared = Boolean(doc.sharedRole);

            return (
              <tr
                key={doc.id}
                onClick={() => onSelectDocument(doc)}
                className="h-11 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <td className="max-w-[260px] py-2 pl-4 pr-3">
                  <div className="flex items-center gap-2.5">
                    {renderTypeIcon(doc.mimeType, doc.fileExtension)}
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {doc.title}
                      </div>
                      {doc.summary?.documentType && (
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {doc.summary.documentType}
                        </div>
                      )}
                    </div>
                  </div>
                </td>

                <td className="hidden px-3 py-2 text-xs text-slate-600 md:table-cell dark:text-slate-400">
                  {isShared ? (
                    <span>
                      {doc.ownerName}
                      <span aria-hidden="true"> · </span>
                      <span className="capitalize">{doc.sharedRole}</span>
                    </span>
                  ) : (
                    <span>{folderName || 'Unfiled'}</span>
                  )}
                </td>

                <td className="hidden px-3 py-2 font-mono text-xs tabular-nums text-slate-600 sm:table-cell dark:text-slate-400">
                  <span>{doc.fileExtension.toUpperCase()}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{formatBytes(doc.sizeBytes)}</span>
                </td>

                <td className="px-3 py-2 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  v{doc.currentVersionNumber}
                </td>

                <td className="hidden px-3 py-2 lg:table-cell">
                  {renderOcrState(doc.ocrStatus)}
                </td>

                <td className="hidden px-3 py-2 font-mono text-xs tabular-nums text-slate-500 xl:table-cell dark:text-slate-400">
                  {formatShortDate(doc.updatedAt)}
                </td>

                <td
                  className="py-2 pl-3 pr-4 text-right"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="inline-flex items-center justify-end gap-1">
                    {!doc.trashed ? (
                      <>
                        {!isShared && (
                          <button
                            type="button"
                            onClick={() => onToggleStar(doc)}
                            aria-label={doc.starred ? 'Remove star' : 'Star document'}
                            className={`rounded-md p-1.5 transition-colors ${
                              doc.starred
                                ? 'text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            <Star
                              className="h-4 w-4"
                              fill={doc.starred ? 'currentColor' : 'none'}
                            />
                          </button>
                        )}
                        {!isShared && (
                          <button
                            type="button"
                            onClick={() => onOpenShare(doc)}
                            aria-label={`Share ${doc.title}`}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Share2 className="h-4 w-4" />
                          </button>
                        )}
                        {!isShared && (
                          <button
                            type="button"
                            onClick={() => onMoveToTrash(doc)}
                            aria-label={`Move ${doc.title} to trash`}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestoreFromTrash(doc)}
                          aria-label={`Restore ${doc.title}`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePermanent(doc)}
                          aria-label={`Delete ${doc.title} permanently`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
