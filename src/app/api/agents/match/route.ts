import { NextResponse } from "next/server";
import { MatchRequestSchema } from "@/lib/ai/integrity";
import { runSpatiotemporalMatchAgent } from "@/lib/agents/spatiotemporal-match-agent";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = MatchRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid match request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = runSpatiotemporalMatchAgent(parsed.data.caseId);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to execute SpatiotemporalMatchAgent" },
      { status: 500 }
    );
  }
}
