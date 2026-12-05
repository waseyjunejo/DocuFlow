import { auth } from './firebase';
import type { DocumentSummary } from '../types/docuflow';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file contents.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadFileBinary(
  fileName: string,
  mimeType: string,
  base64Data: string
): Promise<{ storageFileId: string; sizeBytes: number; mimeType: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/files', {
    method: 'POST',
    headers,
    body: JSON.stringify({ fileName, mimeType, base64Data }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload file.');
  }
  return data;
}

export async function fetchFilePreview(
  storageFileId: string,
  mimeType: string
): Promise<{ blobUrl: string; arrayBuffer: ArrayBuffer; textContent: string | null }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required to preview file.');
  }
  const token = await user.getIdToken();
  const res = await fetch(`/api/files/${encodeURIComponent(storageFileId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    let errMsg = 'Failed to fetch document preview.';
    try {
      const json = await res.json();
      if (json.error) errMsg = json.error;
    } catch {
      // ignore non-json
    }
    throw new Error(errMsg);
  }

  const arrayBuffer = await res.arrayBuffer();
  const blob = new Blob([arrayBuffer], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);

  let textContent: string | null = null;
  if (mimeType.startsWith('text/') || mimeType === 'application/json') {
    textContent = new TextDecoder().decode(arrayBuffer);
  }

  return { blobUrl, arrayBuffer, textContent };
}

export async function runOcrExtraction(
  storageFileId: string,
  title: string
): Promise<{ ocrText: string; wordCount: number; charCount: number }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/ocr', {
    method: 'POST',
    headers,
    body: JSON.stringify({ storageFileId, title }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'OCR extraction failed.');
  }
  return data;
}

export async function runSummarize(
  storageFileId: string,
  ocrText: string,
  title: string
): Promise<{ summary: DocumentSummary }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/summarize', {
    method: 'POST',
    headers,
    body: JSON.stringify({ storageFileId, ocrText, title }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'AI summary generation failed.');
  }
  return data;
}

export async function askDocumentQuestion(
  storageFileId: string,
  ocrText: string,
  title: string,
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<{ answer: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/qa', {
    method: 'POST',
    headers,
    body: JSON.stringify({ storageFileId, ocrText, title, question, history }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to answer document question.');
  }
  return data;
}

export function generateSampleAgreementPdf(): File {
  const lines = [
    'DOCUFLOW ENTERPRISE MASTER SERVICES AGREEMENT',
    'Agreement ID: MSA-2026-0418 | Effective Date: December 5, 2026',
    '',
    '1. PARTIES AND SCOPE OF SERVICES',
    'This Master Services Agreement is entered into between Northstar Operations',
    'Inc. (Client) and Meridian Cloud Systems LLC (Provider) for managed document',
    'archival, optical character recognition, and compliance audit workflows.',
    '',
    '2. SERVICE LEVELS AND SECURITY OBLIGATIONS',
    '- Uptime Commitment: Provider guarantees 99.95% monthly availability.',
    '- Encryption: All files encrypted at rest (AES-256) and in transit (TLS 1.3).',
    '- Audit Retention: Version history and access logs retained for 7 years.',
    '',
    '3. COMMERCIAL TERMS AND ACTION ITEMS',
    '- Annual Subscription Fee: $48,000 billed quarterly in net-30 terms.',
    '- Security Review Due: Complete SOC 2 Type II attestation by January 15, 2027.',
    '- Renewal Notice: Either party must provide 45 days written non-renewal notice.',
  ];

  const streamContent = [
    'BT',
    '/F1 13 Tf',
    '54 740 Td',
    '18 TL',
    ...lines.map((line, i) => {
      const escaped = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      return i === 0 ? `(${escaped}) Tj` : `T* (${escaped}) Tj`;
    }),
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new File([pdf], 'Northstar_Master_Services_Agreement.pdf', {
    type: 'application/pdf',
  });
}
