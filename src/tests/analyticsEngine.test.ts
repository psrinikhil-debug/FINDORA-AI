import { describe, expect, it } from 'vitest';
import {
  buildAggregatedAnalyticsCsv,
  computeCampusAnalytics,
} from '../services/analyticsEngine.ts';
import type { FoundReport, LostReport } from '../types/findora.ts';

describe('Campus Analytics & Privacy-Safe CSV Export (Unit Tests)', () => {
  const lost: LostReport[] = [
    {
      id: 'l1',
      reportCode: 'LST-1',
      reporterId: 'u1',
      reporterName: 'User One',
      itemName: 'Wallet',
      category: 'Wallet',
      description: 'Black wallet',
      locationName: 'Central Science Library',
      latitude: 37.8722,
      longitude: -122.2595,
      incidentAt: '2026-12-08T09:00:00.000Z',
      status: 'recovered',
      visibility: 'campus',
      isDemo: false,
    },
    {
      id: 'l2',
      reportCode: 'LST-2',
      reporterId: 'u2',
      reporterName: 'User Two',
      itemName: 'Headphones',
      category: 'Headphones',
      description: 'Demo headphones without coordinates',
      locationName: '=CMD|"/C calc"',
      latitude: null,
      longitude: null,
      incidentAt: '2026-12-09T15:00:00.000Z',
      status: 'active',
      visibility: 'campus',
      isDemo: true,
    },
  ];

  const found: FoundReport[] = [
    {
      id: 'f1',
      reportCode: 'FND-1',
      reporterId: 'u3',
      reporterName: 'Finder',
      itemName: 'Wallet',
      category: 'Wallet',
      description: 'Found wallet',
      locationName: 'Central Science Library',
      latitude: 37.8722,
      longitude: -122.2595,
      incidentAt: '2026-12-08T11:00:00.000Z',
      status: 'recovered',
      visibility: 'campus',
      isDemo: false,
    },
  ];

  it('computes accurate metrics and excludes demo records when includeDemo is false', () => {
    const withDemo = computeCampusAnalytics(lost, found, [], [], [], { includeDemo: true });
    expect(withDemo.totalLost).toBe(2);
    expect(withDemo.totalFound).toBe(1);
    expect(withDemo.recoveryRatePct).toBe(50);
    // Only coordinate-tagged reports appear in hotspots (never invents coordinates)
    expect(withDemo.hotspots).toHaveLength(1);
    expect(withDemo.hotspots[0].locationName).toBe('Central Science Library');

    const liveOnly = computeCampusAnalytics(lost, found, [], [], [], { includeDemo: false });
    expect(liveOnly.totalLost).toBe(1);
    expect(liveOnly.recoveryRatePct).toBe(100);
  });

  it('produces aggregated CSV with zero PII and neutralizes formula injection', () => {
    const summary = computeCampusAnalytics(
      [
        {
          ...lost[1],
          latitude: 37.87,
          longitude: -122.26,
        },
      ],
      [],
      [],
      [],
      [],
      { includeDemo: true },
    );
    const csv = buildAggregatedAnalyticsCsv(summary);
    expect(csv).not.toContain('User Two');
    expect(csv).not.toContain('u2');
    expect(csv).toContain("'=CMD");
  });
});
