import type { Timestamp } from 'firebase/firestore';
import type { FileTypeFilter } from '../types/docuflow';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Just now';
  try {
    const date = ts.toDate();
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return 'Just now';
  }
}

export function formatShortDate(ts: Timestamp | null | undefined): string {
  if (!ts) return 'Today';
  try {
    const date = ts.toDate();
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return 'Today';
  }
}

export function getFileExtension(fileName: string, mimeType: string): string {
  const parts = fileName.split('.');
  if (parts.length > 1) {
    const ext = parts.pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext) return ext.slice(0, 12);
  }
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('image/')) return mimeType.split('/')[1] || 'img';
  if (mimeType === 'text/markdown') return 'md';
  return 'txt';
}

export function normalizeMimeType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.txt') || lower.endsWith('.log')) return 'text/plain';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'text/plain';
}

export function isSupportedFile(file: File): boolean {
  const mime = normalizeMimeType(file).toLowerCase();
  const name = file.name.toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime.startsWith('image/png') ||
    mime.startsWith('image/jpeg') ||
    mime.startsWith('image/webp') ||
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    name.endsWith('.md') ||
    name.endsWith('.txt') ||
    name.endsWith('.csv') ||
    name.endsWith('.json')
  );
}

export function getFileCategory(mimeType: string, extension: string): Exclude<FileTypeFilter, 'all'> {
  const lowerMime = mimeType.toLowerCase();
  const lowerExt = extension.toLowerCase();
  if (lowerMime === 'application/pdf' || lowerExt === 'pdf') return 'pdf';
  if (lowerMime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(lowerExt)) {
    return 'image';
  }
  return 'text';
}

export function getReadableError(err: unknown): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message);
      if (parsed && typeof parsed.error === 'string') {
        return parsed.error;
      }
    } catch {
      // plain error
    }
    return err.message;
  }
  return String(err || 'An unexpected error occurred.');
}
