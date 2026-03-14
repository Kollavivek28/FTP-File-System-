import { Server as SocketIOServer } from "socket.io";
import { listDirectory, resetConnection } from "./ftpClient";
import { diffSnapshots } from "./diffSnapshots";
import { FileSnapshot, SnapshotDiff } from "../types";

let io: SocketIOServer | null = null;
let pollingIntervalMs = parseInt(process.env.POLLING_INTERVAL_MS || "5000", 10);
let pollingTimer: ReturnType<typeof setInterval> | null = null;
let currentSnapshot: FileSnapshot = [];

export function setIO(socketIO: SocketIOServer): void {
  io = socketIO;
}

export function getPollingInterval(): number {
  return pollingIntervalMs;
}

export function setPollingInterval(ms: number): void {
  pollingIntervalMs = ms;
  // Restart polling with new interval
  stopPolling();
  startPolling();
}

export function getCurrentSnapshot(): FileSnapshot {
  return currentSnapshot;
}

export async function pollOnce(): Promise<SnapshotDiff | null> {
  try {
    const newSnapshot = await listDirectory("/");
    const diff = diffSnapshots(currentSnapshot, newSnapshot);
    currentSnapshot = newSnapshot;

    const hasChanges =
      diff.added.length > 0 ||
      diff.modified.length > 0 ||
      diff.deleted.length > 0;

    if (hasChanges && io) {
      io.emit("fs:diff", diff);
    }

    return hasChanges ? diff : null;
  } catch (err) {
    console.error("Polling error:", err);
    // Try to reset connection for next poll
    await resetConnection();
    return null;
  }
}

export function startPolling(): void {
  if (pollingTimer) return;

  // Do initial poll
  pollOnce().catch(console.error);

  pollingTimer = setInterval(() => {
    pollOnce().catch(console.error);
  }, pollingIntervalMs);

  console.log(`Polling started with interval ${pollingIntervalMs}ms`);
}

export function stopPolling(): void {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
  }
}
