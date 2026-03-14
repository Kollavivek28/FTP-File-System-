import { NextRequest, NextResponse } from "next/server";
import { getRuntimeGlobals } from "@/server/runtimeGlobals";

export async function GET() {
  const { __pollingIntervalMs: runtimeInterval } = getRuntimeGlobals();
  const pollingIntervalMs = runtimeInterval || 5000;

  return NextResponse.json({ pollingIntervalMs });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { pollingIntervalMs } = body;

    if (
      typeof pollingIntervalMs !== "number" ||
      pollingIntervalMs < 1000
    ) {
      return NextResponse.json(
        { error: "pollingIntervalMs must be a number >= 1000" },
        { status: 400 }
      );
    }

    const runtime = getRuntimeGlobals();
    runtime.__pollingIntervalMs = pollingIntervalMs;

    // Restart polling with new interval
    const restartPolling = runtime.__restartPolling;
    if (restartPolling) {
      restartPolling();
    }

    return NextResponse.json({ pollingIntervalMs });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }
}
