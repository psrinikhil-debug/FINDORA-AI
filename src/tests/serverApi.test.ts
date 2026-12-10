import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, detectImageMimeFromMagicBytes } from '../../server.ts';
import {
  GcsEvidenceStorage,
  type GcsBucketLike,
  type GcsFileLike,
} from '../server/storageService.ts';

function createFakeGcsBucket(options: { bucketExists?: boolean; failExists?: boolean } = {}) {
  const objects = new Map<
    string,
    {
      buffer: Buffer;
      contentType: string;
      metadata: Record<string, string>;
    }
  >();

  let bucketExists = options.bucketExists ?? true;
  let failExists = options.failExists ?? false;

  const bucket: GcsBucketLike = {
    name: 'findora-unit-test-bucket',
    async exists() {
      if (failExists) {
        throw new Error('Simulated ADC credential failure');
      }
      return [bucketExists];
    },
    file(objectName: string): GcsFileLike {
      return {
        async save(data, opts) {
          objects.set(objectName, {
            buffer: Buffer.from(data),
            contentType: opts?.contentType ?? 'application/octet-stream',
            metadata: { ...(opts?.metadata?.metadata ?? {}) },
          });
        },
        async exists() {
          return [objects.has(objectName)];
        },
        async download() {
          const entry = objects.get(objectName);
          if (!entry) throw new Error('No such object');
          return [Buffer.from(entry.buffer)];
        },
        async getMetadata() {
          const entry = objects.get(objectName);
          if (!entry) throw new Error('No such object');
          return [
            {
              contentType: entry.contentType,
              size: entry.buffer.length,
              metadata: { ...entry.metadata },
            },
          ];
        },
        async setMetadata(meta) {
          const entry = objects.get(objectName);
          if (!entry) throw new Error('No such object');
          entry.metadata = { ...(meta.metadata ?? {}) };
        },
      };
    },
  };

  return { bucket, objects };
}

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const SAMPLE_ANALYTICS_SUMMARY = {
  totalLost: 3,
  totalFound: 2,
  totalRecovered: 1,
  recoveryRatePct: 33,
  avgRecoveryHours: 4.5,
  pendingClaims: 1,
  activeInvestigations: 1,
  lostByCategory: [],
  foundByCategory: [],
  reportsByDay: [],
  reportsByHour: [],
  monthlyTrends: [],
  categoryRecoveryRates: [],
  hotspots: [],
};

async function startTestServer(app: ReturnType<typeof createApp>) {
  let server!: Server;
  let baseUrl = '';
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
  return { server, baseUrl };
}

describe('FINDORA AI Express Backend API — Open Access, Strict CORS & Storage', () => {
  let server: Server;
  let baseUrl = '';
  let tmpUploadDir = '';

  beforeAll(async () => {
    tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'findora-test-uploads-'));
    const app = createApp({
      uploadDir: tmpUploadDir,
      nodeEnvOverride: 'production',
      allowedOriginsOverride: ['https://findora.example.edu'],
    });

    const started = await startTestServer(app);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpUploadDir, { recursive: true, force: true });
  });

  it('serves GET /api/health and labels local fallback clearly as local-dev', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      service: string;
      storageMode: string;
      storageReady: boolean;
    };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('findora-ai');
    expect(body.storageMode).toBe('local-dev');
    expect(body.storageReady).toBe(true);
  });

  it('enforces strict CORS allowlist and blocks arbitrary *.run.app wildcard origins', async () => {
    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://findora.example.edu' },
    });
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('https://findora.example.edu');

    const evilRunAppRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://attacker-evil-service.run.app' },
    });
    expect(evilRunAppRes.status).toBe(403);
    expect(evilRunAppRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('validates image magic bytes, stores uploads, updates visibility, and blocks path traversal', async () => {
    const fakeForm = new FormData();
    fakeForm.append('image', new Blob(['not a real jpeg'], { type: 'image/jpeg' }), 'fake.jpg');
    const badRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      body: fakeForm,
    });
    expect(badRes.status).toBe(400);

    expect(detectImageMimeFromMagicBytes(VALID_PNG_BYTES)?.mime).toBe('image/png');

    const goodForm = new FormData();
    goodForm.append('image', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'evidence.png');
    goodForm.append('visibility', 'private');
    const okRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      body: goodForm,
    });
    expect(okRes.status).toBe(201);
    const uploaded = (await okRes.json()) as {
      photoUrl: string;
      visibility: string;
      storageMode: string;
    };
    expect(uploaded.photoUrl).toMatch(/^\/api\/uploads\/[a-f0-9-]{36}\.png$/);
    expect(uploaded.visibility).toBe('private');
    expect(uploaded.storageMode).toBe('local-dev');

    const fetchRes = await fetch(`${baseUrl}${uploaded.photoUrl}`);
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.headers.get('content-type')).toContain('image/png');

    const filename = uploaded.photoUrl.replace('/api/uploads/', '');
    const patchRes = await fetch(`${baseUrl}/api/uploads/${filename}/visibility`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: 'campus' }),
    });
    expect(patchRes.status).toBe(200);

    const traversal = await fetch(`${baseUrl}/api/uploads/..%2Fpackage.json`);
    expect(traversal.status).toBe(400);
  });

  it('evaluates matching candidates and exports privacy-safe CSV without auth tokens', async () => {
    const matchRes = await fetch(`${baseUrl}/api/matching/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lostReports: [
          {
            id: 'l1',
            reportCode: 'LST-1',
            reporterId: 'findora_operator',
            reporterName: 'Operator',
            itemName: 'Blue water bottle',
            category: 'Water Bottle',
            description: 'Insulated stainless steel blue water bottle',
            primaryColor: 'Blue',
            locationName: 'Osmania University Main Library',
            incidentAt: '2026-12-09T10:00:00.000Z',
            status: 'active',
            visibility: 'campus',
            isDemo: false,
          },
        ],
        foundReports: [
          {
            id: 'f1',
            reportCode: 'FND-1',
            reporterId: 'findora_operator',
            reporterName: 'Operator',
            itemName: 'Blue insulated water bottle',
            category: 'Water Bottle',
            description: 'Stainless steel blue bottle found at Osmania University Main Library',
            primaryColor: 'Blue',
            locationName: 'Osmania University Main Library',
            incidentAt: '2026-12-09T11:30:00.000Z',
            status: 'active',
            visibility: 'campus',
            isDemo: false,
          },
        ],
        existingMatchIds: [],
      }),
    });
    expect(matchRes.status).toBe(200);
    expect(((await matchRes.json()) as { count: number }).count).toBe(1);

    const csvRes = await fetch(`${baseUrl}/api/analytics/export-csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: SAMPLE_ANALYTICS_SUMMARY }),
    });
    expect(csvRes.status).toBe(200);
    expect(await csvRes.text()).toContain('Recovery Rate (%),33');
  });

  it('returns clear error (never fake output) when Gemini image payload is invalid', async () => {
    const res = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});

