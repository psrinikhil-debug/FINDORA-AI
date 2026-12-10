import { NextResponse } from "next/server";
import { VerifyRequestSchema } from "@/lib/ai/integrity";
import { evaluateOwnershipClaim } from "@/lib/agents/ownership-guardian-agent";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = VerifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid verification payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = evaluateOwnershipClaim(
      parsed.data.caseId,
      parsed.data.selectedIndex
    );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Failed to execute OwnershipGuardianAgent" },
      { status: 500 }
    );
  }
}
