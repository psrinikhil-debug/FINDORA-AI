import { NextResponse } from "next/server";
import { HandoffRequestSchema } from "@/lib/ai/integrity";
import { confirmRecoveryHandoff } from "@/lib/agents/recovery-coordinator-agent";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = HandoffRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid hand-off payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = confirmRecoveryHandoff(
      parsed.data.caseId,
      parsed.data.pin
    );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to execute RecoveryCoordinatorAgent" },
      { status: 500 }
    );
  }
}
