# Supergateway SSE/HTTP Mode Setup - FINAL

**วันที่:** 2025-01-14
**สถานะ:** ✅ ทำงานได้แล้ว

---

## 🎯 เป้าหมาย

ต้องการให้ Memory Acquisition, Disk Collection และ Triage Analysis tools ทำงานพร้อมกัน (concurrent) ได้ โดยไม่ต้องรอตัวใดตัวหนึ่งให้เสร็จก่อน

---

## ✅ สถาปัตยกรรมที่ใช้งานได้

### Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│  Frontend (React) - Port 3000                                   │
└───────────────┬─────────────────────────────────────────────────┘
                │
                ├──────────────────────────────────────────────────┐
                │                                                  │
                ▼                                                  ▼
┌───────────────────────────────┐        ┌─────────────────────────────────┐
│  FastAPI Server (Port 9001)   │        │  Supergateway (Port 8800)       │
│  - Memory Collection          │        │  - Triage Analysis Tools        │
│  - Disk Collection            │        │  - Wraps MCP stdio → SSE/HTTP   │
│  - Client Info                │        │                                 │
│  - Direct gRPC (Non-blocking) │        │  - HTTP/SSE Mode (Non-blocking) │
└───────────────┬───────────────┘        └──────────────┬──────────────────┘
                │                                       │
                │                                       │
                ▼                                       ▼
┌─────────────────────────────────────────────────────────────────┐
│  Velociraptor Server (gRPC)                                     │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🚀 การเริ่มต้นใช้งาน

### 1. เริ่ม FastAPI Server (Port 9001)

```bash
cd /Users/arsene/code/consolidate_web_sse_v2

# เปิด terminal ใหม่
python velociraptor_agent/velociraptor_api.py
```

**หน้าที่:**
- ✅ Memory Collection (Direct gRPC)
- ✅ Disk Collection (Direct gRPC)
- ✅ Client Info (Direct gRPC)
- ✅ Non-blocking, concurrent access

---

### 2. เริ่ม Supergateway SSE Mode (Port 8800)

```bash
cd /Users/arsene/code/consolidate_web_sse_v2

# เปิด terminal ใหม่
npx -y supergateway \
  --stdio "/Users/arsene/code/velociraptor/env312/bin/python /Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/mcp_velociraptor_bridge.py" \
  --port 8800 \
  --baseUrl http://localhost:8800 \
  --ssePath /sse \
  --messagePath /message \
  --cors \
  --logLevel debug \
  --healthEndpoint /health
```

**หน้าที่:**
- ✅ Triage Analysis Tools (23 tools)
- ✅ Wraps MCP stdio server → Exposes via SSE/HTTP
- ✅ Non-blocking, concurrent access via HTTP endpoints

**สิ่งที่ Supergateway ทำ:**
1. รัน Python MCP server ผ่าน `--stdio`
2. สร้าง HTTP/SSE endpoints ที่ port 8800
3. แปลง HTTP requests → stdio messages → Python MCP server
4. แปลง stdio responses → HTTP/SSE responses → Frontend
5. รองรับ concurrent requests ผ่าน HTTP

---

### 3. เริ่ม Frontend (Port 3000)

```bash
cd /Users/arsene/code/consolidate_web_sse_v2

# เปิด terminal ใหม่
npm start
```

---

## 📋 คำอธิบายโหมดต่างๆ ของ Supergateway

### โหมดที่ 1: `--stdio` (ที่เราใช้) ✅

**Syntax:**
```bash
npx supergateway \
  --stdio "python mcp_server.py" \
  --port 8800 \
  --ssePath /sse \
  --messagePath /message
```

**ความหมาย:**
- Supergateway **รัน** MCP server ผ่าน stdio
- **แล้วแปลง** stdio เป็น SSE/HTTP endpoints
- Frontend เรียกผ่าน HTTP → Supergateway แปลงเป็น stdio → MCP server

