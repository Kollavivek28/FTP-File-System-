"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { io, Socket } from "socket.io-client";

interface FtpFile {
  path: string;
  name: string;
  type: "file" | "directory";
  size: number;
  modifiedAt: string;
}

interface SnapshotDiff {
  added: FtpFile[];
  modified: FtpFile[];
  deleted: FtpFile[];
}

interface ActivityItem {
  id: string;
  changeType: "added" | "modified" | "deleted";
  file: FtpFile;
  timestamp: string;
}

function toBase64(str: string): string {
  if (typeof window !== "undefined") {
    return btoa(str);
  }
  return Buffer.from(str).toString("base64");
}

// --- File Tree Component ---

interface TreeNode {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number;
  modifiedAt: string;
  children: Map<string, TreeNode>;
}

function buildTree(files: FtpFile[]): TreeNode {
  const root: TreeNode = {
    name: "/",
    path: "/",
    type: "directory",
    size: 0,
    modifiedAt: "",
    children: new Map(),
  };

  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    let current = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!current.children.has(part)) {
        const isLast = i === parts.length - 1;
        current.children.set(part, {
          name: part,
          path: "/" + parts.slice(0, i + 1).join("/"),
          type: isLast ? file.type : "directory",
          size: isLast ? file.size : 0,
          modifiedAt: isLast ? file.modifiedAt : "",
          children: new Map(),
        });
      }
      if (i === parts.length - 1) {
        const node = current.children.get(part)!;
        node.type = file.type;
        node.size = file.size;
        node.modifiedAt = file.modifiedAt;
      }
      current = current.children.get(part)!;
    }
  }

  return root;
}

