import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fetchFilePreview } from '../lib/api';
import { getFileCategory } from '../lib/format';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface DocumentPreviewCanvasProps {
  storageFileId: string;
  mimeType: string;
  fileExtension: string;
  title: string;
}

export function DocumentPreviewCanvas({
  storageFileId,
  mimeType,
  fileExtension,
  title,
}: DocumentPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(1);

  const category = getFileCategory(mimeType, fileExtension);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    let loadedTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function load() {
      setLoading(true);
      setError(null);
      setPdfDoc(null);
      setTextContent(null);
      setPageNum(1);
      setTotalPages(1);

      try {
        const result = await fetchFilePreview(storageFileId, mimeType);
        if (!active) {
          URL.revokeObjectURL(result.blobUrl);
          return;
        }
        createdUrl = result.blobUrl;
        setBlobUrl(result.blobUrl);

        if (category === 'pdf') {
          const loadingTask = pdfjsLib.getDocument({ data: result.arrayBuffer });
          loadedTask = loadingTask;
          const pdf = await loadingTask.promise;
          if (!active) {
            await loadingTask.destroy();
            return;
          }
          setPdfDoc(pdf);
          setTotalPages(pdf.numPages);
          setPageNum(1);
        } else if (category === 'text') {
          setTextContent(result.textContent ?? '');
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to preview this file.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
      if (loadedTask) void loadedTask.destroy();
    };
  }, [storageFileId, mimeType, category]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled || !canvasRef.current) return;

        const baseScale = 1.25 * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: baseScale });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvas, canvasContext: context, viewport });
        await renderTask.promise;
      } catch {
        // Ignore cancelled renders on page/zoom change
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, pageNum, zoom]);

  function handleDownload() {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `${title}.${fileExtension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="flex h-full flex-col bg-slate-100/70 dark:bg-[#0B1120]">
      {/* Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center gap-2">
          {category === 'pdf' && totalPages > 0 && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                disabled={pageNum <= 1 || loading}
                aria-label="Previous page"
                className="rounded p-1 text-slate-600 hover:bg-white disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
                Page {pageNum} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
                disabled={pageNum >= totalPages || loading}
                aria-label="Next page"
                className="rounded p-1 text-slate-600 hover:bg-white disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {(category === 'pdf' || category === 'image') && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
                aria-label="Zoom out"
                className="rounded p-1 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="w-12 text-center font-mono text-xs tabular-nums text-slate-700 dark:text-slate-200">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.2).toFixed(2))))}
                aria-label="Zoom in"
                className="rounded p-1 text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={!blobUrl}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-3.5 w-3.5" />
          Download
        </button>
      </div>

      {/* Preview Viewport */}
      <div className="flex-1 overflow-auto p-6">
        {loading ? (
          <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="text-sm">Rendering document preview...</span>
          </div>
        ) : error ? (
          <div className="mx-auto mt-12 max-w-md rounded-xl border border-red-200 bg-white p-6 text-center dark:border-red-900/60 dark:bg-slate-900">
            <AlertCircle className="mx-auto mb-2 h-6 w-6 text-red-600 dark:text-red-400" />
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Preview Unavailable
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{error}</p>
          </div>
        ) : category === 'pdf' ? (
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              className="rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800"
            />
          </div>
        ) : category === 'image' && blobUrl ? (
          <div className="flex justify-center">
            <img
              src={blobUrl}
              alt={title}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
              className="max-w-full rounded-lg border border-slate-200 bg-white shadow-sm transition-transform dark:border-slate-800"
            />
          </div>
        ) : (
          <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-[#111827]">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              {textContent || '(Empty document)'}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
