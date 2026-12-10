# FINDORA AI — The Lost & Found Detective

An autonomous, AI-powered Lost & Found platform built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and a **4-agent server-side orchestration pipeline**.

## Architecture

### 1. Multi-Agent Pipeline (`src/lib/agents/`)
- **`IntakeVisionAgent`** (`src/lib/agents/intake-vision-agent.ts`): Validates incoming Lost/Found reports with `zod`, extracts canonical `visualTags` and `secretAttributes`, and flags sensitive PII (`IDs & Wallets`, screens, badges) with `privacyRedacted: true`.
- **`SpatiotemporalMatchAgent`** (`src/lib/agents/spatiotemporal-match-agent.ts`): Sweeps open opposite-type reports using a weighted multimodal scorer:
  - **Visual & Semantic Overlap (45%)** (supports asymmetric text-to-image tag matching)
  - **Campus/City Spatial Graph Proximity (25%)** (exact zone = 96%, adjacent zone = 78%)
  - **Causal Temporal Alignment (20%)** (penalizes timelines where `found_timestamp < lost_timestamp`)
  - **Category & Attribute Match (10%)**
  - Routes matches by confidence tier: `>= 78%` auto-match, `55%–77%` near-miss clarification, `< 55%` watchlist.
- **`OwnershipGuardianAgent`** (`src/lib/agents/ownership-guardian-agent.ts`): Generates multiple-choice trap questions from `secretAttributes`, evaluates answers server-side, enforces a **max-2-attempt anti-brute-force lockout** (`escalated_security`), and issues a 4-digit Hand-off PIN on pass.
- **`RecoveryCoordinatorAgent`** (`src/lib/agents/recovery-coordinator-agent.ts`): Schedules safe public hand-off locations, emits notifications, and validates the 4-digit PIN to close cases as `recovered`.

### 2. AI Integrity & Security Guardrails (`src/lib/ai/integrity.ts`)
- **Zero Secret Leakage:** `sanitizeReportForPublic` strips `secretAttributes`, `correctIndex`, and unverified `handoffPin` values before returning `GET /api/reports`.
- **Privacy Shield:** Sensitive items default to `privacyRedacted: true` with an interactive blur toggle in the Evidence Dossier.
- **Persistent Repository (`src/lib/db/store.ts`):** O(1) `Map`-indexed state machine supporting Cloud Firestore when Firebase env credentials are provided, with an automatic deterministic in-memory fallback for zero-config execution.

### 3. REST API Endpoints (`src/app/api/`)
- `GET /api/reports` — Public-safe case list (secrets stripped).
- `POST /api/reports` — Executes `IntakeVisionAgent` → `SpatiotemporalMatchAgent` → `OwnershipGuardianAgent`.
- `POST /api/agents/match` — Triggers a manual spatiotemporal sweep.
- `POST /api/agents/verify` — Server-side quiz evaluation with 2-attempt lockout.
- `POST /api/agents/handoff` — 4-digit PIN verification to mark case `recovered`.
- `GET /api/telemetry` — Live KPIs, category distribution, hotspot heatmap, and multi-agent audit logs.

### 4. Dual-Surface Purpose-Built UI (`src/components/findora/`)
- **`/` (`FindoraSpatialPortal`):** Interactive Campus Spatial Radar, live zone ticker, Field Recovery Lens with 4-digit PIN & hold-to-claim simulation, and unified **AI Search & Report** modal.
- **`/dashboard` (`DetectiveCommandCenter`):** Real-time KPIs, `AI Match Confidence` gauge, `Monthly Recoveries & Matches` chart, `Peak Loss & Found Hotspots` heatmap, `Live Multi-Agent Trace Feed`, `Case Queue`, and `Evidence Dossier & Ownership Guardian Drawer`.

## Commands

```bash
npm test            # Run Vitest unit & integration suite
npx tsc --noEmit    # Verify strict TypeScript compilation
npm run build       # Build Next.js production bundle
npm run dev         # Start local development server
```
