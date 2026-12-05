import { useState } from 'react';
import {
  FileText,
  History,
  Lock,
  ScanText,
  Sparkles,
  Sun,
  Moon,
} from 'lucide-react';

interface SignInViewProps {
  onSignIn: () => Promise<void>;
  isSigningIn: boolean;
  errorMessage: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  pendingShareToken: string | null;
}

export function SignInView({
  onSignIn,
  isSigningIn,
  errorMessage,
  theme,
  onToggleTheme,
  pendingShareToken,
}: SignInViewProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Top Bar Contract: 3 zones */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100"
        >
          DocuFlow
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
          <a
            href="#capabilities"
            className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Capabilities
          </a>
          <a
            href="#ocr-intelligence"
            className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            OCR & Summaries
          </a>
          <a
            href="#versioning"
            className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Version Control
          </a>
          <a
            href="#security"
            className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Access Control
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      {/* Main Hero Split */}
      <main id="top" className="mx-auto max-w-6xl px-6 py-12 lg:py-16">
        {pendingShareToken && (
          <div className="mb-8 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            A shared document link was opened. Sign in with your Google account to verify access and open the document.
          </div>
        )}

        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="mb-3 text-xs font-medium tracking-normal text-slate-500 dark:text-slate-400">
                Enterprise Document Workspace · PDF, Scan OCR & Version Control
              </p>
              <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance] sm:text-5xl dark:text-slate-100">
                Turn static files into searchable, versioned intelligence.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-400">
                Upload PDFs, scanned images, and markdown records into a calm, structured library. Extract text with multimodal OCR, generate executive summaries, ask grounded questions, and govern every revision with role-based permissions.
              </p>
            </div>

            <div className="mt-8">
              {errorMessage && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {errorMessage}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-3 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  {isSigningIn ? 'Connecting workspace...' : 'Continue with Google'}
                </button>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Verified Google account required for cloud sync
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
              {!imageFailed ? (
                <img
                  src="/src/assets/images/docuflow_studio_preview_1796477821408.jpg"
                  alt="Organized printed project reports beside a clean digital document tablet on a limestone desk"
                  referrerPolicy="no-referrer"
                  onError={() => setImageFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-8 text-center dark:from-slate-800 dark:to-slate-900">
                  <FileText className="mb-3 h-10 w-10 text-blue-600 dark:text-blue-400" />
                  <p className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    DocuFlow Document Studio
                  </p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Structured PDF management, OCR, and version control
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 4-column Capability Row */}
        <section
          id="capabilities"
          className="mt-14 grid grid-cols-1 gap-6 border-t border-slate-200 pt-10 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800"
        >
          <div id="ocr-intelligence" className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-sm font-semibold">Unified File Viewer</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Preview multi-page PDFs, scanned images, and Markdown documents side-by-side with extraction controls.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <ScanText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-sm font-semibold">Multimodal OCR & Q&A</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Extract structured text from scans and PDFs, generate executive summaries, and ask grounded questions.
            </p>
          </div>

          <div id="versioning" className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <History className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-sm font-semibold">Revision Timeline</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Track every uploaded revision with change notes, inspect historical snapshots, and restore prior versions.
            </p>
          </div>

          <div id="security" className="space-y-2">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <Lock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-sm font-semibold">Role-Based Sharing</h2>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Invite teammates by email or revocable link with strict Viewer and Editor permissions enforced in Firestore.
            </p>
          </div>
        </section>

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>DocuFlow Document Intelligence</span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            Server-side Gemini OCR & Cloud Firestore Persistence
          </span>
        </footer>
      </main>
    </div>
  );
}
