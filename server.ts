import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data', 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Load Firebase web API key from firebase-applet-config.json for server-side token lookup
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseApiKey = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));
    firebaseApiKey = raw.apiKey || '';
  } catch {
    firebaseApiKey = '';
  }
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  expiresAt: number;
}

const tokenCache = new Map<string, VerifiedUser>();

async function verifyFirebaseToken(idToken: string): Promise<VerifiedUser | null> {
  const cached = tokenCache.get(idToken);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  if (!firebaseApiKey) {
    return null;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!resp.ok) {
      return null;
    }

    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || !user?.emailVerified) {
      return null;
    }

    const verified: VerifiedUser = {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      expiresAt: Date.now() + 5 * 60 * 1000,
    };
    tokenCache.set(idToken, verified);
    return verified;
  } catch {
    return null;
  }
}

interface AuthenticatedRequest extends Request {
  user?: VerifiedUser;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }

  const verified = await verifyFirebaseToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }

  req.user = verified;
  next();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isValidStorageId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(id);
}

interface StoredFileMeta {
  storageFileId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  ownerId: string;
  createdAt: string;
}

function readStoredFile(storageFileId: string): { buffer: Buffer; meta: StoredFileMeta } | null {
  if (!isValidStorageId(storageFileId)) return null;
  const filePath = path.join(DATA_DIR, `${storageFileId}.bin`);
  const metaPath = path.join(DATA_DIR, `${storageFileId}.meta.json`);
  if (!fs.existsSync(filePath) || !fs.existsSync(metaPath)) {
    return null;
  }
  const buffer = fs.readFileSync(filePath);
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as StoredFileMeta;
  return { buffer, meta };
}

