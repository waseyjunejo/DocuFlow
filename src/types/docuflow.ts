import type { Timestamp } from 'firebase/firestore';

export type DocRole = 'owner' | 'editor' | 'viewer';
export type ShareRole = 'viewer' | 'editor';
export type OcrStatus = 'idle' | 'processing' | 'ready' | 'error';
export type FolderColor = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose';

export interface DocumentSummary {
  documentType: string;
  overview: string;
  keyPoints: string[];
  actionItems: string[];
}

export interface DocuFlowFolder {
  id: string;
  name: string;
  ownerId: string;
  color: FolderColor;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DocuFlowDocument {
  id: string;
  title: string;
  mimeType: string;
  fileExtension: string;
  sizeBytes: number;
  folderId: string | null;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  currentVersionNumber: number;
  latestStorageFileId: string;
  ocrStatus: OcrStatus;
  ocrTextPreview: string;
  summary: DocumentSummary | null;
  starred: boolean;
  trashed: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  sharedRole?: ShareRole;
}

export interface DocumentVersion {
  id: string;
  versionNumber: number;
  storageFileId: string;
  mimeType: string;
  sizeBytes: number;
  changeNote: string;
  ocrText: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: Timestamp | null;
}

export interface DocumentMember {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: ShareRole;
  addedBy: string;
  inviteId: string | null;
  shareToken: string | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DocumentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  authorId: string;
  authorName: string;
  createdAt: Timestamp | null;
}

export interface DocInvite {
  id: string;
  documentId: string;
  documentTitle: string;
  ownerId: string;
  ownerName: string;
  targetEmail: string;
  role: ShareRole;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DocShareLink {
  id: string;
  documentId: string;
  documentTitle: string;
  ownerId: string;
  ownerName: string;
  role: ShareRole;
  active: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type WorkspaceView = 'all' | 'shared' | 'invites' | 'starred' | 'trash' | `folder:${string}`;
export type FileTypeFilter = 'all' | 'pdf' | 'image' | 'text';
