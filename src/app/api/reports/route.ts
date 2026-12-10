import { NextResponse } from "next/server";
import {
  ReportInputSchema,
  sanitizeReportForPublic,
} from "@/lib/ai/integrity";
import { dbStore } from "@/lib/db/store";
import { executeReportPipeline } from "@/lib/agents/pipeline";

export async function GET() {
  const reports = dbStore.listReports().map(sanitizeReportForPublic);
  return NextResponse.json({
    backendMode: dbStore.getBackendMode(),
    count: reports.length,
    reports,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ReportInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid report payload",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = executeReportPipeline(parsed.data);
    const created = dbStore.getReport(result.caseId);

    return NextResponse.json(
      {
        report: created ? sanitizeReportForPublic(created) : null,
        matchResult: {
          tier: result.matchResult.tier,
          matchedCaseId: result.matchResult.matchedCaseId,
          breakdown: result.matchResult.breakdown,
          nearMissPrompt: result.matchResult.nearMissPrompt,
        },
        trace: result.trace,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to process report pipeline" },
      { status: 500 }
    );
  }
}
