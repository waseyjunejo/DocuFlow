import { useCallback, useEffect, useMemo, useState } from 'react';
import { signInWithPopup, signOut, onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Menu, Search, X } from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  fileToBase64,
  generateSampleAgreementPdf,
  runOcrExtraction,
  runSummarize,
  uploadFileBinary,
} from './lib/api';
import {
  acceptEmailInvite,
  claimShareLink,
  createDocumentWithVersion,
  createFolder,
  deleteDocumentPermanently,
  deleteFolderAndUnfileDocs,
  syncUserProfile,
  updateDocumentIntelligence,
  updateDocumentMetadata,
  uploadNewDocumentVersion,
} from './lib/firestoreService';
import {
  getFileCategory,
  getFileExtension,
  getReadableError,
  normalizeMimeType,
} from './lib/format';
import type {
  DocInvite,
  DocuFlowDocument,
  DocuFlowFolder,
  FileTypeFilter,
  FolderColor,
  ShareRole,
  WorkspaceView,
} from './types/docuflow';
import { SignInView } from './components/SignInView';
import { Sidebar } from './components/Sidebar';
import { DocumentTable } from './components/DocumentTable';
import { UploadModal } from './components/UploadModal';
import { ShareModal } from './components/ShareModal';
import { InvitesView } from './components/InvitesView';
import { DocumentInspector } from './components/DocumentInspector';

