import { describe, expect, it } from 'vitest';
import {
  buildMatchId,
  evaluateMatch,
  generateCandidateMatches,
} from '../services/matchingEngine.ts';
import type { FoundReport, LostReport } from '../types/findora.ts';

function makeLost(overrides: Partial<LostReport> = {}): LostReport {
  return {
    id: 'lost_1',
    reportCode: 'LST-1001',
    reporterId: 'user_lost',
    reporterName: 'Student A',
    itemName: 'Black leather bifold wallet',
    category: 'Wallet',
    description: 'Compact black leather wallet with brown inner stitching and metallic emblem.',
    primaryColor: 'Black',
    secondaryColors: ['Brown'],
    brand: 'Heritage',
    material: 'Leather',
    shape: 'Rectangular',
    distinctiveFeatures: ['Metallic corner emblem', 'Brown stitching'],
    locationName: 'Central Science Library',
    latitude: 37.8722,
    longitude: -122.2595,
    incidentAt: '2026-12-09T10:00:00.000Z',
    status: 'active',
    visibility: 'campus',
    isDemo: false,
    ...overrides,
  };
}

function makeFound(overrides: Partial<FoundReport> = {}): FoundReport {
  return {
    id: 'found_1',
    reportCode: 'FND-2001',
    reporterId: 'user_found',
    reporterName: 'Finder B',
    itemName: 'Black leather wallet with metallic emblem',
    category: 'Wallet',
    description: 'Found compact black leather bifold wallet with brown stitching near study desk.',
    primaryColor: 'Black',
    secondaryColors: ['Brown'],
    brand: 'Heritage',
    material: 'Leather',
    shape: 'Rectangular',
    visibleCharacteristics: ['Metallic emblem on corner', 'Brown stitching'],
    locationName: 'Central Science Library',
    latitude: 37.8723,
    longitude: -122.2594,
    incidentAt: '2026-12-09T13:00:00.000Z',
    status: 'active',
    visibility: 'campus',
    isDemo: false,
    ...overrides,
  };
}

describe('Explainable Matching Engine (Unit Tests)', () => {
  it('scores a closely aligned lost and found pair as Strong Potential Match', () => {
    const res = evaluateMatch(makeLost(), makeFound());
    expect(res.compatibilityScore).toBeGreaterThanOrEqual(80);
    expect(res.classification).toBe('Strong Potential Match');
    expect(res.confidenceLevel).toBe('High');
    expect(res.matchingCharacteristics.length).toBeGreaterThan(0);
    expect(res.conflictingCharacteristics).toHaveLength(0);
    expect(res.explanation).toContain('never proof of ownership');
  });

  it('normalizes weights when data is missing instead of penalizing as a mismatch', () => {
    const sparseLost = makeLost({
      primaryColor: '',
      secondaryColors: [],
      brand: '',
      material: '',
      distinctiveFeatures: [],
      latitude: null,
      longitude: null,
      incidentAt: '',
    });
    const sparseFound = makeFound({
      primaryColor: '',
      secondaryColors: [],
      brand: '',
      material: '',
      visibleCharacteristics: [],
      latitude: null,
      longitude: null,
      incidentAt: '',
    });

    const res = evaluateMatch(sparseLost, sparseFound);
    expect(res.conflictingCharacteristics).toHaveLength(0);
    expect(res.missingEvidence.length).toBeGreaterThanOrEqual(3);
    expect(res.confidenceLevel).toBe('Low');
    expect(res.compatibilityScore).toBeGreaterThan(60);
    // Low confidence prevents upgrading to Strong Potential Match
    expect(res.classification).not.toBe('Strong Potential Match');
  });

  it('flags chronological conflict when item is found far earlier than reported lost', () => {
    const res = evaluateMatch(
      makeLost({ incidentAt: '2026-12-09T18:00:00.000Z' }),
      makeFound({ incidentAt: '2026-12-05T10:00:00.000Z' }),
    );
    expect(res.timeScore).toBeLessThanOrEqual(15);
    expect(res.conflictingCharacteristics.some((c) => /earlier than reported lost/i.test(c))).toBe(true);
  });

  it('prevents duplicate matches and excludes recovered or closed reports', () => {
    const lostActive = makeLost({ id: 'lost_a', status: 'active' });
    const lostRecovered = makeLost({ id: 'lost_rec', status: 'recovered' });
    const foundActive = makeFound({ id: 'found_a', status: 'active' });
    const foundClosed = makeFound({ id: 'found_closed', status: 'closed' });

    const existing = new Set([buildMatchId('lost_a', 'found_a')]);
    const noneNew = generateCandidateMatches([lostActive, lostRecovered], [foundActive, foundClosed], existing);
    expect(noneNew).toHaveLength(0);

    const fresh = generateCandidateMatches([lostActive, lostRecovered], [foundActive, foundClosed], new Set());
    expect(fresh).toHaveLength(1);
    expect(fresh[0].matchId).toBe(buildMatchId('lost_a', 'found_a'));
  });
});
