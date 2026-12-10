import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import {
  sanitizeString,
  sanitizeStringArray,
  VALIDATION_LIMITS,
  type AuditLogRecord,
  type FoundReport,
  type InvestigationRecord,
  type LostReport,
  type MatchRecord,
  type MatchScoreBreakdown,
  type NavSection,
  type NotificationEventType,
  type NotificationRecord,
  type OwnershipClaim,
  type RecoveryRecord,
  type RecoveryStatus,
  type UserPrivateInfo,
  type UserProfile,
  type UserRole,
  type VerificationQuestionSet,
  type VerificationSecretAnswer,
} from '../types/findora.ts';
import { buildMatchId, evaluateMatch } from './matchingEngine.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'psrinikhil@gmail.com';

const DEMO_PHOTOS = {
  wallet: '/src/assets/images/evidence_leather_wallet_1796890028790.jpg',
  headphones: '/src/assets/images/evidence_wireless_headphones_1796890028955.jpg',
  laptop: '/src/assets/images/evidence_silver_laptop_1796890030296.jpg',
  backpack: '/src/assets/images/evidence_campus_backpack_1796890031678.jpg',
};

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generateReportCode(prefix: 'LST' | 'FND' | 'INV'): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export async function ensureUserProfile(
  user: User,
  preferredRole: UserRole = 'student',
): Promise<{ profile: UserProfile; privateInfo: UserPrivateInfo | null }> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const adminRef = doc(db, 'admins', user.uid);

  const isBootstrapped = user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;

  try {
    let existingRole: UserRole | null = null;
    try {
      const adminSnap = await getDoc(adminRef);
      if (adminSnap.exists()) {
        const adminData = adminSnap.data() as { role?: UserRole };
        if (adminData.role === 'admin' || adminData.role === 'reviewer') {
          existingRole = adminData.role;
        }
      } else if (isBootstrapped) {
        await setDoc(adminRef, {
          uid: user.uid,
          role: 'admin',
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingRole = 'admin';
      }
    } catch {
      // Non-admin users may not have an admin record; ignore cleanly
    }

    const snap = await getDoc(userRef);
    let profile: UserProfile;

    if (!snap.exists()) {
      const assignedRole: UserRole =
        existingRole ?? (isBootstrapped ? 'admin' : preferredRole === 'finder' ? 'finder' : 'student');
      const displayName = sanitizeString(
        user.displayName || user.email?.split('@')[0] || 'Campus Member',
        VALIDATION_LIMITS.DISPLAY_NAME_MAX,
      );
      const payload = {
        uid: user.uid,
        displayName,
        role: assignedRole,
        department: isBootstrapped ? 'Campus Safety Administration' : 'General Campus',
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      profile = { ...payload };
    } else {
      const data = snap.data() as UserProfile;
      profile = {
        ...data,
        role: existingRole ?? data.role,
      };
    }

    let privateInfo: UserPrivateInfo | null = null;
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists() && user.email) {
      const privPayload = {
        uid: user.uid,
        email: sanitizeString(user.email, 200),
        phone: '',
        campusId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(privateRef, privPayload);
      privateInfo = privPayload;
    } else if (privSnap.exists()) {
      privateInfo = privSnap.data() as UserPrivateInfo;
    }

    return { profile, privateInfo };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function updateUserProfileDetails(
  uid: string,
  updates: { displayName: string; department: string; phone?: string; campusId?: string; email?: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: sanitizeString(updates.displayName, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      department: sanitizeString(updates.department, VALIDATION_LIMITS.DEPARTMENT_MAX),
      updatedAt: serverTimestamp(),
    });
    if (updates.email) {
      await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
        email: sanitizeString(updates.email, 200),
        phone: sanitizeString(updates.phone ?? '', 40),
        campusId: sanitizeString(updates.campusId ?? '', 64),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function grantRoleToUser(
  adminUid: string,
  targetUid: string,
  newRole: UserRole,
): Promise<void> {
  try {
    const cleanUid = targetUid.trim();
    if (!VALIDATION_LIMITS.DOC_ID_REGEX.test(cleanUid)) {
      throw new Error('Invalid target user ID format.');
    }
    const batch = writeBatch(db);
    if (newRole === 'admin' || newRole === 'reviewer') {
      batch.set(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        role: newRole,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const userDoc = await getDoc(doc(db, 'users', cleanUid));
    if (userDoc.exists()) {
      batch.update(doc(db, 'users', cleanUid), {
        role: newRole,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function logAuditEvent(params: {
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  isDemo?: boolean;
}): Promise<void> {
  const id = generateId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorId: params.actorId,
      actorRole: sanitizeString(params.actorRole, 40) || 'student',
      action: sanitizeString(params.action, 80),
      targetType: sanitizeString(params.targetType, 60),
      targetId: sanitizeString(params.targetId, 128),
      summary: sanitizeString(params.summary, 500),
      isDemo: Boolean(params.isDemo),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function createNotification(params: {
  recipientId: string;
  actorId: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  relatedReportId?: string;
  relatedTab?: NavSection;
  isDemo?: boolean;
}): Promise<void> {
  const id = generateId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      recipientId: params.recipientId,
      actorId: params.actorId,
      eventType: params.eventType,
      title: sanitizeString(params.title, 140),
      message: sanitizeString(params.message, 500),
      relatedReportId: sanitizeString(params.relatedReportId ?? '', 128),
      relatedTab: sanitizeString(params.relatedTab ?? 'command-center', 40),
      isRead: false,
      isDemo: Boolean(params.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function createLostReport(
  reporterId: string,
  reporterName: string,
  reporterRole: string,
  input: Omit<LostReport, 'id' | 'reportCode' | 'reporterId' | 'reporterName' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = generateId('lost');
  const reportCode = generateReportCode('LST');
  try {
    const payload: Record<string, unknown> = {
      reportCode,
      reporterId,
      reporterName: sanitizeString(reporterName, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Campus Member',
      itemName: sanitizeString(input.itemName, VALIDATION_LIMITS.ITEM_NAME_MAX),
      category: sanitizeString(input.category, VALIDATION_LIMITS.CATEGORY_MAX),
      photoUrl: sanitizeString(input.photoUrl ?? '', VALIDATION_LIMITS.PHOTO_URL_MAX),
      description: sanitizeString(input.description, VALIDATION_LIMITS.DESCRIPTION_MAX),
      primaryColor: sanitizeString(input.primaryColor ?? '', VALIDATION_LIMITS.COLOR_MAX),
      secondaryColors: sanitizeStringArray(input.secondaryColors, VALIDATION_LIMITS.SECONDARY_COLORS_MAX, 50),
      brand: sanitizeString(input.brand ?? '', VALIDATION_LIMITS.BRAND_MAX),
      material: sanitizeString(input.material ?? '', VALIDATION_LIMITS.MATERIAL_MAX),
      shape: sanitizeString(input.shape ?? '', VALIDATION_LIMITS.SHAPE_MAX),
      distinctiveFeatures: sanitizeStringArray(input.distinctiveFeatures, VALIDATION_LIMITS.FEATURES_MAX),
      locationName: sanitizeString(input.locationName, VALIDATION_LIMITS.LOCATION_MAX),
      incidentAt: sanitizeString(input.incidentAt, 50),
      additionalNotes: sanitizeString(input.additionalNotes ?? '', VALIDATION_LIMITS.NOTES_MAX),
      aiAnalysisSummary: sanitizeString(input.aiAnalysisSummary ?? '', 1200),
      aiUncertainties: sanitizeStringArray(input.aiUncertainties, VALIDATION_LIMITS.UNCERTAINTIES_MAX),
      aiAnalyzed: Boolean(input.aiAnalyzed),
      status: 'active',
      visibility: input.visibility ?? 'campus',
      isDemo: Boolean(input.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
      payload.latitude = input.latitude;
      payload.longitude = input.longitude;
    }

    await setDoc(doc(db, 'lostReports', id), payload);
    await logAuditEvent({
      actorId: reporterId,
      actorRole: reporterRole,
      action: 'CREATE_LOST_REPORT',
      targetType: 'lostReport',
      targetId: id,
      summary: `Filed lost report ${reportCode} for ${payload.itemName}`,
      isDemo: Boolean(input.isDemo),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `lostReports/${id}`);
  }
}

export async function updateLostReport(
  reportId: string,
  updates: Partial<LostReport>,
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.itemName !== undefined) clean.itemName = sanitizeString(updates.itemName, VALIDATION_LIMITS.ITEM_NAME_MAX);
    if (updates.category !== undefined) clean.category = sanitizeString(updates.category, VALIDATION_LIMITS.CATEGORY_MAX);
    if (updates.photoUrl !== undefined) clean.photoUrl = sanitizeString(updates.photoUrl, VALIDATION_LIMITS.PHOTO_URL_MAX);
    if (updates.description !== undefined) clean.description = sanitizeString(updates.description, VALIDATION_LIMITS.DESCRIPTION_MAX);
    if (updates.primaryColor !== undefined) clean.primaryColor = sanitizeString(updates.primaryColor, VALIDATION_LIMITS.COLOR_MAX);
    if (updates.secondaryColors !== undefined) clean.secondaryColors = sanitizeStringArray(updates.secondaryColors, VALIDATION_LIMITS.SECONDARY_COLORS_MAX, 50);
    if (updates.brand !== undefined) clean.brand = sanitizeString(updates.brand, VALIDATION_LIMITS.BRAND_MAX);
    if (updates.material !== undefined) clean.material = sanitizeString(updates.material, VALIDATION_LIMITS.MATERIAL_MAX);
    if (updates.shape !== undefined) clean.shape = sanitizeString(updates.shape, VALIDATION_LIMITS.SHAPE_MAX);
    if (updates.distinctiveFeatures !== undefined) clean.distinctiveFeatures = sanitizeStringArray(updates.distinctiveFeatures, VALIDATION_LIMITS.FEATURES_MAX);
    if (updates.locationName !== undefined) clean.locationName = sanitizeString(updates.locationName, VALIDATION_LIMITS.LOCATION_MAX);
    if (typeof updates.latitude === 'number' && typeof updates.longitude === 'number') {
      clean.latitude = updates.latitude;
      clean.longitude = updates.longitude;
    } else if (updates.latitude === null && updates.longitude === null) {
      clean.latitude = null;
      clean.longitude = null;
    }
    if (updates.incidentAt !== undefined) clean.incidentAt = sanitizeString(updates.incidentAt, 50);
    if (updates.additionalNotes !== undefined) clean.additionalNotes = sanitizeString(updates.additionalNotes, VALIDATION_LIMITS.NOTES_MAX);
    if (updates.status !== undefined) clean.status = updates.status;
    if (updates.visibility !== undefined) clean.visibility = updates.visibility;
    await updateDoc(doc(db, 'lostReports', reportId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `lostReports/${reportId}`);
  }
}

export async function deleteLostReport(reportId: string, actorId: string, actorRole: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'lostReports', reportId));
    await logAuditEvent({
      actorId,
      actorRole,
      action: 'DELETE_LOST_REPORT',
      targetType: 'lostReport',
      targetId: reportId,
      summary: `Deleted lost report ${reportId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `lostReports/${reportId}`);
  }
}

export async function createFoundReport(
  reporterId: string,
  reporterName: string,
  reporterRole: string,
  input: Omit<FoundReport, 'id' | 'reportCode' | 'reporterId' | 'reporterName' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = generateId('found');
  const reportCode = generateReportCode('FND');
  try {
    const payload: Record<string, unknown> = {
      reportCode,
      reporterId,
      reporterName: sanitizeString(reporterName, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Campus Finder',
      itemName: sanitizeString(input.itemName, VALIDATION_LIMITS.ITEM_NAME_MAX),
      category: sanitizeString(input.category, VALIDATION_LIMITS.CATEGORY_MAX),
      photoUrl: sanitizeString(input.photoUrl ?? '', VALIDATION_LIMITS.PHOTO_URL_MAX),
      description: sanitizeString(input.description, VALIDATION_LIMITS.DESCRIPTION_MAX),
      primaryColor: sanitizeString(input.primaryColor ?? '', VALIDATION_LIMITS.COLOR_MAX),
      secondaryColors: sanitizeStringArray(input.secondaryColors, VALIDATION_LIMITS.SECONDARY_COLORS_MAX, 50),
      brand: sanitizeString(input.brand ?? '', VALIDATION_LIMITS.BRAND_MAX),
      material: sanitizeString(input.material ?? '', VALIDATION_LIMITS.MATERIAL_MAX),
      shape: sanitizeString(input.shape ?? '', VALIDATION_LIMITS.SHAPE_MAX),
      visibleCharacteristics: sanitizeStringArray(input.visibleCharacteristics, VALIDATION_LIMITS.FEATURES_MAX),
      locationName: sanitizeString(input.locationName, VALIDATION_LIMITS.LOCATION_MAX),
      incidentAt: sanitizeString(input.incidentAt, 50),
      additionalNotes: sanitizeString(input.additionalNotes ?? '', VALIDATION_LIMITS.NOTES_MAX),
      aiAnalysisSummary: sanitizeString(input.aiAnalysisSummary ?? '', 1200),
      aiUncertainties: sanitizeStringArray(input.aiUncertainties, VALIDATION_LIMITS.UNCERTAINTIES_MAX),
      aiAnalyzed: Boolean(input.aiAnalyzed),
      status: 'active',
      visibility: input.visibility ?? 'campus',
      isDemo: Boolean(input.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof input.latitude === 'number' && typeof input.longitude === 'number') {
      payload.latitude = input.latitude;
      payload.longitude = input.longitude;
    }

    await setDoc(doc(db, 'foundReports', id), payload);
    await logAuditEvent({
      actorId: reporterId,
      actorRole: reporterRole,
      action: 'CREATE_FOUND_REPORT',
      targetType: 'foundReport',
      targetId: id,
      summary: `Filed found report ${reportCode} for ${payload.itemName}`,
      isDemo: Boolean(input.isDemo),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `foundReports/${id}`);
  }
}

export async function updateFoundReport(
  reportId: string,
  updates: Partial<FoundReport>,
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.itemName !== undefined) clean.itemName = sanitizeString(updates.itemName, VALIDATION_LIMITS.ITEM_NAME_MAX);
    if (updates.category !== undefined) clean.category = sanitizeString(updates.category, VALIDATION_LIMITS.CATEGORY_MAX);
    if (updates.photoUrl !== undefined) clean.photoUrl = sanitizeString(updates.photoUrl, VALIDATION_LIMITS.PHOTO_URL_MAX);
    if (updates.description !== undefined) clean.description = sanitizeString(updates.description, VALIDATION_LIMITS.DESCRIPTION_MAX);
    if (updates.primaryColor !== undefined) clean.primaryColor = sanitizeString(updates.primaryColor, VALIDATION_LIMITS.COLOR_MAX);
    if (updates.secondaryColors !== undefined) clean.secondaryColors = sanitizeStringArray(updates.secondaryColors, VALIDATION_LIMITS.SECONDARY_COLORS_MAX, 50);
    if (updates.brand !== undefined) clean.brand = sanitizeString(updates.brand, VALIDATION_LIMITS.BRAND_MAX);
    if (updates.material !== undefined) clean.material = sanitizeString(updates.material, VALIDATION_LIMITS.MATERIAL_MAX);
    if (updates.shape !== undefined) clean.shape = sanitizeString(updates.shape, VALIDATION_LIMITS.SHAPE_MAX);
    if (updates.visibleCharacteristics !== undefined) clean.visibleCharacteristics = sanitizeStringArray(updates.visibleCharacteristics, VALIDATION_LIMITS.FEATURES_MAX);
    if (updates.locationName !== undefined) clean.locationName = sanitizeString(updates.locationName, VALIDATION_LIMITS.LOCATION_MAX);
    if (typeof updates.latitude === 'number' && typeof updates.longitude === 'number') {
      clean.latitude = updates.latitude;
      clean.longitude = updates.longitude;
    } else if (updates.latitude === null && updates.longitude === null) {
      clean.latitude = null;
      clean.longitude = null;
    }
    if (updates.incidentAt !== undefined) clean.incidentAt = sanitizeString(updates.incidentAt, 50);
    if (updates.additionalNotes !== undefined) clean.additionalNotes = sanitizeString(updates.additionalNotes, VALIDATION_LIMITS.NOTES_MAX);
    if (updates.status !== undefined) clean.status = updates.status;
    if (updates.visibility !== undefined) clean.visibility = updates.visibility;
    await updateDoc(doc(db, 'foundReports', reportId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `foundReports/${reportId}`);
  }
}

export async function deleteFoundReport(reportId: string, actorId: string, actorRole: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'foundReports', reportId));
    await logAuditEvent({
      actorId,
      actorRole,
      action: 'DELETE_FOUND_REPORT',
      targetType: 'foundReport',
      targetId: reportId,
      summary: `Deleted found report ${reportId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `foundReports/${reportId}`);
  }
}

export async function saveMatchRecord(params: {
  lostReport: LostReport;
  foundReport: FoundReport;
  breakdown: MatchScoreBreakdown;
  actorId: string;
  actorRole: string;
  isDemo?: boolean;
}): Promise<string> {
  const matchId = buildMatchId(params.lostReport.id, params.foundReport.id);
  try {
    const ref = doc(db, 'matches', matchId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return matchId; // Prevent duplicate match records
    }

    await setDoc(ref, {
      lostReportId: params.lostReport.id,
      foundReportId: params.foundReport.id,
      lostReporterId: params.lostReport.reporterId,
      foundReporterId: params.foundReport.reporterId,
      createdBy: params.actorId,
      compatibilityScore: params.breakdown.compatibilityScore,
      confidenceLevel: params.breakdown.confidenceLevel,
      classification: params.breakdown.classification,
      categoryScore: params.breakdown.categoryScore,
      visualScore: params.breakdown.visualScore,
      descriptionScore: params.breakdown.descriptionScore,
      locationScore: params.breakdown.locationScore,
      timeScore: params.breakdown.timeScore,
      matchingCharacteristics: sanitizeStringArray(params.breakdown.matchingCharacteristics, 12),
      conflictingCharacteristics: sanitizeStringArray(params.breakdown.conflictingCharacteristics, 12),
      missingEvidence: sanitizeStringArray(params.breakdown.missingEvidence, 12),
      locationComparison: sanitizeString(params.breakdown.locationComparison, 300),
      timeComparison: sanitizeString(params.breakdown.timeComparison, 300),
      explanation: sanitizeString(params.breakdown.explanation, 1200),
      status: 'potential_match',
      isDemo: Boolean(params.isDemo || params.lostReport.isDemo || params.foundReport.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      recipientId: params.lostReport.reporterId,
      actorId: params.actorId,
      eventType: 'new_potential_match',
      title: `Potential match (${params.breakdown.compatibilityScore}%)`,
      message: `${params.foundReport.itemName} matched against ${params.lostReport.itemName} (${params.breakdown.classification}).`,
      relatedReportId: matchId,
      relatedTab: 'evidence-dossiers',
      isDemo: Boolean(params.isDemo),
    });

    await logAuditEvent({
      actorId: params.actorId,
      actorRole: params.actorRole,
      action: 'CREATE_MATCH',
      targetType: 'match',
      targetId: matchId,
      summary: `Generated ${params.breakdown.classification} (${params.breakdown.compatibilityScore}%) between ${params.lostReport.reportCode} and ${params.foundReport.reportCode}`,
      isDemo: Boolean(params.isDemo),
    });

    return matchId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `matches/${matchId}`);
  }
}

export async function saveVerificationQuestionSet(params: {
  reportId: string;
  reportType: 'lost' | 'found';
  creatorId: string;
  creatorRole: string;
  prompts: string[];
  expectedAnswers: string[];
  isDemo?: boolean;
}): Promise<string> {
  const questionId = `vq_${params.reportId}`.slice(0, 128);
  const cleanPrompts = sanitizeStringArray(params.prompts, VALIDATION_LIMITS.PROMPTS_MAX);
  const cleanAnswers = sanitizeStringArray(params.expectedAnswers, VALIDATION_LIMITS.ANSWERS_MAX);

  if (cleanPrompts.length === 0 || cleanAnswers.length === 0) {
    throw new Error('At least one verification question and private expected answer are required.');
  }

  try {
    const qRef = doc(db, 'verificationQuestions', questionId);
    const secretRef = doc(db, 'verificationQuestions', questionId, 'secrets', 'expected');
    const existingQuestion = await getDoc(qRef);
    const existingSecret = existingQuestion.exists() ? await getDoc(secretRef) : null;

    // Atomic batch write: preserves immutable createdAt on updates and creates both docs together on first save
    const batch = writeBatch(db);
    if (existingQuestion.exists()) {
      batch.update(qRef, {
        prompts: cleanPrompts,
        updatedAt: serverTimestamp(),
      });
      if (existingSecret?.exists()) {
        batch.update(secretRef, {
          expectedAnswers: cleanAnswers,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(secretRef, {
          creatorId: params.creatorId,
          expectedAnswers: cleanAnswers,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.set(qRef, {
        reportId: params.reportId,
        reportType: params.reportType,
        creatorId: params.creatorId,
        prompts: cleanPrompts,
        isDemo: Boolean(params.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(secretRef, {
        creatorId: params.creatorId,
        expectedAnswers: cleanAnswers,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const auditId = generateId('aud');
    batch.set(doc(db, 'auditLogs', auditId), {
      actorId: params.creatorId,
      actorRole: sanitizeString(params.creatorRole, 40) || 'student',
      action: existingQuestion.exists() ? 'UPDATE_VERIFICATION_CHALLENGE' : 'CREATE_VERIFICATION_CHALLENGE',
      targetType: 'verificationQuestion',
      targetId: questionId,
      summary: `${existingQuestion.exists() ? 'Updated' : 'Configured'} ${cleanPrompts.length} private ownership verification challenge(s) for report ${params.reportId}`,
      isDemo: Boolean(params.isDemo),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return questionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `verificationQuestions/${questionId}`);
  }
}

export async function fetchSecretVerificationAnswers(
  questionId: string,
): Promise<VerificationSecretAnswer | null> {
  try {
    const snap = await getDoc(doc(db, 'verificationQuestions', questionId, 'secrets', 'expected'));
    return snap.exists() ? (snap.data() as VerificationSecretAnswer) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `verificationQuestions/${questionId}/secrets/expected`);
  }
}

export async function submitOwnershipClaim(params: {
  match: MatchRecord;
  questionSetId?: string;
  claimantId: string;
  claimantName: string;
  claimantRole: string;
  answers: string[];
  additionalProofNotes?: string;
}): Promise<string> {
  const claimId = generateId('clm');
  const cleanAnswers = sanitizeStringArray(params.answers, VALIDATION_LIMITS.ANSWERS_MAX);
  if (cleanAnswers.length === 0) {
    throw new Error('Please provide your verification answers before submitting a claim.');
  }

  try {
    await setDoc(doc(db, 'ownershipClaims', claimId), {
      matchId: params.match.id,
      lostReportId: params.match.lostReportId,
      foundReportId: params.match.foundReportId,
      questionSetId: sanitizeString(params.questionSetId ?? '', 128),
      claimantId: params.claimantId,
      claimantName: sanitizeString(params.claimantName, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || 'Claimant',
      ownerId: params.match.foundReporterId,
      answers: cleanAnswers,
      additionalProofNotes: sanitizeString(params.additionalProofNotes ?? '', 1000),
      status: 'verification_pending',
      reviewerId: '',
      reviewerNotes: '',
      isDemo: Boolean(params.match.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.match.status === 'potential_match') {
      try {
        await updateDoc(doc(db, 'matches', params.match.id), {
          status: 'verification_pending',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal if caller is not a party to the match
      }
    }

    await createNotification({
      recipientId: params.match.foundReporterId,
      actorId: params.claimantId,
      eventType: 'new_ownership_claim',
      title: 'New ownership verification claim',
      message: `${params.claimantName} submitted verification answers for match ${params.match.id}. Awaiting authorized human review.`,
      relatedReportId: claimId,
      relatedTab: 'ownership-guardian',
      isDemo: Boolean(params.match.isDemo),
    });

    await logAuditEvent({
      actorId: params.claimantId,
      actorRole: params.claimantRole,
      action: 'SUBMIT_OWNERSHIP_CLAIM',
      targetType: 'ownershipClaim',
      targetId: claimId,
      summary: `Submitted ownership claim for match ${params.match.id} (human review required)`,
      isDemo: Boolean(params.match.isDemo),
    });

    return claimId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `ownershipClaims/${claimId}`);
  }
}

export async function reviewOwnershipClaim(params: {
  claim: OwnershipClaim;
  reviewerId: string;
  reviewerRole: string;
  decision: 'verification_under_review' | 'ownership_verified' | 'rejected';
  reviewerNotes: string;
}): Promise<string | null> {
  try {
    // Atomic Firestore writeBatch: claim decision, match state, recovery creation, notification, and audit log commit together
    const batch = writeBatch(db);

    batch.update(doc(db, 'ownershipClaims', params.claim.id), {
      status: params.decision,
      reviewerId: params.reviewerId,
      reviewerNotes: sanitizeString(params.reviewerNotes, VALIDATION_LIMITS.REVIEWER_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'matches', params.claim.matchId), {
      status: params.decision,
      updatedAt: serverTimestamp(),
    });

    let recoveryId: string | null = null;
    if (params.decision === 'ownership_verified') {
      recoveryId = generateId('rec');
      const nowLabel = new Date().toISOString();
      batch.set(doc(db, 'recoveries', recoveryId), {
        claimId: params.claim.id,
        matchId: params.claim.matchId,
        lostReportId: params.claim.lostReportId,
        foundReportId: params.claim.foundReportId,
        claimantId: params.claim.claimantId,
        finderId: params.claim.ownerId,
        status: 'ownership_verified',
        recoveryLocation: 'Hyderabad Central Lost-Found Desk',
        scheduledAt: '',
        instructions: 'Bring a valid photo ID for in-person handoff verification.',
        confirmedBy: '',
        statusHistory: [`${nowLabel} | Ownership verified by authorized human reviewer`],
        isDemo: Boolean(params.claim.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifId = generateId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        recipientId: params.claim.claimantId,
        actorId: params.reviewerId,
        eventType: 'verification_approved',
        title: 'Ownership verification approved',
        message: 'An authorized human reviewer verified your ownership claim. Recovery handoff can now be scheduled.',
        relatedReportId: recoveryId,
        relatedTab: 'recovery-center',
        isRead: false,
        isDemo: Boolean(params.claim.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (params.decision === 'rejected') {
      const notifId = generateId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        recipientId: params.claim.claimantId,
        actorId: params.reviewerId,
        eventType: 'verification_rejected',
        title: 'Ownership claim rejected',
        message: sanitizeString(
          params.reviewerNotes || 'Your ownership verification responses could not be confirmed.',
          500,
        ),
        relatedReportId: params.claim.id,
        relatedTab: 'ownership-guardian',
        isRead: false,
        isDemo: Boolean(params.claim.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const auditId = generateId('aud');
    batch.set(doc(db, 'auditLogs', auditId), {
      actorId: params.reviewerId,
      actorRole: sanitizeString(params.reviewerRole, 40) || 'reviewer',
      action: `REVIEW_CLAIM_${params.decision.toUpperCase()}`,
      targetType: 'ownershipClaim',
      targetId: params.claim.id,
      summary: sanitizeString(`Reviewer set claim ${params.claim.id} to ${params.decision}`, 500),
      isDemo: Boolean(params.claim.isDemo),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return recoveryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `ownershipClaims/${params.claim.id}`);
  }
}

export async function updateRecoveryCoordination(params: {
  recovery: RecoveryRecord;
  reviewerId: string;
  reviewerRole: string;
  nextStatus: RecoveryStatus;
  recoveryLocation: string;
  scheduledAt: string;
  instructions: string;
}): Promise<void> {
  try {
    const nowLabel = new Date().toISOString();
    const note =
      params.nextStatus === 'recovered'
        ? `${nowLabel} | Item handoff confirmed & marked recovered by authorized reviewer`
        : `${nowLabel} | Status updated to ${params.nextStatus.replace(/_/g, ' ')} at ${params.recoveryLocation}`;
    const updatedHistory = [...(params.recovery.statusHistory ?? []), note].slice(
      -VALIDATION_LIMITS.STATUS_HISTORY_MAX,
    );

    // Atomic Firestore writeBatch: recovery, match, both reports (on recovered), notification, and audit log commit together
    const batch = writeBatch(db);

    batch.update(doc(db, 'recoveries', params.recovery.id), {
      status: params.nextStatus,
      recoveryLocation: sanitizeString(params.recoveryLocation, VALIDATION_LIMITS.LOCATION_MAX),
      scheduledAt: sanitizeString(params.scheduledAt, 60),
      instructions: sanitizeString(params.instructions, VALIDATION_LIMITS.INSTRUCTIONS_MAX),
      confirmedBy: params.nextStatus === 'recovered' ? params.reviewerId : params.recovery.confirmedBy,
      statusHistory: updatedHistory,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'matches', params.recovery.matchId), {
      status: params.nextStatus,
      updatedAt: serverTimestamp(),
    });

    if (params.nextStatus === 'recovered') {
      batch.update(doc(db, 'lostReports', params.recovery.lostReportId), {
        status: 'recovered',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'foundReports', params.recovery.foundReportId), {
        status: 'recovered',
        updatedAt: serverTimestamp(),
      });
    }

    const notifId = generateId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      recipientId: params.recovery.claimantId,
      actorId: params.reviewerId,
      eventType: params.nextStatus === 'recovered' ? 'item_recovered' : 'recovery_scheduled',
      title:
        params.nextStatus === 'recovered'
          ? 'Item recovery confirmed'
          : 'Recovery handoff scheduled',
      message: sanitizeString(
        params.nextStatus === 'recovered'
          ? `Recovery ${params.recovery.id} has been officially confirmed and closed.`
          : `Handoff scheduled at ${params.recoveryLocation} (${params.scheduledAt || 'TBD'}).`,
        500,
      ),
      relatedReportId: params.recovery.id,
      relatedTab: 'recovery-center',
      isRead: false,
      isDemo: Boolean(params.recovery.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const auditId = generateId('aud');
    batch.set(doc(db, 'auditLogs', auditId), {
      actorId: params.reviewerId,
      actorRole: sanitizeString(params.reviewerRole, 40) || 'reviewer',
      action: `RECOVERY_${params.nextStatus.toUpperCase()}`,
      targetType: 'recovery',
      targetId: params.recovery.id,
      summary: sanitizeString(`Updated recovery ${params.recovery.id} to ${params.nextStatus}`, 500),
      isDemo: Boolean(params.recovery.isDemo),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `recoveries/${params.recovery.id}`);
  }
}

export async function startInvestigation(params: {
  lostReport: LostReport;
  ownerId: string;
  ownerRole: string;
  relatedMatchIds: string[];
}): Promise<string> {
  const id = generateId('inv');
  const caseCode = generateReportCode('INV');
  const nowIso = new Date().toISOString();

  const stagesCompleted: string[] = ['Report received'];
  const timeline: string[] = [`${nowIso} | Report ${params.lostReport.reportCode} received`];

  if (params.lostReport.aiAnalyzed) {
    stagesCompleted.push('Photograph analysed');
    timeline.push(`${nowIso} | Gemini visual analysis attributes recorded`);
  }
  if (params.relatedMatchIds.length > 0) {
    stagesCompleted.push('Potential matches identified');
    timeline.push(`${nowIso} | ${params.relatedMatchIds.length} potential match(es) linked`);
  }

  try {
    await setDoc(doc(db, 'investigations', id), {
      caseCode,
      lostReportId: params.lostReport.id,
      ownerId: params.ownerId,
      title: sanitizeString(`Case: ${params.lostReport.itemName}`, 160),
      status: params.relatedMatchIds.length > 0 ? 'in_progress' : 'open',
      stagesCompleted,
      relatedMatchIds: params.relatedMatchIds.slice(0, 20),
      aiSummary: '',
      timeline,
      isDemo: Boolean(params.lostReport.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logAuditEvent({
      actorId: params.ownerId,
      actorRole: params.ownerRole,
      action: 'START_INVESTIGATION',
      targetType: 'investigation',
      targetId: id,
      summary: `Opened investigation ${caseCode} for lost report ${params.lostReport.reportCode}`,
      isDemo: Boolean(params.lostReport.isDemo),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `investigations/${id}`);
  }
}

export async function updateInvestigationCase(
  investigationId: string,
  updates: {
    status?: InvestigationRecord['status'];
    stagesCompleted?: string[];
    relatedMatchIds?: string[];
    aiSummary?: string;
    timeline?: string[];
  },
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.status) clean.status = updates.status;
    if (updates.stagesCompleted) clean.stagesCompleted = sanitizeStringArray(updates.stagesCompleted, 10);
    if (updates.relatedMatchIds) clean.relatedMatchIds = sanitizeStringArray(updates.relatedMatchIds, 20);
    if (updates.aiSummary !== undefined) clean.aiSummary = sanitizeString(updates.aiSummary, VALIDATION_LIMITS.AI_SUMMARY_MAX);
    if (updates.timeline) clean.timeline = sanitizeStringArray(updates.timeline, VALIDATION_LIMITS.TIMELINE_MAX);
    await updateDoc(doc(db, 'investigations', investigationId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `investigations/${investigationId}`);
  }
}

export interface WorkspaceSnapshot {
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  questionSets: VerificationQuestionSet[];
  claims: OwnershipClaim[];
  recoveries: RecoveryRecord[];
  investigations: InvestigationRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) map.set(item.id, item);
  return Array.from(map.values());
}

export async function loadWorkspaceData(
  uid: string,
  role: UserRole,
): Promise<WorkspaceSnapshot> {
  const isStaff = role === 'admin' || role === 'reviewer';

  const safeGet = async <T extends { id: string }>(
    colName: string,
    queries: ReturnType<typeof query>[],
  ): Promise<T[]> => {
    try {
      const results = await Promise.all(queries.map((q) => getDocs(q)));
      const merged: T[] = [];
      for (const snap of results) {
        snap.forEach((d) => {
          merged.push({ id: d.id, ...(d.data() as Record<string, unknown>) } as T);
        });
      }
      return dedupeById(merged);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const lostQueries = isStaff
    ? [query(collection(db, 'lostReports'), limit(100))]
    : [
        query(collection(db, 'lostReports'), where('visibility', '==', 'campus'), limit(100)),
        query(collection(db, 'lostReports'), where('reporterId', '==', uid), limit(50)),
      ];

  const foundQueries = isStaff
    ? [query(collection(db, 'foundReports'), limit(100))]
    : [
        query(collection(db, 'foundReports'), where('visibility', '==', 'campus'), limit(100)),
        query(collection(db, 'foundReports'), where('reporterId', '==', uid), limit(50)),
      ];

  const matchQueries = isStaff
    ? [query(collection(db, 'matches'), limit(100))]
    : [
        query(collection(db, 'matches'), where('lostReporterId', '==', uid), limit(50)),
        query(collection(db, 'matches'), where('foundReporterId', '==', uid), limit(50)),
        query(collection(db, 'matches'), where('createdBy', '==', uid), limit(50)),
      ];

  const questionQueries = [
    query(collection(db, 'verificationQuestions'), where('reportType', 'in', ['lost', 'found']), limit(100)),
  ];

  const claimQueries = isStaff
    ? [query(collection(db, 'ownershipClaims'), limit(100))]
    : [
        query(collection(db, 'ownershipClaims'), where('claimantId', '==', uid), limit(50)),
        query(collection(db, 'ownershipClaims'), where('ownerId', '==', uid), limit(50)),
      ];

  const recoveryQueries = isStaff
    ? [query(collection(db, 'recoveries'), limit(100))]
    : [
        query(collection(db, 'recoveries'), where('claimantId', '==', uid), limit(50)),
        query(collection(db, 'recoveries'), where('finderId', '==', uid), limit(50)),
      ];

  const investigationQueries = isStaff
    ? [query(collection(db, 'investigations'), limit(100))]
    : [query(collection(db, 'investigations'), where('ownerId', '==', uid), limit(50))];

  const notificationQueries = [
    query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(50)),
  ];

  const auditQueries = isStaff
    ? [query(collection(db, 'auditLogs'), limit(100))]
    : [query(collection(db, 'auditLogs'), where('actorId', '==', uid), limit(50))];

  const [
    lostReports,
    foundReports,
    matches,
    questionSets,
    claims,
    recoveries,
    investigations,
    notifications,
    auditLogs,
  ] = await Promise.all([
    safeGet<LostReport>('lostReports', lostQueries),
    safeGet<FoundReport>('foundReports', foundQueries),
    safeGet<MatchRecord>('matches', matchQueries),
    safeGet<VerificationQuestionSet>('verificationQuestions', questionQueries),
    safeGet<OwnershipClaim>('ownershipClaims', claimQueries),
    safeGet<RecoveryRecord>('recoveries', recoveryQueries),
    safeGet<InvestigationRecord>('investigations', investigationQueries),
    safeGet<NotificationRecord>('notifications', notificationQueries),
    safeGet<AuditLogRecord>('auditLogs', auditQueries),
  ]);

  return {
    lostReports,
    foundReports,
    matches,
    questionSets,
    claims,
    recoveries,
    investigations,
    notifications,
    auditLogs,
  };
}

/**
 * Guarded, user-triggered demo dataset seeder (clearly marked isDemo: true).
 * Never runs automatically on mount; respects Firestore quota efficiency (<= 10 docs).
 */
export async function seedDemoDataset(
  user: User,
  profile: UserProfile,
): Promise<{ created: number; skipped: boolean }> {
  const sentinelRef = doc(db, 'lostReports', `demo_lost_wallet_${user.uid.slice(0, 8)}`);
  try {
    const existing = await getDoc(sentinelRef);
    if (existing.exists()) {
      return { created: 0, skipped: true };
    }

    const uidShort = user.uid.slice(0, 8);
    const now = Date.now();
    const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

    const lostWalletId = `demo_lost_wallet_${uidShort}`;
    const lostHeadphonesId = `demo_lost_audio_${uidShort}`;
    const lostLaptopId = `demo_lost_laptop_${uidShort}`;
    const foundWalletId = `demo_found_wallet_${uidShort}`;
    const foundBackpackId = `demo_found_pack_${uidShort}`;

    const lostWalletData: LostReport = {
      id: lostWalletId,
      reportCode: 'LST-DEMO-101',
      reporterId: user.uid,
      reporterName: `${profile.displayName} (Demo)`,
      itemName: 'Black leather bifold wallet',
      category: 'Wallet',
      photoUrl: DEMO_PHOTOS.wallet,
      description: 'Compact black leather bifold wallet with subtle brown inner stitching and small metallic corner badge. Last seen on a 2nd floor study desk.',
      primaryColor: 'Black',
      secondaryColors: ['Brown', 'Silver'],
      brand: 'Unmarked',
      material: 'Leather',
      shape: 'Rectangular',
      distinctiveFeatures: ['Small brushed metallic corner emblem', 'Brown contrast edge stitching'],
      locationName: 'Osmania University Main Library, Hyderabad',
      latitude: 17.4135,
      longitude: 78.5287,
      incidentAt: hoursAgo(18),
      additionalNotes: 'Demo record for evaluation. Contains student transit card.',
      aiAnalysisSummary: 'Demo seed observation: Rectangular black leather wallet with metallic corner emblem.',
      aiUncertainties: ['Exact brand stamp cannot be confirmed visually'],
      aiAnalyzed: true,
      status: 'potential_match',
      visibility: 'campus',
      isDemo: true,
    };

    const lostHeadphonesData: LostReport = {
      id: lostHeadphonesId,
      reportCode: 'LST-DEMO-102',
      reporterId: user.uid,
      reporterName: `${profile.displayName} (Demo)`,
      itemName: 'Matte black over-ear wireless headphones',
      category: 'Headphones',
      photoUrl: DEMO_PHOTOS.headphones,
      description: 'Over-ear wireless headphones with matte black finish, silver metal hinges, and a light scuff on the left earcup.',
      primaryColor: 'Black',
      secondaryColors: ['Silver'],
      brand: 'StudioAudio',
      material: 'Matte polycarbonate and aluminum',
      shape: 'Over-ear curved band',
      distinctiveFeatures: ['Small scuff mark on left earcup', 'Brushed silver hinge accents'],
      locationName: 'IIIT Hyderabad Campus Gate, Gachibowli',
      latitude: 17.4455,
      longitude: 78.3489,
      incidentAt: hoursAgo(30),
      additionalNotes: 'Demo record left on wooden bench row 4 after morning seminar.',
      aiAnalysisSummary: 'Demo seed observation: Matte black over-ear headphones with silver hinge hardware.',
      aiUncertainties: ['Battery level and serial code not visible'],
      aiAnalyzed: true,
      status: 'active',
      visibility: 'campus',
      isDemo: true,
    };

    const lostLaptopData: LostReport = {
      id: lostLaptopId,
      reportCode: 'LST-DEMO-103',
      reporterId: user.uid,
      reporterName: `${profile.displayName} (Demo)`,
      itemName: 'Silver 14-inch aluminum laptop',
      category: 'Laptop',
      photoUrl: DEMO_PHOTOS.laptop,
      description: 'Brushed silver 14-inch aluminum laptop with a geometric blue mountain vinyl sticker on the top lid corner.',
      primaryColor: 'Silver',
      secondaryColors: ['Blue'],
      brand: 'Unverified',
      material: 'Brushed aluminum',
      shape: 'Rectangular clamshell',
      distinctiveFeatures: ['Geometric blue mountain vinyl sticker on lid'],
      locationName: 'Banjara Hills Central Atrium, Hyderabad',
      latitude: 17.4156,
      longitude: 78.4347,
      incidentAt: hoursAgo(42),
      additionalNotes: 'Demo record for showcase.',
      aiAnalyzed: false,
      status: 'active',
      visibility: 'campus',
      isDemo: true,
    };

    const foundWalletData: FoundReport = {
      id: foundWalletId,
      reportCode: 'FND-DEMO-201',
      reporterId: user.uid,
      reporterName: `${profile.displayName} (Demo Finder)`,
      itemName: 'Dark leather wallet with metallic emblem',
      category: 'Wallet',
      photoUrl: DEMO_PHOTOS.wallet,
      description: 'Found a compact black leather bifold wallet near the Central Science Library 2nd floor reference tables with brown stitching and a silver corner emblem.',
      primaryColor: 'Black',
      secondaryColors: ['Brown', 'Silver'],
      brand: 'Unmarked',
      material: 'Leather-like material',
      shape: 'Rectangular',
      visibleCharacteristics: ['Brushed metallic emblem on corner', 'Brown stitching along fold'],
      locationName: 'Osmania University Main Library, Hyderabad',
      latitude: 17.4138,
      longitude: 78.5289,
      incidentAt: hoursAgo(14),
      additionalNotes: 'Demo found record secured at Lost & Found desk.',
      aiAnalysisSummary: 'Demo seed observation: Black rectangular wallet with silver corner badge.',
      aiUncertainties: ['Interior contents not photographed for privacy'],
      aiAnalyzed: true,
      status: 'potential_match',
      visibility: 'campus',
      isDemo: true,
    };

    const foundBackpackData: FoundReport = {
      id: foundBackpackId,
      reportCode: 'FND-DEMO-202',
      reporterId: user.uid,
      reporterName: `${profile.displayName} (Demo Finder)`,
      itemName: 'Dark navy commuter backpack with orange pull',
      category: 'Backpack / Bag',
      photoUrl: DEMO_PHOTOS.backpack,
      description: 'Ballistic nylon navy commuter backpack with matte black zippers and an orange paracord zipper pull found outside Engineering Hall lockers.',
      primaryColor: 'Navy Blue',
      secondaryColors: ['Orange', 'Black'],
      brand: 'Unmarked',
      material: 'Ballistic nylon',
      shape: 'Vertical rectangular pack',
      visibleCharacteristics: ['Orange paracord front zipper pull', 'Matte black water bottle in side pocket'],
      locationName: 'HITEC City Cyber Towers, Madhapur',
      latitude: 17.4504,
      longitude: 78.3812,
      incidentAt: hoursAgo(8),
      additionalNotes: 'Demo found record.',
      aiAnalyzed: true,
      status: 'active',
      visibility: 'campus',
      isDemo: true,
    };

    // Stage 1: Commit core lost & found reports first so relational exists() checks pass in Stage 2
    const stripId = <T extends { id: string }>(obj: T) => {
      const { id: _ignore, ...rest } = obj;
      return { ...rest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
    };

    const batch1 = writeBatch(db);
    batch1.set(doc(db, 'lostReports', lostWalletId), stripId(lostWalletData));
    batch1.set(doc(db, 'lostReports', lostHeadphonesId), stripId(lostHeadphonesData));
    batch1.set(doc(db, 'lostReports', lostLaptopId), stripId(lostLaptopData));
    batch1.set(doc(db, 'foundReports', foundWalletId), stripId(foundWalletData));
    batch1.set(doc(db, 'foundReports', foundBackpackId), stripId(foundBackpackData));
    await batch1.commit();

    // Stage 2: Create deterministic match + private verification challenge + investigation
    const walletBreakdown = evaluateMatch(lostWalletData, foundWalletData);
    const matchId = await saveMatchRecord({
      lostReport: lostWalletData,
      foundReport: foundWalletData,
      breakdown: walletBreakdown,
      actorId: user.uid,
      actorRole: profile.role,
      isDemo: true,
    });

    await saveVerificationQuestionSet({
      reportId: foundWalletId,
      reportType: 'found',
      creatorId: user.uid,
      creatorRole: profile.role,
      prompts: [
        'What specific sticker or card is tucked inside the hidden inner slot?',
        'Describe any initials or mark inside the bill compartment.',
      ],
      expectedAnswers: [
        'Green campus library barcode sticker and metro transit pass',
        'Small ink initials N.K. stamped near the left seam',
      ],
      isDemo: true,
    });

    await startInvestigation({
      lostReport: lostWalletData,
      ownerId: user.uid,
      ownerRole: profile.role,
      relatedMatchIds: [matchId],
    });

    return { created: 8, skipped: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'demoSeed');
  }
}
