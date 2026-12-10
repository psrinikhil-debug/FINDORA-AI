import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static & contract verification for FINDORA AI firestore.rules and atomic Firestore batch workflows.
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

  it('keeps unused user PII and admin collections locked down while auth is removed', () => {
    expect(rulesText).toMatch(/match \/users\/\{userId\}\s*\{\s*allow read, write: if false;/);
    expect(rulesText).toMatch(/match \/private\/\{docId\}\s*\{\s*allow read, write: if false;/);
    expect(rulesText).toMatch(/match \/admins\/\{userId\}\s*\{\s*allow read, write: if false;/);
  });

  it('bounds all list queries and enforces strict schema validation', () => {
    expect(rulesText).toContain('allow list: if request.query.limit <= 100;');
    expect(rulesText).toContain('isValidLostReport(incoming())');
    expect(rulesText).toContain('isValidFoundReport(incoming())');
    expect(rulesText).toContain('isValidMatch(incoming())');
    expect(rulesText).toContain('isValidOwnershipClaim(incoming())');
    expect(rulesText).toContain('isValidRecovery(incoming())');
  });

  it('enforces deterministic verification-question IDs, immutable createdAt, and expected secretId', () => {
    expect(rulesText).toMatch(
      /match \/verificationQuestions\/\{questionId\}[\s\S]*questionId == 'vq_' \+ incoming\(\)\.reportId/,
    );
    expect(rulesText).toMatch(
      /match \/verificationQuestions\/\{questionId\}[\s\S]*incoming\(\)\.createdAt == existing\(\)\.createdAt/,
    );
    expect(rulesText).toMatch(/match \/secrets\/\{secretId\}[\s\S]*allow list: if false;/);
    expect(rulesText).toMatch(/match \/secrets\/\{secretId\}[\s\S]*secretId == 'expected'/);
  });

  it('enforces cross-document referential integrity on matches, ownershipClaims, and recoveries', () => {
    expect(rulesText).toMatch(
      /match \/matches\/\{matchId\}[\s\S]*incoming\(\)\.lostReporterId == get\(\/databases\/\$\(database\)\/documents\/lostReports\/\$\(incoming\(\)\.lostReportId\)\)\.data\.reporterId/,
    );
    expect(rulesText).toMatch(
      /match \/ownershipClaims\/\{claimId\}[\s\S]*incoming\(\)\.ownerId == get\(\/databases\/\$\(database\)\/documents\/matches\/\$\(incoming\(\)\.matchId\)\)\.data\.foundReporterId/,
    );
    expect(rulesText).toMatch(
      /match \/recoveries\/\{recoveryId\}[\s\S]*getAfter\(\/databases\/\$\(database\)\/documents\/ownershipClaims\/\$\(incoming\(\)\.claimId\)\)\.data\.status == 'ownership_verified'/,
    );
  });

  it('enforces append-only immutable audit logs and server-time temporal integrity', () => {
    expect(rulesText).toMatch(/match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
  });

  it('uses atomic writeBatch for verification updates, ownership review, and recovery transitions', () => {
    expect(serviceText).toMatch(
      /export async function saveVerificationQuestionSet[\s\S]*if \(existingQuestion\.exists\(\)\)[\s\S]*batch\.update\(qRef,/,
    );
    expect(serviceText).toMatch(
      /export async function reviewOwnershipClaim[\s\S]*const batch = writeBatch\(db\);[\s\S]*batch\.update\(doc\(db, 'ownershipClaims'[\s\S]*batch\.update\(doc\(db, 'matches'[\s\S]*await batch\.commit\(\);/,
    );
    expect(serviceText).toMatch(
      /export async function updateRecoveryCoordination[\s\S]*const batch = writeBatch\(db\);[\s\S]*batch\.update\(doc\(db, 'recoveries'[\s\S]*batch\.update\(doc\(db, 'matches'[\s\S]*await batch\.commit\(\);/,
    );
  });
});
