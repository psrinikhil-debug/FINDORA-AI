import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static & contract security verification for FINDORA AI firestore.rules and Firestore batch workflows.
 * Covers the Dirty Dozen security invariants + P0/P1 audit hardening checks.
 * (Live Firebase Emulator tests require the Java Firestore Emulator runtime.)
 */
describe('Firestore Security Rules & Atomic Workflow Audit', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const serviceText = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8',
  );
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'),
  );

  it('enforces default-deny global safety net first', () => {
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const collectionMatchers = [
      'match /users/{userId}',
      'match /private/{docId}',
      'match /admins/{userId}',
      'match /lostReports/{reportId}',
      'match /foundReports/{reportId}',
      'match /matches/{matchId}',
      'match /verificationQuestions/{questionId}',
      'match /secrets/{secretId}',
      'match /ownershipClaims/{claimId}',
      'match /recoveries/{recoveryId}',
      'match /investigations/{investigationId}',
      'match /notifications/{notificationId}',
      'match /auditLogs/{logId}',
    ];
    for (const matcher of collectionMatchers) {
      expect(rulesText).toContain(matcher);
    }
    expect(Object.keys(blueprint.firestore).length).toBeGreaterThanOrEqual(11);
  });

  it('blocks self-assigned admin role escalation and requires email verification', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain("incoming().role in ['student', 'finder'] || isBootstrappedAdmin()");
    expect(rulesText).toContain('incoming().role == existing().role');
  });

  it('isolates PII in /users/{userId}/private/{docId} and forbids listing', () => {
    expect(rulesText).toMatch(/match \/private\/\{docId\}[\s\S]*allow list: if false;/);
    expect(rulesText).toMatch(/match \/private\/\{docId\}[\s\S]*userId == request\.auth\.uid \|\| isAdmin\(\)/);
  });

  it('prevents verification-question deterministic-ID squatting and enforces report ownership', () => {
    expect(rulesText).toContain('function isReportOwner(reportType, reportId)');
    expect(rulesText).toMatch(
      /match \/verificationQuestions\/\{questionId\}[\s\S]*allow create:[\s\S]*questionId == 'vq_' \+ incoming\(\)\.reportId[\s\S]*isReportOwner\(incoming\(\)\.reportType, incoming\(\)\.reportId\) \|\| isReviewerOrAdmin\(\)/,
    );
    expect(rulesText).toMatch(
      /match \/verificationQuestions\/\{questionId\}[\s\S]*allow update:[\s\S]*incoming\(\)\.createdAt == existing\(\)\.createdAt/,
    );
  });

  it('isolates private verification answers from claimants and restricts secretId to expected', () => {
    expect(rulesText).toMatch(/match \/secrets\/\{secretId\}[\s\S]*allow list: if false;/);
    expect(rulesText).toMatch(
      /match \/secrets\/\{secretId\}[\s\S]*creatorId == request\.auth\.uid \|\|[\s\S]*isReviewerOrAdmin\(\)/,
    );
    expect(rulesText).toMatch(/match \/secrets\/\{secretId\}[\s\S]*allow create:[\s\S]*secretId == 'expected'/);
    expect(rulesText).toMatch(/match \/secrets\/\{secretId\}[\s\S]*allow update:[\s\S]*secretId == 'expected'/);
  });

  it('enforces cross-document referential integrity on matches and ownershipClaims creation', () => {
    expect(rulesText).toMatch(
      /match \/matches\/\{matchId\}[\s\S]*incoming\(\)\.lostReporterId == get\(\/databases\/\$\(database\)\/documents\/lostReports\/\$\(incoming\(\)\.lostReportId\)\)\.data\.reporterId/,
    );
    expect(rulesText).toMatch(
      /match \/ownershipClaims\/\{claimId\}[\s\S]*incoming\(\)\.ownerId == get\(\/databases\/\$\(database\)\/documents\/matches\/\$\(incoming\(\)\.matchId\)\)\.data\.foundReporterId/,
    );
  });

  it('prevents claimants from self-approving ownership claims', () => {
    expect(rulesText).toMatch(
      /match \/ownershipClaims\/\{claimId\}[\s\S]*incoming\(\)\.status == 'verification_pending'[\s\S]*incoming\(\)\.reviewerId == ''/,
    );
    expect(rulesText).toMatch(
      /match \/ownershipClaims\/\{claimId\}[\s\S]*allow update:[\s\S]*isReviewerOrAdmin\(\)/,
    );
  });

  it('requires reviewer/admin authorization and atomic claim approval for recovery creation and confirmation', () => {
    expect(rulesText).toMatch(
      /match \/recoveries\/\{recoveryId\}[\s\S]*allow create:[\s\S]*isReviewerOrAdmin\(\)[\s\S]*getAfter\(\/databases\/\$\(database\)\/documents\/ownershipClaims\/\$\(incoming\(\)\.claimId\)\)\.data\.status == 'ownership_verified'/,
    );
    expect(rulesText).toMatch(/match \/recoveries\/\{recoveryId\}[\s\S]*existing\(\)\.status != 'recovered'/);
  });

  it('enforces append-only immutable audit logs', () => {
    expect(rulesText).toMatch(/match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  });

  it('enforces server-time temporal integrity and ID poisoning guards', () => {
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesText).toContain('id.size() <= 128');
  });

  it('uses atomic writeBatch for verification updates, ownership review, and recovery transitions', () => {
    // Verification questions update without overwriting createdAt
    expect(serviceText).toMatch(
      /export async function saveVerificationQuestionSet[\s\S]*if \(existingQuestion\.exists\(\)\)[\s\S]*batch\.update\(qRef,/,
    );
    // Ownership claim review commits claim + match + recovery + notification + audit atomically
    expect(serviceText).toMatch(
      /export async function reviewOwnershipClaim[\s\S]*const batch = writeBatch\(db\);[\s\S]*batch\.update\(doc\(db, 'ownershipClaims'[\s\S]*batch\.update\(doc\(db, 'matches'[\s\S]*await batch\.commit\(\);/,
    );
    // Recovery coordination commits recovery + match + reports + notification + audit atomically
    expect(serviceText).toMatch(
      /export async function updateRecoveryCoordination[\s\S]*const batch = writeBatch\(db\);[\s\S]*batch\.update\(doc\(db, 'recoveries'[\s\S]*batch\.update\(doc\(db, 'matches'[\s\S]*await batch\.commit\(\);/,
    );
  });
});
