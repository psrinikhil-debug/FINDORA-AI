import { GoogleGenAI, Type } from '@google/genai';
import type { GeminiVisualAnalysis } from '../types/findora.ts';
import type { CampusAnalyticsSummary } from '../services/analyticsEngine.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable = /429|500|502|503|504|ETIMEDOUT|ECONNRESET|fetch failed/i.test(msg);
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function analyzeItemPhotograph(
  base64Data: string,
  mimeType: string,
): Promise<GeminiVisualAnalysis> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: [
              'Analyze ONLY the visible physical characteristics of the lost or found object in this photograph.',
              'STRICT RULES:',
              '1. Report ONLY directly observable visual facts. Never invent hidden contents, serial numbers, or unverified specs.',
              '2. Separate clear observations from uncertain inferences by listing any ambiguities in the "uncertainties" array.',
              '3. Never identify any person, face, name, or personal identity.',
              '4. Set visibleBrand to null if no brand mark or logo is clearly readable.',
              '5. Choose category from: Wallet, Electronics, Laptop, Phone, Headphones, Backpack / Bag, Keys, ID / Cards, Water Bottle, Eyewear, Jewelry / Watch, Books / Stationery, Clothing / Accessories, Other.',
            ].join('\n'),
          },
        ],
      },
      config: {
        systemInstruction:
          'You are FINDORA Visual Detective, an objective forensic object-cataloging assistant. Return strictly factual visual JSON matching the schema. Never fabricate details or identify people.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            itemName: { type: Type.STRING, description: 'Concise factual name of the visible object.' },
            category: { type: Type.STRING, description: 'Best matching standard item category.' },
            primaryColor: { type: Type.STRING, description: 'Dominant visible color.' },
            secondaryColors: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Secondary visible colors or accents.',
            },
            material: { type: Type.STRING, description: 'Visible material appearance (e.g., Leather-like material, Brushed aluminum, Nylon fabric).' },
            shape: { type: Type.STRING, description: 'Overall geometric shape or form factor.' },
            visibleBrand: {
              type: Type.STRING,
              nullable: true,
              description: 'Clearly visible brand name if legible, otherwise null.',
            },
            distinctiveFeatures: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Observable scratches, stickers, emblems, pulls, straps, or distinctive marks.',
            },
            description: {
              type: Type.STRING,
              description: '2-3 sentence factual summary of strictly visible traits.',
            },
            uncertainties: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Explicit list of attributes that cannot be determined confidently from the photo.',
            },
          },
          required: [
            'itemName',
            'category',
            'primaryColor',
            'secondaryColors',
            'material',
            'shape',
            'distinctiveFeatures',
            'description',
            'uncertainties',
          ],
        },
      },
    }),
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty visual analysis response.');
  }

  const parsed = JSON.parse(rawText) as Partial<GeminiVisualAnalysis>;
  return {
    itemName: String(parsed.itemName ?? 'Unidentified item').slice(0, 140),
    category: String(parsed.category ?? 'Other').slice(0, 60),
    primaryColor: String(parsed.primaryColor ?? 'Unknown').slice(0, 50),
    secondaryColors: Array.isArray(parsed.secondaryColors)
      ? parsed.secondaryColors.map(String).slice(0, 6)
      : [],
    material: String(parsed.material ?? 'Undetermined').slice(0, 80),
    shape: String(parsed.shape ?? 'Undetermined').slice(0, 80),
    visibleBrand: parsed.visibleBrand ? String(parsed.visibleBrand).slice(0, 80) : null,
    distinctiveFeatures: Array.isArray(parsed.distinctiveFeatures)
      ? parsed.distinctiveFeatures.map(String).slice(0, 10)
      : [],
    description: String(parsed.description ?? '').slice(0, 1500),
    uncertainties: Array.isArray(parsed.uncertainties)
      ? parsed.uncertainties.map(String).slice(0, 8)
      : [],
  };
}

export interface InvestigationAssistInput {
  caseCode: string;
  lostReport: Record<string, unknown>;
  candidateMatches: Array<Record<string, unknown>>;
  timeline: string[];
  userQuestion?: string;
}

export async function generateInvestigationBrief(
  input: InvestigationAssistInput,
): Promise<{
  summary: string;
  missingEvidence: string[];
  conflicts: string[];
  recommendedNextSteps: string[];
}> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: JSON.stringify(input, null, 2),
      config: {
        systemInstruction: [
          'You are the FINDORA AI Investigation Assistant.',
          'Analyze ONLY the provided structured case data.',
          'NEVER invent findings, sightings, matches, or timestamps not present in the input.',
          'NEVER confirm ownership — always emphasize that an authorized human reviewer must verify private ownership proof.',
          'Respond concisely in structured JSON.',
        ].join(' '),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING, description: 'Factual case summary grounded strictly in provided records.' },
            missingEvidence: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Specific missing attributes or evidence gaps.',
            },
            conflicts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Any conflicting traits between lost and matched found reports.',
            },
            recommendedNextSteps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Concrete next actions for the user or reviewer.',
            },
          },
          required: ['summary', 'missingEvidence', 'conflicts', 'recommendedNextSteps'],
        },
      },
    }),
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty investigation brief.');
  }
  return JSON.parse(rawText);
}

export async function generateAnalyticsInsights(
  summary: CampusAnalyticsSummary,
): Promise<{ headline: string; observations: string[]; operationalRecommendations: string[] }> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: JSON.stringify(summary),
      config: {
        systemInstruction: [
          'You are a Campus Lost & Found Operations Analyst.',
          'Generate strictly factual insights based ONLY on the exact aggregated numbers provided.',
          'Do NOT invent trends, percentages, locations, or historical comparisons not present in the JSON.',
          'If record volume is small, explicitly note that sample size is limited.',
        ].join(' '),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            observations: { type: Type.ARRAY, items: { type: Type.STRING } },
            operationalRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['headline', 'observations', 'operationalRecommendations'],
        },
      },
    }),
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned empty analytics insights.');
  }
  return JSON.parse(rawText);
}
