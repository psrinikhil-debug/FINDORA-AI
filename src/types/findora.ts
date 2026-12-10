export type UserRole = 'student' | 'finder' | 'reviewer' | 'admin';

export type NavSection =
  | 'command-center'
  | 'report-lost'
  | 'report-found'
  | 'detective-map'
  | 'match-intelligence'
  | 'investigations'
  | 'evidence-dossiers'
  | 'ownership-guardian'
  | 'recovery-center'
  | 'notifications'
  | 'campus-analytics'
  | 'settings';

export type ReportStatus =
  | 'active'
  | 'potential_match'
  | 'verification_pending'
  | 'recovered'
  | 'closed';

export type MatchClassification =
  | 'Strong Potential Match'
  | 'Possible Match'
  | 'Weak Match'
  | 'No Match';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

export type RecoveryStatus =
  | 'potential_match'
  | 'verification_pending'
  | 'verification_under_review'
  | 'ownership_verified'
  | 'recovery_scheduled'
  | 'recovered'
  | 'rejected';

export type ClaimStatus =
  | 'verification_pending'
  | 'verification_under_review'
  | 'ownership_verified'
  | 'rejected';

export type InvestigationStatus =
  | 'open'
  | 'in_progress'
  | 'verification'
  | 'scheduled'
  | 'completed'
  | 'closed';

export type NotificationEventType =
  | 'new_potential_match'
  | 'new_ownership_claim'
  | 'verification_approved'
  | 'verification_rejected'
  | 'recovery_scheduled'
  | 'item_recovered';

export const ITEM_CATEGORIES = [
  'Wallet',
  'Electronics',
  'Laptop',
  'Phone',
  'Headphones',
  'Backpack / Bag',
  'Keys',
  'ID / Cards',
  'Water Bottle',
  'Eyewear',
  'Jewelry / Watch',
  'Books / Stationery',
  'Clothing / Accessories',
  'Other',
] as const;

export const INVESTIGATION_STAGES = [
  'Report received',
  'Photograph analysed',
  'Potential matches identified',
  'Evidence compared',
  'Verification initiated',
  'Recovery scheduled',
  'Investigation completed',
] as const;

export const VALIDATION_LIMITS = {
  DISPLAY_NAME_MAX: 100,
  DEPARTMENT_MAX: 120,
  ITEM_NAME_MAX: 140,
  CATEGORY_MAX: 60,
  DESCRIPTION_MAX: 1500,
  COLOR_MAX: 50,
  BRAND_MAX: 80,
  MATERIAL_MAX: 80,
  SHAPE_MAX: 80,
  LOCATION_MAX: 200,
  NOTES_MAX: 1000,
  PHOTO_URL_MAX: 500,
  SECONDARY_COLORS_MAX: 6,
  FEATURES_MAX: 10,
  UNCERTAINTIES_MAX: 8,
  PROMPTS_MAX: 5,
  ANSWERS_MAX: 5,
  REVIEWER_NOTES_MAX: 1000,
  INSTRUCTIONS_MAX: 1000,
  STATUS_HISTORY_MAX: 20,
  TIMELINE_MAX: 30,
  AI_SUMMARY_MAX: 2500,
  REPORT_CODE_REGEX: /^[A-Z0-9-]+$/,
  DOC_ID_REGEX: /^[a-zA-Z0-9_-]{1,128}$/,
} as const;

