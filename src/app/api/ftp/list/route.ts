import { NextRequest, NextResponse } from "next/server";
import type { Client } from "basic-ftp";
import {
  FtpListEntry,
  getRuntimeGlobals,
} from "@/server/runtimeGlobals";
import type { FtpFile } from "@/types";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const dirPath = searchParams.get("path") || "/";

    // Use the global FTP client from the custom server
    const { __getOrCreateFtpClient: getOrCreateFtpClient } =
      getRuntimeGlobals();
    if (!getOrCreateFtpClient) {
      return NextResponse.json(
        { error: "FTP service not initialized" },
        { status: 503 }
      );
    }

    const client = await getOrCreateFtpClient();
    const results: FtpFile[] = [];

    async function listRecursive(
      c: Client,
      path: string,
      res: FtpFile[],
      depth: number = 0
    ) {
      if (depth > 10) return;
      let items: FtpListEntry[];
      try {
        items = (await c.list(path)) as FtpListEntry[];
      } catch {
        return;
      }
      for (const item of items) {
        if (item.name === "." || item.name === "..") continue;
        const fullPath =
          path === "/" ? `/${item.name}` : `${path}/${item.name}`;
        res.push({
          path: fullPath,
          name: item.name,
          type: item.isDirectory ? "directory" : "file",
          size: item.size,
          modifiedAt: item.rawModifiedAt
            ? new Date(item.rawModifiedAt).toISOString()
            : new Date(item.modifiedAt || Date.now()).toISOString(),
        });
        if (item.isDirectory) {
          await listRecursive(c, fullPath, res, depth + 1);
        }
      }
    }

    await listRecursive(client, dirPath, results);

    return NextResponse.json({ files: results });
  } catch (err: unknown) {
    console.error("FTP list error:", err);
    return NextResponse.json(
      { error: "Failed to list directory" },
      { status: 500 }
    );
  }
}
