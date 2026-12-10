import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  analyzeItemPhotograph,
  generateAnalyticsInsights,
  generateInvestigationBrief,
} from './src/server/geminiService.ts';
import {
  createEvidenceStorageFromEnv,
  normalizeVisibility,
  type EvidenceStorageProvider,
} from './src/server/storageService.ts';
import { generateCandidateMatches } from './src/services/matchingEngine.ts';
import { buildAggregatedAnalyticsCsv, type CampusAnalyticsSummary } from './src/services/analyticsEngine.ts';
import type { FoundReport, LostReport } from './src/types/findora.ts';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const SAFE_FILENAME_REGEX = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
const DEFAULT_OPERATOR_ID = 'findora_operator';

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (!parsed.projectId || parsed.projectId === 'remixed-project-id') return null;
    return parsed.projectId;
  } catch {
    return null;
  }
}

export function detectImageMimeFromMagicBytes(buffer: Buffer): { mime: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

export interface CreateAppOptions {
  uploadDir?: string;
  storageOverride?: EvidenceStorageProvider;
  allowedOriginsOverride?: string[];
  nodeEnvOverride?: string;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();
  app.set('trust proxy', 1);

  const nodeEnv = options.nodeEnvOverride ?? process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const storage: EvidenceStorageProvider =
    options.storageOverride ??
    createEvidenceStorageFromEnv({
      uploadDir: options.uploadDir,
    });

  // Strict CORS allowlist: explicit APP_URL + ALLOWED_ORIGINS only (no wildcard Cloud Run origins)
  const rawOrigins = options.allowedOriginsOverride ?? [
    process.env.APP_URL ?? '',
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
    ...(!isProd ? ['http://localhost:3000', 'http://127.0.0.1:3000'] : []),
  ];

  const configuredOrigins = new Set<string>(
    rawOrigins
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true); // Same-origin or server-to-server health probe
        const normalized = origin.trim().replace(/\/$/, '');
        if (configuredOrigins.has(normalized)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not permitted by CORS policy'));
      },
      credentials: false,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    }),
  );

  app.use(express.json({ limit: '10mb' }));

  // Global API rate limiter
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Please retry shortly.' },
  });

  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'AI analysis rate limit reached. Please wait a minute before retrying.' },
  });

  app.use('/api', apiLimiter);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  });

  // Public Health Endpoint for Cloud Run (reports truthful GCS vs local-dev status)
  app.get('/api/health', async (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    const storageHealth = await storage.checkHealth();
    const healthy = storageHealth.storageReady;

    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'ok' : 'degraded',
      service: 'findora-ai',
      geminiConfigured,
      firebaseProjectConfigured: Boolean(loadFirebaseProjectId()),
      storageMode: storageHealth.storageMode,
      storageReady: storageHealth.storageReady,
      storageDetail: storageHealth.detail,
      timestamp: new Date().toISOString(),
    });
  });

  // Evidence Image Upload (stores in GCS when configured, otherwise clearly labelled local-dev storage)
  app.post(
    '/api/uploads/image',
    aiLimiter,
    upload.single('image'),
    async (req: Request, res: Response) => {
      try {
        if (!req.file || !req.file.buffer) {
          res.status(400).json({ error: 'No image file provided.' });
          return;
        }
        const detected = detectImageMimeFromMagicBytes(req.file.buffer);
        if (!detected) {
          res.status(400).json({
            error: 'Unsupported image format. Only valid JPEG, PNG, and WEBP photographs are accepted.',
          });
          return;
        }

        const fileName = `${crypto.randomUUID()}.${detected.ext}`;
        const visibility = normalizeVisibility(req.body?.visibility);

        await storage.saveObject(fileName, req.file.buffer, {
          ownerId: DEFAULT_OPERATOR_ID,
          visibility,
          mimeType: detected.mime,
          sizeBytes: req.file.buffer.length,
          uploadedAt: new Date().toISOString(),
        });

        res.status(201).json({
          photoUrl: `/api/uploads/${fileName}`,
          mimeType: detected.mime,
          sizeBytes: req.file.buffer.length,
          visibility,
          storageMode: storage.kind,
        });
      } catch (err) {
        console.error('Upload error:', err);
        res.status(500).json({ error: 'Failed to store uploaded evidence photograph.' });
      }
    },
  );

  // Evidence Image Retrieval (strict filename validation prevents path traversal)
  app.get('/api/uploads/:filename', async (req: Request, res: Response) => {
    const filename = String(req.params.filename ?? '');
    if (!SAFE_FILENAME_REGEX.test(filename)) {
      res.status(400).json({ error: 'Invalid photograph identifier.' });
      return;
    }

    try {
      const stored = await storage.getObject(filename);
      if (!stored) {
        res.status(404).json({ error: 'Evidence photograph not found.' });
        return;
      }

      res.setHeader('Content-Type', stored.metadata.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.send(stored.buffer);
    } catch (err) {
      console.error('Evidence retrieval error:', err);
      res.status(500).json({ error: 'Failed to retrieve evidence photograph.' });
    }
  });

  // Evidence Photo Visibility Metadata Update
  app.patch('/api/uploads/:filename/visibility', async (req: Request, res: Response) => {
    const filename = String(req.params.filename ?? '');
    if (!SAFE_FILENAME_REGEX.test(filename)) {
      res.status(400).json({ error: 'Invalid photograph identifier.' });
      return;
    }

    const nextVisibility = req.body?.visibility;
    if (nextVisibility !== 'campus' && nextVisibility !== 'private') {
      res.status(400).json({ error: 'Visibility must be either "campus" or "private".' });
      return;
    }

    try {
      const existing = await storage.getObject(filename);
      if (!existing) {
        res.status(404).json({ error: 'Evidence photograph not found.' });
        return;
      }

      const updated = await storage.updateVisibility(filename, nextVisibility);
      res.json({ filename, visibility: updated?.visibility ?? nextVisibility });
    } catch (err) {
      console.error('Visibility update error:', err);
      res.status(500).json({ error: 'Failed to update photograph visibility.' });
    }
  });

  // Gemini Visual Detective Analysis (Real @google/genai server-side vision)
  app.post(
    '/api/ai/analyze-image',
    aiLimiter,
    upload.single('image'),
    async (req: Request, res: Response) => {
      try {
        let buffer: Buffer | null = null;

        if (req.file?.buffer) {
          buffer = req.file.buffer;
        } else if (typeof req.body?.imageBase64 === 'string') {
          const cleanBase64 = req.body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
          buffer = Buffer.from(cleanBase64, 'base64');
        }

        if (!buffer || buffer.length === 0) {
          res.status(400).json({ error: 'Provide an image file or base64 photograph for visual analysis.' });
          return;
        }
        if (buffer.length > MAX_UPLOAD_BYTES) {
          res.status(413).json({ error: 'Photograph exceeds the 5 MB analysis limit.' });
          return;
        }

        const detected = detectImageMimeFromMagicBytes(buffer);
        if (!detected) {
          res.status(400).json({ error: 'Invalid image binary. Only JPEG, PNG, and WEBP are supported.' });
          return;
        }

        const analysis = await analyzeItemPhotograph(buffer.toString('base64'), detected.mime);
        res.json({ analysis, analyzedBy: 'gemini-4-hydrogen', timestamp: new Date().toISOString() });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gemini visual analysis failed.';
        const status = /GEMINI_API_KEY/i.test(message) ? 503 : /429|RESOURCE_EXHAUSTED/i.test(message) ? 429 : 502;
        res.status(status).json({ error: message });
      }
    },
  );

  // Gemini Investigation Assistant
  app.post('/api/ai/investigation-assist', aiLimiter, async (req: Request, res: Response) => {
    try {
      const { caseCode, lostReport, candidateMatches, timeline, userQuestion } = req.body ?? {};
      if (!caseCode || !lostReport || typeof lostReport !== 'object') {
        res.status(400).json({ error: 'Valid caseCode and lostReport are required.' });
        return;
      }

      const brief = await generateInvestigationBrief({
        caseCode: String(caseCode).slice(0, 40),
        lostReport: lostReport as Record<string, unknown>,
        candidateMatches: Array.isArray(candidateMatches) ? candidateMatches.slice(0, 10) : [],
        timeline: Array.isArray(timeline) ? timeline.map(String).slice(0, 30) : [],
        userQuestion: typeof userQuestion === 'string' ? userQuestion.slice(0, 400) : undefined,
      });

      res.json({ brief, timestamp: new Date().toISOString() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini investigation assistant failed.';
      const status = /GEMINI_API_KEY/i.test(message) ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });

  // Gemini Analytics Insights (strictly from aggregated stats)
  app.post('/api/ai/analytics-insights', aiLimiter, async (req: Request, res: Response) => {
    try {
      const summary = req.body?.summary as CampusAnalyticsSummary | undefined;
      if (!summary || typeof summary.totalLost !== 'number' || typeof summary.totalFound !== 'number') {
        res.status(400).json({ error: 'Aggregated analytics summary is required.' });
        return;
      }
      const insights = await generateAnalyticsInsights(summary);
      res.json({ insights, timestamp: new Date().toISOString() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini analytics insight generation failed.';
      const status = /GEMINI_API_KEY/i.test(message) ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });

  // Server-side Deterministic Matching Evaluation Endpoint
  app.post('/api/matching/evaluate', (req: Request, res: Response) => {
    const { lostReports, foundReports, existingMatchIds, minScore } = req.body ?? {};
    if (!Array.isArray(lostReports) || !Array.isArray(foundReports)) {
      res.status(400).json({ error: 'lostReports and foundReports arrays are required.' });
      return;
    }

    const candidates = generateCandidateMatches(
      (lostReports as LostReport[]).slice(0, 200),
      (foundReports as FoundReport[]).slice(0, 200),
      new Set(Array.isArray(existingMatchIds) ? existingMatchIds.map(String) : []),
      typeof minScore === 'number' ? Math.max(0, Math.min(100, minScore)) : 30,
    );

    res.json({ candidates, count: candidates.length });
  });

  // Aggregated Privacy-Safe CSV Analytics Export
  app.post('/api/analytics/export-csv', (req: Request, res: Response) => {
    const summary = req.body?.summary as CampusAnalyticsSummary | undefined;
    if (!summary || typeof summary.totalLost !== 'number') {
      res.status(400).json({ error: 'Valid aggregated analytics summary is required.' });
      return;
    }

    const csv = buildAggregatedAnalyticsCsv(summary);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="findora-campus-analytics.csv"');
    res.send(csv);
  });

  // Multer, CORS & global API error handler
  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `File upload error: ${err.message}` });
      return;
    }
    if (err && /CORS policy/i.test(err.message)) {
      res.status(403).json({ error: err.message });
      return;
    }
    if (err && req.path.startsWith('/api/')) {
      res.status(400).json({ error: err.message || 'API request failed.' });
      return;
    }
    next(err);
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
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

  app.listen(port, '0.0.0.0', () => {
    console.log(`FINDORA AI server running on http://0.0.0.0:${port}`);
  });
}

// Only start listening when executed directly (allows Vitest to import createApp safely)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') ||
    process.argv[1].endsWith('server.js') ||
    process.argv[1].endsWith('server.mjs'));

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start FINDORA AI server:', err);
    process.exit(1);
  });
}
