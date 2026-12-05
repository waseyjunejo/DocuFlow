import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  FileText,
  History,
  Loader2,
  MessageSquare,
  RotateCcw,
  ScanText,
  Send,
  Share2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  askDocumentQuestion,
  runOcrExtraction,
  runSummarize,
} from '../lib/api';
import {
  appendDocumentMessage,
  restoreDocumentVersion,
  updateDocumentIntelligence,
  updateDocumentMetadata,
} from '../lib/firestoreService';
import { formatBytes, formatTimestamp } from '../lib/format';
import type {
  DocuFlowDocument,
  DocuFlowFolder,
  DocumentMessage,
  DocumentVersion,
} from '../types/docuflow';
import { DocumentPreviewCanvas } from './DocumentPreviewCanvas';

type InspectorTab = 'summary' | 'ocr' | 'qa' | 'versions';

interface DocumentInspectorProps {
  documentRecord: DocuFlowDocument;
  folders: DocuFlowFolder[];
  user: User;
  onBack: () => void;
  onOpenUploadVersion: () => void;
  onOpenShare: () => void;
  onNotify: (msg: string) => void;
}

export function DocumentInspector({
  documentRecord,
  folders,
  user,
  onBack,
  onOpenUploadVersion,
  onOpenShare,
  onNotify,
}: DocumentInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('summary');
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [messages, setMessages] = useState<DocumentMessage[]>([]);
  const [previewVersion, setPreviewVersion] = useState<DocumentVersion | null>(null);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(documentRecord.title);

  const [runningOcr, setRunningOcr] = useState(false);
  const [runningSummary, setRunningSummary] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [ocrSearch, setOcrSearch] = useState('');
  const [copiedOcr, setCopiedOcr] = useState(false);

  const [questionInput, setQuestionInput] = useState('');
  const [askingAi, setAskingAi] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);

  const isOwner = documentRecord.ownerId === user.uid;
  const canEdit = isOwner || documentRecord.sharedRole === 'editor';

  useEffect(() => {
    setTitleDraft(documentRecord.title);
  }, [documentRecord.title]);

  useEffect(() => {
    const docId = documentRecord.id;
    const versionsQ = query(
      collection(db, 'documents', docId, 'versions'),
      orderBy('versionNumber', 'desc'),
      limit(50)
    );
    const unsubVersions = onSnapshot(
      versionsQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocumentVersion);
        setVersions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `documents/${docId}/versions`)
    );

    const messagesQ = query(
      collection(db, 'documents', docId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const unsubMessages = onSnapshot(
      messagesQ,
      (snap) => {
        setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocumentMessage));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `documents/${docId}/messages`)
    );

    return () => {
      unsubVersions();
      unsubMessages();
    };
  }, [documentRecord.id]);

  const latestVersion = useMemo(() => {
    return (
      versions.find((v) => v.versionNumber === documentRecord.currentVersionNumber) ||
      versions[0] ||
      null
    );
  }, [versions, documentRecord.currentVersionNumber]);

  const activeVersion = previewVersion || latestVersion;
  const activeStorageFileId = activeVersion?.storageFileId || documentRecord.latestStorageFileId;
  const activeMimeType = activeVersion?.mimeType || documentRecord.mimeType;
  const activeOcrText =
    previewVersion && previewVersion.versionNumber !== documentRecord.currentVersionNumber
      ? previewVersion.ocrText
      : activeVersion?.ocrText || documentRecord.ocrTextPreview || '';

  const filteredOcrLines = useMemo(() => {
    if (!ocrSearch.trim()) return activeOcrText;
    const q = ocrSearch.toLowerCase();
    return activeOcrText
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q))
      .join('\n');
  }, [activeOcrText, ocrSearch]);

  const wordCount = useMemo(() => {
    const trimmed = activeOcrText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [activeOcrText]);

  async function handleSaveTitle() {
    setEditingTitle(false);
    const clean = titleDraft.trim();
    if (!clean || clean === documentRecord.title) {
      setTitleDraft(documentRecord.title);
      return;
    }
    await updateDocumentMetadata(documentRecord.id, { title: clean });
    onNotify('Document renamed.');
  }

  async function handleRunOcr() {
    if (!canEdit || runningOcr) return;
    setRunningOcr(true);
    setAiError(null);
    const targetVersion = activeVersion;
    const isLatest = !targetVersion || targetVersion.versionNumber === documentRecord.currentVersionNumber;

    try {
      if (isLatest) {
        await updateDocumentIntelligence({
          docId: documentRecord.id,
          ocrStatus: 'processing',
        });
      }
      const { ocrText } = await runOcrExtraction(activeStorageFileId, documentRecord.title);
      if (isLatest) {
        await updateDocumentIntelligence({
          docId: documentRecord.id,
          versionId: targetVersion?.id,
          ocrStatus: 'ready',
          ocrText,
        });
      } else if (targetVersion) {
        await updateDocumentIntelligence({
          docId: documentRecord.id,
          versionId: targetVersion.id,
          ocrText,
        });
      }
      onNotify('OCR text extraction completed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR extraction failed.';
      setAiError(msg);
      if (isLatest) {
        await updateDocumentIntelligence({
          docId: documentRecord.id,
          ocrStatus: 'error',
        }).catch(() => {});
      }
    } finally {
      setRunningOcr(false);
    }
  }

  async function handleGenerateSummary() {
    if (!canEdit || runningSummary) return;
    setRunningSummary(true);
    setAiError(null);
    try {
      const { summary } = await runSummarize(
        activeStorageFileId,
        activeOcrText,
        documentRecord.title
      );
      await updateDocumentIntelligence({
        docId: documentRecord.id,
        summary,
      });
      onNotify('AI document summary updated.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Summary generation failed.');
    } finally {
      setRunningSummary(false);
    }
  }

  async function handleSendQuestion(promptText?: string) {
    const q = (promptText ?? questionInput).trim();
    if (!q || askingAi) return;
    setAskingAi(true);
    setAiError(null);
    if (!promptText) setQuestionInput('');

    try {
      await appendDocumentMessage(documentRecord.id, 'user', q, user);
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const { answer } = await askDocumentQuestion(
        activeStorageFileId,
        activeOcrText,
        documentRecord.title,
        q,
        historyPayload
      );
      await appendDocumentMessage(documentRecord.id, 'assistant', answer, user);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to answer question.');
    } finally {
      setAskingAi(false);
    }
  }

  async function handleCopyOcr() {
    if (!activeOcrText) return;
    await navigator.clipboard.writeText(activeOcrText);
    setCopiedOcr(true);
    setTimeout(() => setCopiedOcr(false), 2000);
  }

  async function handleRestoreVersion(ver: DocumentVersion) {
    if (!canEdit || restoringVersionId) return;
    setRestoringVersionId(ver.id);
    try {
      const res = await restoreDocumentVersion(documentRecord, ver, user);
      setPreviewVersion(null);
      onNotify(`Restored v${ver.versionNumber} as v${res.versionNumber}.`);
    } finally {
      setRestoringVersionId(null);
    }
  }

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#0B1120]">
      {/* Inspector Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Library
          </button>

          <div className="min-w-0">
            {editingTitle && canEdit ? (
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => void handleSaveTitle()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(documentRecord.title);
                    setEditingTitle(false);
                  }
                }}
                autoFocus
                className="w-64 rounded border border-blue-500 bg-white px-2 py-0.5 font-display text-base font-semibold text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-slate-100"
              />
            ) : (
              <h1
                onClick={() => canEdit && setEditingTitle(true)}
                title={canEdit ? 'Click to rename' : documentRecord.title}
                className={`truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100 ${
                  canEdit ? 'cursor-pointer hover:text-blue-600 dark:hover:text-blue-400' : ''
                }`}
              >
                {documentRecord.title}
              </h1>
            )}
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                v{activeVersion?.versionNumber ?? documentRecord.currentVersionNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono uppercase">{documentRecord.fileExtension}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatBytes(activeVersion?.sizeBytes ?? documentRecord.sizeBytes)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isOwner
                  ? 'Owner'
                  : documentRecord.sharedRole === 'editor'
                    ? 'Editor Access'
                    : 'Viewer Access'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isOwner && (
            <select
              value={documentRecord.folderId || ''}
              onChange={(e) =>
                void updateDocumentMetadata(documentRecord.id, {
                  folderId: e.target.value || null,
                })
              }
              aria-label="Document folder"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="">Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}

          {canEdit && (
            <button
              type="button"
              onClick={onOpenUploadVersion}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              New Version
            </button>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={onOpenShare}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          )}
        </div>
      </header>

      {/* Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Preview Canvas */}
        <div className="flex min-h-[380px] flex-1 flex-col border-b border-slate-200 lg:border-b-0 lg:border-r dark:border-slate-800">
          {previewVersion && previewVersion.versionNumber !== documentRecord.currentVersionNumber && (
            <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              <span>
                Inspecting historical revision{' '}
                <strong className="font-mono">v{previewVersion.versionNumber}</strong> (Latest is{' '}
                <strong className="font-mono">v{documentRecord.currentVersionNumber}</strong>)
              </span>
              <button
                type="button"
                onClick={() => setPreviewVersion(null)}
                className="font-medium underline hover:no-underline whitespace-nowrap shrink-0"
              >
                Return to Latest
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1">
            <DocumentPreviewCanvas
              storageFileId={activeStorageFileId}
              mimeType={activeMimeType}
              fileExtension={documentRecord.fileExtension}
              title={documentRecord.title}
            />
          </div>
        </div>

        {/* Right Intelligence & Versions Inspector */}
        <aside className="flex w-full flex-col bg-white lg:w-[440px] xl:w-[480px] dark:bg-[#111827]">
          {/* Inspector Tabs */}
          <div className="flex border-b border-slate-200 px-3 pt-2 dark:border-slate-800">
            {(
              [
                { id: 'summary', label: 'AI Summary', icon: Sparkles },
                { id: 'ocr', label: 'OCR Text', icon: ScanText },
                { id: 'qa', label: 'Ask AI', icon: MessageSquare },
                { id: 'versions', label: 'Versions', icon: History },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                  {tab.id === 'versions' && versions.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      ({versions.length})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {aiError && (
            <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {aiError}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {/* TAB 1: AI SUMMARY */}
            {activeTab === 'summary' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Executive Summary
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Structured synthesis generated from document contents
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => void handleGenerateSummary()}
                      disabled={runningSummary}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {runningSummary ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Summarizing...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5" />
                          {documentRecord.summary ? 'Regenerate' : 'Generate Summary'}
                        </>
                      )}
                    </button>
                  )}
                </div>

                {documentRecord.summary ? (
                  <div className="space-y-5">
                    <div>
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Classification · {documentRecord.summary.documentType}
                      </p>
                      <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                        {documentRecord.summary.overview}
                      </p>
                    </div>

                    {documentRecord.summary.keyPoints.length > 0 && (
                      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                        <h3 className="mb-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Key Takeaways
                        </h3>
                        <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                          {documentRecord.summary.keyPoints.map((pt, idx) => (
                            <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                              <span className="mt-0.5 font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {documentRecord.summary.actionItems.length > 0 && (
                      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                        <h3 className="mb-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Action Items & Obligations
                        </h3>
                        <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                          {documentRecord.summary.actionItems.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2 leading-relaxed">
                              <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-5 text-center dark:border-slate-800 dark:bg-slate-900/50">
                    <FileText className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      No summary generated yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {canEdit
                        ? 'Click Generate Summary to extract the executive brief, key points, and action items.'
                        : 'Ask the document owner or an editor to generate the AI summary.'}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: OCR TEXT */}
            {activeTab === 'ocr' && (
              <div className="flex h-full flex-col space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Extracted Text (OCR)
                    </h2>
                    <p className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {wordCount.toLocaleString()} words · {activeOcrText.length.toLocaleString()} chars
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeOcrText && (
                      <button
                        type="button"
                        onClick={() => void handleCopyOcr()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedOcr ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void handleRunOcr()}
                        disabled={runningOcr}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {runningOcr ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Extracting...
                          </>
                        ) : (
                          <>
                            <ScanText className="h-3.5 w-3.5" />
                            {activeOcrText ? 'Re-run OCR' : 'Run OCR'}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {activeOcrText ? (
                  <>
                    <input
                      type="search"
                      value={ocrSearch}
                      onChange={(e) => setOcrSearch(e.target.value)}
                      placeholder="Filter extracted lines..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50/70 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200">
                      {filteredOcrLines || 'No matching lines found.'}
                    </pre>
                  </>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-5 text-center dark:border-slate-800 dark:bg-slate-900/50">
                    <ScanText className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      No OCR text extracted yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Run Gemini OCR to convert scanned pages, PDFs, or images into searchable text.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: ASK AI */}
            {activeTab === 'qa' && (
              <div className="flex h-full flex-col">
                <div className="mb-3">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Document Q&A
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ask specific questions grounded in this document's contents
                  </p>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                  {messages.length === 0 ? (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Suggested prompts
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {[
                          'What are the key deadlines or dates?',
                          'Summarize the main obligations and costs.',
                          'Are there any risks or termination clauses?',
                        ].map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => void handleSendQuestion(prompt)}
                            disabled={askingAi}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 dark:hover:text-blue-400"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'border-blue-200 bg-blue-50/70 text-slate-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-slate-100'
                            : 'border-slate-200 bg-slate-50/70 text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200'
                        }`}
                      >
                        <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {msg.role === 'user' ? msg.authorName : 'DocuFlow AI'}
                        </div>
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      </div>
                    ))
                  )}
                  {askingAi && (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                      Analyzing document...
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendQuestion();
                  }}
                  className="mt-4 flex items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800"
                >
                  <input
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Ask a question about this document..."
                    disabled={askingAi}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!questionInput.trim() || askingAi}
                    aria-label="Send question"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}

            {/* TAB 4: VERSION HISTORY */}
            {activeTab === 'versions' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Version History
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Inspect previous uploads or restore an earlier snapshot
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={onOpenUploadVersion}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload New
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {versions.map((ver) => {
                    const isCurrent = ver.versionNumber === documentRecord.currentVersionNumber;
                    const isPreviewing = activeVersion?.id === ver.id;

                    return (
                      <div
                        key={ver.id}
                        className={`p-3.5 transition-colors ${
                          isPreviewing ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <span className="font-mono tabular-nums">v{ver.versionNumber}</span>
                              {isCurrent && (
                                <span className="text-blue-600 dark:text-blue-400">
                                  · Current
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                              {ver.changeNote || 'Revision uploaded'}
                            </p>
                            <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              {ver.uploadedByName} · {formatBytes(ver.sizeBytes)} ·{' '}
                              {formatTimestamp(ver.createdAt)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewVersion(isCurrent ? null : ver)
                              }
                              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              {isPreviewing ? 'Viewing' : 'Preview'}
                            </button>
                            {!isCurrent && canEdit && (
                              <button
                                type="button"
                                disabled={restoringVersionId === ver.id}
                                onClick={() => void handleRestoreVersion(ver)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-blue-950/40"
                              >
                                <RotateCcw className="h-3 w-3" />
                                {restoringVersionId === ver.id ? 'Restoring...' : 'Restore'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
