import { useState } from 'react';
import {
  FileText,
  Folder,
  FolderPlus,
  Inbox,
  LogOut,
  Moon,
  Plus,
  Star,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { DocuFlowFolder, FolderColor, WorkspaceView } from '../types/docuflow';

interface SidebarProps {
  user: User;
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  folders: DocuFlowFolder[];
  onCreateFolder: (name: string, color: FolderColor) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onOpenUpload: () => void;
  pendingInviteCount: number;
  docCounts: {
    all: number;
    shared: number;
    starred: number;
    trash: number;
  };
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => Promise<void>;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const FOLDER_COLOR_CLASSES: Record<FolderColor, string> = {
  slate: 'text-slate-500 dark:text-slate-400',
  blue: 'text-blue-600 dark:text-blue-400',
  emerald: 'text-emerald-600 dark:text-emerald-400',
  amber: 'text-amber-600 dark:text-amber-400',
  rose: 'text-rose-600 dark:text-rose-400',
};

const FOLDER_COLORS: FolderColor[] = ['blue', 'emerald', 'amber', 'rose', 'slate'];

export function Sidebar({
  user,
  activeView,
  onSelectView,
  folders,
  onCreateFolder,
  onDeleteFolder,
  onOpenUpload,
  pendingInviteCount,
  docCounts,
  theme,
  onToggleTheme,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderColor, setFolderColor] = useState<FolderColor>('blue');
  const [submittingFolder, setSubmittingFolder] = useState(false);

  async function handleFolderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!folderName.trim() || submittingFolder) return;
    setSubmittingFolder(true);
    try {
      await onCreateFolder(folderName.trim(), folderColor);
      setFolderName('');
      setCreatingFolder(false);
    } finally {
      setSubmittingFolder(false);
    }
  }

  function handleNavClick(view: WorkspaceView) {
    onSelectView(view);
    onCloseMobile();
  }

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof FileText;
    count?: number;
  }> = [
    { id: 'all', label: 'All Documents', icon: FileText, count: docCounts.all },
    { id: 'shared', label: 'Shared with Me', icon: Users, count: docCounts.shared },
    { id: 'invites', label: 'Pending Invites', icon: Inbox, count: pendingInviteCount },
    { id: 'starred', label: 'Starred', icon: Star, count: docCounts.starred },
    { id: 'trash', label: 'Trash', icon: Trash2, count: docCounts.trash },
  ];

  const content = (
    <aside className="flex h-full w-[260px] flex-col border-r border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#111827]">
      {/* Brand & Upload CTA */}
      <div className="border-b border-slate-200 px-4 py-4 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100">
            DocuFlow
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-200/70 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            onOpenUpload();
            onCloseMobile();
          }}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Upload Document
        </button>
      </div>

      {/* Navigation & Folders */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <nav className="space-y-1" aria-label="Workspace Views">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Folders Section */}
        <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between px-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Folders
            </span>
            <button
              type="button"
              onClick={() => setCreatingFolder((prev) => !prev)}
              aria-label="Create new folder"
              className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {creatingFolder && (
            <form
              onSubmit={handleFolderSubmit}
              className="mb-3 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
            >
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Folder name"
                maxLength={80}
                autoFocus
                className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {FOLDER_COLORS.map((c) => {
                    const bgMap: Record<FolderColor, string> = {
                      blue: 'bg-blue-500',
                      emerald: 'bg-emerald-500',
                      amber: 'bg-amber-500',
                      rose: 'bg-rose-500',
                      slate: 'bg-slate-500',
                    };
                    return (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Color ${c}`}
                        onClick={() => setFolderColor(c)}
                        className={`h-4 w-4 rounded-full ${bgMap[c]} ${
                          folderColor === c ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white' : 'opacity-70'
                        }`}
                      />
                    );
                  })}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCreatingFolder(false)}
                    className="rounded px-2 py-1 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingFolder || !folderName.trim()}
                    className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              </div>
            </form>
          )}

          {folders.length === 0 ? (
            <p className="px-3 py-1.5 text-xs text-slate-400 dark:text-slate-500">
              No folders yet
            </p>
          ) : (
            <div className="space-y-1">
              {folders.map((folder) => {
                const viewKey: WorkspaceView = `folder:${folder.id}`;
                const isActive = activeView === viewKey;
                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center justify-between rounded-lg px-3 py-1.5 text-sm transition-colors ${
                      isActive
                        ? 'bg-white text-slate-900 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700'
                        : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleNavClick(viewKey)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <Folder className={`h-4 w-4 shrink-0 ${FOLDER_COLOR_CLASSES[folder.color]}`} />
                      <span className="truncate font-medium">{folder.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteFolder(folder.id)}
                      aria-label={`Delete folder ${folder.name}`}
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100 focus:opacity-100 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer Account & Theme Controls */}
      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-center gap-2.5 px-1.5 py-1.5">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'User avatar'}
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
              {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {user.displayName || 'Workspace User'}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {user.email}
            </p>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                Light Mode
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                Dark Mode
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