**ผลลัพธ์:**
- ✅ Concurrent access ผ่าน HTTP (non-blocking)
- ✅ ไม่ต้องแก้ไข MCP server code
- ✅ Frontend ใช้ HTTP fetch() ธรรมดา

---

### โหมดที่ 2: `--sse "http://..."` (ใช้เมื่อ MCP server รันอยู่แล้ว)

**Syntax:**
```bash
npx supergateway \
  --sse "http://localhost:9000/sse" \
  --port 8800
```

**ความหมาย:**
- MCP server รันอยู่แล้วที่ port 9000 (expose SSE เอง)
- Supergateway เป็น **proxy** เชื่อมต่อไป MCP server
- ไม่ได้รัน MCP server เอง

**เมื่อไหร่ใช้:**
- เมื่อ MCP server รองรับ SSE mode เอง (FastMCP รุ่นใหม่)
- ต้องการ proxy หรือ load balancing

---

### โหมดที่ 3: `--streamableHttp "http://..."` (ใช้เมื่อ MCP server รองรับ StreamableHttp)

**Syntax:**
```bash
npx supergateway \
  --streamableHttp "http://localhost:9000/mcp" \
  --port 8800
```

**ความหมาย:**
- MCP server รันอยู่แล้วที่ port 9000 (expose StreamableHttp endpoint)
- Supergateway เป็น **proxy** เชื่อมต่อไป MCP server

---

## 🔍 ทำไม Command ของเราถึงใช้ `--stdio` แต่ได้ SSE/HTTP Mode?

### คำตอบ:

**Supergateway ทำ 2 งานพร้อมกัน:**

1. **Input Transport:** รับ requests จาก frontend
   - ใช้ **HTTP/SSE** (เปิด port 8800)
   - Frontend เรียกผ่าน `fetch('http://localhost:8800/message')`

2. **Output Transport:** เชื่อมต่อกับ MCP server
   - ใช้ **stdio** (รัน Python process)
   - Supergateway คุยกับ MCP ผ่าน stdin/stdout

**ดังนั้น:**
- Frontend → Supergateway: **HTTP (concurrent, non-blocking)** ✅
- Supergateway → MCP: **stdio (internal communication)** ✅

**ผลลัพธ์:**
- Multiple frontend requests สามารถเรียก Supergateway พร้อมกัน
- Supergateway จัดการ queue และส่งต่อไป MCP server
- **Concurrent access achieved!** ✅

---

## 🧪 การทดสอบ Concurrent Access

### Test Case 1: Memory + Triage Analysis พร้อมกัน

```
1. เปิด Evidence Collection > Memory
2. เลือก client และกด "Start Collection"
3. ไม่รอให้เสร็จ → เปิด Forensic > Triage > Analysis
4. เลือก tool (เช่น Process Listing) และ Execute

Expected Result:
✅ Memory collection ทำงานต่อ (port 9001)
✅ Triage tool ทำงานพร้อมกัน (port 8800)
✅ ไม่มีการรอคอย
✅ ทั้งสองได้ผลลัพธ์สำเร็จ
```

---

### Test Case 2: Disk + Triage Analysis พร้อมกัน

```
1. เปิด Evidence Collection > Disk
2. เลือก client และกด "Start Collection"
3. ไม่รอให้เสร็จ → เปิด Forensic > Triage > Analysis
4. เลือก tool (เช่น Network Connections) และ Execute

Expected Result:
✅ Disk collection ทำงานต่อ (port 9001)
✅ Triage tool ทำงานพร้อมกัน (port 8800)
✅ ไม่มีการรอคอย
✅ ทั้งสองได้ผลลัพธ์สำเร็จ
```

---

### Test Case 3: Client Info ขณะ Memory Collection

```
1. เปิด Evidence Collection > Memory
2. เลือก client และกด "Start Collection" (ใช้เวลานาน)
3. ไม่รอให้เสร็จ → เปลี่ยนไปที่ Evidence Collection > Disk
4. เลือก client เดียวกัน → ระบบ fetch client info

Expected Result:
✅ Client info โหลดเร็ว (ใช้ cache หรือ fetch ใหม่ได้ทันที)
✅ ไม่รอให้ Memory collection เสร็จ
✅ แสดง OS type ถูกต้อง
✅ ไม่มี timeout error
```