function isTextLikeMime(mimeType: string, fileName: string): boolean {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();
  return (
    lowerMime.startsWith('text/') ||
    lowerMime === 'application/json' ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.json')
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '45mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Upload a document binary (base64 payload)
  app.post('/api/files', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    try {
      const { fileName, mimeType, base64Data } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
      };

      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data are required.' });
        return;
      }

      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.length === 0) {
        res.status(400).json({ error: 'Uploaded file is empty.' });
        return;
      }
      if (buffer.length > 25 * 1024 * 1024) {
        res.status(413).json({ error: 'File exceeds the 25 MB upload limit.' });
        return;
      }

      const safeMime = (mimeType || 'application/octet-stream').slice(0, 100);
      const storageFileId = crypto.randomUUID().replace(/-/g, '');
      const meta: StoredFileMeta = {
        storageFileId,
        originalName: fileName.slice(0, 200),
        mimeType: safeMime,
        sizeBytes: buffer.length,
        ownerId: req.user!.uid,
        createdAt: new Date().toISOString(),
      };

      fs.writeFileSync(path.join(DATA_DIR, `${storageFileId}.bin`), buffer);
      fs.writeFileSync(path.join(DATA_DIR, `${storageFileId}.meta.json`), JSON.stringify(meta));

      res.status(201).json({
        storageFileId,
        sizeBytes: buffer.length,
        mimeType: safeMime,
      });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to store uploaded file.',
      });
    }
  });

  // Serve stored document binary for preview or download
  app.get('/api/files/:storageFileId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const storageFileId = String(req.params.storageFileId || '');
    const record = readStoredFile(storageFileId);
    if (!record) {
      res.status(404).json({ error: 'Document file binary not found on server.' });
      return;
    }

    res.setHeader('Content-Type', record.meta.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(record.meta.originalName)}"`
    );
    res.setHeader('Content-Length', String(record.buffer.length));
    res.send(record.buffer);
  });

  // OCR Text Extraction via Gemini 4 Hydrogen (or direct UTF-8 decode for text/markdown)
  app.post('/api/ai/ocr', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { storageFileId, title } = req.body as { storageFileId?: string; title?: string };
      if (!storageFileId) {
        res.status(400).json({ error: 'storageFileId is required.' });
        return;
      }

      const record = readStoredFile(storageFileId);
      if (!record) {
        res.status(404).json({ error: 'Stored file not found for OCR extraction.' });
        return;
      }

      if (isTextLikeMime(record.meta.mimeType, record.meta.originalName)) {
        const extracted = record.buffer.toString('utf-8').trim();
        res.json({
          ocrText: extracted,
          wordCount: extracted ? extracted.split(/\s+/).length : 0,
          charCount: extracted.length,
        });
        return;
      }

      const ai = getGeminiClient();
      const base64 = record.buffer.toString('base64');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: record.meta.mimeType,
                data: base64,
              },
            },
            {
              text: `Perform accurate OCR text extraction on this document (${title || record.meta.originalName}). Preserve logical reading order, section headings, bullet lists, and format any tabular data as clean Markdown tables. For multi-page documents, separate pages with "\\n\\n--- Page N ---\\n\\n". Return only the extracted text without meta commentary.`,
            },
          ],
        },
      });

      const ocrText = (response.text || '').trim();
      res.json({
        ocrText,
        wordCount: ocrText ? ocrText.split(/\s+/).length : 0,
        charCount: ocrText.length,
      });
    } catch (error) {
      console.error('OCR Error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'OCR text extraction failed.',
      });
    }
  });

  // Structured AI Document Summary via Gemini 4 Hydrogen
  app.post('/api/ai/summarize', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { storageFileId, ocrText, title } = req.body as {
        storageFileId?: string;
        ocrText?: string;
        title?: string;
      };

      const ai = getGeminiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      const trimmedText = (ocrText || '').trim();
      if (trimmedText.length > 0) {
        parts.push({
          text: `Document Title: ${title || 'Untitled'}\n\nDocument Contents:\n${trimmedText.slice(0, 60000)}`,
        });
      } else if (storageFileId) {
        const record = readStoredFile(storageFileId);
        if (!record) {
          res.status(404).json({ error: 'Stored file not found for summarization.' });
          return;
        }
        if (isTextLikeMime(record.meta.mimeType, record.meta.originalName)) {
          parts.push({
            text: `Document Title: ${title || record.meta.originalName}\n\nDocument Contents:\n${record.buffer.toString('utf-8').slice(0, 60000)}`,
          });
        } else {
          parts.push({
            inlineData: {
              mimeType: record.meta.mimeType,
              data: record.buffer.toString('base64'),
            },
          });
        }
      } else {
        res.status(400).json({ error: 'Provide either ocrText or storageFileId to summarize.' });
        return;
      }

      parts.push({
        text: 'Analyze this document and return a structured executive summary, document classification, key takeaways (up to 6 concise points), and actionable next steps or obligations (up to 5 items; empty array if none apply).',
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are a precise enterprise document analyst. Summarize strictly from the provided document without inventing facts.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentType: {
                type: Type.STRING,
                description: 'Short document category label such as Legal Contract, Financial Report, Invoice, Technical Spec, or Memo.',
              },
              overview: {
                type: Type.STRING,
                description: 'Concise 2-4 sentence executive overview of the document.',
              },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 6 key facts, clauses, or findings from the document.',
              },
              actionItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 5 concrete action items, deadlines, or obligations identified in the document.',
              },
            },
            required: ['documentType', 'overview', 'keyPoints', 'actionItems'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        documentType?: string;
        overview?: string;
        keyPoints?: string[];
        actionItems?: string[];
      };

      const summary = {
        documentType: String(parsed.documentType || 'Document').slice(0, 100),
        overview: String(parsed.overview || 'No overview generated.').slice(0, 4000),
        keyPoints: Array.isArray(parsed.keyPoints)
          ? parsed.keyPoints.slice(0, 15).map((p) => String(p).slice(0, 400))
          : [],
        actionItems: Array.isArray(parsed.actionItems)
          ? parsed.actionItems.slice(0, 15).map((a) => String(a).slice(0, 400))
          : [],
      };

      res.json({ summary });
    } catch (error) {
      console.error('Summarize Error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate AI document summary.',
      });
    }
  });

  // Document Q&A via Gemini 4 Hydrogen
  app.post('/api/ai/qa', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { storageFileId, ocrText, title, question, history } = req.body as {
        storageFileId?: string;
        ocrText?: string;
        title?: string;
        question?: string;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      };

      if (!question || !question.trim()) {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }

      const ai = getGeminiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      const trimmedText = (ocrText || '').trim();
      if (trimmedText.length > 0) {
        parts.push({
          text: `Document Title: ${title || 'Document'}\n\nExtracted Document Text:\n${trimmedText.slice(0, 60000)}`,
        });
      } else if (storageFileId) {
        const record = readStoredFile(storageFileId);
        if (record) {
          if (isTextLikeMime(record.meta.mimeType, record.meta.originalName)) {
            parts.push({
              text: `Document Title: ${title || record.meta.originalName}\n\nDocument Contents:\n${record.buffer.toString('utf-8').slice(0, 60000)}`,
            });
          } else {
            parts.push({
              inlineData: {
                mimeType: record.meta.mimeType,
                data: record.buffer.toString('base64'),
              },
            });
          }
        }
      }

      const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
      if (recentHistory.length > 0) {
        parts.push({
          text: `Recent conversation:\n${recentHistory
            .map((m) => `${m.role === 'user' ? 'User' : 'Analyst'}: ${m.content}`)
            .join('\n')}`,
        });
      }

      parts.push({
        text: `User Question: ${question.trim()}`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are a document intelligence assistant inside DocuFlow. Answer questions accurately using only the provided document context. Quote or cite section titles or page numbers when available. If the answer is not found in the document, state that clearly.',
        },
      });

      res.json({
        answer: (response.text || 'No response generated.').trim().slice(0, 12000),
      });
    } catch (error) {
      console.error('QA Error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to answer document question.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DocuFlow server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
