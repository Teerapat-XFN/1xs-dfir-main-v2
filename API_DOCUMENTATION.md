# API Documentation — Consolidate Web SSE v2

> DFIR (Digital Forensics & Incident Response) Platform API
>
> Velociraptor API: `http://localhost:9001`
> Volatility API: `http://localhost:8100`

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Authentication & Configuration](#authentication--configuration)
- [Velociraptor API (port 9001)](#velociraptor-api-port-9001)
  - [Health & Status](#health--status)
  - [Client Discovery](#client-discovery)
  - [Triage Analysis](#triage-analysis)
  - [Case Management](#case-management)
  - [File Operations](#file-operations)
  - [VFS & Download](#vfs--download)
  - [Memory Collection](#memory-collection)
  - [Forensic Triage Collection](#forensic-triage-collection)
  - [Forensic Triage Progress Tracking](#forensic-triage-progress-tracking)
  - [Notebooks](#notebooks)
  - [Malware Samples](#malware-samples)
  - [Startup Items](#startup-items)
  - [Linux Network Config](#linux-network-config)
- [Volatility API (port 8100)](#volatility-api-port-8100)
- [Common Response Patterns](#common-response-patterns)
- [Error Codes](#error-codes)

---

## Architecture Overview

```
Frontend (:3000)  ──►  Velociraptor API (:9001)  ──►  Supergateway/MCP (:8800)  ──►  Velociraptor Server (gRPC)
                       Volatility API (:8100)
```

The Velociraptor API communicates with the Velociraptor server through two channels:
- **MCP/SSE** — via Supergateway at port 8800 (tool-based calls)
- **Direct gRPC** — bypasses MCP for non-blocking, faster queries (endpoints with `-direct` suffix)

---

## Authentication & Configuration

All API keys are passed via environment variables (`.env` file):

| Variable | Required | Description |
|----------|----------|-------------|
| `OPENROUTER_API_KEY` | Yes | AI model API key for triage analysis |
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key for MCP bridge |
| `MALWAREBAZAAR_API_KEY` | Yes | MalwareBazaar sample downloads |
| `VIRUSTOTAL_API_KEY` | Optional | VirusTotal hash lookups |
| `VELOCIRAPTOR_API_CONFIG_PATH` | Yes | Path to `api.config.yaml` (gRPC certs) |
| `VELOCIRAPTOR_GUI_URL` | Yes | Velociraptor Web UI base URL |

---

## Velociraptor API (port 9001)

Base URL: `http://localhost:9001`

### Health & Status

#### `GET /`

Root endpoint — returns API name and version.

**Response:**
```json
{
  "message": "Velociraptor Triage Analysis API",
  "version": "1.0.0"
}
```

---

#### `GET /health`

Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2026-02-20T10:30:00.000000"
}
```

---

#### `GET /api/triage/status`

Returns API operational status with statistics.

**Response:**
```json
{
  "status": "running",
  "timestamp": "2026-02-20T10:30:00.000000",
  "results_directory": "/code/triage_results",
  "total_results": 15,
  "active_analyses": 2
}
```

---

### Client Discovery

#### `GET /api/triage/available-clients`

Lists all Velociraptor clients via direct gRPC.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `online_only` | bool | `false` | Filter to recently-seen clients only |

**Response:**
```json
{
  "clients": [
    {
      "client_id": "C.abc123",
      "os_type": "windows",
      "hostname": "WORKSTATION-01",
      "last_seen_at": "2026-02-20T10:00:00",
      "online": true
    }
  ]
}
```

---

#### `GET /api/triage/available-clients-direct`

Lists all client hostnames via direct gRPC (non-blocking alternative).

**Response:**
```json
{
  "success": true,
  "hostnames": ["WORKSTATION-01", "SERVER-02", "LINUX-HOST-03"]
}
```

---

#### `GET /api/triage/available-hostnames`

Lists client hostnames via MCP/SSE connection. Includes retry logic (3 attempts).

**Response:**
```json
{
  "hostnames": ["WORKSTATION-01", "SERVER-02"]
}
```

---

#### `POST /api/triage/search-client`

Searches for a client by hostname via MCP. Also retrieves timezone info.

**Request Body:**
```json
{
  "hostname": "WORKSTATION-01"
}
```

**Response:**
```json
{
  "success": true,
  "client": {
    "client_id": "C.abc123",
    "hostname": "WORKSTATION-01",
    "OSType": "windows",
    "machine_type": "x86_64",
    "last_seen": "2026-02-20T10:00:00",
    "timezone": "Asia/Bangkok"
  },
  "client_info_full": { }
}
```

---

#### `POST /api/triage/search-client-direct`

Searches for a client by hostname via direct gRPC (non-blocking).

**Request Body:**
```json
{
  "hostname": "WORKSTATION-01"
}
```

**Response:**
```json
{
  "success": true,
  "client": {
    "client_id": "C.abc123",
    "hostname": "WORKSTATION-01",
    "OSType": "windows",
    "last_seen": "2026-02-20T10:00:00"
  }
}
```

---

#### `GET /api/triage/client-info/{hostname}`

Gets detailed client info via MCP SSE.

| Path Param | Type | Description |
|------------|------|-------------|
| `hostname` | string | Client hostname |

**Response:**
```json
{
  "success": true,
  "data": {
    "client_id": "C.abc123",
    "hostname": "WORKSTATION-01",
    "OSType": "windows",
    "last_seen": "2026-02-20T10:00:00",
    "last_ip": "192.168.1.100"
  }
}
```

---

#### `GET /api/triage/client-info-direct/{hostname}`

Gets detailed client info via direct gRPC (non-blocking).

Same response as above.

---

#### `POST /api/triage/generic-client-info`

Collects `Generic.Client.Info` artifact data via MCP. For Linux clients, also collects package info. Saves results to JSON file.

**Request Body:**
```json
{
  "client_id": "C.abc123"
}
```

**Response:**
```json
{
  "success": true,
  "client_id": "C.abc123",
  "data": [ ],
  "linux_packages": [ ],
  "saved_to": "triage_results/C.abc123_generic_info.json"
}
```

---

#### `POST /api/triage/generic-client-info-direct`

Collects `Generic.Client.Info` directly via gRPC (all sources: BasicInformation, DetailedInfo, LinuxInfo, WindowsInfo, Users).

**Request Body:**
```json
{
  "client_id": "C.abc123"
}
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "BasicInformation": { },
      "DetailedInfo": { },
      "WindowsInfo": { },
      "Users": { }
    }
  ]
}
```

---

### Triage Analysis

#### `POST /api/triage/analyze`

Runs full automated triage analysis for a client. This is the main analysis endpoint that triggers multiple forensic artifact collections and AI-powered analysis.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "openrouter_api_key": "sk-or-v1-...",
  "tools": ["pslist", "netstat", "autoruns", "prefetch"],
  "date_filters": {
    "prefetch": {
      "start_date": "2026-02-01",
      "end_date": "2026-02-20"
    }
  },
  "custom_params": {
    "pslist": {
      "include_dll": "true"
    }
  }
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `client_id` | string | Yes | Velociraptor client ID |
| `openrouter_api_key` | string | No | Override env var API key |
| `tools` | string[] | No | Specific tools to run (default: all) |
| `date_filters` | object | No | Date range filters per tool |
| `custom_params` | object | No | Custom parameters per tool |

**Response:**
```json
{
  "status": "success",
  "message": "Analysis completed for C.abc123",
  "data": {
    "client_id": "C.abc123",
    "hostname": "WORKSTATION-01",
    "analysis_results": { },
    "risk_assessment": { },
    "timeline": [ ]
  }
}
```

> Note: Only one analysis can run per client at a time. Duplicate requests return HTTP 409.

---

#### `GET /api/triage/clients`

Lists all client IDs that have saved triage results.

**Response:**
```json
{
  "clients": ["C.abc123", "C.def456"]
}
```

---

#### `GET /api/triage/results/{client_id}`

Retrieves the latest triage analysis results for a client.

| Path Param | Type | Description |
|------------|------|-------------|
| `client_id` | string | Velociraptor client ID |

**Response:**
```json
{
  "data": {
    "client_id": "C.abc123",
    "hostname": "WORKSTATION-01",
    "analysis_results": { },
    "risk_assessment": { },
    "timeline": [ ]
  }
}
```

**Errors:** `404` if no results exist.

---

#### `DELETE /api/triage/results/{client_id}`

Deletes all triage result files for a client.

**Response:**
```json
{
  "message": "Deleted 2 result file(s) for client ID: C.abc123"
}
```

**Errors:** `404` if no files found.

---

#### `POST /api/triage/stop/{client_id}`

Cancels an in-progress analysis for a client.

**Response:**
```json
{
  "success": true,
  "message": "Analysis for C.abc123 has been cancelled"
}
```

---

### Case Management

#### `POST /api/cases`

Creates a new DFIR investigation case.

**Request Body:**
```json
{
  "case_name": "Incident 2026-001",
  "description": "Suspected ransomware on WORKSTATION-01",
  "priority": "high",
  "tags": ["ransomware", "urgent"],
  "client_id": "C.abc123",
  "client_name": "WORKSTATION-01",
  "tools_selected": ["pslist", "netstat"]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `case_name` | string | Yes | Case title |
| `description` | string | No | Case description |
| `priority` | string | No | `low`, `medium` (default), `high`, `critical` |
| `tags` | string[] | No | Case tags |
| `client_id` | string | No | Initial client to add |
| `client_name` | string | No | Initial client hostname |
| `tools_selected` | string[] | No | Tools to run for initial client |

**Response:**
```json
{
  "success": true,
  "case": {
    "case_id": "CASE-20260220-001",
    "case_name": "Incident 2026-001",
    "status": "active",
    "priority": "high",
    "created_at": "2026-02-20T10:30:00"
  }
}
```

---

#### `GET /api/cases`

Lists all cases, optionally filtered by status.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `status` | string | (all) | Filter: `active`, `closed`, `archived` |

**Response:**
```json
{
  "cases": [
    {
      "case_id": "CASE-20260220-001",
      "case_name": "Incident 2026-001",
      "status": "active",
      "priority": "high",
      "created_at": "2026-02-20T10:30:00"
    }
  ]
}
```

---

#### `GET /api/cases/{case_id}`

Gets full case details including clients, tool results summary, and timeline event count.

**Response:**
```json
{
  "case": {
    "case_id": "CASE-20260220-001",
    "case_name": "Incident 2026-001",
    "status": "active",
    "clients": [ ],
    "tool_results_count": 12,
    "timeline_events_count": 156
  }
}
```

**Errors:** `404` if not found.

---

#### `PUT /api/cases/{case_id}`

Updates case metadata. Setting `status="closed"` records `closed_at` timestamp.

**Request Body:**
```json
{
  "case_name": "Updated Case Name",
  "status": "closed",
  "priority": "critical",
  "tags": ["ransomware", "resolved"]
}
```

All fields are optional.

---

#### `DELETE /api/cases/{case_id}`

Permanently deletes a case and all related data (cascade).

**Response:**
```json
{
  "success": true,
  "message": "Case CASE-20260220-001 deleted"
}
```

---

#### `POST /api/cases/{case_id}/clients`

Adds a Velociraptor client to a case (upsert).

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "client_name": "WORKSTATION-01",
  "client_info": { },
  "tools_selected": ["pslist", "netstat"]
}
```

---

#### `GET /api/cases/{case_id}/timeline`

Returns timeline events for a case.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `client_id` | string | (all) | Filter by client |
| `event_type` | string | (all) | Filter by event type |
| `limit` | int | 1000 | Max events to return |

**Response:**
```json
{
  "timeline": [
    {
      "timestamp": "2026-02-20T08:15:00",
      "event_type": "process_start",
      "client_id": "C.abc123",
      "details": { }
    }
  ]
}
```

---

#### `GET /api/cases/{case_id}/tool-results`

Returns all tool analysis results for a case.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `client_id` | string | (all) | Filter by client |
| `tool_name` | string | (all) | Filter by tool |

**Response:**
```json
{
  "results": [ ]
}
```

---

#### `POST /api/cases/{case_id}/notes`

Adds an analyst note to a case.

**Request Body:**
```json
{
  "note_text": "Found suspicious PowerShell execution at 08:15",
  "author": "analyst1",
  "note_type": "observation"
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `note_text` | string | (required) | Note content |
| `author` | string | `""` | Analyst name |
| `note_type` | string | `"general"` | `general`, `observation`, `hypothesis`, `conclusion` |

**Response:**
```json
{
  "success": true,
  "note_id": 42
}
```

---

#### `GET /api/cases/{case_id}/notes`

Returns all notes for a case, ordered newest first.

**Response:**
```json
{
  "notes": [
    {
      "note_id": 42,
      "note_text": "Found suspicious PowerShell execution",
      "author": "analyst1",
      "note_type": "observation",
      "created_at": "2026-02-20T11:00:00"
    }
  ]
}
```

---

#### `POST /api/cases/from-triage`

Imports triage analysis results into an existing case (tool results + timeline events).

**Request Body:**
```json
{
  "case_id": "CASE-20260220-001",
  "client_id": "C.abc123",
  "triage_results": { }
}
```

---

#### `GET /api/cases/{case_id}/statistics`

Returns statistical summary for a case.

**Response:**
```json
{
  "statistics": {
    "client_count": 3,
    "tool_result_count": 45,
    "timeline_event_count": 1200,
    "event_type_distribution": {
      "process_start": 400,
      "network_connection": 350,
      "file_modified": 450
    },
    "priority_distribution": { }
  }
}
```

---

### File Operations

#### `POST /api/files/list`

Lists files on a remote client matching a glob pattern via MCP.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "glob_path": "C:\\Users\\*\\Downloads\\*.exe"
}
```

**Response:**
```json
{
  "status": "success",
  "message": "Found 5 files",
  "files": [
    {
      "name": "setup.exe",
      "full_path": "C:\\Users\\admin\\Downloads\\setup.exe",
      "size": 1048576,
      "mtime": "2026-02-19T15:30:00"
    }
  ]
}
```

---

#### `POST /api/files/collect`

Collects files from a client using `Generic.Collectors.File` artifact.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "file_paths": [
    "C:\\Users\\admin\\Downloads\\setup.exe",
    "C:\\Users\\admin\\Downloads\\payload.dll"
  ],
  "root": "",
  "accessor": "auto"
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `client_id` | string | (required) | Client ID |
| `file_paths` | string[] | (required) | Paths to collect |
| `root` | string | `""` | Root path prefix |
| `accessor` | string | `"auto"` | File accessor type |

**Response:**
```json
{
  "status": "success",
  "message": "File collection started",
  "flow_id": "F.abc123",
  "data": { }
}
```

---

### VFS & Download

#### `GET /api/download/{client_id}/{flow_id}/{file_path:path}`

Downloads a previously collected file from Velociraptor VFS. Streams binary content.

| Path Param | Type | Description |
|------------|------|-------------|
| `client_id` | string | Client ID |
| `flow_id` | string | Collection flow ID |
| `file_path` | string | Path of collected file (wildcard) |

**Response:** Binary file stream (`application/octet-stream`)

---

#### `GET /api/vfs/download`

Streams a file directly from Velociraptor VFS via gRPC.

| Query Param | Type | Description |
|-------------|------|-------------|
| `path` | string | VFS path (e.g. `fs:/downloads/C.xxx/F.xxx/file.zip`) |

**Response:** Streaming file download (`application/zip`)

---

#### `GET /api/triage/velociraptor-download-url/{client_id}/{flow_id}`

Constructs direct Velociraptor Web UI download URLs.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `filename` | string | `"PhysicalMemory.dd"` | Target filename |

**Response:**
```json
{
  "status": "success",
  "download_url": "https://veloc-dfir.xyz/api/v1/DownloadVFSFile?...",
  "flow_zip_url": "https://veloc-dfir.xyz/api/v1/DownloadFlowResults?...",
  "vfs_url": "https://veloc-dfir.xyz/app/index.html#/collected/...",
  "velociraptor_gui_url": "https://veloc-dfir.xyz",
  "client_id": "C.abc123",
  "flow_id": "F.abc123",
  "filename": "PhysicalMemory.dd",
  "instructions": "..."
}
```

---

#### `POST /api/triage/create-memory-download/{client_id}/{flow_id}`

Creates a download ZIP pack for a memory dump flow via MCP.

**Response:**
```json
{
  "status": "success",
  "vfs_path": "fs:/downloads/...",
  "download_url": "https://...",
  "pack_info": { }
}
```

---

#### `GET /api/triage/check-flow-status/{client_id}/{flow_id}`

Checks completion status of a Velociraptor flow.

**Response:**
```json
{
  "status": "completed",
  "flow_id": "F.abc123",
  "client_id": "C.abc123",
  "download_url": "https://...",
  "vfs_url": "https://..."
}
```

---

### Memory Collection

Prefix: `/api/memory-collection`

These endpoints manage memory acquisition flows (`Windows.Memory.Acquisition`, `Linux.Memory.AVML`).

#### `GET /api/memory-collection/client/{client_id}`

Gets memory acquisition flows for a specific client.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `limit` | int | 10 | Max results (1-100) |

**Response:**
```json
{
  "success": true,
  "collections": [
    {
      "client_id": "C.abc123",
      "hostname": "WORKSTATION-01",
      "artifact_name": "Windows.Memory.Acquisition",
      "flow_id": "F.mem001",
      "status": "FINISHED",
      "create_time": 1708416000,
      "duration": 120,
      "total_bytes": 4294967296,
      "download_url": "https://...",
      "vfs_url": "https://..."
    }
  ],
  "count": 1
}
```

---

#### `GET /api/memory-collection/recent`

Gets recent memory acquisition flows across all clients.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `hours` | int | 24 | Time window (1-168) |
| `client_id` | string | (all) | Filter to specific client |

---

#### `POST /api/memory-collection/prepare-download`

Starts background task to create a memory dump download package.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "flow_id": "F.mem001"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Download preparation started",
  "task_id": "task-uuid-001"
}
```

---

#### `GET /api/memory-collection/prepare-download/status/{task_id}`

Polls download preparation status.

**Response:**
```json
{
  "success": true,
  "status": "completed",
  "message": "Download ready",
  "download_info": {
    "vfs_path": "fs:/downloads/...",
    "download_url": "https://..."
  }
}
```

Status values: `pending`, `completed`, `failed`, `not_found`

---

#### `GET /api/memory-collection/prepare-download/check-flow/{flow_id}`

Checks download preparation status by flow ID (useful after page refresh).

Same response as above.

---

### Forensic Triage Collection

Prefix: `/api/forensic-triage-collection`

Manages forensic triage collection flows (`Windows.KapeFiles.Targets`, `Exchange.Linux.Forensics.Targets`).

#### `GET /api/forensic-triage-collection/recent`

Gets recent forensic triage collections across all clients.

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `hours` | int | 24 | Time window |

**Response:**
```json
{
  "success": true,
  "collections": [
    {
      "client_id": "C.abc123",
      "hostname": "WORKSTATION-01",
      "flow_id": "F.ft001",
      "artifact_name": "Windows.KapeFiles.Targets",
      "status": "FINISHED",
      "create_time": 1708416000,
      "duration": 300,
      "total_bytes": 2147483648
    }
  ],
  "count": 1
}
```

---

#### `GET /api/forensic-triage-collection/client/{client_id}`

Gets forensic triage history for a specific client (last 24 hours).

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `limit` | int | 50 | Max results |

---

#### `POST /api/forensic-triage-collection/prepare-download`

Starts background task to prepare a forensic triage download package.

**Request / Response:** Same pattern as memory collection prepare-download.

---

#### `GET /api/forensic-triage-collection/prepare-download/status/{task_id}`

Polls forensic triage download preparation status.

---

#### `GET /api/forensic-triage-collection/prepare-download/check-flow/{flow_id}`

Checks forensic triage download status by flow ID.

---

### Forensic Triage Progress Tracking

Prefix: `/api/forensic-triage`

Real-time progress tracking for forensic triage flows. Frontend should poll every 2-5 seconds.

#### `POST /api/forensic-triage/start-tracking`

Begins tracking a forensic triage collection flow.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "flow_id": "F.ft001"
}
```

**Response:**
```json
{
  "success": true,
  "client_id": "C.abc123",
  "flow_id": "F.ft001",
  "status": "RUNNING",
  "progress_percent": 0,
  "total_rows": 0,
  "uploaded_bytes": 0,
  "expected_bytes": 0,
  "duration_seconds": 0,
  "is_complete": false,
  "has_error": false
}
```

---

#### `GET /api/forensic-triage/progress/{client_id}/{flow_id}`

Gets current progress of a tracked flow. Poll this endpoint every 2-5 seconds.

**Response:**
```json
{
  "success": true,
  "client_id": "C.abc123",
  "flow_id": "F.ft001",
  "status": "RUNNING",
  "progress_percent": 65,
  "total_rows": 1500,
  "uploaded_bytes": 1073741824,
  "expected_bytes": 2147483648,
  "duration_seconds": 180,
  "is_complete": false,
  "has_error": false
}
```

Status values: `PENDING`, `RUNNING`, `PREPARING`, `READY`, `FINISHED`, `ERROR`

When complete:
```json
{
  "status": "FINISHED",
  "progress_percent": 100,
  "is_complete": true,
  "download_url": "https://...",
  "vfs_path": "fs:/downloads/..."
}
```

---

#### `GET /api/forensic-triage/state/{client_id}/{flow_id}`

Gets persisted state for a flow (restore progress display after page refresh).

---

#### `GET /api/forensic-triage/active-flows`

Lists all currently tracked flows (active progress bars).

**Response:**
```json
{
  "success": true,
  "flows": [
    {
      "client_id": "C.abc123",
      "flow_id": "F.ft001",
      "status": "RUNNING",
      "progress_percent": 65
    }
  ]
}
```

---

#### `POST /api/forensic-triage/prepare-download`

Full workflow: prepares a forensic triage download and returns a browser-usable URL.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "flow_id": "F.ft001",
  "wait": false
}
```

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `wait` | bool | `false` | Wait for flow completion before preparing |

**Response:**
```json
{
  "success": true,
  "download_url": "https://...",
  "client_id": "C.abc123",
  "flow_id": "F.ft001",
  "vfs_path": "fs:/downloads/..."
}
```

---

#### `GET /api/forensic-triage/download-url/{client_id}/{flow_id}`

Gets the download URL for an already-prepared flow (no re-preparation).

---

#### `DELETE /api/forensic-triage/state/{client_id}/{flow_id}`

Deletes persisted state for a flow (after download or dismissal).

**Response:**
```json
{
  "success": true,
  "message": "State deleted"
}
```

---

### Notebooks

Velociraptor notebook management. Notebooks are stored both on the Velociraptor server and in a local SQLite database.

#### `GET /api/notebooks`

Lists all notebooks from local database.

**Response:**
```json
{
  "status": "success",
  "data": [
    {
      "notebook_id": "N-abc123",
      "name": "Investigation Notes",
      "description": "Analysis of incident",
      "notebook_type": "global",
      "created_at": "2026-02-20T10:00:00"
    }
  ],
  "count": 5
}
```

---

#### `POST /api/notebooks/get`

Gets full notebook with all cells. For VQL cells, executes the query and converts results to HTML.

**Request Body:**
```json
{
  "notebook_id": "N-abc123"
}
```

**Response:**
```json
{
  "status": "success",
  "data": {
    "metadata": { },
    "cells": [
      {
        "cell_id": "NC-001",
        "type": "markdown",
        "input": "# Investigation Notes",
        "output": ""
      },
      {
        "cell_id": "NC-002",
        "type": "vql",
        "input": "SELECT * FROM info()",
        "output": "<table>...</table>"
      }
    ]
  }
}
```

---

#### `POST /api/notebooks/cell`

Gets a specific cell from a notebook.

**Request Body:**
```json
{
  "notebook_id": "N-abc123",
  "cell_id": "NC-001"
}
```

---

#### `POST /api/notebooks/search`

Searches notebooks by name/description (regex pattern). Optionally searches cell content.

**Request Body:**
```json
{
  "query": "ransomware",
  "search_cells": true
}
```

---

#### `POST /api/notebooks/export`

Exports a notebook as Markdown.

**Request Body:**
```json
{
  "notebook_id": "N-abc123"
}
```

**Response:**
```json
{
  "status": "success",
  "data": {
    "notebook_id": "N-abc123",
    "markdown": "# Investigation Notes\n\n...",
    "length": 4096
  }
}
```

---

#### `POST /api/notebooks/create`

Creates a new Velociraptor notebook via gRPC.

**Request Body:**
```json
{
  "name": "New Investigation",
  "description": "Analysis notes for incident 2026-001",
  "notebook_type": "global",
  "collaborators": []
}
```

---

#### `POST /api/notebooks/add-cell`

Adds a new cell to a notebook. For VQL cells, executes the query immediately.

**Request Body:**
```json
{
  "notebook_id": "N-abc123",
  "cell_type": "vql",
  "content": "SELECT * FROM pslist()"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `cell_type` | string | `"markdown"` or `"vql"` |
| `content` | string | Cell content (Markdown text or VQL query) |

**Response:**
```json
{
  "status": "success",
  "data": {
    "cell_id": "NC-003",
    "notebook_id": "N-abc123",
    "type": "vql",
    "input": "SELECT * FROM pslist()",
    "vql_results": [ ],
    "results_count": 42
  }
}
```

---

#### `POST /api/notebooks/delete`

Deletes a notebook from both Velociraptor server and local database.

**Request Body:**
```json
{
  "notebook_id": "N-abc123"
}
```

---

#### `POST /api/notebooks/delete-cell`

Clears a specific cell in a notebook.

**Request Body:**
```json
{
  "notebook_id": "N-abc123",
  "cell_id": "NC-002"
}
```

---

### Malware Samples

#### `POST /api/malware/download-sample`

Downloads a malware sample from MalwareBazaar by SHA256 hash. Requires `MALWAREBAZAAR_API_KEY`.

**Request Body:**
```json
{
  "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "process_name": "suspicious.exe",
  "process_pid": 1234
}
```

**Response:**
```json
{
  "success": true,
  "message": "Sample downloaded successfully",
  "filename": "e3b0c44298fc1c14.zip",
  "filepath": "/path/to/high_risk_sample/e3b0c44298fc1c14.zip",
  "file_size": 1048576,
  "original_sha256": "e3b0c44298fc1c14...",
  "metadata_file": "/path/to/metadata.json",
  "timestamp": "2026-02-20T10:30:00",
  "process_info": {
    "process_name": "suspicious.exe",
    "process_pid": 1234
  }
}
```

**Errors:** `404` (hash not found), `400` (invalid hash), `408` (timeout), `503` (connection error)

---

#### `GET /api/malware/samples`

Lists all previously downloaded malware samples.

**Response:**
```json
{
  "success": true,
  "samples_count": 3,
  "samples_directory": "/path/to/high_risk_sample",
  "samples": [
    {
      "filename": "e3b0c44298fc1c14.zip",
      "size": 1048576,
      "created": "2026-02-20T10:30:00",
      "original_sha256": "e3b0c44298fc1c14...",
      "downloaded_at": "2026-02-20T10:30:00",
      "process_info": { }
    }
  ]
}
```

---

### Startup Items

#### `POST /api/triage/startup-items`

Gets Windows startup items (registry run keys and startup folders) via MCP.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "also_upload": false
}
```

**Response:**
```json
{
  "status": "success",
  "data": [
    {
      "name": "SecurityHealth",
      "path": "C:\\Windows\\System32\\SecurityHealthSystray.exe",
      "location": "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run"
    }
  ],
  "count": 12
}
```

---

### Linux Network Config

#### `POST /api/triage/linux-network-config/prepare-download`

Starts background task to prepare a Linux network config flow download.

**Request Body:**
```json
{
  "client_id": "C.abc123",
  "flow_id": "F.net001"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Download preparation started",
  "task_id": "task-uuid-002"
}
```

---

#### `GET /api/triage/linux-network-config/prepare-download/status/{task_id}`

Polls the download preparation status.

Status values: `pending`, `completed`, `failed`, `not_found`, `unknown`

---

#### `GET /api/triage/linux-network-config/prepare-download/check-flow/{flow_id}`

Checks download preparation status by flow ID (useful after page refresh).

---

## Volatility API (port 8100)

Base URL: `http://localhost:8100`

Separate FastAPI service for memory image analysis using Volatility 3.

### `GET /health`

Health check for Volatility API.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2026-02-20T10:30:00.000000"
}
```

---

### `POST /analyze-memory/`

Uploads and analyzes a memory image file using Volatility 3 + AI-powered analysis.

**Request:** Multipart form data

| Field | Type | Description |
|-------|------|-------------|
| `file` | binary | Memory image file (e.g. `.raw`, `.dd`, `.vmem`) |

**cURL Example:**
```bash
curl -X POST http://localhost:8100/analyze-memory/ \
  -F "file=@/path/to/memory.raw"
```

**Response:**
```json
{
  "result": {
    "status": "success",
    "analysis": {
      "pslist": [ ],
      "netscan": [ ],
      "malfind": [ ],
      "risk_assessment": { }
    }
  }
}
```

**Errors:** `400` (no file), `408` (analysis timeout), `500` (analysis failed)

---

## Common Response Patterns

### Success
```json
{
  "success": true,
  "data": { },
  "message": "Operation completed"
}
```

### Error
```json
{
  "success": false,
  "error": "Error description",
  "message": "Human-readable message"
}
```

### Async Task Pattern (prepare-download endpoints)

1. **Start task:** `POST .../prepare-download` -> returns `task_id`
2. **Poll status:** `GET .../prepare-download/status/{task_id}` -> returns `pending` | `completed` | `failed`
3. **Alt lookup:** `GET .../prepare-download/check-flow/{flow_id}` -> same as above, by flow ID

---

## Error Codes

| HTTP Code | Meaning |
|-----------|---------|
| `400` | Bad request (invalid parameters) |
| `404` | Resource not found (client, case, results, file) |
| `408` | Request timeout (analysis took too long) |
| `409` | Conflict (duplicate analysis already running) |
| `500` | Internal server error |
| `503` | Service unavailable (Velociraptor server unreachable) |
