import { Client, FileInfo } from "basic-ftp";
import { FtpFile } from "../types";

let client: Client | null = null;
let connected = false;

function getFtpConfig() {
  return {
    host: process.env.FTP_HOST || "localhost",
    user: process.env.FTP_USER || "testuser",
    password: process.env.FTP_PASS || "testpass",
    secure: process.env.FTP_SECURE === "true",
  };
}

export async function getClient(): Promise<Client> {
  if (client && connected) {
    return client;
  }

  client = new Client();
  client.ftp.verbose = false;

  const config = getFtpConfig();
  try {
    await client.access({
      host: config.host,
      user: config.user,
      password: config.password,
      secure: config.secure,
    });
    connected = true;
  } catch (err) {
    connected = false;
    throw err;
  }

  return client;
}

export function isConnected(): boolean {
  return connected;
}

export async function checkConnection(): Promise<boolean> {
  try {
    const c = await getClient();
    await c.pwd();
    connected = true;
    return true;
  } catch {
    connected = false;
    return false;
  }
}

export async function disconnect(): Promise<void> {
  if (client) {
    client.close();
    client = null;
    connected = false;
  }
}

export async function resetConnection(): Promise<void> {
  if (client) {
    client.close();
    client = null;
    connected = false;
  }
}

export async function listDirectory(dirPath: string): Promise<FtpFile[]> {
  const c = await getClient();
  const results: FtpFile[] = [];
  await listRecursive(c, dirPath, results);
  return results;
}

async function listRecursive(
  c: Client,
  dirPath: string,
  results: FtpFile[],
  depth: number = 0
): Promise<void> {
  if (depth > 10) return; // Safety limit

  let items: FileInfo[];
  try {
    items = await c.list(dirPath);
  } catch {
    return;
  }

  for (const item of items) {
    // Skip . and .. entries
    if (item.name === "." || item.name === "..") continue;

    const fullPath =
      dirPath === "/" ? `/${item.name}` : `${dirPath}/${item.name}`;

    const ftpFile: FtpFile = {
      path: fullPath,
      name: item.name,
      type: item.isDirectory ? "directory" : "file",
      size: item.size,
      modifiedAt: item.rawModifiedAt
        ? new Date(item.rawModifiedAt).toISOString()
        : new Date(item.modifiedAt || Date.now()).toISOString(),
    };

    results.push(ftpFile);

    if (item.isDirectory) {
      await listRecursive(c, fullPath, results, depth + 1);
    }
  }
}

export async function getFileContent(filePath: string): Promise<Buffer> {
  const c = await getClient();
  const chunks: Buffer[] = [];
  const writable = new (await import("stream")).Writable({
    write(chunk, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });

  await c.downloadTo(writable, filePath);
  return Buffer.concat(chunks);
}