interface UserSharePointer {
  documentId: string;
  role: ShareRole;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return 'light';
  });

  const [pendingShareToken, setPendingShareToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  const [folders, setFolders] = useState<DocuFlowFolder[]>([]);
  const [ownedDocs, setOwnedDocs] = useState<DocuFlowDocument[]>([]);
  const [sharedDocs, setSharedDocs] = useState<DocuFlowDocument[]>([]);
  const [pendingInvites, setPendingInvites] = useState<DocInvite[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);

  const [activeView, setActiveView] = useState<WorkspaceView>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>('all');

  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTargetDoc, setUploadTargetDoc] = useState<DocuFlowDocument | null>(null);
  const [shareTargetDoc, setShareTargetDoc] = useState<DocuFlowDocument | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [creatingSample, setCreatingSample] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem('docuflow-theme', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  // Auth subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        void syncUserProfile(currentUser);
      } else {
        setFolders([]);
        setOwnedDocs([]);
        setSharedDocs([]);
        setPendingInvites([]);
        setSelectedDocId(null);
      }
    });
    return unsub;
  }, []);

  // Claim share link if present in URL after sign-in
  useEffect(() => {
    if (!authReady || !user || !pendingShareToken) return;
    const token = pendingShareToken;
    setPendingShareToken(null);

    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    window.history.replaceState({}, '', url.toString());

    void (async () => {
      try {
        const docId = await claimShareLink(token, user);
        setActiveView('shared');
        setSelectedDocId(docId);
        showToast('Shared document opened.');
      } catch (err) {
        showToast(getReadableError(err));
      }
    })();
  }, [authReady, user, pendingShareToken, showToast]);

  // Firestore listeners gated on authReady && user
  useEffect(() => {
    if (!authReady || !user) return;
    setLoadingDocs(true);

    const unsubFolders = onSnapshot(
      query(collection(db, 'folders'), where('ownerId', '==', user.uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as DocuFlowFolder)
          .sort((a, b) => a.name.localeCompare(b.name));
        setFolders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'folders')
    );

    const unsubDocs = onSnapshot(
      query(collection(db, 'documents'), where('ownerId', '==', user.uid), limit(50)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as DocuFlowDocument)
          .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
        setOwnedDocs(list);
        setLoadingDocs(false);
      },
      (err) => {
        setLoadingDocs(false);
        handleFirestoreError(err, OperationType.LIST, 'documents');
      }
    );

    const unsubShared = onSnapshot(
      query(collection(db, 'userShares', user.uid, 'docs'), limit(50)),
      async (snap) => {
        const pointers = snap.docs.map((d) => d.data() as UserSharePointer);
        const fetched = await Promise.all(
          pointers.map(async (ptr) => {
            try {
              const docSnap = await getDoc(doc(db, 'documents', ptr.documentId));
              if (!docSnap.exists()) return null;
              return {
                id: docSnap.id,
                ...docSnap.data(),
                sharedRole: ptr.role,
              } as DocuFlowDocument;
            } catch {
              return null;
            }
          })
        );
        const valid = fetched
          .filter((d): d is DocuFlowDocument => d !== null)
          .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
        setSharedDocs(valid);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `userShares/${user.uid}/docs`)
    );

    const email = (user.email || '').toLowerCase();
    const unsubInvites = email
      ? onSnapshot(
          query(
            collection(db, 'invites'),
            where('targetEmail', '==', email),
            where('status', '==', 'pending'),
            limit(50)
          ),
          (snap) => {
            setPendingInvites(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocInvite));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
        )
      : () => {};

    return () => {
      unsubFolders();
      unsubDocs();
      unsubShared();
      unsubInvites();
    };
  }, [authReady, user]);

  // Keep selected shared document live if updated
  const selectedDocument = useMemo(() => {
    if (!selectedDocId) return null;
    return (
      ownedDocs.find((d) => d.id === selectedDocId) ||
      sharedDocs.find((d) => d.id === selectedDocId) ||
      null
    );
  }, [selectedDocId, ownedDocs, sharedDocs]);

  const docCounts = useMemo(() => {
    const activeOwned = ownedDocs.filter((d) => !d.trashed);
    return {
      all: activeOwned.length,
      shared: sharedDocs.filter((d) => !d.trashed).length,
      starred: activeOwned.filter((d) => d.starred).length,
      trash: ownedDocs.filter((d) => d.trashed).length,
    };
  }, [ownedDocs, sharedDocs]);

  const filteredDocuments = useMemo(() => {
    let base: DocuFlowDocument[] = [];
    if (activeView === 'shared') {
      base = sharedDocs.filter((d) => !d.trashed);
    } else if (activeView === 'starred') {
      base = ownedDocs.filter((d) => !d.trashed && d.starred);
    } else if (activeView === 'trash') {
      base = ownedDocs.filter((d) => d.trashed);
    } else if (activeView.startsWith('folder:')) {
      const folderId = activeView.slice('folder:'.length);
      base = ownedDocs.filter((d) => !d.trashed && d.folderId === folderId);
    } else if (activeView === 'all') {
      base = ownedDocs.filter((d) => !d.trashed);
    }

    if (typeFilter !== 'all') {
      base = base.filter(
        (d) => getFileCategory(d.mimeType, d.fileExtension) === typeFilter
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.ocrTextPreview.toLowerCase().includes(q) ||
          (d.summary?.overview || '').toLowerCase().includes(q)
      );
    }

    return base;
  }, [activeView, ownedDocs, sharedDocs, typeFilter, searchQuery]);

  const breadcrumbLabel = useMemo(() => {
    if (activeView === 'all') return 'All Documents';
    if (activeView === 'shared') return 'Shared with Me';
    if (activeView === 'invites') return 'Pending Invites';
    if (activeView === 'starred') return 'Starred';
    if (activeView === 'trash') return 'Trash';
    if (activeView.startsWith('folder:')) {
      const fid = activeView.slice('folder:'.length);
      const folder = folders.find((f) => f.id === fid);
      return folder ? `Folders / ${folder.name}` : 'Folder';
    }
    return 'All Documents';
  }, [activeView, folders]);

  async function handleSignIn() {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(getReadableError(err));
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  async function handleCreateFolder(name: string, color: FolderColor) {
    if (!user) return;
    const id = await createFolder(user.uid, name, color);
    setActiveView(`folder:${id}`);
    showToast(`Folder "${name}" created.`);
  }

  async function handleDeleteFolder(folderId: string) {
    if (!user) return;
    await deleteFolderAndUnfileDocs(user.uid, folderId);
    if (activeView === `folder:${folderId}`) {
      setActiveView('all');
    }
    showToast('Folder removed; documents moved to Unfiled.');
  }

  async function processUpload(params: {
    file: File;
    title: string;
    folderId: string | null;
    changeNote: string;
    autoAnalyze: boolean;
    existingDoc?: DocuFlowDocument | null;
  }) {
    if (!user) return;
    const mimeType = normalizeMimeType(params.file);
    const ext = getFileExtension(params.file.name, mimeType);
    const base64 = await fileToBase64(params.file);
    const uploaded = await uploadFileBinary(params.file.name, mimeType, base64);

    let docId: string;
    let versionId: string;

    if (params.existingDoc) {
      docId = params.existingDoc.id;
      const res = await uploadNewDocumentVersion({
        docRecord: params.existingDoc,
        user,
        mimeType,
        fileExtension: ext,
        sizeBytes: uploaded.sizeBytes,
        storageFileId: uploaded.storageFileId,
        changeNote: params.changeNote,
      });
      versionId = res.versionId;
      showToast(`Uploaded v${res.versionNumber} of "${params.existingDoc.title}".`);
    } else {
      const res = await createDocumentWithVersion({
        user,
        title: params.title,
        mimeType,
        fileExtension: ext,
        sizeBytes: uploaded.sizeBytes,
        folderId: params.folderId,
        storageFileId: uploaded.storageFileId,
        changeNote: params.changeNote,
      });
      docId = res.docId;
      versionId = res.versionId;
      setSelectedDocId(docId);
      showToast(`Uploaded "${params.title}".`);
    }

    if (params.autoAnalyze) {
      void (async () => {
        try {
          await updateDocumentIntelligence({ docId, ocrStatus: 'processing' });
          const { ocrText } = await runOcrExtraction(uploaded.storageFileId, params.title);
          const { summary } = await runSummarize(uploaded.storageFileId, ocrText, params.title);
          await updateDocumentIntelligence({
            docId,
            versionId,
            ocrStatus: 'ready',
            ocrText,
            summary,
          });
          showToast(`OCR & AI summary ready for "${params.title}".`);
        } catch (err) {
          await updateDocumentIntelligence({
            docId,
            ocrStatus: 'error',
          }).catch(() => {});
          showToast(getReadableError(err));
        }
      })();
    }
  }

  async function handleCreateSamplePdf() {
    if (!user || creatingSample) return;
    setCreatingSample(true);
    try {
      const file = generateSampleAgreementPdf();
      await processUpload({
        file,
        title: 'Northstar Master Services Agreement',
        folderId: activeView.startsWith('folder:')
          ? activeView.slice('folder:'.length)
          : null,
        changeNote: 'Initial agreement upload',
        autoAnalyze: true,
      });
    } catch (err) {
      showToast(getReadableError(err));
    } finally {
      setCreatingSample(false);
    }
  }

  async function handleAcceptInvite(invite: DocInvite) {
    if (!user) return;
    await acceptEmailInvite(invite, user);
    setActiveView('shared');
    setSelectedDocId(invite.documentId);
    showToast(`Joined "${invite.documentTitle}" as ${invite.role}.`);
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white dark:bg-[#0B1120]">
        <div className="text-sm text-slate-500 dark:text-slate-400">
          Loading DocuFlow workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInView
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        errorMessage={authError}
        theme={theme}
        onToggleTheme={toggleTheme}
        pendingShareToken={pendingShareToken}
      />
    );
  }

  const defaultFolderId = activeView.startsWith('folder:')
    ? activeView.slice('folder:'.length)
    : null;

  return (
    <div className="flex h-screen overflow-hidden bg-white text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <Sidebar
        user={user}
        activeView={activeView}
        onSelectView={(view) => {
          setActiveView(view);
          setSelectedDocId(null);
        }}
        folders={folders}
        onCreateFolder={handleCreateFolder}
        onDeleteFolder={handleDeleteFolder}
        onOpenUpload={() => {
          setUploadTargetDoc(null);
          setUploadOpen(true);
        }}
        pendingInviteCount={pendingInvites.length}
        docCounts={docCounts}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignOut={handleSignOut}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {selectedDocument ? (
          <DocumentInspector
            documentRecord={selectedDocument}
            folders={folders}
            user={user}
            onBack={() => setSelectedDocId(null)}
            onOpenUploadVersion={() => {
              setUploadTargetDoc(selectedDocument);
              setUploadOpen(true);
            }}
            onOpenShare={() => setShareTargetDoc(selectedDocument)}
            onNotify={showToast}
          />
        ) : (
          <div className="flex h-full flex-col overflow-hidden">
            {/* Top Header */}
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-[#111827]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="Open navigation menu"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Workspace / <span className="text-slate-900 dark:text-slate-100">{breadcrumbLabel}</span>
                  </div>
                </div>
              </div>

              {activeView !== 'invites' && (
                <div className="flex flex-wrap items-center gap-3">
                  {/* Live Search */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search documents or OCR text..."
                      className="w-56 rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none sm:w-64 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-900"
                    />
                  </div>

                  {/* Format Filter Segmented Control */}
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'pdf', label: 'PDF' },
                        { id: 'image', label: 'Images' },
                        { id: 'text', label: 'Text' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTypeFilter(tab.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          typeFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </header>

            {/* Main Viewport Content */}
            <div className="flex-1 overflow-y-auto p-6">
              {activeView === 'invites' ? (
                <InvitesView
                  invites={pendingInvites}
                  onAcceptInvite={handleAcceptInvite}
                />
              ) : (
                <DocumentTable
                  documents={filteredDocuments}
                  folders={folders}
                  loading={loadingDocs}
                  activeView={activeView}
                  hasActiveSearch={Boolean(searchQuery.trim() || typeFilter !== 'all')}
                  onSelectDocument={(docItem) => setSelectedDocId(docItem.id)}
                  onToggleStar={async (docItem) => {
                    await updateDocumentMetadata(docItem.id, { starred: !docItem.starred });
                  }}
                  onOpenShare={(docItem) => setShareTargetDoc(docItem)}
                  onMoveToTrash={async (docItem) => {
                    await updateDocumentMetadata(docItem.id, { trashed: true });
                    showToast(`Moved "${docItem.title}" to Trash.`);
                  }}
                  onRestoreFromTrash={async (docItem) => {
                    await updateDocumentMetadata(docItem.id, { trashed: false });
                    showToast(`Restored "${docItem.title}".`);
                  }}
                  onDeletePermanent={async (docItem) => {
                    await deleteDocumentPermanently(docItem.id);
                    showToast(`Permanently deleted "${docItem.title}".`);
                  }}
                  onOpenUpload={() => {
                    setUploadTargetDoc(null);
                    setUploadOpen(true);
                  }}
                  onCreateSamplePdf={handleCreateSamplePdf}
                  creatingSample={creatingSample}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <UploadModal
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setUploadTargetDoc(null);
        }}
        folders={folders}
        defaultFolderId={defaultFolderId}
        targetDocument={uploadTargetDoc}
        onUpload={async (params) => {
          await processUpload({
            ...params,
            existingDoc: uploadTargetDoc,
          });
        }}
      />

      <ShareModal
        open={Boolean(shareTargetDoc)}
        onClose={() => setShareTargetDoc(null)}
        documentRecord={shareTargetDoc}
        user={user}
        onNotify={showToast}
      />

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:border-slate-700 dark:bg-slate-800"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
