import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Link2,
  Mail,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createEmailInvite,
  createShareLink,
  deleteShareLink,
  removeCollaborator,
  revokeEmailInvite,
  updateMemberRole,
  updateShareLink,
} from '../lib/firestoreService';
import type {
  DocInvite,
  DocShareLink,
  DocuFlowDocument,
  DocumentMember,
  ShareRole,
} from '../types/docuflow';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  documentRecord: DocuFlowDocument | null;
  user: User;
  onNotify: (msg: string) => void;
}

export function ShareModal({
  open,
  onClose,
  documentRecord,
  user,
  onNotify,
}: ShareModalProps) {
  const [members, setMembers] = useState<DocumentMember[]>([]);
  const [invites, setInvites] = useState<DocInvite[]>([]);
  const [shareLinks, setShareLinks] = useState<DocShareLink[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [inviteRole, setInviteRole] = useState<ShareRole>('viewer');
  const [linkRole, setLinkRole] = useState<ShareRole>('viewer');
  const [submitting, setSubmitting] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !documentRecord) return;
    const docId = documentRecord.id;

    const unsubMembers = onSnapshot(
      query(collection(db, 'documents', docId, 'members'), limit(50)),
      (snap) => {
        setMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocumentMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `documents/${docId}/members`)
    );

    const unsubInvites = onSnapshot(
      query(
        collection(db, 'invites'),
        where('ownerId', '==', user.uid),
        where('documentId', '==', docId),
        limit(50)
      ),
      (snap) => {
        setInvites(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocInvite));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invites')
    );

    const unsubLinks = onSnapshot(
      query(
        collection(db, 'shareLinks'),
        where('ownerId', '==', user.uid),
        where('documentId', '==', docId),
        limit(20)
      ),
      (snap) => {
        setShareLinks(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DocShareLink));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shareLinks')
    );

    return () => {
      unsubMembers();
      unsubInvites();
      unsubLinks();
    };
  }, [open, documentRecord, user.uid]);

  if (!open || !documentRecord) return null;

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!documentRecord) return;
    const email = emailInput.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (email === user.email?.toLowerCase()) {
      setError('You already own this document.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createEmailInvite(documentRecord, email, inviteRole, user);
      setEmailInput('');
      onNotify(`Invitation sent to ${email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invite.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateLink() {
    if (!documentRecord || creatingLink) return;
    setCreatingLink(true);
    setError(null);
    try {
      const token = await createShareLink(documentRecord, linkRole, user);
      const url = `${window.location.origin}/?share=${token}`;
      await navigator.clipboard?.writeText(url).catch(() => {});
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2500);
      onNotify('Share link created and copied to clipboard.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setCreatingLink(false);
    }
  }

  async function handleCopyLink(token: string) {
    const url = `${window.location.origin}/?share=${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2000);
    } catch {
      setError('Clipboard unavailable. Copy manually from the URL field.');
    }
  }

  const pendingInvites = invites.filter((i) => i.status === 'pending');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <div className="relative z-10 max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Share "{documentRecord.title}"
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Manage email invitations, collaborator roles, and revocable access links
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share settings"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Invite Form */}
        <form onSubmit={handleInviteSubmit} className="mt-5">
          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Invite Collaborator by Email
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="colleague@company.com"
              className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as ShareRole)}
              aria-label="Collaborator role"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4" />
              Invite
            </button>
          </div>
          {error && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>
          )}
        </form>

        {/* People With Access */}
        <div className="mt-6">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            People with Access
          </h3>
          <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {documentRecord.ownerName}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {documentRecord.ownerEmail}
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Owner
              </span>
            </div>

            {members.map((member) => (
              <div
                key={member.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {member.displayName}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {member.email}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={member.role}
                    onChange={(e) =>
                      void updateMemberRole(
                        documentRecord.id,
                        member.uid,
                        e.target.value as ShareRole
                      )
                    }
                    aria-label={`Role for ${member.email}`}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void removeCollaborator(documentRecord.id, member.uid)}
                    aria-label={`Remove ${member.email}`}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Pending Email Invites */}
        {pendingInvites.length > 0 && (
          <div className="mt-5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Pending Invitations
            </h3>
            <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate text-xs text-slate-700 dark:text-slate-300">
                      {inv.targetEmail} · <span className="capitalize">{inv.role}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revokeEmailInvite(inv.id)}
                    className="text-xs font-medium text-red-600 hover:underline dark:text-red-400 whitespace-nowrap shrink-0"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Share Links */}
        <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Shareable Access Links
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Anyone signed in with this link receives the assigned permission
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={linkRole}
                onChange={(e) => setLinkRole(e.target.value as ShareRole)}
                aria-label="New link role"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="button"
                onClick={handleCreateLink}
                disabled={creatingLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Link2 className="h-3.5 w-3.5" />
                {creatingLink ? 'Creating...' : 'Create Link'}
              </button>
            </div>
          </div>

          {shareLinks.length > 0 && (
            <div className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {shareLinks.map((link) => {
                const fullUrl = `${window.location.origin}/?share=${link.id}`;
                return (
                  <div
                    key={link.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                        {fullUrl}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {link.active ? 'Active' : 'Disabled'} ·{' '}
                        <span className="capitalize">{link.role}</span> access
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void updateShareLink(link.id, { active: !link.active })
                        }
                        className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {link.active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(link.id)}
                        aria-label="Copy link"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedToken === link.id ? (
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
                      <button
                        type="button"
                        onClick={() => void deleteShareLink(link.id)}
                        aria-label="Delete share link"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
