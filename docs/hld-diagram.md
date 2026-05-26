# 1XS-DFIR Platform — High Level Design Diagram

> **หมายเหตุ:** ถ้า diagram ไม่แสดงใน VS Code ให้ copy code ใน block ไปทดสอบที่ https://mermaid.live

---

## 1. System Architecture Overview

```mermaid
graph TD
    USR["Security Analyst / Incident Responder"]

    subgraph DOCKER["Docker Network  app-network"]
        subgraph PRES["Presentation Layer"]
            FE["Frontend&#xa;React 18 + Vite + Nginx&#xa;Port 8900"]
        end

        subgraph APP["Application Layer"]
            VAPI["Velociraptor API&#xa;FastAPI + Python 3.12&#xa;Port 9001"]
            VOLAPI["Volatility API&#xa;FastAPI + Python 3.12&#xa;Port 8100"]
        end

        subgraph MCPLAY["AI / MCP Layer"]
            MCP["Supergateway + MCP Bridge&#xa;Node.js 20 + FastMCP&#xa;Port 8800"]
        end

        subgraph DATALAYER["Data Layer"]
            PG[("PostgreSQL 17&#xa;onexsec_dfir&#xa;Port 5432")]
        end
    end

    subgraph EXT["External Services"]
        VS["Velociraptor Server&#xa;gRPC / TLS"]
        CLAUDE["Anthropic Claude API&#xa;HTTPS"]
        OR["OpenRouter API&#xa;HTTPS"]
        VT["VirusTotal API&#xa;HTTPS"]
        MB["MalwareBazaar API&#xa;HTTPS"]
        S3["AWS S3&#xa;S3 API"]
        AAA["OneXSec AAA&#xa;JWT Auth"]
    end

    USR -->|HTTPS| FE
    FE -->|REST  Port 9001| VAPI
    FE -->|REST  Port 8100| VOLAPI
    VAPI -->|SSE/MCP  Port 8800| MCP
    VAPI -->|asyncpg  Port 5432| PG
    VAPI -->|HTTPS| CLAUDE
    VAPI -->|HTTPS| OR
    VAPI -->|HTTPS| VT
    VAPI -->|HTTPS| MB
    VAPI -->|S3 API| S3
    VAPI -->|JWT/HTTPS| AAA
    MCP -->|gRPC/TLS| VS
```

---

## 2. Communication Protocol Map

```mermaid
graph LR
    subgraph CLIENT["Client Tier"]
        BROWSER["Web Browser"]
    end

    subgraph EDGE["Edge / Presentation"]
        NGINX["Nginx :8900"]
    end

    subgraph BACKEND["Backend Services"]
        VAPI["Velociraptor API :9001"]
        VOLAPI["Volatility API :8100"]
        MCPGW["Supergateway :8800"]
    end

    subgraph STORAGE["Storage"]
        PG["PostgreSQL :5432"]
        VOL_FS["Local FS uploads"]
    end

    subgraph EXTERNAL["External"]
        VSRV["Velociraptor Server"]
        LLM["Claude / OpenRouter"]
        TI["VirusTotal / MalwareBazaar"]
        CLOUD["AWS S3 / OneXSec AAA"]
    end

    BROWSER -->|"HTTPS"| NGINX
    NGINX -->|"HTTP proxy"| VAPI
    NGINX -->|"HTTP proxy"| VOLAPI
    VAPI -->|"SSE / HTTP"| MCPGW
    VAPI -->|"asyncpg / SQL"| PG
    VOLAPI -->|"local write"| VOL_FS
    MCPGW -->|"gRPC / mutual TLS"| VSRV
    VAPI -->|"HTTPS"| LLM
    VAPI -->|"HTTPS"| TI
    VAPI -->|"HTTPS / S3 API"| CLOUD
```

---

## 3. Data Flow — Triage Analysis

```mermaid
graph TD
    A["User triggers Triage Analysis"] --> B["POST /api/triage/analyze"]
    B --> C["Velociraptor API spawns background thread"]
    C --> D["SSE call to Supergateway MCP"]
    D --> E["gRPC: list available clients"]
    E --> F{"Client found?"}
    F -->|No| G["Return error to frontend"]
    F -->|Yes| H["Loop: collect artifacts per tool"]
    H --> I["gRPC: realtime_collection per artifact"]
    I --> J["Aggregate tool results"]
    J --> K["Send to AI: Claude / OpenRouter"]
    K --> L["AI generates insights + IOC recommendations"]
    L --> M["Save TriageAnalysis to PostgreSQL"]
    M --> N["Save TriageToolResult per tool"]
    N --> O["Build TriageTimelineEvent list"]
    O --> P["Return analysis results to frontend"]
    P --> Q["Frontend renders dashboard + timeline"]
```

