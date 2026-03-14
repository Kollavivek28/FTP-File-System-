import { diffSnapshots } from "../src/server/diffSnapshots";
import { FtpFile, FileSnapshot } from "../src/types";

function makeFile(
  path: string,
  size: number = 100,
  modifiedAt: string = "2026-01-01T00:00:00.000Z"
): FtpFile {
  const name = path.split("/").pop() || path;
  return {
    path,
    name,
    type: "file",
    size,
    modifiedAt,
  };
}

function makeDir(
  path: string,
  modifiedAt: string = "2026-01-01T00:00:00.000Z"
): FtpFile {
  const name = path.split("/").pop() || path;
  return {
    path,
    name,
    type: "directory",
    size: 0,
    modifiedAt,
  };
}

describe("diffSnapshots", () => {
  test("comparing an empty snapshot to a populated one (initial load)", () => {
    const previous: FileSnapshot = [];
    const current: FileSnapshot = [
      makeFile("/file1.txt", 100),
      makeFile("/file2.txt", 200),
      makeDir("/docs"),
    ];

    const diff = diffSnapshots(previous, current);

    expect(diff.added).toHaveLength(3);
    expect(diff.modified).toHaveLength(0);
    expect(diff.deleted).toHaveLength(0);
    expect(diff.added.map((f) => f.path)).toEqual(
      expect.arrayContaining(["/file1.txt", "/file2.txt", "/docs"])
    );
  });

  test("comparing identical snapshots (no changes)", () => {
    const snapshot: FileSnapshot = [
      makeFile("/file1.txt", 100, "2026-01-01T00:00:00.000Z"),
      makeFile("/file2.txt", 200, "2026-01-01T00:00:00.000Z"),
    ];

    const diff = diffSnapshots(snapshot, [...snapshot]);

    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.deleted).toHaveLength(0);
  });

  test("a scenario with only added files", () => {
    const previous: FileSnapshot = [makeFile("/existing.txt", 100)];
    const current: FileSnapshot = [
      makeFile("/existing.txt", 100),
      makeFile("/new1.txt", 150),
      makeFile("/new2.txt", 250),
    ];

    const diff = diffSnapshots(previous, current);

    expect(diff.added).toHaveLength(2);
    expect(diff.modified).toHaveLength(0);
    expect(diff.deleted).toHaveLength(0);
    expect(diff.added.map((f) => f.path)).toEqual(
      expect.arrayContaining(["/new1.txt", "/new2.txt"])
    );
  });

  test("a scenario with only modified files", () => {
    const previous: FileSnapshot = [
      makeFile("/file1.txt", 100, "2026-01-01T00:00:00.000Z"),
      makeFile("/file2.txt", 200, "2026-01-01T00:00:00.000Z"),
    ];
    const current: FileSnapshot = [
      makeFile("/file1.txt", 150, "2026-01-02T00:00:00.000Z"), // size + date changed
      makeFile("/file2.txt", 200, "2026-01-01T00:00:00.000Z"), // unchanged
    ];

    const diff = diffSnapshots(previous, current);

    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(1);
    expect(diff.deleted).toHaveLength(0);
    expect(diff.modified[0].path).toBe("/file1.txt");
    expect(diff.modified[0].size).toBe(150);
  });

  test("a scenario with only deleted files", () => {
    const previous: FileSnapshot = [
      makeFile("/file1.txt", 100),
      makeFile("/file2.txt", 200),
      makeDir("/docs"),
    ];
    const current: FileSnapshot = [makeFile("/file1.txt", 100)];

    const diff = diffSnapshots(previous, current);

    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.deleted).toHaveLength(2);
    expect(diff.deleted.map((f) => f.path)).toEqual(
      expect.arrayContaining(["/file2.txt", "/docs"])
    );
  });

  test("a mixed scenario with additions, modifications, and deletions", () => {
    const previous: FileSnapshot = [
      makeFile("/keep.txt", 100, "2026-01-01T00:00:00.000Z"),
      makeFile("/modify.txt", 200, "2026-01-01T00:00:00.000Z"),
      makeFile("/delete.txt", 300, "2026-01-01T00:00:00.000Z"),
      makeDir("/old-dir", "2026-01-01T00:00:00.000Z"),
    ];
    const current: FileSnapshot = [
      makeFile("/keep.txt", 100, "2026-01-01T00:00:00.000Z"),
      makeFile("/modify.txt", 250, "2026-01-02T00:00:00.000Z"), // modified
      makeFile("/new-file.txt", 400, "2026-01-03T00:00:00.000Z"), // added
      makeDir("/new-dir", "2026-01-03T00:00:00.000Z"), // added
    ];

    const diff = diffSnapshots(previous, current);

    expect(diff.added).toHaveLength(2);
    expect(diff.modified).toHaveLength(1);
    expect(diff.deleted).toHaveLength(2);

    expect(diff.added.map((f) => f.path)).toEqual(
      expect.arrayContaining(["/new-file.txt", "/new-dir"])
    );
    expect(diff.modified[0].path).toBe("/modify.txt");
    expect(diff.modified[0].size).toBe(250);
    expect(diff.deleted.map((f) => f.path)).toEqual(
      expect.arrayContaining(["/delete.txt", "/old-dir"])
    );
  });

  test("detects modification by size change only", () => {
    const previous: FileSnapshot = [
      makeFile("/file.txt", 100, "2026-01-01T00:00:00.000Z"),
    ];
    const current: FileSnapshot = [
      makeFile("/file.txt", 200, "2026-01-01T00:00:00.000Z"), // same date, different size
    ];

    const diff = diffSnapshots(previous, current);

    expect(diff.modified).toHaveLength(1);
    expect(diff.modified[0].path).toBe("/file.txt");
  });

  test("detects modification by modifiedAt change only", () => {
    const previous: FileSnapshot = [
      makeFile("/file.txt", 100, "2026-01-01T00:00:00.000Z"),
    ];
    const current: FileSnapshot = [
      makeFile("/file.txt", 100, "2026-01-02T00:00:00.000Z"), // same size, different date
    ];

    const diff = diffSnapshots(previous, current);

    expect(diff.modified).toHaveLength(1);
    expect(diff.modified[0].path).toBe("/file.txt");
  });

  test("both snapshots empty returns no changes", () => {
    const diff = diffSnapshots([], []);

    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.deleted).toHaveLength(0);
  });

  test("populated to empty means all deleted", () => {
    const previous: FileSnapshot = [
      makeFile("/a.txt"),
      makeFile("/b.txt"),
    ];
    const diff = diffSnapshots(previous, []);

    expect(diff.added).toHaveLength(0);
    expect(diff.modified).toHaveLength(0);
    expect(diff.deleted).toHaveLength(2);
  });
});
