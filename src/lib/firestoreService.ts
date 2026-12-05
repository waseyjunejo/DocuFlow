import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  DocInvite,
  DocShareLink,
  DocuFlowDocument,
  DocumentSummary,
  DocumentVersion,
  FolderColor,
  OcrStatus,
  ShareRole,
} from '../types/docuflow';

function generateId(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

function getSafeDisplayName(user: User): string {
  return (user.displayName || user.email?.split('@')[0] || 'User').trim().slice(0, 120);
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const displayName = getSafeDisplayName(user);
    const email = (user.email || 'user@example.com').slice(0, 200);
    const photoUrl = (user.photoURL || '').slice(0, 500);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        photoUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        email,
        photoUrl,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createFolder(
  uid: string,
  name: string,
  color: FolderColor
): Promise<string> {
  const folderId = generateId();
  const path = `folders/${folderId}`;
  try {
    await setDoc(doc(db, 'folders', folderId), {
      name: name.trim().slice(0, 80),
      ownerId: uid,
      color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return folderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFolderAndUnfileDocs(uid: string, folderId: string): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    const docsQuery = query(
      collection(db, 'documents'),
      where('ownerId', '==', uid),
      where('folderId', '==', folderId),
      limit(50)
    );
    const docsSnap = await getDocs(docsQuery);
    const batch = writeBatch(db);
    docsSnap.forEach((docSnap) => {
      batch.update(docSnap.ref, {
        folderId: null,
        updatedAt: serverTimestamp(),
      });
    });
    batch.delete(doc(db, 'folders', folderId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createDocumentWithVersion(params: {
  user: User;
  title: string;
  mimeType: string;
  fileExtension: string;
  sizeBytes: number;
  folderId: string | null;
  storageFileId: string;
  changeNote: string;
}): Promise<{ docId: string; versionId: string }> {
  const docId = generateId();
  const versionId = generateId();
  const path = `documents/${docId}`;

  try {
    const batch = writeBatch(db);
    const ownerName = getSafeDisplayName(params.user);
    const ownerEmail = (params.user.email || 'user@example.com').slice(0, 200);

    batch.set(doc(db, 'documents', docId), {
      title: params.title.trim().slice(0, 200),
      mimeType: params.mimeType.slice(0, 100),
      fileExtension: params.fileExtension.slice(0, 20),
      sizeBytes: params.sizeBytes,
      folderId: params.folderId,
      ownerId: params.user.uid,
      ownerName,
      ownerEmail,
      currentVersionNumber: 1,
      latestStorageFileId: params.storageFileId,
      ocrStatus: 'idle',
      ocrTextPreview: '',
      summary: null,
      starred: false,
      trashed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'documents', docId, 'versions', versionId), {
      versionNumber: 1,
      storageFileId: params.storageFileId,
      mimeType: params.mimeType.slice(0, 100),
      sizeBytes: params.sizeBytes,
      changeNote: (params.changeNote || 'Initial upload').trim().slice(0, 400),
      ocrText: '',
      uploadedBy: params.user.uid,
      uploadedByName: ownerName,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { docId, versionId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function uploadNewDocumentVersion(params: {
  docRecord: DocuFlowDocument;
  user: User;
  mimeType: string;
  fileExtension: string;
  sizeBytes: number;
  storageFileId: string;
  changeNote: string;
}): Promise<{ versionId: string; versionNumber: number }> {
  const versionId = generateId();
  const nextVersion = params.docRecord.currentVersionNumber + 1;
  const path = `documents/${params.docRecord.id}/versions/${versionId}`;

  try {
    const batch = writeBatch(db);
    const uploaderName = getSafeDisplayName(params.user);

    batch.set(doc(db, 'documents', params.docRecord.id, 'versions', versionId), {
      versionNumber: nextVersion,
      storageFileId: params.storageFileId,
      mimeType: params.mimeType.slice(0, 100),
      sizeBytes: params.sizeBytes,
      changeNote: (params.changeNote || `Uploaded version ${nextVersion}`).trim().slice(0, 400),
      ocrText: '',
      uploadedBy: params.user.uid,
      uploadedByName: uploaderName,
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'documents', params.docRecord.id), {
      currentVersionNumber: nextVersion,
      latestStorageFileId: params.storageFileId,
      mimeType: params.mimeType.slice(0, 100),
      fileExtension: params.fileExtension.slice(0, 20),
      sizeBytes: params.sizeBytes,
      ocrStatus: 'idle',
      ocrTextPreview: '',
      summary: null,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { versionId, versionNumber: nextVersion };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function restoreDocumentVersion(
  docRecord: DocuFlowDocument,
  targetVersion: DocumentVersion,
  user: User
): Promise<{ versionId: string; versionNumber: number }> {
  const versionId = generateId();
  const nextVersion = docRecord.currentVersionNumber + 1;
  const path = `documents/${docRecord.id}/versions/${versionId}`;
  const ext = docRecord.fileExtension || 'pdf';

  try {
    const batch = writeBatch(db);
    const uploaderName = getSafeDisplayName(user);

    batch.set(doc(db, 'documents', docRecord.id, 'versions', versionId), {
      versionNumber: nextVersion,
      storageFileId: targetVersion.storageFileId,
      mimeType: targetVersion.mimeType,
      sizeBytes: targetVersion.sizeBytes,
      changeNote: `Restored from v${targetVersion.versionNumber}`.slice(0, 400),
      ocrText: targetVersion.ocrText.slice(0, 100000),
      uploadedBy: user.uid,
      uploadedByName: uploaderName,
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'documents', docRecord.id), {
      currentVersionNumber: nextVersion,
      latestStorageFileId: targetVersion.storageFileId,
      mimeType: targetVersion.mimeType,
      fileExtension: ext,
      sizeBytes: targetVersion.sizeBytes,
      ocrStatus: targetVersion.ocrText ? 'ready' : 'idle',
      ocrTextPreview: targetVersion.ocrText.slice(0, 50000),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return { versionId, versionNumber: nextVersion };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDocumentMetadata(
  docId: string,
  updates: Partial<{
    title: string;
    folderId: string | null;
    starred: boolean;
    trashed: boolean;
  }>
): Promise<void> {
  const path = `documents/${docId}`;
  try {
    const cleanUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) {
      cleanUpdates.title = updates.title.trim().slice(0, 200);
    }
    if (updates.folderId !== undefined) {
      cleanUpdates.folderId = updates.folderId;
    }
    if (updates.starred !== undefined) {
      cleanUpdates.starred = updates.starred;
    }
    if (updates.trashed !== undefined) {
      cleanUpdates.trashed = updates.trashed;
    }
    await updateDoc(doc(db, 'documents', docId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDocumentIntelligence(params: {
  docId: string;
  versionId?: string;
  ocrStatus?: OcrStatus;
  ocrText?: string;
  summary?: DocumentSummary | null;
}): Promise<void> {
  const path = `documents/${params.docId}`;
  try {
    const batch = writeBatch(db);
    const docUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (params.ocrStatus !== undefined) {
      docUpdates.ocrStatus = params.ocrStatus;
    }
    if (params.ocrText !== undefined) {
      docUpdates.ocrTextPreview = params.ocrText.slice(0, 50000);
    }
    if (params.summary !== undefined) {
      docUpdates.summary = params.summary;
    }

    batch.update(doc(db, 'documents', params.docId), docUpdates);

    if (params.versionId && params.ocrText !== undefined) {
      batch.update(doc(db, 'documents', params.docId, 'versions', params.versionId), {
        ocrText: params.ocrText.slice(0, 100000),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDocumentPermanently(docId: string): Promise<void> {
  const path = `documents/${docId}`;
  try {
    // Clean up child collections owned by this document before deleting root doc
    const [versionsSnap, membersSnap, messagesSnap, invitesSnap, linksSnap] = await Promise.all([
      getDocs(query(collection(db, 'documents', docId, 'versions'), limit(100))),
      getDocs(query(collection(db, 'documents', docId, 'members'), limit(100))),
      getDocs(query(collection(db, 'documents', docId, 'messages'), limit(100))),
      getDocs(query(collection(db, 'invites'), where('documentId', '==', docId), limit(100))),
      getDocs(query(collection(db, 'shareLinks'), where('documentId', '==', docId), limit(50))),
    ]);

    const batch = writeBatch(db);
    versionsSnap.forEach((d) => batch.delete(d.ref));
    membersSnap.forEach((d) => {
      batch.delete(d.ref);
      batch.delete(doc(db, 'userShares', d.id, 'docs', docId));
    });
    messagesSnap.forEach((d) => batch.delete(d.ref));
    invitesSnap.forEach((d) => batch.delete(d.ref));
    linksSnap.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'documents', docId));

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function appendDocumentMessage(
  docId: string,
  role: 'user' | 'assistant',
  content: string,
  user: User
): Promise<string> {
  const messageId = generateId();
  const path = `documents/${docId}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'documents', docId, 'messages', messageId), {
      role,
      content: content.trim().slice(0, 12000),
      authorId: user.uid,
      authorName: getSafeDisplayName(user),
      createdAt: serverTimestamp(),
    });
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createEmailInvite(
  docRecord: DocuFlowDocument,
  targetEmail: string,
  role: ShareRole,
  user: User
): Promise<string> {
  const inviteId = generateId();
  const path = `invites/${inviteId}`;
  try {
    await setDoc(doc(db, 'invites', inviteId), {
      documentId: docRecord.id,
      documentTitle: docRecord.title.slice(0, 200),
      ownerId: user.uid,
      ownerName: getSafeDisplayName(user),
      targetEmail: targetEmail.trim().toLowerCase().slice(0, 200),
      role,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function acceptEmailInvite(invite: DocInvite, user: User): Promise<void> {
  const path = `invites/${invite.id}`;
  try {
    const batch = writeBatch(db);
    const displayName = getSafeDisplayName(user);
    const email = (user.email || '').toLowerCase().slice(0, 200);

    batch.set(doc(db, 'documents', invite.documentId, 'members', user.uid), {
      uid: user.uid,
      email,
      displayName,
      role: invite.role,
      addedBy: invite.ownerId,
      inviteId: invite.id,
      shareToken: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'invites', invite.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'userShares', user.uid, 'docs', invite.documentId), {
      documentId: invite.documentId,
      documentTitle: invite.documentTitle.slice(0, 200),
      ownerId: invite.ownerId,
      ownerName: invite.ownerName.slice(0, 120),
      role: invite.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeEmailInvite(inviteId: string): Promise<void> {
  const path = `invites/${inviteId}`;
  try {
    await updateDoc(doc(db, 'invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMemberRole(
  docId: string,
  memberUid: string,
  role: ShareRole
): Promise<void> {
  const path = `documents/${docId}/members/${memberUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'documents', docId, 'members', memberUid), {
      role,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'userShares', memberUid, 'docs', docId), {
      role,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCollaborator(docId: string, memberUid: string): Promise<void> {
  const path = `documents/${docId}/members/${memberUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'documents', docId, 'members', memberUid));
    batch.delete(doc(db, 'userShares', memberUid, 'docs', docId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createShareLink(
  docRecord: DocuFlowDocument,
  role: ShareRole,
  user: User
): Promise<string> {
  const token = generateId();
  const path = `shareLinks/${token}`;
  try {
    await setDoc(doc(db, 'shareLinks', token), {
      documentId: docRecord.id,
      documentTitle: docRecord.title.slice(0, 200),
      ownerId: user.uid,
      ownerName: getSafeDisplayName(user),
      role,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return token;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateShareLink(
  token: string,
  updates: Partial<{ role: ShareRole; active: boolean }>
): Promise<void> {
  const path = `shareLinks/${token}`;
  try {
    await updateDoc(doc(db, 'shareLinks', token), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteShareLink(token: string): Promise<void> {
  const path = `shareLinks/${token}`;
  try {
    await deleteDoc(doc(db, 'shareLinks', token));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function claimShareLink(token: string, user: User): Promise<string> {
  const path = `shareLinks/${token}`;
  try {
    const linkSnap = await getDoc(doc(db, 'shareLinks', token));
    if (!linkSnap.exists()) {
      throw new Error('This share link is invalid or has been deleted.');
    }
    const link = { id: linkSnap.id, ...linkSnap.data() } as DocShareLink;
    if (!link.active) {
      throw new Error('This share link has been deactivated by the document owner.');
    }
    if (link.ownerId === user.uid) {
      return link.documentId;
    }

    const memberRef = doc(db, 'documents', link.documentId, 'members', user.uid);
    const existingMember = await getDoc(memberRef);
    if (existingMember.exists()) {
      return link.documentId;
    }

    const batch = writeBatch(db);
    const displayName = getSafeDisplayName(user);
    const email = (user.email || '').toLowerCase().slice(0, 200);

    batch.set(memberRef, {
      uid: user.uid,
      email,
      displayName,
      role: link.role,
      addedBy: link.ownerId,
      inviteId: null,
      shareToken: token,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'userShares', user.uid, 'docs', link.documentId), {
      documentId: link.documentId,
      documentTitle: link.documentTitle.slice(0, 200),
      ownerId: link.ownerId,
      ownerName: link.ownerName.slice(0, 120),
      role: link.role,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return link.documentId;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('invalid') || error.message.includes('deactivated'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