export interface GeminiVisualAnalysis {
  itemName: string;
  category: string;
  primaryColor: string;
  secondaryColors: string[];
  material: string;
  shape: string;
  visibleBrand: string | null;
  distinctiveFeatures: string[];
  description: string;
  uncertainties: string[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  department?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  campusId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BaseItemReport {
  id: string;
  reportCode: string;
  reporterId: string;
  reporterName: string;
  itemName: string;
  category: string;
  photoUrl?: string;
  description: string;
  primaryColor?: string;
  secondaryColors?: string[];
  brand?: string;
  material?: string;
  shape?: string;
  locationName: string;
  latitude?: number | null;
  longitude?: number | null;
  incidentAt: string;
  additionalNotes?: string;
  aiAnalysisSummary?: string;
  aiUncertainties?: string[];
  aiAnalyzed?: boolean;
  status: ReportStatus;
  visibility: 'campus' | 'private';
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LostReport extends BaseItemReport {
  distinctiveFeatures?: string[];
}

export interface FoundReport extends BaseItemReport {
  visibleCharacteristics?: string[];
}

export interface MatchScoreBreakdown {
  compatibilityScore: number;
  confidenceLevel: ConfidenceLevel;
  classification: MatchClassification;
  categoryScore: number;
  visualScore: number;
  descriptionScore: number;
  locationScore: number;
  timeScore: number;
  matchingCharacteristics: string[];
  conflictingCharacteristics: string[];
  missingEvidence: string[];
  locationComparison: string;
  timeComparison: string;
  explanation: string;
}

export interface MatchRecord extends MatchScoreBreakdown {
  id: string;
  lostReportId: string;
  foundReportId: string;
  lostReporterId: string;
  foundReporterId: string;
  createdBy: string;
  status: RecoveryStatus;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VerificationQuestionSet {
  id: string;
  reportId: string;
  reportType: 'lost' | 'found';
  creatorId: string;
  prompts: string[];
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VerificationSecretAnswer {
  creatorId: string;
  expectedAnswers: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OwnershipClaim {
  id: string;
  matchId: string;
  lostReportId: string;
  foundReportId: string;
  questionSetId?: string;
  claimantId: string;
  claimantName: string;
  ownerId: string;
  answers: string[];
  additionalProofNotes?: string;
  status: ClaimStatus;
  reviewerId: string;
  reviewerNotes?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecoveryRecord {
  id: string;
  claimId: string;
  matchId: string;
  lostReportId: string;
  foundReportId: string;
  claimantId: string;
  finderId: string;
  status: RecoveryStatus;
  recoveryLocation: string;
  scheduledAt: string;
  instructions: string;
  confirmedBy: string;
  statusHistory: string[];
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvestigationRecord {
  id: string;
  caseCode: string;
  lostReportId: string;
  ownerId: string;
  title: string;
  status: InvestigationStatus;
  stagesCompleted: string[];
  relatedMatchIds: string[];
  aiSummary?: string;
  timeline: string[];
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  actorId: string;
  eventType: NotificationEventType;
  title: string;
  message: string;
  relatedReportId?: string;
  relatedTab?: NavSection;
  isRead: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  isDemo: boolean;
  createdAt?: unknown;
}

export interface CampusLandmark {
  name: string;
  zone: string;
  latitude: number;
  longitude: number;
}

export const CAMPUS_LANDMARKS: CampusLandmark[] = [
  { name: 'Osmania University Main Library', zone: 'Tarnaka, Hyderabad', latitude: 17.4135, longitude: 78.5287 },
  { name: 'IIIT Hyderabad Campus Gate', zone: 'Gachibowli, Hyderabad', latitude: 17.4455, longitude: 78.3489 },
  { name: 'HITEC City Cyber Towers', zone: 'Madhapur, Hyderabad', latitude: 17.4504, longitude: 78.3812 },
  { name: 'Banjara Hills Central Atrium', zone: 'Banjara Hills, Hyderabad', latitude: 17.4156, longitude: 78.4347 },
  { name: 'Secunderabad Junction Concourse', zone: 'Secunderabad, Telangana', latitude: 17.4344, longitude: 78.5013 },
  { name: 'Jubilee Hills Metro Hub', zone: 'Jubilee Hills, Hyderabad', latitude: 17.4288, longitude: 78.4126 },
  { name: 'Hyderabad Central Lost-Found Desk', zone: 'Abids, Hyderabad', latitude: 17.3850, longitude: 78.4867 },
];

export function sanitizeString(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeStringArray(values: string[] | undefined | null, maxItems: number, maxItemLen = 280): string[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => String(v ?? '').trim().slice(0, maxItemLen))
    .filter((v) => v.length > 0)
    .slice(0, maxItems);
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const parsed = new Date(ts);
    return Number.isNaN(parsed.getTime()) ? ts : parsed.toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return new Date((ts as { seconds: number }).seconds * 1000).toLocaleString();
  }
  return 'Recorded';
}