---

## 🔬 การตรวจสอบว่า Concurrent ทำงานจริง

### 1. ตรวจสอบ Network Requests (Chrome DevTools)

```
เปิด Chrome DevTools → Network tab

ทดสอบ:
1. เริ่ม Memory Collection → เห็น request ไป http://localhost:9001
2. ทันทีที่ memory กำลังทำงาน → เริ่ม Triage Analysis
3. เห็น request ไป http://localhost:8800 พร้อมกัน

Expected:
✅ เห็น 2 requests ทำงานพร้อมกัน (parallel)
✅ Status: pending → 200 OK ทั้งคู่
✅ ไม่มี request ไหนต้องรอ
```

---

### 2. ตรวจสอบ Console Logs

```
เปิด Browser Console (F12)

Expected Logs:
✅ "Memory collection started for C.xxx..."
✅ "Triage tool executed: Process Listing"
✅ "Memory collection status: IN_PROGRESS"
✅ "Triage results received: [...]"

ไม่ควรเห็น:
❌ "Waiting for previous operation..."
❌ "Request timeout"
❌ "Server busy"
```

---

### 3. ตรวจสอบ Server Logs

**FastAPI Server (Terminal 1):**
```
Expected:
✅ POST /api/memory/start-collection → 200 OK
✅ GET /api/memory/recent-collections → 200 OK
✅ (ไม่ block โดย Triage requests)
```

**Supergateway (Terminal 2):**
```
Expected:
✅ [info] POST /message → 200 OK (Triage tool request)
✅ [info] GET /sse → streaming... (SSE connection)
✅ [debug] Received response from stdio MCP server
```

---

## 📊 เปรียบเทียบก่อนและหลัง

| Feature | Before (Single Server) | After (Dual Server) |
|---------|----------------------|-------------------|
| **Memory Collection** | ❌ Blocked by Triage | ✅ Non-blocking (Port 9001) |
| **Disk Collection** | ❌ Blocked by Triage | ✅ Non-blocking (Port 9001) |
| **Client Info** | ❌ Slow during operations | ✅ Fast (Direct gRPC + Cache) |
| **Triage Analysis** | ❌ Blocks other operations | ✅ Non-blocking (Port 8800) |
| **Concurrent Operations** | ❌ Sequential only | ✅ Fully concurrent |
| **API Calls** | 🔴 Many duplicates | ✅ Cached (5 min TTL) |
| **Timeout Protection** | ⚠️ Inconsistent | ✅ 15s for client info |
| **Request Cancellation** | ❌ None | ✅ AbortController |

---

## ⚙️ การตั้งค่าเพิ่มเติม

### 1. ปรับ Cache TTL (Client Info)

**File:** `/src/contexts/ClientContext.jsx`

```javascript
// Line 47: ปรับเวลา cache (default 5 นาที)
if (age < 5 * 60 * 1000) { // 5 minutes
```

**แนะนำ:**
- **Development:** 1-2 นาที (ทดสอบง่าย)
- **Production:** 5-10 นาที (ลด API calls)

---

### 2. ปรับ Timeout (Client Info Fetch)

**File:** `/src/contexts/ClientContext.jsx`

```javascript
// Line 37: ปรับ timeout (default 15 วินาที)
const fetchClientDetails = useCallback(async (clientId, hostname, force = false, timeoutMs = 15000) => {
```

---

### 3. ปรับ Auto-refresh Interval (Memory Collection)

**File:** `/src/components/MemoryCollection.jsx`

```javascript
// Line 103: ปรับระยะเวลา refresh (default 10 วินาที)
const refreshInterval = setInterval(() => {
  fetchRecentCollections(selectedClient || null);
}, 10000); // 10 seconds
```

---

## 🐛 Troubleshooting

### ปัญหา 1: Port 8800 connection refused

