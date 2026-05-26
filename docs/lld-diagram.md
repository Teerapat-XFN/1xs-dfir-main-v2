# 1XS-DFIR Platform — Low Level Design Diagram

> **หมายเหตุ:** ถ้า diagram ไม่แสดงใน VS Code ให้ copy code ใน block ไปทดสอบที่ https://mermaid.live

---

## 1. System Component Architecture

```mermaid
graph LR
    USR["User Browser"]

    subgraph FESVC["Frontend  React 18 + Nginx  Port 8900"]
        NGX["Nginx Reverse Proxy"]
        SPA["App.jsx + React Router v7"]
        PAGES["Page Components x12"]
        CTX["LanguageContext + ClientContext"]
    end

    subgraph VAPISVC["Velociraptor API  FastAPI + Python 3.12  Port 9001"]
        VMAIN["api.py - FastAPI Router"]
        VAGENT["agent.py - AI Analysis Agent"]
        VLOGIC["Business Logic Modules"]
        VUTIL["Utilities - db_saver timeline_builder process_tree s3"]
        VINFRA["auth.py  database.py  config.py"]
    end

    subgraph VOLAPISVC["Volatility API  FastAPI + Python 3.12  Port 8100"]
        VOLMAIN["api.py - FastAPI Router"]
        VOLAGENT["agent.py - Analysis Engine"]
        VOLPOOL["ThreadPoolExecutor + uploads volume"]
    end

    subgraph MCPSVC["Supergateway + MCP Bridge  Port 8800"]
        SGNODE["Supergateway v3.3.0 Node.js 20"]
        BRIDGE["mcp_velociraptor_bridge.py FastMCP"]
        GRPCW["velociraptor_api.py gRPC Wrapper"]
    end

    subgraph DBSVC["PostgreSQL 17  onexsec_dfir  Port 5432"]
        TATBL["TriageAnalysis"]
        TRTBL["TriageToolResult"]
        TETBL["TriageTimelineEvent"]
    end

    subgraph EXTSVC["External Services"]
        VSRV["Velociraptor Server gRPC TLS Port 8001"]
        LLMAPI["Claude API + OpenRouter API"]
        TIAPI["VirusTotal + MalwareBazaar"]
        CLOUDSVC["AWS S3 + OneXSec AAA"]
    end

    USR -->|HTTPS| NGX
    NGX --> SPA
    SPA --- PAGES
    SPA --- CTX

    SPA -->|REST Port 9001| VMAIN
    SPA -->|REST Port 8100| VOLMAIN

    VOLMAIN --> VOLAGENT
    VOLAGENT --> VOLPOOL

    VMAIN --> VAGENT
    VMAIN --> VLOGIC
    VMAIN --> VINFRA
    VAGENT --> VUTIL

    VINFRA -->|asyncpg Port 5432| TATBL
    TATBL -->|1 to N| TRTBL
    TATBL -->|1 to N| TETBL

    VMAIN -->|SSE MCP Port 8800| SGNODE
    SGNODE -->|stdio| BRIDGE
    BRIDGE --> GRPCW
    GRPCW -->|gRPC TLS Port 8001| VSRV

    VAGENT -->|HTTPS| LLMAPI
    VLOGIC -->|HTTPS| TIAPI
    VUTIL -->|S3 API| CLOUDSVC
    VINFRA -->|JWT HTTPS| CLOUDSVC

    classDef fe fill:#dae8fc,stroke:#6c8ebf,color:#000
    classDef api fill:#d5e8d4,stroke:#82b366,color:#000
    classDef mcp fill:#ffe6cc,stroke:#d79b00,color:#000
    classDef db fill:#e1d5e7,stroke:#9673a6,color:#000
    classDef ext fill:#f5f5f5,stroke:#666,color:#000
    classDef vol fill:#fff2cc,stroke:#d6b656,color:#000

    class NGX,SPA,PAGES,CTX fe
    class VMAIN,VAGENT,VLOGIC,VUTIL,VINFRA api
    class VOLMAIN,VOLAGENT,VOLPOOL vol
    class SGNODE,BRIDGE,GRPCW mcp
    class TATBL,TRTBL,TETBL db
    class VSRV,LLMAPI,TIAPI,CLOUDSVC ext
```

---

## 2. Velociraptor API — Internal Module Architecture

