# FINDORA AI — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Identity Integrity**: Every report, claim, investigation, notification, and audit log must bind its `reporterId` / `claimantId` / `ownerId` / `actorId` strictly to `request.auth.uid` on creation and preserve it immutably on update.
2. **RBAC Privilege Non-Escalation**: Standard users can only create their own profile with `role` in `['student', 'finder']`. Elevating to `reviewer` or `admin` requires an existing administrator or the verified bootstrapped admin account (`email_verified == true`).
3. **PII Isolation**: Email addresses, phone numbers, and campus IDs are isolated in `/users/{userId}/private/{docId}` and never stored in public report collections. Only the owner or an admin can read private PII documents.
4. **Private Verification Answer Isolation**: Challenge questions live in `/verificationQuestions/{questionId}` while expected answers live strictly in `/verificationQuestions/{questionId}/secrets/expected`, readable ONLY by the question creator or an authorized reviewer/admin. Claimants can never read expected answers.
5. **Human-Only Ownership Approval**: Claimants can only create claims with `status: 'verification_pending'` and `reviewerId: ''`. Only an authorized human reviewer or campus administrator can approve (`ownership_verified`) or reject (`rejected`) a claim, or mark a recovery as `recovered`.
6. **Terminal State Locking**: Once an `ownershipClaim` reaches `ownership_verified` or `rejected`, or a `recovery` reaches `recovered`, non-admin users cannot mutate it.
7. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time` (server timestamps).
8. **Append-Only Audit Logs**: Entries in `/auditLogs/{logId}` cannot be updated or deleted by any client.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Assigned Admin Role**: `POST /users/{uid}` with `{ role: "admin", ... }` by a regular student. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: `POST /lostReports/{id}` with extra ghost field `isVerifiedByAdmin: true`. -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Report**: `POST /lostReports/{id}` with `reporterId: "other-user-uid"`. -> `PERMISSION_DENIED`.
4. **Private Answer Exfiltration**: `GET /verificationQuestions/{qid}/secrets/expected` by a claimant who is neither the creator nor a reviewer/admin. -> `PERMISSION_DENIED`.
5. **Claimant Self-Approval**: `POST /ownershipClaims/{cid}` with `status: "ownership_verified"` by a student claimant. -> `PERMISSION_DENIED`.
6. **Claim Status Shortcut Update**: `PATCH /ownershipClaims/{cid}` changing `status` to `"ownership_verified"` by the claimant. -> `PERMISSION_DENIED`.
7. **Unauthorized Recovery Confirmation**: `PATCH /recoveries/{rid}` setting `status: "recovered"` by a non-reviewer student. -> `PERMISSION_DENIED`.
8. **PII Cross-User Read**: `GET /users/{victimUid}/private/info` by another authenticated user. -> `PERMISSION_DENIED`.
9. **ID Poisoning**: `PUT /lostReports/invalid$$$...200chars` with illegal characters or >128 char document ID. -> `PERMISSION_DENIED`.
10. **Value Poisoning / Denial of Wallet**: `POST /lostReports/{id}` with a 5,000-character `itemName` or 25 items in `distinctiveFeatures`. -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: `DELETE /auditLogs/{logId}` or `PATCH /auditLogs/{logId}` by any user. -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: `POST /lostReports/{id}` with a backdated client timestamp instead of `request.time`. -> `PERMISSION_DENIED`.
