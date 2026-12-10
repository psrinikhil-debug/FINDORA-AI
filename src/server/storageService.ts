import fs from 'node:fs';
import path from 'node:path';
import { Storage } from '@google-cloud/storage';

export type PhotoVisibility = 'campus' | 'private';
export type StorageMode = 'gcs' | 'gcs-error' | 'local-dev';

export interface EvidencePhotoMetadata {
  ownerId: string;
  visibility: PhotoVisibility;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface StoredEvidenceObject {
  buffer: Buffer;
  metadata: EvidencePhotoMetadata;
}

export interface StorageHealthStatus {
  storageMode: StorageMode;
  storageReady: boolean;
  bucketName: string | null;
  detail: string;
}

export interface EvidenceStorageProvider {
  readonly kind: 'gcs' | 'local-dev';
  saveObject(fileName: string, buffer: Buffer, metadata: EvidencePhotoMetadata): Promise<void>;
  getObject(fileName: string): Promise<StoredEvidenceObject | null>;
  updateVisibility(fileName: string, visibility: PhotoVisibility): Promise<EvidencePhotoMetadata | null>;
  checkHealth(): Promise<StorageHealthStatus>;
}

/**
 * Minimal structural interface matching the official @google-cloud/storage Bucket/File APIs.
 * Enables direct use of ADC-backed Storage instances in production and clean test doubles in Vitest.
 */
export interface GcsFileLike {
  save(
    data: Buffer,
    options?: {
      resumable?: boolean;
      contentType?: string;
      metadata?: {
        cacheControl?: string;
        metadata?: Record<string, string>;
      };
    },
  ): Promise<void>;
  exists(): Promise<[boolean]>;
  download(): Promise<[Buffer]>;
  getMetadata(): Promise<
    [
      {
        contentType?: string;
        size?: string | number;
        metadata?: Record<string, string | number | boolean | null>;
      },
    ]
  >;
  setMetadata(metadata: { metadata?: Record<string, string> }): Promise<unknown>;
}

export interface GcsBucketLike {
  name: string;
  exists(): Promise<[boolean]>;
  file(name: string): GcsFileLike;
}

export function normalizeVisibility(value: unknown): PhotoVisibility {
  return value === 'private' ? 'private' : 'campus';
}

export function canAccessEvidencePhoto(
  metadata: EvidencePhotoMetadata,
  user: { uid: string; isStaff: boolean },
): boolean {
  if (user.isStaff) return true;
  if (metadata.ownerId && metadata.ownerId === user.uid) return true;
  return metadata.visibility === 'campus';
}

export function canManageEvidencePhoto(
  metadata: EvidencePhotoMetadata,
  user: { uid: string; isStaff: boolean },
): boolean {
  if (user.isStaff) return true;
  return Boolean(metadata.ownerId) && metadata.ownerId === user.uid;
}

function inferMimeFromFilename(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.jpg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

/**
 * Production Google Cloud Storage backend using Application Default Credentials (ADC).
 * Objects remain private in the bucket and are served strictly through authenticated server routes.
 */
export class GcsEvidenceStorage implements EvidenceStorageProvider {
  readonly kind = 'gcs' as const;
  private readonly bucketName: string;
  private readonly prefix: string;
  private readonly bucket: GcsBucketLike;
  private lastHealthyAt = 0;

  constructor(options: {
    bucketName: string;
    prefix?: string;
    storageClient?: Storage;
    bucketOverride?: GcsBucketLike;
  }) {
    const cleanBucket = options.bucketName.trim();
    if (!cleanBucket) {
      throw new Error('GCS_BUCKET_NAME must be a non-empty bucket name.');
    }
    this.bucketName = cleanBucket;
    this.prefix = (options.prefix ?? 'evidence').replace(/^\/+|\/+$/g, '');
    if (options.bucketOverride) {
      this.bucket = options.bucketOverride;
    } else {
      // Uses Application Default Credentials (Cloud Run service account / GOOGLE_APPLICATION_CREDENTIALS)
      const client = options.storageClient ?? new Storage();
      this.bucket = client.bucket(this.bucketName) as unknown as GcsBucketLike;
    }
  }

  private objectKey(fileName: string): string {
    return this.prefix ? `${this.prefix}/${fileName}` : fileName;
  }

  async saveObject(fileName: string, buffer: Buffer, metadata: EvidencePhotoMetadata): Promise<void> {
    const file = this.bucket.file(this.objectKey(fileName));
    await file.save(buffer, {
      resumable: false,
      contentType: metadata.mimeType,
      metadata: {
        cacheControl: 'private, max-age=3600',
        metadata: {
          ownerId: metadata.ownerId,
          visibility: metadata.visibility,
          uploadedAt: metadata.uploadedAt,
          sizeBytes: String(metadata.sizeBytes),
        },
      },
    });
  }

  async getObject(fileName: string): Promise<StoredEvidenceObject | null> {
    const file = this.bucket.file(this.objectKey(fileName));
    const [exists] = await file.exists();
    if (!exists) return null;

    const [[rawMeta], [buffer]] = await Promise.all([file.getMetadata(), file.download()]);
    const custom = rawMeta.metadata ?? {};
    // Fail-closed: if custom visibility metadata is absent, treat as private
    const rawVisibility = typeof custom.visibility === 'string' ? custom.visibility : 'private';
    const visibility: PhotoVisibility = rawVisibility === 'campus' ? 'campus' : 'private';

    const metadata: EvidencePhotoMetadata = {
      ownerId: typeof custom.ownerId === 'string' ? custom.ownerId : '',
      visibility,
      mimeType: rawMeta.contentType || inferMimeFromFilename(fileName),
      sizeBytes: Number(custom.sizeBytes ?? rawMeta.size ?? buffer.length),
      uploadedAt: typeof custom.uploadedAt === 'string' ? custom.uploadedAt : '',
    };

    return { buffer, metadata };
  }

  async updateVisibility(
    fileName: string,
    visibility: PhotoVisibility,
  ): Promise<EvidencePhotoMetadata | null> {
    const file = this.bucket.file(this.objectKey(fileName));
    const [exists] = await file.exists();
    if (!exists) return null;

    const [rawMeta] = await file.getMetadata();
    const custom = rawMeta.metadata ?? {};
    const ownerId = typeof custom.ownerId === 'string' ? custom.ownerId : '';
    const uploadedAt = typeof custom.uploadedAt === 'string' ? custom.uploadedAt : '';
    const sizeBytes = Number(custom.sizeBytes ?? rawMeta.size ?? 0);

    await file.setMetadata({
      metadata: {
        ownerId,
        visibility,
        uploadedAt,
        sizeBytes: String(sizeBytes),
      },
    });

    return {
      ownerId,
      visibility,
      mimeType: rawMeta.contentType || inferMimeFromFilename(fileName),
      sizeBytes,
      uploadedAt,
    };
  }

  async checkHealth(): Promise<StorageHealthStatus> {
    const now = Date.now();
    if (this.lastHealthyAt > 0 && now - this.lastHealthyAt < 30_000) {
      return {
        storageMode: 'gcs',
        storageReady: true,
        bucketName: this.bucketName,
        detail: 'Google Cloud Storage bucket verified operational via Application Default Credentials.',
      };
    }

    try {
      const [exists] = await this.bucket.exists();
      if (!exists) {
        this.lastHealthyAt = 0;
        return {
          storageMode: 'gcs-error',
          storageReady: false,
          bucketName: this.bucketName,
          detail: 'Configured GCS bucket does not exist or is inaccessible.',
        };
      }
      this.lastHealthyAt = now;
      return {
        storageMode: 'gcs',
        storageReady: true,
        bucketName: this.bucketName,
        detail: 'Google Cloud Storage bucket verified operational via Application Default Credentials.',
      };
    } catch (err) {
      this.lastHealthyAt = 0;
      const reason = err instanceof Error ? err.message : 'Unable to reach Google Cloud Storage.';
      return {
        storageMode: 'gcs-error',
        storageReady: false,
        bucketName: this.bucketName,
        detail: `Google Cloud Storage check failed: ${reason}`,
      };
    }
  }
}

/**
 * Local development storage fallback (used ONLY when GCS_BUCKET_NAME is not configured).
 * Stores binary files and JSON sidecar metadata in an isolated non-public directory.
 */
export class LocalDevEvidenceStorage implements EvidenceStorageProvider {
  readonly kind = 'local-dev' as const;
  private readonly baseDir: string;

  constructor(uploadDir: string) {
    this.baseDir = path.resolve(uploadDir);
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  private resolveSafe(fileName: string): string {
    const resolved = path.resolve(this.baseDir, fileName);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Invalid upload path.');
    }
    return resolved;
  }

  private resolveMetaPath(fileName: string): string {
    return this.resolveSafe(`${fileName}.meta.json`);
  }

  async saveObject(fileName: string, buffer: Buffer, metadata: EvidencePhotoMetadata): Promise<void> {
    const dataPath = this.resolveSafe(fileName);
    const metaPath = this.resolveMetaPath(fileName);
    fs.writeFileSync(dataPath, buffer, { mode: 0o600 });
    fs.writeFileSync(metaPath, JSON.stringify(metadata, null, 2), { mode: 0o600 });
  }

  async getObject(fileName: string): Promise<StoredEvidenceObject | null> {
    const dataPath = this.resolveSafe(fileName);
    if (!fs.existsSync(dataPath)) return null;

    const buffer = fs.readFileSync(dataPath);
    const metaPath = this.resolveMetaPath(fileName);
    let metadata: EvidencePhotoMetadata;

    if (fs.existsSync(metaPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<EvidencePhotoMetadata>;
        metadata = {
          ownerId: typeof parsed.ownerId === 'string' ? parsed.ownerId : '',
          visibility: parsed.visibility === 'campus' ? 'campus' : 'private',
          mimeType: typeof parsed.mimeType === 'string' ? parsed.mimeType : inferMimeFromFilename(fileName),
          sizeBytes: typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : buffer.length,
          uploadedAt: typeof parsed.uploadedAt === 'string' ? parsed.uploadedAt : '',
        };
      } catch {
        // Fail-closed if sidecar is corrupt
        metadata = {
          ownerId: '',
          visibility: 'private',
          mimeType: inferMimeFromFilename(fileName),
          sizeBytes: buffer.length,
          uploadedAt: '',
        };
      }
    } else {
      // Fail-closed for legacy unattributed files so private photos are never exposed publicly
      metadata = {
        ownerId: '',
        visibility: 'private',
        mimeType: inferMimeFromFilename(fileName),
        sizeBytes: buffer.length,
        uploadedAt: '',
      };
    }

    return { buffer, metadata };
  }

  async updateVisibility(
    fileName: string,
    visibility: PhotoVisibility,
  ): Promise<EvidencePhotoMetadata | null> {
    const existing = await this.getObject(fileName);
    if (!existing) return null;

    const updated: EvidencePhotoMetadata = {
      ...existing.metadata,
      visibility,
    };
    const metaPath = this.resolveMetaPath(fileName);
    fs.writeFileSync(metaPath, JSON.stringify(updated, null, 2), { mode: 0o600 });
    return updated;
  }

  async checkHealth(): Promise<StorageHealthStatus> {
    try {
      fs.accessSync(this.baseDir, fs.constants.R_OK | fs.constants.W_OK);
      return {
        storageMode: 'local-dev',
        storageReady: true,
        bucketName: null,
        detail: 'Local development storage active (configure GCS_BUCKET_NAME for Google Cloud Storage).',
      };
    } catch {
      return {
        storageMode: 'local-dev',
        storageReady: false,
        bucketName: null,
        detail: 'Local development upload directory is not writable.',
      };
    }
  }
}

export function createEvidenceStorageFromEnv(options: {
  uploadDir?: string;
  gcsBucketName?: string;
} = {}): EvidenceStorageProvider {
  const bucketName = (options.gcsBucketName ?? process.env.GCS_BUCKET_NAME ?? '').trim();
  if (bucketName) {
    return new GcsEvidenceStorage({ bucketName });
  }
  const uploadDir = options.uploadDir ?? process.env.UPLOAD_DIR ?? './private_uploads';
  return new LocalDevEvidenceStorage(uploadDir);
}