```mermaid
graph TD
    subgraph FASTAPI["api.py  FastAPI Application"]
        CORS["CORS Middleware allow all origins"]
        AUTHD["auth.py Dependency Injection JWT Validation"]
    end

    subgraph EPGROUP["API Endpoint Groups"]
        EP1["/api/triage/ analyze clients results stop startup-items"]
        EP2["/api/cases/ CRUD notes timeline statistics from-triage"]
        EP3["/api/files/ list collect download vfs-download"]
        EP4["/api/memory/ collection prepare-download status task-id"]
        EP5["/artifacts/ list detail create update delete execute flow-status"]
        EP6["/api/notebooks/ get cell search export"]
        EP7["/analyses /stats /timeline dashboard analytics"]
    end

    subgraph BIZLOGIC["Business Logic Modules"]
        AGENTMOD["agent.py  AI Analysis Agent 171KB<br/>OpenRouter + Anthropic Claude<br/>Result aggregation + AI insights"]
        CASEMOD["case_manager.py<br/>Case CRUD Notes Statistics<br/>from-triage conversion"]
        FTRMOD["forensic_triage.py<br/>forensic_triage_workflow.py<br/>forensic_triage_progress.py"]
        ARTMOD["artifact_management.py<br/>Custom Artifact CRUD<br/>Execute + Flow status"]
        MEMMOD["memory_collection.py<br/>EDR Memory Acquisition<br/>Download pack generation"]
        MALMOD["malware_download.py<br/>VirusTotal hash lookup<br/>MalwareBazaar sample download"]
        NBMOD["notebook_manager.py<br/>Velociraptor Notebooks<br/>Cell export search"]
        DASHMOD["dashboard.py<br/>Stats + Timeline analytics"]
    end

    subgraph UTILS["Utilities"]
        DBSAVE["db_saver.py<br/>Background PostgreSQL saver<br/>asyncpg connection pool 5+5"]
        TLBUILD["timeline_builder.py<br/>Timeline event generator<br/>Event deduplication"]
        PROCTREE["process_tree.py<br/>process_tree_helper.py<br/>process_tree_integration.py"]
        UPLS3["upload_s3.py<br/>AWS S3 boto3 integration"]
        JSONSER["json_serializer.py<br/>Custom JSON encoder"]
    end

    subgraph INFRA["Infrastructure"]
        AUTHMOD["auth.py<br/>JWT + AAA validation<br/>Anonymous admin fallback"]
        DBMOD["database.py<br/>SQLAlchemy 2.0 AsyncEngine<br/>asyncpg pool size 5 overflow 5"]
        CFGMOD["config.py<br/>Pydantic Settings<br/>ENV variables dotenv"]
    end

    FASTAPI --> EPGROUP
    EP1 --> FTRMOD
    EP1 --> AGENTMOD
    EP2 --> CASEMOD
    EP3 --> MEMMOD
    EP4 --> MEMMOD
    EP5 --> ARTMOD
    EP6 --> NBMOD
    EP7 --> DASHMOD

    AGENTMOD --> DBSAVE
    AGENTMOD --> TLBUILD
    AGENTMOD --> PROCTREE
    DBSAVE --> UPLS3
    DBSAVE --> JSONSER

    FASTAPI --> INFRA
    AUTHD --> AUTHMOD
    FASTAPI --> DBMOD
    FASTAPI --> CFGMOD
```

---

## 3. Database Schema (ER Diagram)

```mermaid
erDiagram
    TriageAnalysis {
        string client_id PK
        string hostname
        string os_type
        string status
        json tools_selected
        json summary
        json analysis_metadata
        string results_file
        json yara_scan_result
        timestamp created_at
        timestamp updated_at
    }

    TriageToolResult {
        int id PK
        string analysis_id FK
        string tool_name
        json tool_results
        int row_count
        timestamp created_at
    }

    TriageTimelineEvent {
        int id PK
        string analysis_id FK
        timestamp event_time
        string event_type
        string source
        string severity
        json event_data
        json process_info
        string hostname
        string client_id
    }

    TriageAnalysis ||--o{ TriageToolResult : "has"
    TriageAnalysis ||--o{ TriageTimelineEvent : "generates"
```

---

## 4. Triage Analysis Workflow

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend React
    participant VAPI as Velociraptor API Port 9001
    participant MCP as Supergateway Port 8800
    participant VS as Velociraptor Server
    participant LLM as Claude or OpenRouter
    participant DB as PostgreSQL Port 5432

    U->>FE: Select client and analysis tools
    FE->>VAPI: POST /api/triage/analyze
    note right of VAPI: Spawn background thread

    VAPI->>MCP: SSE get_available_clients
    MCP->>VS: gRPC list clients
    VS-->>MCP: client list
    MCP-->>VAPI: available clients

    loop For each selected tool
        VAPI->>MCP: SSE realtime_collection client_id artifact_name
        MCP->>VS: gRPC create collection flow
        VS-->>MCP: flow_id
        MCP->>VS: gRPC poll get_flow_results
        VS-->>MCP: artifact rows
        MCP-->>VAPI: tool results JSON
    end

    VAPI->>LLM: POST analyze aggregated tool results
    LLM-->>VAPI: AI insights and IOC recommendations

    VAPI-)DB: Background save TriageAnalysis
    VAPI-)DB: Background save TriageToolResult per tool
    VAPI-)DB: Background save TriageTimelineEvent per event

    VAPI-->>FE: Analysis results JSON
    FE-->>U: Display dashboard timeline and insights