---

## 4. Deployment Architecture

```mermaid
graph TD
    subgraph HOST["Host Machine"]
        subgraph COMPOSE["docker-compose.yml"]
            PG_SVC["postgres:17-alpine&#xa;Port 5432&#xa;Volume: pgdata"]
            SG_SVC["supergateway&#xa;Port 8800&#xa;Node.js 20 + Python 3"]
            VAPI_SVC["velociraptor-api&#xa;Port 9001&#xa;python:3.12-slim"]
            VOL_SVC["volatility-api&#xa;Port 8100&#xa;python:3.12-slim&#xa;Volume: volatility-uploads"]
            FE_SVC["frontend&#xa;Port 8900&#xa;node:20-alpine + nginx:alpine"]
        end
    end

    PG_SVC -->|"healthy"| VAPI_SVC
    SG_SVC -->|"healthy"| VAPI_SVC
    VAPI_SVC -->|"healthy"| FE_SVC
```

---

## 5. Security Architecture

```mermaid
graph LR
    subgraph INTERNET["Internet"]
        USR["User Browser&#xa;HTTPS only"]
    end

    subgraph DMZ["Application Zone  Docker Network"]
        FE["Frontend&#xa;Nginx TLS Termination"]
        VAPI["Velociraptor API&#xa;JWT Middleware"]
        VOLAPI["Volatility API&#xa;No auth required"]
        MCP["Supergateway&#xa;Internal only"]
        PG["PostgreSQL&#xa;Internal only"]
    end

    subgraph EXTERNAL["External APIs  HTTPS"]
        AAA["OneXSec AAA&#xa;JWT Issuer"]
        LLM["LLM APIs&#xa;API Key Auth"]
        TI["Threat Intel&#xa;API Key Auth"]
        VS["Velociraptor Server&#xa;mutual TLS certs"]
    end

    USR -->|"HTTPS"| FE
    FE -->|"HTTP internal"| VAPI
    FE -->|"HTTP internal"| VOLAPI
    VAPI -->|"JWT verify"| AAA
    VAPI -->|"SSE internal"| MCP
    VAPI -->|"API Key"| LLM
    VAPI -->|"API Key"| TI
    VAPI -->|"SQL internal"| PG
    MCP -->|"mutual TLS certs"| VS
```

---

## 6. Component Summary

| Layer | Component | Technology | Port | Role |
|-------|-----------|------------|------|------|
| Presentation | Frontend | React 18 + Vite + Nginx | 8900 | Web UI, i18n (TH/EN) |
| Application | Velociraptor API | FastAPI + Python 3.12 | 9001 | Core DFIR orchestration + AI |
| Application | Volatility API | FastAPI + Python 3.12 | 8100 | Memory forensics analysis |
| AI/MCP | Supergateway + MCP Bridge | Node.js 20 + FastMCP | 8800 | MCP-to-gRPC bridge |
| Data | PostgreSQL 17 | PostgreSQL Alpine | 5432 | Persistent analysis storage |
| External | Velociraptor Server | gRPC + mutual TLS | 8001 | EDR agent management |
| External | Anthropic Claude API | HTTPS (SDK 0.52.0) | 443 | AI-powered analysis |
| External | OpenRouter API | HTTPS | 443 | Multi-LLM routing |
| External | VirusTotal API | HTTPS | 443 | Hash lookups |
| External | MalwareBazaar API | HTTPS | 443 | Malware sample download |
| External | AWS S3 | boto3 S3 API | 443 | Evidence + result storage |
| External | OneXSec AAA | JWT over HTTPS | — | Authentication service |

---

## 7. Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| API Framework | FastAPI | Async-first, auto OpenAPI docs, Pydantic validation |
| Database ORM | SQLAlchemy 2.0 Async | Non-blocking DB with asyncpg driver |
| MCP Protocol | Supergateway + FastMCP | Bridge Velociraptor gRPC to MCP SSE standard |
| AI Integration | OpenRouter + Claude | Multi-LLM support, cost optimization |
| Frontend | React 18 + Vite | SPA with fast HMR dev experience |
| Container | Docker Compose | Single-host deployment, ordered startup |
| Auth | JWT + OneXSec AAA | Centralized auth with anonymous fallback |
| Timezone | Asia/Bangkok (UTC+7) | Thai-market deployment |
