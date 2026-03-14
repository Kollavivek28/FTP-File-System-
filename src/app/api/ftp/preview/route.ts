import { NextRequest, NextResponse } from "next/server";
import { lookup } from "mime-types";
import { Writable } from "stream";
import { getRuntimeGlobals } from "@/server/runtimeGlobals";

function isFtpNotFoundError(err: unknown): boolean {
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 550
  ) {
    return true;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string"
  ) {
    return (err as { message: string }).message.includes("550");
  }
  return false;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filePath = searchParams.get("path");

    if (!filePath) {
      return NextResponse.json(
        { error: "path parameter is required" },
        { status: 400 }
      );
    }

    const { __getOrCreateFtpClient: getOrCreateFtpClient } =
      getRuntimeGlobals();
    if (!getOrCreateFtpClient) {
      return NextResponse.json(
        { error: "FTP service not initialized" },
        { status: 503 }
      );
    }

    const client = await getOrCreateFtpClient();
    const chunks: Buffer[] = [];
    const writable = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    });

    try {
      await client.downloadTo(writable, filePath);
    } catch (err: unknown) {
      if (isFtpNotFoundError(err)) {
        return NextResponse.json(
          { error: "File not found" },
          { status: 404 }
        );
      }
      throw err;
    }

    const content = Buffer.concat(chunks);
    const mimeType = lookup(filePath) || "application/octet-stream";

    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": content.length.toString(),
      },
    });
  } catch (err: unknown) {
    console.error("FTP preview error:", err);
    return NextResponse.json(
      { error: "Failed to preview file" },
      { status: 500 }
    );
  }
}
