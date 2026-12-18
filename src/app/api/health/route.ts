import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

/** Liveness/readiness probe for monitoring and container orchestration. */
export async function GET(): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    return NextResponse.json({
      status: "ok",
      db: "up",
      latencyMs: Date.now() - startedAt,
      time: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "degraded",
        db: "down",
        error: error instanceof Error ? error.message : "Unknown error",
        time: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