describe('FINDORA AI Google Cloud Storage Adapter (GcsEvidenceStorage + Express Integration)', () => {
  let server: Server;
  let baseUrl = '';
  const fakeGcs = createFakeGcsBucket({ bucketExists: true });

  beforeAll(async () => {
    const gcsStorage = new GcsEvidenceStorage({
      bucketName: 'findora-unit-test-bucket',
      bucketOverride: fakeGcs.bucket,
    });

    const app = createApp({
      storageOverride: gcsStorage,
      allowedOriginsOverride: ['https://findora.example.edu'],
      nodeEnvOverride: 'production',
    });

    const started = await startTestServer(app);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('reports storageMode=gcs only when configured GCS bucket exists and is reachable', async () => {
    const healthyRes = await fetch(`${baseUrl}/api/health`);
    expect(healthyRes.status).toBe(200);
    const body = (await healthyRes.json()) as {
      status: string;
      storageMode: string;
      storageReady: boolean;
    };
    expect(body.status).toBe('ok');
    expect(body.storageMode).toBe('gcs');
    expect(body.storageReady).toBe(true);

    const brokenFake = createFakeGcsBucket({ failExists: true });
    const brokenStorage = new GcsEvidenceStorage({
      bucketName: 'broken-bucket',
      bucketOverride: brokenFake.bucket,
    });
    const brokenHealth = await brokenStorage.checkHealth();
    expect(brokenHealth.storageMode).toBe('gcs-error');
    expect(brokenHealth.storageReady).toBe(false);
  });

  it('stores evidence in GCS evidence/<uuid>.png with metadata and serves downloads cleanly', async () => {
    const form = new FormData();
    form.append('image', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'wallet.png');
    form.append('visibility', 'campus');

    const uploadRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const body = (await uploadRes.json()) as { photoUrl: string; storageMode: string; visibility: string };
    expect(body.storageMode).toBe('gcs');

    const fileName = body.photoUrl.replace('/api/uploads/', '');
    const storedEntry = fakeGcs.objects.get(`evidence/${fileName}`);
    expect(storedEntry).toBeDefined();
    expect(storedEntry?.metadata.visibility).toBe('campus');

    const downloadRes = await fetch(`${baseUrl}${body.photoUrl}`);
    expect(downloadRes.status).toBe(200);
    const bytes = Buffer.from(await downloadRes.arrayBuffer());
    expect(bytes.equals(VALID_PNG_BYTES)).toBe(true);

    const patchRes = await fetch(`${baseUrl}/api/uploads/${fileName}/visibility`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility: 'private' }),
    });
    expect(patchRes.status).toBe(200);
    expect(fakeGcs.objects.get(`evidence/${fileName}`)?.metadata.visibility).toBe('private');
  });
});