```

---

## 5. Memory Collection Workflow

```mermaid
sequenceDiagram
    actor U as User
    participant FE as Frontend React
    participant VAPI as Velociraptor API Port 9001
    participant MCP as Supergateway Port 8800
    participant VS as Velociraptor Server
    participant S3 as AWS S3

    U->>FE: Select client and initiate memory collection
    FE->>VAPI: POST /api/memory/collection client_id
    VAPI->>MCP: SSE realtime_collection Memory.Physical
    MCP->>VS: gRPC start memory acquisition flow
    VS-->>MCP: flow_id
    MCP->>VS: gRPC poll flow status
    VS-->>MCP: FINISHED
    MCP-->>VAPI: memory dump ready

    FE->>VAPI: POST /api/memory/prepare-download client_id flow_id
    note right of VAPI: Background task_id created
    VAPI-->>FE: task_id

    loop Poll every 2 seconds
        FE->>VAPI: GET /api/memory/prepare-download/status task_id
        VAPI-->>FE: status PENDING or COMPLETE
    end

    VAPI->>VS: gRPC create download pack
    VAPI->>S3: upload_s3 store evidence
    S3-->>VAPI: S3 URL
    VAPI-->>FE: download URL ready
    FE-->>U: Download memory dump
```

---

## 6. Docker Compose Startup Order

```mermaid
graph TD
    PG["postgres:17-alpine<br/>Port 5432<br/>Volume: pgdata"] -->|depends_on healthy| VAPI
    SG["supergateway<br/>Port 8800<br/>Supergateway + MCP Bridge"] -->|depends_on healthy| VAPI
    VAPI["velociraptor-api<br/>Port 9001<br/>FastAPI Python 3.12"] -->|depends_on healthy| FE
    VAPI -->|depends_on| VOLAPI
    VOLAPI["volatility-api<br/>Port 8100<br/>FastAPI Python 3.12<br/>Volume: volatility-uploads"]
    FE["frontend<br/>Port 8900<br/>React 18 + Nginx"]

    classDef svc fill:#d5e8d4,stroke:#82b366
    classDef fe fill:#dae8fc,stroke:#6c8ebf
    classDef db fill:#e1d5e7,stroke:#9673a6
    classDef mcp fill:#ffe6cc,stroke:#d79b00
    classDef vol fill:#fff2cc,stroke:#d6b656

    class VAPI svc
    class FE fe
    class PG db
    class SG mcp
    class VOLAPI vol
```

---

## 7. API Endpoint Reference

### Velociraptor API (Port 9001)

| Method | Endpoint | Module | Description |
|--------|----------|--------|-------------|
| POST | `/api/triage/analyze` | agent.py | Start AI-powered triage analysis |
| GET | `/api/triage/available-clients` | api.py | List all online EDR clients |
| GET | `/api/triage/results/{client_id}` | api.py | Get triage results |
| DELETE | `/api/triage/results/{client_id}` | api.py | Delete triage results |
| POST | `/api/triage/stop/{client_id}` | api.py | Stop ongoing analysis |
| POST | `/api/cases` | case_manager.py | Create incident case |
| GET | `/api/cases` | case_manager.py | List all cases |
| GET | `/api/cases/{case_id}/timeline` | case_manager.py | Get case timeline |
| POST | `/api/files/collect` | api.py | Collect files from endpoint |
| GET | `/api/download/{client_id}/{flow_id}/{path}` | api.py | Download collected file |
| POST | `/api/memory/collection/{client_id}` | memory_collection.py | Start memory collection |
| POST | `/api/memory/prepare-download` | memory_collection.py | Prepare download pack |
| GET | `/artifacts/list` | artifact_management.py | List Velociraptor artifacts |
| POST | `/artifacts/execute` | artifact_management.py | Execute custom artifact |
| GET | `/api/notebooks` | notebook_manager.py | List notebooks |
| GET | `/analyses` | api.py | List all analyses (DB) |
| GET | `/stats` | dashboard.py | Platform statistics |
| GET | `/timeline/{analysis_id}` | dashboard.py | Analysis timeline |

### Volatility API (Port 8100)

| Method | Endpoint | Module | Description |
|--------|----------|--------|-------------|
| POST | `/analyze-memory/` | api.py | Upload + analyze memory dump |
| GET | `/health` | api.py | Health check with timestamp |

---

## 8. Environment Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `AUTH_ENABLED` | `false` | Enable JWT authentication |
| `VELOCIRAPTOR_API_PORT` | `9001` | API listen port |
| `POSTGRESQL_HOST` | `postgres` | DB hostname (Docker service) |
| `POSTGRESQL_DBNAME` | `onexsec_dfir` | Database name |
| `ANTHROPIC_API_KEY` | `sk-ant-...` | Claude API key |
| `OPENROUTER_API_KEY` | `sk-or-...` | OpenRouter API key |
| `MCP_SSE_ENDPOINT` | `http://supergateway:8800/sse` | MCP SSE URL |
| `MCP_MESSAGE_ENDPOINT` | `http://supergateway:8800/message` | MCP message URL |
| `MALWAREBAZAAR_API_KEY` | — | MalwareBazaar key |
| `VIRUSTOTAL_API_KEY` | — | VirusTotal key |
| `ENABLE_YARA_GLOB_SCAN` | `true` | Enable YARA scanning tool |
| `TZ` | `Asia/Bangkok` | Server timezone |
