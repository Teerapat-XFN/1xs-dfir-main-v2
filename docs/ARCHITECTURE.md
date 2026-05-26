# 🏗️ Lazy DFIR Platform — Application Architecture Document

> **เอกสารสำหรับทีมที่จะมาต่อยอด**  
> อัปเดตล่าสุด: 2026-02-16  
> Version: 2.0

---

## 📑 สารบัญ (Table of Contents)

1. [ภาพรวมของระบบ (System Overview)](#1-ภาพรวมของระบบ-system-overview)
2. [Technology Stack](#2-technology-stack)
3. [โครงสร้างโฟลเดอร์ (Directory Structure)](#3-โครงสร้างโฟลเดอร์-directory-structure)
4. [Frontend Architecture](#4-frontend-architecture)
5. [Backend Architecture](#5-backend-architecture)
6. [การเชื่อมต่อกับ Velociraptor (MCP & gRPC)](#6-การเชื่อมต่อกับ-velociraptor-mcp--grpc)
7. [Data Flow Diagrams](#7-data-flow-diagrams)
8. [API Endpoints ทั้งหมด](#8-api-endpoints-ทั้งหมด)
9. [ฐานข้อมูล (Database)](#9-ฐานข้อมูล-database)
10. [การ Deploy (Docker)](#10-การ-deploy-docker)
11. [Environment Variables & Configuration](#11-environment-variables--configuration)
12. [จุดที่ควรปรับปรุง (Known Issues & Future Work)](#12-จุดที่ควรปรับปรุง-known-issues--future-work)

---

## 1. ภาพรวมของระบบ (System Overview)

แอปนี้คือ **Cybersecurity One-Stop Service** (Lazy DFIR Platform) — เป็นเว็บแอปสำหรับทีม Incident Response & Forensics ที่รวมความสามารถหลายด้านไว้ในที่เดียว:

```
┌─────────────────────────────────────────────────────────────────────┐
│                        User (Browser)                               │
│                     React SPA (Vite + React 18)                     │
└───────────────┬─────────────────────────────────────────────────────┘
                │  HTTP REST (fetch)
                ▼
┌─────────────────────────────────────────────────────────────────────┐
│              FastAPI Backend (velociraptor_api.py)                   │
│              Port: 9001 (dev) / 8000 (Docker)                       │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │  Main API Module (velociraptor_api.py — 3,861 lines)         │   │
│  │  ├── memory_collection_api.py (APIRouter)                    │   │
│  │  ├── forensic_triage_collection_api.py (APIRouter)           │   │
│  │  ├── forensic_triage_progress_api.py (APIRouter)             │   │
│  │  └── malware_download_api.py (APIRouter)                     │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                │                          │                         │
│      MCP/SSE (port 8800)         Direct gRPC                       │
│                │                          │                         │
│                ▼                          ▼                         │
│  ┌────────────────────┐   ┌──────────────────────────┐             │
│  │  MCP Bridge Server  │   │  Velociraptor gRPC API    │             │
│  │  (Supergateway SSE) │   │  (pyvelociraptor)         │             │
│  │  localhost:8800     │──▶│  api.config.yaml          │             │
│  └────────────────────┘   └──────────────────────────┘             │
└─────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
                      ┌───────────────────────────┐
                      │   Velociraptor Server       │
                      │   (DFIR Platform)           │
                      │   veloc-dfir.xyz             │
                      └───────────────────────────┘
```

### ความสามารถหลัก (Core Capabilities)

| ฟีเจอร์ | คำอธิบาย |
|---------|----------|
| **Triage Analysis** | วิเคราะห์ forensic artifacts จาก endpoint ผ่าน Velociraptor (pslist, netstat, services, etc.) ด้วย AI (OpenRouter) |
| **Memory Collection** | สั่ง dump memory จาก endpoint ผ่าน Velociraptor และ download ผลลัพธ์ |
| **Disk Collection** | สั่งเก็บ disk evidence (forensic triage) จาก endpoint |
| **Memory Analysis** | อัปโหลดไฟล์ memory dump วิเคราะห์ด้วย Volatility Framework + AI |
| **File Browser** | เรียกดูไฟล์บน endpoint ผ่าน Velociraptor VFS |
| **Process Tree** | แสดง process tree visualization จากข้อมูล pslist |
| **Timeline** | สร้าง timeline ของ events จากข้อมูลที่เก็บได้ |
| **Notebooks** | จัดการ Velociraptor Notebooks (สร้าง/อ่าน/ลบ/export) |
| **Case Management** | จัดการ cases, clients, notes สำหรับ IR |
| **Malware Analysis** | ดาวน์โหลด malware sample จาก MalwareBazaar + ตรวจสอบ VirusTotal |

---

## 2. Technology Stack

### Frontend
| เทคโนโลยี | Version | หน้าที่ |
|-----------|---------|--------|
| **React** | 18.2 | UI framework |
| **Vite** | 5.2 | Build tool & Dev server |
| **React Router DOM** | 7.x | Client-side routing |
| **react-toastify** | 11.x | Toast notifications |
| **react-i18next** | 15.x | Internationalization (TH/EN) |
| **DOMPurify** | 3.x | XSS protection สำหรับ HTML content |
| **Font Awesome** | 6.4 | Icons (loaded via CDN) |

### Backend
| เทคโนโลยี | Version | หน้าที่ |
|-----------|---------|--------|
| **FastAPI** | 0.116 | Web framework |
| **Uvicorn** | 0.34 | ASGI server |
| **pyvelociraptor** | 0.1.9 | Velociraptor gRPC client |
| **MCP (mcp)** | 1.9 | Model Context Protocol client (SSE) |
| **gRPC** | 1.70 | Direct communication กับ Velociraptor |
| **Anthropic** | 0.52 | AI analysis (Claude) |
| **httpx / aiohttp** | - | Async HTTP clients |
| **SQLite** | (built-in) | Local database สำหรับ Cases & Notebooks |
| **boto3** | 1.40 | AWS S3 upload (optional) |

### Infrastructure
| เทคโนโลยี | หน้าที่ |
|-----------|--------|
| **Docker** | Containerization |
| **Docker Compose** | Orchestration |
| **Velociraptor Server** | DFIR endpoint management platform |
| **Supergateway** | Convert MCP stdio → SSE (port 8800) |

---

## 3. โครงสร้างโฟลเดอร์ (Directory Structure)

```
consolidate_web_sse_v2/
│
├── 📄 index.html                    # HTML entry point
├── 📄 config.js                     # Runtime configuration (API URLs)
├── 📄 package.json                  # Frontend dependencies
├── 📄 vite.config.js                # Vite config (port 3000)
│
├── 📂 src/                          # ===== FRONTEND SOURCE =====
│   ├── 📄 main.jsx                  # React entry point (BrowserRouter + Providers)
│   ├── 📄 App.jsx                   # Main app (2,732 lines) - Routes + Sidebar + Header + CSS
│   ├── 📄 App.css                   # App-level styles
│   │
│   ├── 📂 components/               # React components
│   │   ├── 📄 Dashboard.jsx                    # หน้า Dashboard หลัก
│   │   ├── 📄 TriageAnalysis.jsx               # ⭐ หน้าวิเคราะห์ triage (511KB - ใหญ่มาก!)
│   │   ├── 📄 TriageAnalysis.css               # Styles สำหรับ triage analysis
│   │   ├── 📄 MemoryAnalysis.jsx               # วิเคราะห์ Memory Dump (Volatility)
│   │   ├── 📄 MemoryAnalysis.css
│   │   ├── 📄 MemoryCollection.jsx             # สั่ง collect memory จาก endpoint
│   │   ├── 📄 MemoryCollection.css
│   │   ├── 📄 DiskCollection.jsx               # สั่ง collect disk evidence
│   │   ├── 📄 DiskCollection.css
│   │   ├── 📄 FileBrowser.jsx                  # เรียกดูไฟล์บน endpoint
│   │   ├── 📄 FileBrowser.css
│   │   ├── 📄 ProcessTreeVisualization.jsx     # แสดง Process Tree
│   │   ├── 📄 ProcessTreeVisualization.css
│   │   ├── 📄 Timeline.jsx                     # แสดง Timeline events
│   │   ├── 📄 Timeline.css
│   │   ├── 📄 NotebookManager.jsx              # จัดการ Velociraptor Notebooks
│   │   ├── 📄 NotebookManager.css
│   │   ├── 📄 CasesList.jsx                    # รายการ Cases
│   │   ├── 📄 CasesList.css
│   │   ├── 📄 CaseDetail.jsx                   # รายละเอียด Case
│   │   ├── 📄 CaseDetail.css
│   │   ├── 📄 RegisterClient.jsx               # ลงทะเบียน client ใหม่
│   │   ├── 📄 MalwareAnalysis.jsx              # ดาวน์โหลด/วิเคราะห์ malware
│   │   ├── 📄 TriageConfiguration.jsx          # ตั้งค่า triage tools
│   │   ├── 📄 ForensicTriageProgress.jsx       # แสดง progress bar
│   │   ├── 📄 ForensicTriageProgress.css
│   │   ├── 📄 AnalyticsDashboard.jsx           # Dashboard สถิติ
│   │   ├── 📄 TriageAnalyticsDashboard.jsx     # Dashboard วิเคราะห์ triage
│   │   ├── 📄 LanguageSwitcher.jsx             # สลับภาษา TH/EN
│   │   └── 📂 CoPilotMockup/                  # UI mockup prototype
│   │
│   ├── 📂 contexts/                 # React Contexts
│   │   ├── 📄 ClientContext.jsx     # ⭐ Global state: client info, OS detection, caching
│   │   └── 📄 LanguageContext.jsx   # i18n context
│   │
│   ├── 📂 utils/
│   │   └── 📄 forensicTriagePoller.js  # Polling utility สำหรับ flow status
│   │
│   └── 📂 locales/                  # Translation files (TH/EN)
│
├── 📂 velociraptor_agent/           # ===== BACKEND (หลัก) =====
│   ├── 📄 .env                      # Environment variables (API keys, ports)
│   ├── 📄 velociraptor_api.py       # ⭐ FastAPI main module (3,861 lines)
│   ├── 📄 velociraptor_agent.py     # ⭐ MCP agent logic (2,517 lines)
│   ├── 📄 memory_collection_api.py  # Memory collection endpoints (APIRouter)
│   ├── 📄 forensic_triage_collection_api.py  # Disk/triage collection (APIRouter)
│   ├── 📄 forensic_triage_progress_api.py    # Progress tracking (APIRouter)
│   ├── 📄 Forensic_Triage_Progress.py        # Progress business logic
│   ├── 📄 malware_download_api.py   # MalwareBazaar download (APIRouter)
│   ├── 📄 case_manager.py          # Case management (SQLite)
│   ├── 📄 notebook_manager.py      # Notebook management (SQLite)
│   ├── 📄 timeline_builder.py      # สร้าง timeline จาก events
│   ├── 📄 process_tree.py          # สร้าง process tree จาก pslist
│   ├── 📄 process_tree_helper.py   # Process tree utilities
│   ├── 📄 json_serializer.py       # แปลง MCP objects → JSON
│   ├── 📄 forensic_triage_api_endpoint.py    # Additional triage endpoints
│   └── 📂 database/                # SQLite database files
│       └── cases.db
│
├── 📂 volatility_agent/            # ===== VOLATILITY MODULE =====
│   ├── 📄 volatility_api.py        # FastAPI for memory analysis (port 8100)
│   ├── 📄 volatility_agent.py      # MCP agent สำหรับ Volatility
│   └── 📄 main.py                  # Entry point
│
├── 📂 triage_results/              # ===== ผลลัพธ์การวิเคราะห์ =====
│   └── (JSON files per client_id)
│
├── 📄 Dockerfile                   # Multi-stage build
├── 📄 docker-compose.yml           # Docker orchestration
├── 📄 requirements.txt             # Python dependencies
└── 📄 requirements.docker.txt      # Docker-specific dependencies
```

---

## 4. Frontend Architecture

### 4.1 Entry Point & Providers

```
index.html
  └── config.js (ตั้งค่า window.APP_CONFIG)
  └── src/main.jsx
        └── <React.StrictMode>
              └── <BrowserRouter>
                    └── <LanguageProvider>      ← i18n context
                          └── <App />
                                └── <ClientProvider>  ← client info context
                                      ├── <Sidebar />
                                      ├── <Header />
                                      └── <Routes> ... </Routes>
```

### 4.2 Routing (เส้นทางทั้งหมด)

| Path | Component | คำอธิบาย |
|------|-----------|----------|
| `/` | `<Dashboard />` | หน้าหลัก |
| `/dashboard` | `<Dashboard />` | เหมือน `/` |
| `/cases` | `<CasesList />` | รายการ cases |
| `/caseDetail` | `<CaseDetail />` | รายละเอียด case (ใช้ state `selectedCaseId`) |
| `/memoryAnalysis` | `<MemoryAnalysis />` | อัปโหลด memory dump + วิเคราะห์ Volatility |
| `/analysis` | `<TriageAnalysis />` | ⭐ หน้าวิเคราะห์ triage หลัก |
| `/notebooks` | `<NotebookManager />` | จัดการ Notebooks |
| `/triageConfiguration` | `<TriageConfiguration />` | ตั้งค่า tools |
| `/registerClient` | `<RegisterClient />` | ลงทะเบียน client |
| `/fileBrowser` | `<FileBrowser />` | เรียกดูไฟล์ |
| `/memoryCollection` | `<MemoryCollection />` | สั่ง collect memory |
| `/diskCollection` | `<DiskCollection />` | สั่ง collect disk |
| `/malwareAnalysis` | `<MalwareAnalysis />` | ดาวน์โหลด/วิเคราะห์ malware |
| `/threatNews` | Placeholder Card | (ยังไม่ implement) |
| `/vulnerabilities` | Placeholder Card | (ยังไม่ implement) |

### 4.3 Navigation (Sidebar Menu Structure)

```
📊 Dashboard
📂 Cases
🔍 Forensics
  ├── 💾 Memory Analysis
  ├── 📦 Evidence Collection
  │     ├── Memory
  │     └── Disk
  ├── 📋 Triage
  │     ├── Register Client
  │     ├── Analysis
  │     └── Notebooks
  └── 📂 File Browser
📰 Threat News (placeholder)
🔓 Vulnerabilities (placeholder)
🐛 Malware Analysis
⚙️ Settings
  └── Triage Configuration
```

### 4.4 ClientContext (Global State สำคัญมาก)

ไฟล์: `src/contexts/ClientContext.jsx`

**หน้าที่**: จัดการ state ของ client ที่เลือกอยู่ แชร์ข้ามทุก component

**State ที่จัดการ:**
- `currentClientId` — client ID ที่กำลังใช้งาน
- `detectedOS` — OS ที่ detect ได้ (`windows`, `linux`, `darwin`, `unknown`)
- `velociraptorClientInfo` — ข้อมูลจาก Velociraptor client_info
- `genericClientInfo` — ข้อมูลจาก Generic.Client.Info artifact
- `isLoadingClientInfo` — สถานะ loading

**Functions สำคัญ:**
- `fetchClientDetails(clientId, hostname, force, timeout)` — ดึงข้อมูล client 3 ขั้นตอน:
  1. **Step 1**: `POST /api/triage/search-client-direct` — ข้อมูลพื้นฐาน (Direct gRPC)
  2. **Step 2**: `GET /api/triage/client-info/{hostname}` — ข้อมูลละเอียด (MCP)
  3. **Step 3**: `POST /api/triage/generic-client-info` — Generic.Client.Info (MCP)
- **Caching**: เก็บ cache 5 นาที ป้องกันการ fetch ซ้ำ
- **AbortController**: ยกเลิก request ก่อนหน้าเมื่อเปลี่ยน client

### 4.5 API Base URL Configuration

ไฟล์: `config.js` (loaded ก่อน React)

```javascript
window.APP_CONFIG = {
  VELOCIRAPTOR_API_URL: 'http://localhost:9001',
  API_TIMEOUT: 30000,
  DEBUG_MODE: false
};
```

**การใช้งานใน Component:**
```javascript
const API_BASE_URL = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || 'http://localhost:9001';
```

> ⚡ **สำคัญ**: `config.js` แยกออกจาก React build — สามารถเปลี่ยน URL ได้โดยไม่ต้อง rebuild

---

## 5. Backend Architecture

### 5.1 ภาพรวม

Backend ใช้ **FastAPI** แบบ modular โดยมี `velociraptor_api.py` เป็น main module ที่ include routers ย่อยเข้ามา:

```
velociraptor_api.py (Main FastAPI app — port 9001)
│
├── app = FastAPI(...)
├── CORSMiddleware(allow_origins=["*"])
│
├── 📦 Include Routers:
│   ├── memory_collection_api.router     → /api/memory-collection/*
│   ├── forensic_triage_collection_api.router → /api/forensic-triage-collection/*
│   ├── forensic_triage_progress_api.router  → /api/forensic-triage/*
│   ├── malware_download_api.router      → /api/malware/*
│   └── memory_collection_api.router     → /api/memory-collection/*
│
├── 📋 Direct Endpoints:
│   ├── /api/triage/*                    → Triage analysis, client search
│   ├── /api/cases/*                     → Case management
│   ├── /api/notebooks/*                 → Notebook management
│   ├── /api/files/*                     → File browser
│   └── /api/triage/*-direct             → Direct gRPC endpoints
│
└── 📝 Business Logic Modules:
    ├── velociraptor_agent.py   → MCP → Velociraptor → analysis → AI
    ├── case_manager.py         → SQLite CRUD for cases
    ├── notebook_manager.py     → SQLite CRUD for notebooks
    ├── timeline_builder.py     → Build timeline from events
    ├── process_tree.py         → Build process tree from pslist
    └── json_serializer.py      → Serialize MCP objects
```

### 5.2 การเชื่อมต่อ 2 แบบ (MCP vs Direct gRPC)

Backend มี **2 วิธี** ในการสื่อสารกับ Velociraptor Server:

#### แบบ 1: MCP (Model Context Protocol) via SSE
```
FastAPI → SSE Client → MCP Bridge (port 8800) → Velociraptor Server
```
- **ใช้สำหรับ**: Triage analysis, client search, generic client info
- **ข้อดี**: มี tools ที่ wrap VQL ไว้แล้ว, มี AI analysis pipeline
- **ข้อเสีย**: ช้ากว่า, blocking (single-threaded per MCP session), timeout ได้ง่าย

#### แบบ 2: Direct gRPC (pyvelociraptor)
```
FastAPI → gRPC Channel → Velociraptor API
```
- **ใช้สำหรับ**: Client lists, memory/disk collection, file browser, flow status
- **ข้อดี**: เร็ว, ไม่ blocking, ใช้ VQL โดยตรง
- **ข้อเสีย**: ต้องเขียน VQL เอง

> ⚡ **แนวทาง**: Endpoint ที่ลงท้ายด้วย `-direct` (เช่น `/api/triage/search-client-direct`) ใช้ Direct gRPC  
> Endpoint อื่นๆ ส่วนใหญ่ใช้ MCP SSE

### 5.3 velociraptor_agent.py — Core Analysis Engine

ไฟล์ขนาดใหญ่ (2,517 lines) ที่เป็นหัวใจของการวิเคราะห์:

```
analyze(client_id, openrouter_api_key, selected_tools, date_filters, custom_params)
│
├── 1. เชื่อมต่อ MCP SSE (port 8800)
├── 2. เรียก tools ตาม selected_tools (เช่น pslist, netstat, services, etc.)
│   ├── tool result → JSON
│   ├── แต่ละ tool → analyze_tool_result_with_openrouter() → AI analysis
│   └── บันทึก JSON ใน triage_results/
├── 3. สร้าง Process Tree
├── 4. สร้าง Timeline
├── 5. ตรวจจับ High Risk Processes (VirusTotal lookup)
├── 6. generate_final_summary() → สรุปรวมด้วย AI
└── 7. Return ผลลัพธ์ทั้งหมด
```

**Tools ที่รองรับ** (เรียกผ่าน MCP):
- `pslist` — Process list
- `netstat` — Network connections
- `services` — Windows services
- `prefetch` — Prefetch files
- `scheduled_tasks` — Scheduled tasks
- `autoruns` — Startup items
- `amcache` — Amcache entries
- `shimcache` — Shimcache entries
- `recent_docs` — Recent documents
- `user_profiles` — User profiles
- Linux tools: `linux_connections`, `linux_packages`, `linux_crontab`, etc.

### 5.4 Thread Model

```python
executor = ThreadPoolExecutor(max_workers=1)
```

- Triage analysis ใช้ `ThreadPoolExecutor` เพื่อ run ใน background
- **max_workers=1** — วิเคราะห์ได้ทีละ 1 client เท่านั้น
- ติดตามสถานะผ่าน `active_analysis_tasks` dict

---

## 6. การเชื่อมต่อกับ Velociraptor (MCP & gRPC)

### 6.1 MCP SSE Architecture

```
┌──────────────────┐     SSE (HTTP)      ┌─────────────────────┐     stdio      ┌──────────────────────┐
│                  │ ──── port 8800 ────▶ │                     │ ────────────▶  │                      │
│  FastAPI Backend │                      │  Supergateway       │                │  mcp_velociraptor_   │
│  (MCP Client)    │ ◀───────────────────│  (SSE ↔ stdio)      │ ◀────────────  │  bridge.py           │
│                  │                      │                     │                │  (MCP Server)        │
└──────────────────┘                      └─────────────────────┘                └──────────┬───────────┘
                                                                                           │
                                                                                    gRPC (VQL)
                                                                                           │
                                                                                           ▼
                                                                                ┌──────────────────────┐
                                                                                │  Velociraptor Server  │
                                                                                │  (api.config.yaml)    │
                                                                                └──────────────────────┘
```

**Supergateway** ทำหน้าที่แปลง MCP stdio protocol → SSE (Server-Sent Events) HTTP protocol เพื่อให้ FastAPI สามารถเชื่อมต่อผ่าน HTTP ได้

### 6.2 Direct gRPC

```python
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc

config = pyvelociraptor.LoadConfigFile("api.config.yaml")

creds = grpc.ssl_channel_credentials(
    root_certificates=config["ca_certificate"].encode("utf8"),
    private_key=config["client_private_key"].encode("utf8"),
    certificate_chain=config["client_cert"].encode("utf8")
)

with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
    stub = api_pb2_grpc.APIStub(channel)
    request = api_pb2.VQLCollectorArgs(Query=[api_pb2.VQLRequest(VQL=vql)])
    for response in stub.Query(request):
        # process response
```

### 6.3 api.config.yaml

ไฟล์ config สำหรับเชื่อมต่อ gRPC ไปยัง Velociraptor Server ประกอบด้วย:
- `ca_certificate` — Root CA cert
- `client_private_key` — Client private key
- `client_cert` — Client certificate
- `api_connection_string` — gRPC server address

> 🔑 **ไฟล์นี้มี credentials — อย่า commit ลง git!**

---

## 7. Data Flow Diagrams

### 7.1 Triage Analysis Flow (หลัก)

```
User เลือก Client & Tools → กด "Analyze"
│
├── 1. Frontend POST /api/triage/analyze
│      body: { client_id, tools, date_filters, openrouter_api_key }
│
├── 2. Backend สร้าง background task (ThreadPoolExecutor)
│      ├── velociraptor_agent.analyze(client_id, ...)
│      ├── เชื่อมต่อ MCP SSE (port 8800)
│      └── เรียก tools ทีละตัว:
│           ├── session.call_tool("pslist", { client_id })
│           ├── session.call_tool("netstat", { client_id })
│           ├── ... (ตาม selected_tools)
│           └── แต่ละ tool → AI analysis (OpenRouter API)
│
├── 3. สร้าง Process Tree + Timeline + High Risk Detection
│      ├── analyze_high_risk_processes()  → check VirusTotal
│      └── generate_final_summary()      → AI summary รวม
│
├── 4. บันทึกผลลัพธ์เป็น JSON ใน triage_results/<client_id>_<timestamp>.json
│
└── 5. Return results → Frontend แสดงผลใน TriageAnalysis component
```

### 7.2 Memory Collection Flow

```
User เลือก Client → กด "Collect Memory"
│
├── 1. Frontend: POST → Backend เรียก Velociraptor collect artifact
│      (Windows.Memory.Acquisition หรือ Linux.Memory.AVML)
│
├── 2. Velociraptor collect → สร้าง Flow (flow_id)
│
├── 3. Frontend poll:
│      GET /api/triage/check-flow-status/{client_id}/{flow_id}
│      ทุก 30 วินาที (ForensicTriagePoller)
│
├── 4. เมื่อ flow complete → prepare download:
│      POST /api/memory-collection/prepare-download
│
├── 5. poll prepare status:
│      GET /api/memory-collection/prepare-download-status/{task_id}
│
└── 6. Download ผ่าน:
       GET /api/vfs/download?path=...
       หรือ Velociraptor GUI URL โดยตรง
```

### 7.3 Disk Collection Flow (คล้ายกัน)

```
User → POST /api/forensic-triage/start-tracking
     → poll GET /api/forensic-triage/progress/{client_id}/{flow_id}
     → complete → POST /api/forensic-triage/prepare-download
     → download
```

### 7.4 Client Selection & Info Loading

```
1. Page load → GET /api/triage/available-clients
   ├── Direct gRPC query clients() table
   └── Return { client_id, hostname, os_type }[]

2. User เลือก client → ClientContext.fetchClientDetails()
   ├── Step 1: POST /api/triage/search-client-direct  ← gRPC (fast)
   ├── Step 2: GET /api/triage/client-info/{hostname}  ← MCP (detail)
   └── Step 3: POST /api/triage/generic-client-info    ← MCP (OS/packages)

3. OS Detection → auto-show relevant tools
   ├── Windows: pslist, netstat, services, prefetch...
   └── Linux: linux_connections, linux_crontab, linux_packages...
```

---

## 8. API Endpoints ทั้งหมด

### 8.1 Core Triage Endpoints (velociraptor_api.py)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `GET` | `/` | API info |
| `GET` | `/health` | Health check |
| `GET` | `/api/triage/available-clients` | รายการ clients ทั้งหมด (gRPC) |
| `GET` | `/api/triage/available-hostnames` | รายการ hostnames (MCP) |
| `GET` | `/api/triage/client-info/{hostname}` | ข้อมูล client จาก hostname (MCP) |
| `POST` | `/api/triage/search-client` | ค้นหา client (MCP) |
| `POST` | `/api/triage/generic-client-info` | Generic.Client.Info (MCP) |
| `POST` | `/api/triage/analyze` | ⭐ เริ่มวิเคราะห์ triage |
| `GET` | `/api/triage/analyzed-clients` | รายการ client ที่วิเคราะห์แล้ว |
| `GET` | `/api/triage/results/{client_id}` | ดึงผลวิเคราะห์ |
| `DELETE` | `/api/triage/results/{client_id}` | ลบผลวิเคราะห์ |
| `POST` | `/api/triage/stop/{client_id}` | หยุดการวิเคราะห์ |
| `GET` | `/api/triage/status` | สถานะ API |

### 8.2 Direct gRPC Endpoints (ไม่ผ่าน MCP)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `GET` | `/api/triage/available-clients-direct` | รายการ clients online (gRPC) |
| `POST` | `/api/triage/search-client-direct` | ค้นหา client (gRPC) |
| `GET` | `/api/triage/client-info-direct/{hostname}` | ข้อมูล client (gRPC) |
| `POST` | `/api/triage/generic-client-info-direct` | Generic.Client.Info (gRPC) |

### 8.3 File Browser & Collection

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `POST` | `/api/files/list` | List files (VQL glob) |
| `POST` | `/api/files/collect` | Collect files from endpoint |
| `GET` | `/api/files/download/{client_id}/{flow_id}` | Download collected file |
| `GET` | `/api/vfs/download` | Stream download from VFS |

### 8.4 Memory Collection (`/api/memory-collection/*`)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `GET` | `/api/memory-collection/recent` | Recent memory collections |
| `GET` | `/api/memory-collection/client/{client_id}` | Collections per client |
| `POST` | `/api/memory-collection/prepare-download` | เตรียม download package |
| `GET` | `/api/memory-collection/prepare-download-status/{task_id}` | Status ของ download prep |
| `GET` | `/api/memory-collection/prepare-download-status-by-flow/{flow_id}` | Status by flow ID |

### 8.5 Disk / Forensic Triage Collection (`/api/forensic-triage-collection/*`)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `GET` | `/api/forensic-triage-collection/recent` | Recent triage collections |
| `GET` | `/api/forensic-triage-collection/client/{client_id}` | Collections per client |
| `POST` | `/api/forensic-triage-collection/prepare-download` | เตรียม download |
| `GET` | `/api/forensic-triage-collection/prepare-download-status/{task_id}` | Status |
| `GET` | `/api/forensic-triage-collection/prepare-download-status-by-flow/{flow_id}` | Status by flow |

### 8.6 Forensic Triage Progress (`/api/forensic-triage/*`)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `POST` | `/api/forensic-triage/start-tracking` | เริ่ม track flow |
| `GET` | `/api/forensic-triage/progress/{client_id}/{flow_id}` | Progress (poll) |
| `GET` | `/api/forensic-triage/state/{client_id}/{flow_id}` | Saved state |
| `GET` | `/api/forensic-triage/active-flows` | Active flows ทั้งหมด |
| `POST` | `/api/forensic-triage/prepare-download` | เตรียม download |
| `DELETE` | `/api/forensic-triage/state/{client_id}/{flow_id}` | ลบ state |

### 8.7 Case Management (`/api/cases/*`)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `POST` | `/api/cases` | สร้าง case ใหม่ |
| `GET` | `/api/cases` | รายการ cases ทั้งหมด |
| `GET` | `/api/cases/{case_id}` | รายละเอียด case |
| `PUT` | `/api/cases/{case_id}` | อัปเดต case |
| `DELETE` | `/api/cases/{case_id}` | ลบ case |
| `POST` | `/api/cases/{case_id}/clients` | เพิ่ม client เข้า case |
| `GET` | `/api/cases/{case_id}/timeline` | Timeline ของ case |
| `GET` | `/api/cases/{case_id}/tool-results` | Tool results ของ case |
| `POST` | `/api/cases/{case_id}/notes` | เพิ่ม note |
| `GET` | `/api/cases/{case_id}/notes` | ดู notes |
| `POST` | `/api/cases/from-triage` | สร้าง case จาก triage results |
| `GET` | `/api/cases/{case_id}/statistics` | สถิติ case |

### 8.8 Notebook Management (`/api/notebooks/*`)

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `GET` | `/api/notebooks` | List notebooks |
| `POST` | `/api/notebooks/get` | Get notebook by ID (gRPC) |
| `POST` | `/api/notebooks/get-cell` | Get specific cell |
| `POST` | `/api/notebooks/search` | Search notebooks |
| `POST` | `/api/notebooks/export` | Export as Markdown |
| `POST` | `/api/notebooks/create` | Create notebook (gRPC) |
| `POST` | `/api/notebooks/add-cell` | Add cell |
| `POST` | `/api/notebooks/delete` | Delete notebook |
| `POST` | `/api/notebooks/delete-cell` | Delete cell |

### 8.9 Malware & Other

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `POST` | `/api/malware/download` | Download malware sample (MalwareBazaar) |
| `GET` | `/api/malware/samples` | List downloaded samples |
| `POST` | `/api/triage/startup-items` | Get startup items |
| `GET` | `/api/triage/check-flow-status/{client_id}/{flow_id}` | Check flow completion |
| `GET` | `/api/triage/velociraptor-download-url/{client_id}/{flow_id}` | Get Velociraptor download URL |
| `POST` | `/api/triage/create-memory-download-pack/{client_id}/{flow_id}` | Create memory ZIP pack |

### 8.10 Network Config Download

| Method | Endpoint | คำอธิบาย |
|--------|----------|----------|
| `POST` | `/api/triage/network-config/prepare-download` | Prepare Linux network config download |
| `GET` | `/api/triage/network-config/prepare-download-status/{task_id}` | Check status |
| `GET` | `/api/triage/network-config/prepare-download-status-by-flow/{flow_id}` | Check by flow |

---

## 9. ฐานข้อมูล (Database)

### 9.1 Case Management (SQLite — `database/cases.db`)

```sql
-- Cases table
CREATE TABLE cases (
    case_id TEXT PRIMARY KEY,
    case_name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'active',      -- active, closed, archived
    priority TEXT DEFAULT 'medium',    -- low, medium, high, critical
    tags TEXT,                         -- JSON array
    created_at TEXT,
    updated_at TEXT
);

-- Case Clients
CREATE TABLE case_clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT REFERENCES cases(case_id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    client_name TEXT,
    client_info TEXT,                  -- JSON
    tools_selected TEXT,               -- JSON array
    added_at TEXT
);

-- Tool Results
CREATE TABLE tool_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT REFERENCES cases(case_id) ON DELETE CASCADE,
    client_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    results TEXT,                      -- JSON
    parameters TEXT,                   -- JSON
    summary TEXT,
    created_at TEXT
);

-- Timeline Events
CREATE TABLE timeline_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT REFERENCES cases(case_id) ON DELETE CASCADE,
    client_id TEXT,
    event_type TEXT,
    timestamp TEXT,
    title TEXT,
    description TEXT,
    source TEXT,
    details TEXT,                      -- JSON
    severity TEXT
);

-- Case Notes
CREATE TABLE case_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT REFERENCES cases(case_id) ON DELETE CASCADE,
    note_text TEXT NOT NULL,
    author TEXT,
    note_type TEXT DEFAULT 'general',
    created_at TEXT
);
```

### 9.2 Notebook Manager (SQLite — `notebooks.db`)

```sql
CREATE TABLE notebooks (
    notebook_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    notebook_type TEXT DEFAULT 'global',
    creator TEXT DEFAULT 'api_user',
    public INTEGER DEFAULT 1,
    created_time INTEGER,
    modified_time INTEGER,
    collaborators TEXT,                -- JSON array
    metadata TEXT,                     -- JSON
    synced_at TEXT
);

CREATE TABLE notebook_cells (
    cell_id TEXT PRIMARY KEY,
    notebook_id TEXT REFERENCES notebooks(notebook_id) ON DELETE CASCADE,
    cell_type TEXT,                    -- markdown, vql
    input TEXT,
    output TEXT,
    timestamp INTEGER,
    calculating INTEGER DEFAULT 0,
    duration INTEGER DEFAULT 0,
    env TEXT                           -- JSON
);
```

### 9.3 Triage Results (ไฟล์ JSON)

ไม่ได้ใช้ database แต่เก็บเป็นไฟล์ JSON ใน `triage_results/`:
```
triage_results/
├── triage_C.1234abcd_20260201_143000.json
├── client_info_C.1234abcd_20260201_143000.json
└── timeline_C.1234abcd_20260201_143500.json
```

---

## 10. การ Deploy (Docker)

### 10.1 Multi-Stage Dockerfile

```dockerfile
# Stage 1: Build React frontend
FROM node:18-alpine AS frontend-builder
# npm ci → npm run build → output ไปที่ /app/dist

# Stage 2: Python backend
FROM python:3.11-slim AS backend
# pip install requirements → copy Python code → copy dist/ as static/
# Run: uvicorn velociraptor_agent.velociraptor_api:app --port 8000
```

### 10.2 Docker Compose

```yaml
services:
  consolidate-web:
    build: .
    ports:
      - "${WEB_PORT:-8000}:8000"
    environment:
      - VELOCIRAPTOR_API_CONFIG_PATH=/app/config/api.config.yaml
    volumes:
      - ./logs:/app/logs
      - ./triage_results:/app/triage_results
      - ./velociraptor_agent/.env:/app/velociraptor_agent/.env:ro
      - ${VELOCIRAPTOR_CONFIG_PATH}:/app/config/api.config.yaml:ro
```

### 10.3 Production Setup

```
┌──────────────────────────────────┐
│  Docker Container (port 8000)    │
│                                  │
│  FastAPI                         │
│  ├── API endpoints               │
│  └── Serve static files (dist/)  │
│                                  │
│  config.js → API_URL = /         │
│  (relative URL in production)    │
└──────────────────────────────────┘
```

> ⚡ **ใน Docker**: Frontend ถูก serve จาก FastAPI โดยตรง — ไม่ต้องมี web server แยก

---

## 11. Environment Variables & Configuration

### 11.1 Backend (`velociraptor_agent/.env`)

```bash
# AI Analysis
OPENROUTER_API_KEY="sk-or-v1-xxx"

# Malware Analysis
VIRUSTOTAL_API_KEY="xxx"
MALWAREBAZAAR_API_KEY="xxx"

# API Server Config
VELOCIRAPTOR_API_PORT=9001
VELOCIRAPTOR_API_HOST=0.0.0.0

# Velociraptor
VELOCIRAPTOR_GUI_URL=https://veloc-dfir.xyz
VELOCIRAPTOR_API_CONFIG_PATH=/path/to/api.config.yaml
```

### 11.2 Frontend (`config.js`)

```javascript
window.APP_CONFIG = {
  VELOCIRAPTOR_API_URL: 'http://localhost:9001',
  API_TIMEOUT: 30000,
  DEBUG_MODE: false
};
```

### 11.3 Docker (`.env.docker.example`)

```bash
WEB_PORT=8000
VELOCIRAPTOR_CONFIG_PATH=/path/to/api.config.yaml
MALWAREBAZAAR_API_KEY=xxx
VIRUSTOTAL_API_KEY=xxx
```

---

## 12. จุดที่ควรปรับปรุง (Known Issues & Future Work)

### 🔴 Critical Issues

1. **TriageAnalysis.jsx มีขนาด 511KB (1 ไฟล์)** — ควรแยกเป็น components ย่อย
2. **App.jsx มี CSS embedded อยู่ ~2,200 lines** — ควรแยกไปเป็นไฟล์ CSS
3. **velociraptor_api.py มี 3,861 lines** — ควรแยก endpoints ออกเป็น routers เพิ่ม
4. **ThreadPoolExecutor(max_workers=1)** — วิเคราะห์ได้ทีละ 1 client เท่านั้น
5. **API Keys hardcoded ใน .env** — ต้อง rotate ก่อน deploy จริง

### 🟡 Should Fix

6. **Config paths บางจุดยัง hardcode** — เช่น `/Users/arsene/code/...` ควรใช้ ENV variable
7. **CORS allow_origins=["*"]** — ควรจำกัดเฉพาะ domain ที่ใช้งาน
8. **ไม่มี Authentication** — ต้องเพิ่ม auth layer ก่อน production
9. **Placeholder pages** — Threat News, Vulnerabilities ยังไม่มี implementation
10. **Error handling** — บางจุดยัง log แล้วผ่านไป ไม่มี retry

### 🟢 Nice to Have / Future Work

11. **WebSocket** แทน Polling สำหรับ progress tracking
12. **Redis** สำหรับ caching + session management
13. **Rate limiting** สำหรับ API endpoints
14. **Unit tests** — มี test files แต่ยังไม่ครอบคลุม
15. **RAG Integration** — Case Manager มีโครงสร้างรองรับ Knowledge Graph แล้ว
16. **Multi-user support** — ตอนนี้มี user profile แค่ hardcoded

---

## 📋 Quick Start สำหรับทีมใหม่

### Development Mode

```bash
# 1. Frontend
npm install
npm run dev          # → http://localhost:3000

# 2. Backend (terminal ใหม่)
cd velociraptor_agent
pip install -r requirements.txt
python velociraptor_api.py    # → http://localhost:9001

# 3. MCP Bridge (terminal ใหม่) — ถ้าใช้ MCP tools
# ต้องรัน Supergateway ที่ port 8800
# ดู SUPERGATEWAY_SSE_SETUP.md สำหรับรายละเอียด

# 4. Volatility API (optional, terminal ใหม่)
cd volatility_agent
python volatility_api.py      # → http://localhost:8100
```

### Docker Mode

```bash
docker-compose up --build     # → http://localhost:8000
```

### API Documentation

เมื่อ backend รองอยู่:
- **Swagger UI**: `http://localhost:9001/docs`
- **ReDoc**: `http://localhost:9001/redoc`

---

> **📝 หมายเหตุ**: เอกสารนี้สร้างจากการวิเคราะห์ source code โดยตรง — ไม่ได้ generate อัตโนมัติ  
> หากมีข้อสงสัย ดูไฟล์ต้นฉบับที่อ้างอิงในแต่ละส่วน
