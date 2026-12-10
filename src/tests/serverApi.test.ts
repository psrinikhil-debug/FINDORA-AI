import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createApp, detectImageMimeFromMagicBytes } from '../../server.ts';
import {
  GcsEvidenceStorage,
  type GcsBucketLike,
  type GcsFileLike,
} from '../server/storageService.ts';

/**
 * In-memory GCS bucket double implementing the @google-cloud/storage Bucket/File contract.
 * Tests real GcsEvidenceStorage logic (paths, custom metadata, health probe, errors)
 * without fabricating live Google Cloud credentials or live bucket connectivity.
 */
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

  return {
    bucket,
    objects,
    setBucketState(state: { bucketExists?: boolean; failExists?: boolean }) {
      if (state.bucketExists !== undefined) bucketExists = state.bucketExists;
      if (state.failExists !== undefined) failExists = state.failExists;
    },
  };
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

/**
 * Express API Integration Tests (with mocked Firebase ID token verifier).
 * Live Google Gemini, live GCS bucket, and live Cloud Firestore require real GCP credentials.
 */
describe('FINDORA AI Express Backend API — Local Dev Storage, Strict CORS & Authorization', () => {
  let server: Server;
  let baseUrl = '';
  let tmpUploadDir = '';

  const ownerToken = 'owner-verified-token';
  const otherStudentToken = 'other-student-token';
  const staffToken = 'staff-reviewer-token';
  const unverifiedToken = 'unverified-email-token';

  beforeAll(async () => {
    tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'findora-test-uploads-'));
    const app = createApp({
      uploadDir: tmpUploadDir,
      nodeEnvOverride: 'production',
      allowedOriginsOverride: ['https://findora.example.edu'],
      staffEmailsOverride: ['reviewer@campus.edu'],
      verifyTokenOverride: async (token: string): Promise<DecodedIdToken> => {
        if (token === ownerToken) {
          return {
            uid: 'owner-uid-1',
            email: 'owner@campus.edu',
            email_verified: true,
          } as DecodedIdToken;
        }
        if (token === otherStudentToken) {
          return {
            uid: 'student-uid-2',
            email: 'other@campus.edu',
            email_verified: true,
          } as DecodedIdToken;
        }
        if (token === staffToken) {
          return {
            uid: 'staff-uid-9',
            email: 'reviewer@campus.edu',
            email_verified: true,
            role: 'reviewer',
          } as unknown as DecodedIdToken;
        }
        if (token === unverifiedToken) {
          return {
            uid: 'test-user-unverified',
            email: 'unverified@campus.edu',
            email_verified: false,
          } as DecodedIdToken;
        }
        throw new Error('Invalid token');
      },
    });

    const started = await startTestServer(app);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpUploadDir, { recursive: true, force: true });
  });

  it('serves GET /api/health without auth and labels local fallback clearly as local-dev', async () => {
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

  it('rejects unauthenticated requests with 401 and unverified emails with 403', async () => {
    const unauth = await fetch(`${baseUrl}/api/matching/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lostReports: [], foundReports: [] }),
    });
    expect(unauth.status).toBe(401);

    const unverified = await fetch(`${baseUrl}/api/matching/evaluate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${unverifiedToken}`,
      },
      body: JSON.stringify({ lostReports: [], foundReports: [] }),
    });
    expect(unverified.status).toBe(403);
  });

  it('validates image magic bytes and enforces private photo access control & visibility updates', async () => {
    // Reject spoofed file with text bytes pretending to be image/jpeg
    const fakeForm = new FormData();
    fakeForm.append('image', new Blob(['not a real jpeg'], { type: 'image/jpeg' }), 'fake.jpg');
    const badRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: fakeForm,
    });
    expect(badRes.status).toBe(400);

    expect(detectImageMimeFromMagicBytes(VALID_PNG_BYTES)?.mime).toBe('image/png');

    // Upload PRIVATE photo as owner-uid-1
    const privForm = new FormData();
    privForm.append('image', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'private.png');
    privForm.append('visibility', 'private');
    const okRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: privForm,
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

    // Public unauthenticated fetch MUST fail with 401
    expect((await fetch(`${baseUrl}${uploaded.photoUrl}`)).status).toBe(401);

    // Another authenticated student MUST be blocked with 403 on private photo
    const otherFetch = await fetch(`${baseUrl}${uploaded.photoUrl}`, {
      headers: { Authorization: `Bearer ${otherStudentToken}` },
    });
    expect(otherFetch.status).toBe(403);

    // Owner succeeds
    const ownerFetch = await fetch(`${baseUrl}${uploaded.photoUrl}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(ownerFetch.status).toBe(200);
    expect(ownerFetch.headers.get('content-type')).toContain('image/png');

    // Authorized staff succeeds
    const staffFetch = await fetch(`${baseUrl}${uploaded.photoUrl}`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    expect(staffFetch.status).toBe(200);

    // Non-owner cannot change visibility
    const filename = uploaded.photoUrl.replace('/api/uploads/', '');
    const forbiddenPatch = await fetch(`${baseUrl}/api/uploads/${filename}/visibility`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherStudentToken}`,
      },
      body: JSON.stringify({ visibility: 'campus' }),
    });
    expect(forbiddenPatch.status).toBe(403);

    // Owner switches visibility to campus -> now other authenticated student can view
    const ownerPatch = await fetch(`${baseUrl}/api/uploads/${filename}/visibility`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ visibility: 'campus' }),
    });
    expect(ownerPatch.status).toBe(200);

    const campusFetch = await fetch(`${baseUrl}${uploaded.photoUrl}`, {
      headers: { Authorization: `Bearer ${otherStudentToken}` },
    });
    expect(campusFetch.status).toBe(200);

    // Path traversal attempt is rejected
    const traversal = await fetch(`${baseUrl}/api/uploads/..%2Fpackage.json`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(traversal.status).toBe(400);
  });

  it('enforces server-side authorization on analytics export, analytics insights, matching, and investigation assist', async () => {
    // Student is denied CSV export & analytics insights (403)
    const studentCsv = await fetch(`${baseUrl}/api/analytics/export-csv`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherStudentToken}`,
      },
      body: JSON.stringify({ summary: SAMPLE_ANALYTICS_SUMMARY }),
    });
    expect(studentCsv.status).toBe(403);

    const studentInsights = await fetch(`${baseUrl}/api/ai/analytics-insights`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherStudentToken}`,
      },
      body: JSON.stringify({ summary: SAMPLE_ANALYTICS_SUMMARY }),
    });
    expect(studentInsights.status).toBe(403);

    // Staff succeeds on CSV export (200)
    const staffCsv = await fetch(`${baseUrl}/api/analytics/export-csv`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ summary: SAMPLE_ANALYTICS_SUMMARY }),
    });
    expect(staffCsv.status).toBe(200);
    expect(await staffCsv.text()).toContain('Recovery Rate (%),33');

    // Investigation assist rejects non-owner student trying to inspect someone else's case
    const forbiddenInvest = await fetch(`${baseUrl}/api/ai/investigation-assist`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherStudentToken}`,
      },
      body: JSON.stringify({
        caseCode: 'INV-001',
        lostReport: {
          reporterId: 'owner-uid-1',
          visibility: 'private',
          itemName: 'Wallet',
        },
      }),
    });
    expect(forbiddenInvest.status).toBe(403);

    // Matching endpoint filters out unauthorized private reports for non-staff callers
    const matchingPayload = {
      lostReports: [
        {
          id: 'l-private',
          reportCode: 'LST-PRIV',
          reporterId: 'owner-uid-1',
          reporterName: 'Owner',
          itemName: 'Blue water bottle',
          category: 'Water Bottle',
          description: 'Insulated stainless steel blue water bottle',
          primaryColor: 'Blue',
          locationName: 'Osmania University Main Library',
          incidentAt: '2026-12-09T10:00:00.000Z',
          status: 'active',
          visibility: 'private',
          isDemo: false,
        },
      ],
      foundReports: [
        {
          id: 'f-campus',
          reportCode: 'FND-1',
          reporterId: 'student-uid-2',
          reporterName: 'Finder',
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
    };

    const otherStudentMatch = await fetch(`${baseUrl}/api/matching/evaluate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherStudentToken}`,
      },
      body: JSON.stringify(matchingPayload),
    });
    expect(otherStudentMatch.status).toBe(200);
    expect(((await otherStudentMatch.json()) as { count: number }).count).toBe(0);

    const ownerMatch = await fetch(`${baseUrl}/api/matching/evaluate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify(matchingPayload),
    });
    expect(ownerMatch.status).toBe(200);
    expect(((await ownerMatch.json()) as { count: number }).count).toBe(1);
  });

  it('returns clear error (never fake output) when Gemini image payload is invalid', async () => {
    const res = await fetch(`${baseUrl}/api/ai/analyze-image`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});

describe('FINDORA AI Google Cloud Storage Adapter (GcsEvidenceStorage + Express Integration)', () => {
  let server: Server;
  let baseUrl = '';
  const fakeGcs = createFakeGcsBucket({ bucketExists: true });

  const ownerToken = 'gcs-owner-token';
  const strangerToken = 'gcs-stranger-token';
  const adminToken = 'gcs-admin-token';

  beforeAll(async () => {
    const gcsStorage = new GcsEvidenceStorage({
      bucketName: 'findora-unit-test-bucket',
      bucketOverride: fakeGcs.bucket,
    });

    const app = createApp({
      storageOverride: gcsStorage,
      allowedOriginsOverride: ['https://findora.example.edu'],
      nodeEnvOverride: 'production',
      verifyTokenOverride: async (token: string): Promise<DecodedIdToken> => {
        if (token === ownerToken) {
          return { uid: 'gcs-owner-1', email: 'u1@campus.edu', email_verified: true } as DecodedIdToken;
        }
        if (token === strangerToken) {
          return { uid: 'gcs-stranger-2', email: 'u2@campus.edu', email_verified: true } as DecodedIdToken;
        }
        if (token === adminToken) {
          return {
            uid: 'gcs-admin-9',
            email: 'psrinikhil@gmail.com',
            email_verified: true,
          } as DecodedIdToken;
        }
        throw new Error('Invalid token');
      },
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

    // Verify a failing GCS bucket NEVER reports storageMode='gcs'
    const brokenFake = createFakeGcsBucket({ failExists: true });
    const brokenStorage = new GcsEvidenceStorage({
      bucketName: 'broken-bucket',
      bucketOverride: brokenFake.bucket,
    });
    const brokenHealth = await brokenStorage.checkHealth();
    expect(brokenHealth.storageMode).toBe('gcs-error');
    expect(brokenHealth.storageReady).toBe(false);
  });

  it('stores evidence in GCS evidence/<uuid>.png with owner/visibility metadata and enforces private access', async () => {
    const form = new FormData();
    form.append('image', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'wallet.png');
    form.append('visibility', 'private');

    const uploadRes = await fetch(`${baseUrl}/api/uploads/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: form,
    });
    expect(uploadRes.status).toBe(201);
    const body = (await uploadRes.json()) as { photoUrl: string; storageMode: string; visibility: string };
    expect(body.storageMode).toBe('gcs');
    expect(body.visibility).toBe('private');

    const fileName = body.photoUrl.replace('/api/uploads/', '');
    const storedEntry = fakeGcs.objects.get(`evidence/${fileName}`);
    expect(storedEntry).toBeDefined();
    expect(storedEntry?.metadata.ownerId).toBe('gcs-owner-1');
    expect(storedEntry?.metadata.visibility).toBe('private');

    // Stranger gets 403
    const strangerRes = await fetch(`${baseUrl}${body.photoUrl}`, {
      headers: { Authorization: `Bearer ${strangerToken}` },
    });
    expect(strangerRes.status).toBe(403);

    // Owner gets 200 and exact bytes
    const ownerRes = await fetch(`${baseUrl}${body.photoUrl}`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(ownerRes.status).toBe(200);
    const bytes = Buffer.from(await ownerRes.arrayBuffer());
    expect(bytes.equals(VALID_PNG_BYTES)).toBe(true);

    // Bootstrapped admin gets 200
    const adminRes = await fetch(`${baseUrl}${body.photoUrl}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminRes.status).toBe(200);

    // Owner updates visibility to campus -> GCS object metadata updates & stranger can now read
    const patchRes = await fetch(`${baseUrl}/api/uploads/${fileName}/visibility`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ visibility: 'campus' }),
    });
    expect(patchRes.status).toBe(200);
    expect(fakeGcs.objects.get(`evidence/${fileName}`)?.metadata.visibility).toBe('campus');

    const strangerAfterPatch = await fetch(`${baseUrl}${body.photoUrl}`, {
      headers: { Authorization: `Bearer ${strangerToken}` },
    });
    expect(strangerAfterPatch.status).toBe(200);
  });
});
