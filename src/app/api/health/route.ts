import { NextResponse } from "next/server";
import { getRuntimeGlobals } from "@/server/runtimeGlobals";

export async function GET() {
  let ftpConnection: "connected" | "disconnected" = "disconnected";

  try {
    const { __getOrCreateFtpClient: getOrCreateFtpClient } =
      getRuntimeGlobals();
    if (getOrCreateFtpClient) {
      const client = await getOrCreateFtpClient();
      await client.pwd();
      ftpConnection = "connected";
    }
  } catch {
    ftpConnection = "disconnected";
  }

  return NextResponse.json({
    status: "ok",
    ftpConnection,
  });
}
