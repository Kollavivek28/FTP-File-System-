# FTP Monitor Dashboard

A real-time web dashboard that monitors a remote FTP server, detects file system changes via periodic polling, and broadcasts changes to all connected clients using WebSockets.

## Architecture Overview

```
┌─────────────────────────────────────────────────┐
│                Docker Compose                    │
│                                                  │
│  ┌──────────────────────┐  ┌──────────────────┐ │
│  │   Next.js App (3000) │  │  vsftpd FTP (21) │ │
│  │                      │  │                  │ │
│  │  ┌────────────────┐  │  │  Monitored       │ │
│  │  │ Custom Server   │──│──│  Directory       │ │
│  │  │ (server.js)     │  │  │  ./ftp-data      │ │
│  │  │                 │  │  └──────────────────┘ │
│  │  │ - Socket.IO     │  │                       │
│  │  │ - FTP Poller    │  │                       │
│  │  │ - Diff Engine   │  │                       │
│  │  └────────────────┘  │                        │
│  │                      │                        │
│  │  ┌────────────────┐  │                        │
│  │  │ Next.js App    │  │                        │
│  │  │ Router         │  │                        │
│  │  │ - API Routes   │  │                        │
│  │  │ - React UI     │  │                        │
│  │  └────────────────┘  │                        │
│  └──────────────────────┘                        │
└──────────────────────────────────────────────────┘
```

### Components

1. **Custom Server (`server.js`)**: A Node.js HTTP server that integrates Next.js request handling with Socket.IO WebSocket server and FTP polling.

2. **FTP Polling Service**: Periodically connects to the FTP server, recursively lists all files, and compares with the previous snapshot using an in-memory diffing algorithm.

3. **Snapshot Diffing (`src/server/diffSnapshots.ts`)**: A pure function that compares two file snapshots and returns added, modified, and deleted files based on path, size, and modification time.

4. **API Routes**:
   - `GET /api/ftp/list?path=/` — List FTP directory contents recursively
   - `GET /api/ftp/preview?path=/file.txt` — Stream file content with proper MIME type
   - `GET /api/health` — Health check with FTP connection status
   - `GET/POST /api/config` — Get/set polling interval at runtime

5. **Frontend Dashboard**: React-based UI with three panels:
   - **File Tree**: Hierarchical view of the FTP file system
   - **File Preview**: Content preview for selected files
   - **Activity Feed**: Live stream of file system changes

## Design Decisions

- **Custom Server**: Required to integrate Socket.IO with Next.js, as WebSocket upgrades need access to the raw HTTP server.
- **In-Memory State**: The latest snapshot is stored in memory via `globalThis` for simplicity and performance. No database is needed for this monitoring use case.
- **Polling vs Push**: FTP has no native change notification, so polling with configurable intervals bridges this gap. The diff algorithm ensures only actual changes are broadcast.
- **Socket.IO**: Provides reliable WebSocket transport with automatic reconnection and fallback to HTTP long-polling.
- **Base64 `data-test-id`**: File paths are base64-encoded in test IDs to ensure valid HTML attribute values regardless of path characters.

## Prerequisites

- Docker and Docker Compose
- Node.js 20+ (for local development)

## Quick Start

### With Docker (recommended)

```bash
# Copy environment variables
cp .env.example .env

# Start all services
docker-compose up -d --build

# Open the dashboard
# http://localhost:3000
```

### Local Development

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Start development server (requires FTP server running separately)
npm run dev

# Run tests
npm test
```

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `FTP_USER` | FTP server username | `testuser` |
| `FTP_PASS` | FTP server password | `testpass` |
| `FTP_HOST` | FTP server hostname | `localhost` |
| `FTP_SECURE` | Use FTPS | `false` |
| `POLLING_INTERVAL_MS` | Polling interval in milliseconds | `5000` |
| `NEXT_PUBLIC_WS_URL` | WebSocket URL for client | `ws://localhost:3000` |

## Testing

```bash
npm test
```

Tests cover the snapshot diffing algorithm with scenarios including:
- Empty to populated (initial load)
- Identical snapshots (no changes)
- Files added only
- Files modified only
- Files deleted only
- Mixed additions, modifications, and deletions
- Size-only and date-only modifications

## WebSocket Events

| Event | Direction | Description |
|---|---|---|
| `fs:snapshot` | Server → Client | Full file system state sent on connection |
| `fs:diff` | Server → Client | Incremental changes (added/modified/deleted) |

## API Endpoints

### `GET /api/ftp/list?path=/`
Returns recursive directory listing with file metadata.

### `GET /api/ftp/preview?path=/file.txt`
Returns raw file content with appropriate Content-Type header.

### `GET /api/health`
Returns `{ status: "ok", ftpConnection: "connected" | "disconnected" }`.

### `GET /api/config`
Returns current polling configuration.

### `POST /api/config`
Update polling interval: `{ "pollingIntervalMs": 10000 }`

## Project Structure

```
├── docker-compose.yml      # Docker orchestration
├── Dockerfile              # Next.js app container
├── server.js               # Custom server (WebSocket + polling)
├── .env.example            # Environment variable template
├── jest.config.js          # Jest test configuration
├── src/
│   ├── types.ts            # Shared TypeScript types
│   ├── app/
│   │   ├── page.tsx        # Dashboard UI
│   │   ├── layout.tsx      # Root layout
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── config/route.ts
│   │       └── ftp/
│   │           ├── list/route.ts
│   │           └── preview/route.ts
│   └── server/
│       ├── ftpClient.ts    # FTP connection manager
│       ├── diffSnapshots.ts # Snapshot comparison algorithm
│       └── pollingService.ts# Polling orchestration
├── tests/
│   └── diffSnapshots.test.ts # Unit tests
└── ftp-data/               # Mounted FTP directory
```
