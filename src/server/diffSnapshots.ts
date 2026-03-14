import { FileSnapshot, FtpFile, SnapshotDiff } from "../types";

export function diffSnapshots(
  previous: FileSnapshot,
  current: FileSnapshot
): SnapshotDiff {
  const prevMap = new Map<string, FtpFile>();
  const currMap = new Map<string, FtpFile>();

  for (const file of previous) {
    prevMap.set(file.path, file);
  }
  for (const file of current) {
    currMap.set(file.path, file);
  }

  const added: FtpFile[] = [];
  const modified: FtpFile[] = [];
  const deleted: FtpFile[] = [];

  // Find added and modified files
  for (const [path, currFile] of currMap) {
    const prevFile = prevMap.get(path);
    if (!prevFile) {
      added.push(currFile);
    } else if (
      prevFile.size !== currFile.size ||
      prevFile.modifiedAt !== currFile.modifiedAt
    ) {
      modified.push(currFile);
    }
  }

  // Find deleted files
  for (const [path, prevFile] of prevMap) {
    if (!currMap.has(path)) {
      deleted.push(prevFile);
    }
  }

  return { added, modified, deleted };
}