function FileTreeNode({
  node,
  depth,
  onSelectFile,
  selectedPath,
}: {
  node: TreeNode;
  depth: number;
  onSelectFile: (path: string) => void;
  selectedPath: string | null;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const isDir = node.type === "directory";
  const children = Array.from(node.children.values()).sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const handleClick = () => {
    if (isDir) {
      setExpanded(!expanded);
    } else {
      onSelectFile(node.path);
    }
  };

  const isSelected = selectedPath === node.path;
  const pathBase64 = toBase64(node.path);

  return (
    <li>
      <div
        data-test-id={`file-tree-item-${pathBase64}`}
        className={`flex items-center gap-2 px-2 py-1 cursor-pointer rounded text-sm hover:bg-gray-700 ${
          isSelected ? "bg-blue-900 text-white" : "text-gray-200"
        }`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={handleClick}
      >
        <span className="flex-shrink-0">
          {isDir ? (expanded ? "📂" : "📁") : "📄"}
        </span>
        <span className="truncate">{node.name}</span>
        {!isDir && (
          <span className="ml-auto text-xs text-gray-400">
            {formatSize(node.size)}
          </span>
        )}
      </div>
      {isDir && expanded && children.length > 0 && (
        <ul>
          {children.map((child) => (
            <FileTreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              onSelectFile={onSelectFile}
              selectedPath={selectedPath}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function FileTree({
  files,
  onSelectFile,
  selectedPath,
}: {
  files: FtpFile[];
  onSelectFile: (path: string) => void;
  selectedPath: string | null;
}) {
  const tree = buildTree(files);
  const children = Array.from(tree.children.values()).sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-700 bg-gray-900">
        <h2 className="text-sm font-semibold text-gray-200 uppercase tracking-wider">
          File Tree
        </h2>
      </div>
      <div className="overflow-y-auto max-h-[calc(100vh-200px)]">
        {children.length === 0 ? (
          <p className="text-gray-400 text-sm p-4 italic">No files found</p>
        ) : (
          <ul className="py-1">
            {children.map((child) => (
              <FileTreeNode
                key={child.path}
                node={child}
                depth={0}
                onSelectFile={onSelectFile}
                selectedPath={selectedPath}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// --- Activity Feed Component ---

function ActivityFeed({ activities }: { activities: ActivityItem[] }) {
  const typeColors: Record<string, string> = {
    added: "text-green-400 bg-green-900/30",
    modified: "text-yellow-400 bg-yellow-900/30",
    deleted: "text-red-400 bg-red-900/30",
  };

  const typeLabels: Record<string, string> = {
    added: "Added",
    modified: "Modified",
    deleted: "Deleted",
  };

  return (
    <div
      data-test-id="activity-feed"
      className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-gray-700 bg-gray-900">
        <h2 className="text-sm font-semibold text-gray-200 uppercase tracking-wider">
          Activity Feed
        </h2>
      </div>
      <div className="overflow-y-auto max-h-[calc(100vh-200px)]">
        {activities.length === 0 ? (
          <p className="text-gray-400 text-sm p-4 italic">
            No recent activity
          </p>
        ) : (
          <ul className="divide-y divide-gray-700">
            {activities.map((item) => {
              const pathBase64 = toBase64(item.file.path);
              return (
                <li
                  key={item.id}
                  data-test-id={`activity-item-${item.changeType}-${pathBase64}`}
                  className="px-4 py-3 hover:bg-gray-750"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded ${
                        typeColors[item.changeType]
                      }`}
                    >
                      {typeLabels[item.changeType]}
                    </span>
                    <span className="text-sm text-gray-200 truncate">
                      {item.file.path}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-gray-400">
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// --- File Preview Panel ---

function FilePreview({ filePath }: { filePath: string | null }) {
  const [content, setContent] = useState<string | null>(null);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!filePath) {
      return;
    }

    fetch(`/api/ftp/preview?path=${encodeURIComponent(filePath)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        setContent(text);
        setError(null);
        setLoadedPath(filePath);
      })
      .catch((err) => {
        setContent(null);
        setError(err.message);
        setLoadedPath(filePath);
      });
  }, [filePath]);

  const loading = Boolean(filePath) && loadedPath !== filePath;
  const visibleError = loadedPath === filePath ? error : null;
  const visibleContent = loadedPath === filePath ? content : null;

  return (
    <div
      data-test-id="file-preview-panel"
      className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-gray-700 bg-gray-900">
        <h2 className="text-sm font-semibold text-gray-200 uppercase tracking-wider">
          File Preview
        </h2>
        {filePath && (
          <p className="text-xs text-gray-400 mt-1 truncate">{filePath}</p>
        )}
      </div>
      <div className="p-4 overflow-auto max-h-[calc(100vh-200px)]">
        {!filePath && (
          <p className="text-gray-400 text-sm italic">
            Select a file to preview
          </p>
        )}
        {loading && (
          <div className="flex items-center gap-2 text-gray-400">
            <svg
              className="animate-spin h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
            <span className="text-sm">Loading...</span>
          </div>
        )}
        {visibleError && (
          <p className="text-red-400 text-sm">Error: {visibleError}</p>
        )}
        {filePath && visibleContent !== null && !loading && (
          <pre className="text-sm text-gray-200 whitespace-pre-wrap break-words font-mono">
            {visibleContent}
          </pre>
        )}
      </div>
    </div>
  );
}

// --- Utility ---

function formatSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// --- Connection Status ---

function ConnectionStatus({
  connected,
  ftpStatus,
}: {
  connected: boolean;
  ftpStatus: string;
}) {
  return (
    <div className="flex items-center gap-4 text-sm">
      <div className="flex items-center gap-2">
        <div
          className={`w-2 h-2 rounded-full ${
            connected ? "bg-green-400" : "bg-red-400"
          }`}
        />
        <span className="text-gray-300">
          WebSocket: {connected ? "Connected" : "Disconnected"}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <div
          className={`w-2 h-2 rounded-full ${
            ftpStatus === "connected" ? "bg-green-400" : "bg-red-400"
          }`}
        />
        <span className="text-gray-300">FTP: {ftpStatus}</span>
      </div>
    </div>
  );
}

// --- Main Dashboard ---

export default function Home() {
  const [files, setFiles] = useState<FtpFile[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [ftpStatus, setFtpStatus] = useState("checking...");
  const socketRef = useRef<Socket | null>(null);
  const activityIdRef = useRef(0);

  // Health check
  useEffect(() => {
    const checkHealth = () => {
      fetch("/api/health")
        .then((res) => res.json())
        .then((data) => setFtpStatus(data.ftpConnection))
        .catch(() => setFtpStatus("disconnected"));
    };
    checkHealth();
    const interval = setInterval(checkHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  // WebSocket connection
  useEffect(() => {
    const wsUrl =
      process.env.NEXT_PUBLIC_WS_URL || `ws://${window.location.host}`;
    const socket = io(wsUrl, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setWsConnected(true);
    });

    socket.on("disconnect", () => {
      setWsConnected(false);
    });

    socket.on("fs:snapshot", (data: { snapshot: FtpFile[] }) => {
      setFiles(data.snapshot);
    });

    socket.on("fs:diff", (diff: SnapshotDiff) => {
      // Update file list
      setFiles((prev) => {
        let updated = [...prev];

        // Remove deleted
        const deletedPaths = new Set(diff.deleted.map((f) => f.path));
        updated = updated.filter((f) => !deletedPaths.has(f.path));

        // Update modified
        for (const mod of diff.modified) {
          const idx = updated.findIndex((f) => f.path === mod.path);
          if (idx >= 0) {
            updated[idx] = mod;
          }
        }

        // Add new
        for (const added of diff.added) {
          if (!updated.find((f) => f.path === added.path)) {
            updated.push(added);
          }
        }

        return updated;
      });

      // Add to activity feed
      const now = new Date().toISOString();
      const newActivities: ActivityItem[] = [];

      for (const file of diff.added) {
        newActivities.push({
          id: `${++activityIdRef.current}`,
          changeType: "added",
          file,
          timestamp: now,
        });
      }
      for (const file of diff.modified) {
        newActivities.push({
          id: `${++activityIdRef.current}`,
          changeType: "modified",
          file,
          timestamp: now,
        });
      }
      for (const file of diff.deleted) {
        newActivities.push({
          id: `${++activityIdRef.current}`,
          changeType: "deleted",
          file,
          timestamp: now,
        });
      }

      if (newActivities.length > 0) {
        setActivities((prev) => [...newActivities, ...prev].slice(0, 100));
      }
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleSelectFile = useCallback((path: string) => {
    setSelectedFile(path);
  }, []);

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Header */}
      <header className="border-b border-gray-700 bg-gray-900/95 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">
              FTP Monitor Dashboard
            </h1>
            <p className="text-sm text-gray-400 mt-0.5">
              Real-time file system change monitoring
            </p>
          </div>
          <ConnectionStatus connected={wsConnected} ftpStatus={ftpStatus} />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* File Tree */}
          <div className="lg:col-span-3">
            <FileTree
              files={files}
              onSelectFile={handleSelectFile}
              selectedPath={selectedFile}
            />
          </div>

          {/* Preview Panel */}
          <div className="lg:col-span-5">
            <FilePreview filePath={selectedFile} />
          </div>

          {/* Activity Feed */}
          <div className="lg:col-span-4">
            <ActivityFeed activities={activities} />
          </div>
        </div>
      </main>
    </div>
  );
}
