import { auth } from '../firebase.ts';
import type {
  FoundReport,
  GeminiVisualAnalysis,
  LostReport,
} from '../types/findora.ts';
import type { CampusAnalyticsSummary } from './analyticsEngine.ts';
import type { CandidateMatchResult } from './matchingEngine.ts';

async function getBearerHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') ?? '';
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const body = (await res.json()) as { error?: string };
      throw new Error(body.error || `Request failed (${res.status})`);
    }
    throw new Error(`Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function uploadEvidencePhoto(
  file: File,
  visibility: 'campus' | 'private' = 'campus',
): Promise<{
  photoUrl: string;
  mimeType: string;
  sizeBytes: number;
  visibility: 'campus' | 'private';
  storageMode: string;
}> {
  const headers = await getBearerHeaders();
  const form = new FormData();
  form.append('image', file);
  form.append('visibility', visibility);
  const res = await fetch('/api/uploads/image', {
    method: 'POST',
    headers,
    body: form,
  });
  return parseJsonOrThrow(res);
}

export async function updateEvidencePhotoVisibility(
  photoUrl: string,
  visibility: 'campus' | 'private',
): Promise<{ filename: string; visibility: 'campus' | 'private' } | null> {
  if (!photoUrl.startsWith('/api/uploads/')) return null;
  const filename = photoUrl.slice('/api/uploads/'.length);
  if (!filename) return null;
  const headers = await getBearerHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`/api/uploads/${encodeURIComponent(filename)}/visibility`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ visibility }),
  });
  return parseJsonOrThrow(res);
}

export async function analyzeEvidencePhoto(file: File): Promise<{
  analysis: GeminiVisualAnalysis;
  analyzedBy: string;
  timestamp: string;
}> {
  const headers = await getBearerHeaders();
  const form = new FormData();
  form.append('image', file);
  const res = await fetch('/api/ai/analyze-image', {
    method: 'POST',
    headers,
    body: form,
  });
  return parseJsonOrThrow(res);
}

export async function fetchProtectedImageBlobUrl(photoUrl: string): Promise<string> {
  const headers = await getBearerHeaders();
  const res = await fetch(photoUrl, { method: 'GET', headers });
  if (!res.ok) {
    throw new Error('Unable to load protected photograph.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function fetchInvestigationAssist(payload: {
  caseCode: string;
  lostReport: Record<string, unknown>;
  candidateMatches: Array<Record<string, unknown>>;
  timeline: string[];
  userQuestion?: string;
}): Promise<{
  brief: {
    summary: string;
    missingEvidence: string[];
    conflicts: string[];
    recommendedNextSteps: string[];
  };
  timestamp: string;
}> {
  const headers = await getBearerHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/investigation-assist', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAnalyticsInsights(summary: CampusAnalyticsSummary): Promise<{
  insights: {
    headline: string;
    observations: string[];
    operationalRecommendations: string[];
  };
  timestamp: string;
}> {
  const headers = await getBearerHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/analytics-insights', {
    method: 'POST',
    headers,
    body: JSON.stringify({ summary }),
  });
  return parseJsonOrThrow(res);
}

export async function evaluateMatchesOnServer(
  lostReports: LostReport[],
  foundReports: FoundReport[],
  existingMatchIds: string[],
  minScore = 30,
): Promise<{ candidates: CandidateMatchResult[]; count: number }> {
  const headers = await getBearerHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/matching/evaluate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ lostReports, foundReports, existingMatchIds, minScore }),
  });
  return parseJsonOrThrow(res);
}

export async function exportAnalyticsCsvFromServer(summary: CampusAnalyticsSummary): Promise<string> {
  const headers = await getBearerHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/analytics/export-csv', {
    method: 'POST',
    headers,
    body: JSON.stringify({ summary }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'CSV export failed.' }));
    throw new Error(err.error || 'CSV export failed.');
  }
  return res.text();
}

export async function fetchServerHealth(): Promise<{
  status: string;
  service: string;
  geminiConfigured: boolean;
  firebaseProjectConfigured: boolean;
  storageMode: string;
  storageReady: boolean;
  storageDetail?: string;
  timestamp: string;
}> {
  const res = await fetch('/api/health');
  return parseJsonOrThrow(res);
}
