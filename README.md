# FINDORA AI

**Tagline:** *Lost something? Let AI find it.*

FINDORA AI is a production-oriented, AI-powered Lost & Found Detective platform built with React, TypeScript, Express, Firebase Authentication, Cloud Firestore, Leaflet/OpenStreetMap, Recharts, and the server-side Google Gemini API (`@google/genai`).

## Core Workflow

1. **Report Lost / Report Found** — File structured reports with protected photo uploads and optional private verification challenges.
2. **Gemini Visual Detective** — Server-side multimodal analysis (`gemini-4-hydrogen`) extracts strictly observable traits (color, category, material, shape, visible brand, distinctive features) and explicitly lists uncertainties without fabricating hidden facts.
3. **Explainable Matching Engine** — Deterministic 5-factor scoring (Category 20%, Visual 30%, Description 20%, Location 15%, Time 15%) with automatic missing-evidence weight normalization, confidence downgrading, and duplicate prevention.
4. **Live Detective Map** — Leaflet + OpenStreetMap view with color-coded markers (Red = Lost, Cyan = Found, Yellow = Potential Match, Green = Recovered), spatial clustering, filters, and an accessible list for reports without coordinates.
5. **Evidence Dossiers** — Side-by-side Lost vs. Found evidence inspection clearly separating AI observations from verified facts.
6. **Ownership Guardian** — Private expected answers are isolated in `/verificationQuestions/{id}/secrets/expected` (never readable by claimants). Only authorized human reviewers or campus administrators can approve ownership claims.
7. **Recovery Center & Investigations** — Chronological 7-stage investigation tracking, Gemini Investigation Assistant grounded strictly in stored case records, recovery scheduling, authorized handoff confirmation, and in-app notifications.
8. **Campus Intelligence & Analytics** — Real Recharts visualizations, verified coordinate hotspots, privacy-safe CSV exports, and Gemini aggregated insights.

## Architecture & Security Highlights

- **Zero exposed secrets**: `GEMINI_API_KEY` stays strictly on the Express backend (`/api/*`).
- **Firebase ID token verification**: All protected `/api/*` routes verify Bearer Firebase ID tokens via `firebase-admin/auth` (`verifyIdToken`) and require verified email addresses.
- **Protected evidence photographs**: Uploaded images are validated via magic bytes (JPEG/PNG/WEBP, max 5 MB), stored outside the public webroot, and served exclusively via authenticated `GET /api/uploads/:filename` with path-traversal guards.
- **Hardened Firestore Security Rules**: Deployed `firestore.rules` enforce strict schemas, server timestamps (`request.time`), PII isolation (`/users/{uid}/private/info`), secret answer isolation, human-only approval gates, and append-only audit logs.

## Local Development

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env
npm run dev
```

## Verification & Testing

```bash
npm run lint        # TypeScript type-check
npm run lint:rules  # ESLint Firebase Security Rules audit
npm test            # Vitest unit, security-contract, and Express API tests
npm run build       # Production Vite bundle
```

See [DEPLOYMENT.md](./DEPLOYMENT.md) for Google Cloud Run, Secret Manager, and Firebase Console setup instructions.
