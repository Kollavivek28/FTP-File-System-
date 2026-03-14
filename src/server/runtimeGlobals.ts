import type { Client, FileInfo } from "basic-ftp";

export interface RuntimeGlobals {
  __getOrCreateFtpClient?: () => Promise<Client>;
  __pollingIntervalMs?: number;
  __restartPolling?: () => void;
}

export type FtpListEntry = FileInfo;

export function getRuntimeGlobals(): RuntimeGlobals {
  return globalThis as RuntimeGlobals;
}