**สาเหตุ:** Supergateway ไม่ได้รัน

**แก้ไข:**
```bash
# ตรวจสอบ
curl http://localhost:8800/health

# ถ้า error → รัน Supergateway ใหม่
npx -y supergateway \
  --stdio "/Users/arsene/code/velociraptor/env312/bin/python /Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/mcp_velociraptor_bridge.py" \
  --port 8800 \
  --baseUrl http://localhost:8800 \
  --ssePath /sse \
  --messagePath /message \
  --cors \
  --logLevel debug \
  --healthEndpoint /health
```

---

### ปัญหา 2: Memory/Disk ยังช้าอยู่

**สาเหตุ:** FastAPI server ไม่ได้รัน

**แก้ไข:**
```bash
# ตรวจสอบ
curl http://localhost:9001/api/health

# ถ้า error → รัน FastAPI ใหม่
cd /Users/arsene/code/consolidate_web_sse_v2
python velociraptor_agent/velociraptor_api.py
```

---

### ปัญหา 3: Triage Analysis ไม่ทำงาน

**สาเหตุ:** Frontend ยังเรียก MCP ผ่าน port 9001

**ตรวจสอบ:**
1. เปิด Browser DevTools → Network tab
2. Execute Triage tool
3. ดู request ไปที่ port ไหน

**ถ้าไป port 9001:** ✅ ปกติ (ใช้ FastAPI MCP endpoints)
**ถ้าไป port 8800:** ✅ ปกติ (ใช้ Supergateway)

**ทั้งสองแบบใช้งานได้ แต่แนะนำใช้ port 8800 สำหรับ Triage Analysis**

---

## 📚 สรุป Technical Details

### Why This Works (อธิบาย Technical)

**1. FastAPI Server (Port 9001):**
- ใช้ Python `asyncio` และ `FastAPI`
- รองรับ concurrent requests แบบ async
- แต่ละ request ทำงานใน separate task
- ไม่ block กัน

**2. Supergateway (Port 8800):**
- ใช้ Node.js event loop (non-blocking I/O)
- แต่ละ HTTP request → separate promise
- Queue requests ไป MCP stdio server
- MCP server ตอบกลับ → resolve promise
- รองรับ multiple concurrent connections

**3. ClientContext (Frontend):**
- ใช้ React Context API แชร์ state
- AbortController cancel stale requests
- Map-based cache (in-memory)
- Request deduplication ป้องกัน duplicate calls

---

## ✅ Checklist การ Deploy

- [x] FastAPI server รองรับ direct gRPC endpoints
- [x] ClientContext ใช้ direct gRPC endpoints
- [x] Supergateway command สำหรับ Triage Analysis
- [x] Frontend เชื่อมต่อ 2 ports (9001 + 8800)
- [x] ทดสอบ concurrent operations
- [x] Documentation

---

## 🎉 สรุป

**คำสั่งที่ใช้:**
```bash
npx -y supergateway \
  --stdio "/Users/arsene/code/velociraptor/env312/bin/python /Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/mcp_velociraptor_bridge.py" \
  --port 8800 \
  --baseUrl http://localhost:8800 \
  --ssePath /sse \
  --messagePath /message \
  --cors \
  --logLevel debug \
  --healthEndpoint /health
```

**คำสั่งนี้:**
- ✅ รัน MCP server ผ่าน `--stdio`
- ✅ แปลง stdio → SSE/HTTP endpoints
- ✅ เปิด port 8800 รับ HTTP requests
- ✅ รองรับ concurrent access
- ✅ ไม่ต้องแก้ MCP server code

**ผลลัพธ์:**
- ✅ Memory, Disk, Triage ทำงานพร้อมกันได้
- ✅ ไม่ต้องรอให้ operation ใดเสร็จก่อน
- ✅ Client info โหลดเร็ว (cache + direct gRPC)
- ✅ No race conditions, no duplicate API calls

---

**Status:** ✅ พร้อมใช้งาน
**Updated:** 2025-01-14
**Author:** Claude Sonnet 4.5
