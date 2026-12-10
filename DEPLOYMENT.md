# FINDORA AI — Google Cloud & Firebase Deployment Guide

## 1. Prerequisites

- Google Cloud project with billing enabled (for Cloud Run, Cloud Storage, and Secret Manager)
- Firebase Authentication and Cloud Firestore configured (see `firebase-applet-config.json`)
- `gcloud` CLI authenticated against your target project

## 2. Firebase Authentication Configuration

Google Sign-In is enabled automatically by AI Studio Firebase provisioning.

To also allow **Email/Password Registration & Login**:
1. Open the [Firebase Console](https://console.firebase.google.com/) and select your project.
2. Navigate to **Authentication → Sign-in method**.
3. Enable **Email/Password** and save.
4. Ensure your deployed Cloud Run domain is added under **Authentication → Settings → Authorized domains**.

## 3. Firestore Security Rules

`firestore.rules` is included in the repository root and audited with `@firebase/eslint-plugin-security-rules`.

```bash
npm run lint:rules
firebase deploy --only firestore:rules
```

## 4. Google Cloud Secret Manager (`GEMINI_API_KEY`)

Never bake secrets into Docker images or commit `.env` files. Store `GEMINI_API_KEY` in Google Secret Manager:

```bash
gcloud secrets create GEMINI_API_KEY --replication-policy="automatic"
printf "%s" "YOUR_REAL_GEMINI_API_KEY" | gcloud secrets versions add GEMINI_API_KEY --data-file=-
```

Grant your Cloud Run runtime service account `roles/secretmanager.secretAccessor` on the secret.

## 5. Google Cloud Storage (`GCS_BUCKET_NAME`)

FINDORA AI uses the official `@google-cloud/storage` SDK with **Application Default Credentials (ADC)** when `GCS_BUCKET_NAME` is configured:
- Evidence photos are uploaded to `evidence/<uuid>.<ext>` with custom metadata (`ownerId`, `visibility`, `uploadedAt`, `sizeBytes`).
- Objects are served exclusively through `GET /api/uploads/:filename` after Firebase ID token verification and private-photo ownership/staff authorization checks.
- `/api/health` verifies bucket connectivity before reporting `"storageMode": "gcs"`. When `GCS_BUCKET_NAME` is unset, local development storage is used and reported as `"storageMode": "local-dev"`.

Setup steps:
1. Create a **private** bucket with Uniform bucket-level access and Public Access Prevention enforced:
   ```bash
   gcloud storage buckets create gs://YOUR_FINDORA_EVIDENCE_BUCKET \
     --location=asia-south1 \
     --uniform-bucket-level-access \
     --public-access-prevention
   ```
2. Grant your Cloud Run runtime service account `roles/storage.objectAdmin` (and bucket metadata read via `roles/storage.legacyBucketReader` or `roles/storage.admin` scoped to the bucket) so `bucket.exists()`, uploads, reads, and visibility metadata updates succeed via ADC (no static JSON keys).

## 6. Deploying to Google Cloud Run

The multi-stage `Dockerfile` builds reproducibly from `bun.lock` (`bun install --frozen-lockfile`), compiles the server to `dist/server.mjs`, and runs `node dist/server.mjs` as a non-root user.

```bash
gcloud run deploy findora-ai \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,APP_URL=https://YOUR_SERVICE_URL,GCS_BUCKET_NAME=YOUR_FINDORA_EVIDENCE_BUCKET,STAFF_EMAILS=reviewer@example.com" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

Verify deployment health:

```bash
curl -s https://YOUR_SERVICE_URL/api/health
```

Expected response when GCS and Gemini are operational:
```json
{
  "status": "ok",
  "service": "findora-ai",
  "geminiConfigured": true,
  "firebaseProjectConfigured": true,
  "storageMode": "gcs",
  "storageReady": true
}
```
