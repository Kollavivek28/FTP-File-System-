/* eslint-disable @typescript-eslint/no-require-imports */
const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const { Server: SocketIOServer } = require("socket.io");

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
    path: "/socket.io",
  });

  // Make io globally accessible for API routes and polling service
  global.__io = io;

  io.on("connection", (socket) => {
    console.log(`Client connected: ${socket.id}`);

    // Send current snapshot to newly connected client
    const snapshot = global.__currentSnapshot || [];
    socket.emit("fs:snapshot", { snapshot });

    socket.on("disconnect", () => {
      console.log(`Client disconnected: ${socket.id}`);
    });
  });

  // Initialize FTP polling
  global.__currentSnapshot = [];
  global.__pollingIntervalMs = parseInt(
    process.env.POLLING_INTERVAL_MS || "5000",
    10
  );
  global.__pollingTimer = null;
  global.__ftpConnected = false;

  const { Client } = require("basic-ftp");

  function getFtpConfig() {
    return {
      host: process.env.FTP_HOST || "localhost",
      user: process.env.FTP_USER || "testuser",
      password: process.env.FTP_PASS || "testpass",
      secure: process.env.FTP_SECURE === "true",
    };
  }

  let ftpClient = null;

  async function getOrCreateFtpClient() {
    if (ftpClient && global.__ftpConnected) {
      // Verify still connected
      try {
        await ftpClient.pwd();
        return ftpClient;
      } catch {
        global.__ftpConnected = false;
      }
    }

    ftpClient = new Client();
    ftpClient.ftp.verbose = false;
    const config = getFtpConfig();
    await ftpClient.access(config);
    global.__ftpConnected = true;
    return ftpClient;
  }

  async function listRecursive(client, dirPath, results, depth = 0) {
    if (depth > 10) return;
    let items;
    try {
      items = await client.list(dirPath);
    } catch {
      return;
    }
    for (const item of items) {
      if (item.name === "." || item.name === "..") continue;
      const fullPath =
        dirPath === "/" ? `/${item.name}` : `${dirPath}/${item.name}`;
      const ftpFile = {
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
        await listRecursive(client, fullPath, results, depth + 1);
      }
    }
  }

  function diffSnapshots(previous, current) {
    const prevMap = new Map();
    const currMap = new Map();
    for (const file of previous) prevMap.set(file.path, file);
    for (const file of current) currMap.set(file.path, file);

    const added = [];
    const modified = [];
    const deleted = [];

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
    for (const [path, prevFile] of prevMap) {
      if (!currMap.has(path)) deleted.push(prevFile);
    }
    return { added, modified, deleted };
  }

  async function pollOnce() {
    try {
      const client = await getOrCreateFtpClient();
      const newSnapshot = [];
      await listRecursive(client, "/", newSnapshot);
      const diff = diffSnapshots(global.__currentSnapshot, newSnapshot);
      global.__currentSnapshot = newSnapshot;

      const hasChanges =
        diff.added.length > 0 ||
        diff.modified.length > 0 ||
        diff.deleted.length > 0;

      if (hasChanges) {
        io.emit("fs:diff", diff);
      }
    } catch (err) {
      console.error("Polling error:", err);
      global.__ftpConnected = false;
      if (ftpClient) {
        ftpClient.close();
        ftpClient = null;
      }
    }
  }

  function startPolling() {
    if (global.__pollingTimer) return;
    pollOnce();
    global.__pollingTimer = setInterval(pollOnce, global.__pollingIntervalMs);
    console.log(
      `Polling started with interval ${global.__pollingIntervalMs}ms`
    );
  }

  function restartPolling() {
    if (global.__pollingTimer) {
      clearInterval(global.__pollingTimer);
      global.__pollingTimer = null;
    }
    startPolling();
  }

  global.__restartPolling = restartPolling;
  global.__getOrCreateFtpClient = getOrCreateFtpClient;

  // Start polling after a brief delay
  setTimeout(startPolling, 3000);

  httpServer.listen(port, hostname, () => {
    console.log(`> Server ready on http://${hostname}:${port}`);
  });
});
