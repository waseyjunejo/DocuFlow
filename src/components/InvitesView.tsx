import { useState } from 'react';
import { Check, Inbox } from 'lucide-react';
import type { DocInvite } from '../types/docuflow';
import { formatShortDate } from '../lib/format';

interface InvitesViewProps {
  invites: DocInvite[];
  onAcceptInvite: (invite: DocInvite) => Promise<void>;
}

export function InvitesView({ invites, onAcceptInvite }: InvitesViewProps) {
  const [acceptingId, setAcceptingId] = useState<string | null>(null);

  if (invites.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-800 dark:bg-[#111827]">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <Inbox className="h-5 w-5" />
        </div>
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          No pending invitations
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
          When someone shares a document with your Google account email, it will appear here for you to accept.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]">
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {invites.map((invite) => (
          <div
            key={invite.id}
            className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
          >
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {invite.documentTitle}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Invited by {invite.ownerName}
                <span aria-hidden="true"> · </span>
                <span className="capitalize">{invite.role}</span> access
                <span aria-hidden="true"> · </span>
                <span className="font-mono tabular-nums">{formatShortDate(invite.createdAt)}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={acceptingId === invite.id}
              onClick={async () => {
                setAcceptingId(invite.id);
                try {
                  await onAcceptInvite(invite);
                } finally {
                  setAcceptingId(null);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5" />
              {acceptingId === invite.id ? 'Accepting...' : 'Accept Access'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
