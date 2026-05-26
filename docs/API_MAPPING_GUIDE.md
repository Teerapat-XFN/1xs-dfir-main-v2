# 📁 สรุป API Architecture & Frontend Mapping (1XS DFIR System)

> **เอกสารสำหรับ Knowledge Transfer** - สรุป API ทั้งหมดในระบบ พร้อม Map เข้ากับ UI Components ฝั่ง Frontend แบบละเอียด

**Last Updated:** 2026-03-16

---

## 📋 คำถามที่พบบ่อย

**คำถาม:** API ทั้งหมดอยู่ในไฟล์ `api.py` ใช่หรือไม่?

**คำตอบ:** **ไม่ใช่!** API กระจายอยู่หลายไฟล์ โดยนำมารวมกันที่ `api.py` ผ่านระบบ Router

---

## 🏗️ โครงสร้าง API Module

### การจัดระเบียบไฟล์

```
app/api/velociraptor/
├── api.py                           # Main Entry - ~4,000+ lines
│   ├── Direct endpoints (ทริออร์, health check, case management)
│   └── Router aggregation (รวม routers อื่นๆ)
│
├── memory_collection.py             # Memory Acquisition - ~750 lines
│   └── Router: /api/memory-collection/*
│
├── forensic_triage.py               # Disk Triage Collection - ~600 lines
│   └── Router: /api/forensic-triage-collection/*
│
├── forensic_triage_progress.py      # Progress Tracking - ~280 lines
│   └── Router: /api/forensic-triage/*
│
├── forensic_triage_endpoint.py      # Download Preparation - ~150 lines
│   └── Router: /api/forensic-triage/*
│
├── dashboard.py                     # Analytics Dashboard - ~200 lines
│   └── Direct endpoints: /api/analyses, /api/stats
│
├── artifact_management.py           # Custom Artifact CRUD - ~400 lines
│   └── Router: /api/artifact-management/*
│
└── malware_download.py              # Malware Samples - ~250 lines
    └── Direct endpoints: /api/malware/*
```

### การลงทะเบียน Router (ใน api.py)

```python
# Line 14-15: Import modules
from app.api.velociraptor import memory_collection as memory_collection_api
from app.api.velociraptor import forensic_triage as forensic_triage_collection_api

# Line 53-64: Router Registration
app.include_router(memory_collection_api.router)           # → /api/memory-collection/*
app.include_router(forensic_triage_collection_api.router)  # → /api/forensic-triage-collection/*
app.include_router(dashboard_api.router)                   # → /api/analyses, /api/stats
app.include_router(artifact_management_api.router)         # → /api/artifact-management/*

# Line 1626-1629: Additional routers
app.include_router(malware_router)                         # → /api/malware/*
app.include_router(progress_router)                        # → /api/forensic-triage/*
```

---

## 🔍 หมวด Triage Analysis (การวิเคราะห์เบื้องต้น)

**ไฟล์ที่เกี่ยวข้อง:** `api.py` (Direct endpoints)
**Frontend Components:** `TriageAnalysis.jsx`, `ClientContext.jsx`, `ProcessTreeFromFile.jsx`
หมวดนี้เป็นหัวใจหลักของระบบ ใช้สำหรับวิเคราะห์เครื่องปลายทายผ่าน Velociraptor MCP

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/` | Root endpoint สำหรับทดสอบการเชื่อมต่อ | Health check ทั่วไป |
| **GET** | `/health` | เช็คสถานะสุขภาพระบบ | System health monitor |
| **GET** | `/api/triage/available-clients` | ดึงรายการ Client ทั้งหมดที่มีในระบบ | Dropdown เลือกเครื่องใน Triage |
| **GET** | `/api/triage/available-hostnames` | ดึงรายชื่อ Hostname ทั้งหมด | Search dropdown |
| **GET** | `/api/triage/client-info/{hostname}` | ดึงข้อมูล Client ตาม Hostname | Client info display |
| **POST** | `/api/triage/search-client` | ค้นหา Client ด้วย Hostname/IP | Search functionality |
| **POST** | `/api/triage/generic-client-info` | ดึงข้อมูลฮาร์ดแวร์/ซอฟต์แวร์เจาะลึก (Generic.Client.Info) | System Info เชิงลึก |
| **POST** | `/api/triage/analyze` | **[Core]** สั่งรัน Triage Tools (pslist, netstat, etc.) | ปุ่ม "Start Analysis" |
| **GET** | `/api/triage/clients` | ดึงรายการ Client ทั้งหมดแบบละเอียด | Client list view |
| **GET** | `/api/feature-flags` | ดึงค่า Feature Flags (เช่น ENABLE_YARA_GLOB_SCAN) | Toggle ฟีเจอร์ต่างๆ |
| **GET** | `/api/triage/results/{client_id}` | ดึงผลลัพธ์การวิเคราะห์ล่าสุด | แสดงผลใน TriageAnalysis |
| **DELETE** | `/api/triage/results/{client_id}` | ลบผลลัพธ์ที่บันทึกไว้ | ปุ่ม Clear Results |
| **POST** | `/api/triage/stop/{client_id}` | หยุดการวิเคราะห์ที่กำลังทำงานอยู่ | ปุ่ม Stop/Cancel |
| **GET** | `/api/triage/status` | เช็คสถานะระบบรวม | Status page |

#### Direct APIs (สำรอง - กรณี SSE ล้มเหลว)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/triage/available-clients-direct` | เรียก MCP โดยตรง (ไม่ใช้ SSE) | Fallback mechanism |
| **POST** | `/api/triage/search-client-direct` | ค้นหา Client แบบ direct | ClientContext provider |
| **GET** | `/api/triage/client-info-direct/{hostname}` | ดึง Client info แบบ direct | Fallback client lookup |
| **POST** | `/api/triage/generic-client-info-direct` | ดึง generic info แบบ direct | Fallback system info |

---

## 🗂️ หมวด Case Management (การจัดการคดีสืบสวน)

**ไฟล์ที่เกี่ยวข้อง:** `api.py` → `case_manager.py`
**Frontend Components:** `CasesList.jsx`, `CaseDetail.jsx`, `TriageAnalysis.jsx`
เป็นระบบจัดการวงจรชีวิตของคดีสืบสวน

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/cases` | สร้างคดีใหม่ | Form สร้างเคสใหม่ |
| **GET** | `/api/cases` | ดึงรายการคดีทั้งหมด (รองรับ filter by status) | หน้า CasesList |
| **GET** | `/api/cases/{case_id}` | ดูรายละเอียดคดี | หน้า CaseDetail |
| **PUT** | `/api/cases/{case_id}` | อัปเดตข้อมูลคดี | ฟอร์มแก้ไขคดี |
| **DELETE** | `/api/cases/{case_id}` | ลบคดี | ปุ่มลบคดี |
| **POST** | `/api/cases/{case_id}/clients` | เพิ่ม Client เข้าคดี | ฟอร์มเพิ่มเครื่อง |
| **GET** | `/api/cases/{case_id}/timeline` | ดึง Timeline ของคดี | Timeline tab |
| **GET** | `/api/cases/{case_id}/tool-results` | ดึงผลลัพธ์ Tools ทั้งหมด | Tool Results tab |
| **POST** | `/api/cases/{case_id}/notes` | เพิ่มโน้ตเข้าคดี | Notes form |
| **GET** | `/api/cases/{case_id}/notes` | ดึงโน้ตทั้งหมด | Notes tab |
| **POST** | `/api/cases/from-triage` | สร้างคดีจากผล Triage ปัจจุบัน | ปุ่ม "Save to Case" |
| **GET** | `/api/cases/{case_id}/statistics` | ดึงสถิติของคดี | Statistics section |

---

## 📂 หมวด File Operations (จัดการไฟล์)

**ไฟล์ที่เกี่ยวข้อง:** `api.py`
**Frontend Components:** `FileBrowser.jsx`, `TriageAnalysis.jsx`
ใช้สำหรับ VFS File Browser และดาวน์โหลดไฟล์ต่างๆ

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/files/list` | ดึงรายการไฟล์ใน Path ที่ระบุ | File Browser tree |
| **POST** | `/api/files/collect` | สั่งเก็บไฟล์จากเครื่องปลายทาง | ปุ่ม Collect File |
| **GET** | `/api/download/{client_id}/{flow_id}/{file_path}` | ดาวน์โหลดไฟล์ที่ collect แล้ว | Download link |
| **GET** | `/api/triage/velociraptor-download-url/{client_id}/{flow_id}` | ดึง Download URL จาก Velociraptor | Memory download button |
| **POST** | `/api/triage/create-memory-download/{client_id}/{flow_id}` | สร้าง download link สำหรับ Memory | Memory download |
| **GET** | `/api/triage/check-flow-status/{client_id}/{flow_id}` | เช็คสถานะ Flow | Status check |
| **GET** | `/api/vfs/download` | ดาวน์โหลดไฟล์ผ่าน VFS | VFS download |

---

## 📓 หมวด Notebooks (สมุดบันทึก VQL)

**ไฟล์ที่เกี่ยวข้อง:** `api.py` → `notebook_manager.py`
**Frontend Components:** `NotebookManager.jsx`
เหมือน Jupyter Notebook สำหรับ VQL

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/notebooks` | ดึงรายการ Notebook ทั้งหมด | Notebook list |
| **POST** | `/api/notebooks/get` | ดึงเนื้อหา Notebook | Notebook content |
| **POST** | `/api/notebooks/cell` | อัปเดต Cell | บันทึก cell |
| **POST** | `/api/notebooks/search` | ค้นหาใน Notebook | Search function |
| **POST** | `/api/notebooks/export` | Export Notebook | Export button |
| **POST** | `/api/notebooks/create` | สร้าง Notebook ใหม่ | Create form |
| **POST** | `/api/notebooks/add-cell` | เพิ่ม Cell ใหม่ | Add cell button |
| **POST** | `/api/notebooks/delete` | ลบ Notebook | Delete button |
| **POST** | `/api/notebooks/delete-cell` | ลบ Cell | Delete cell button |

---

## 🧠 หมวด Memory Collection (การเก็บ RAM)

**ไฟล์ที่เกี่ยวข้อง:** `memory_collection.py` (Prefix: `/api/memory-collection`)
**Frontend Components:** `MemoryCollection.jsx`, `AnalyticsDashboard.jsx`

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/memory-collection/client/{client_id}` | ดึงประวัติ Memory collection ของ Client | Client history table |
| **GET** | `/api/memory-collection/recent` | ดึงประวัติล่าสุดทั้งหมด | Recent collections list |
| **POST** | `/api/memory-collection/prepare-download` | เตรียมไฟล์ดาวน์โหลด (Background task) | Prepare download button |
| **GET** | `/api/memory-collection/prepare-download/status/{task_id}` | เช็คสถานะการเตรียมไฟล์ | Progress bar |
| **GET** | `/api/memory-collection/prepare-download/check-flow/{flow_id}` | เช็คสถานะจาก Flow ID | Status check |

---

## 💽 หมวด Forensic Triage Collection (เก็บ Disk/Artifact)

**ไฟล์ที่เกี่ยวข้อง:** `forensic_triage.py` (Prefix: `/api/forensic-triage-collection`)
**Frontend Components:** `DiskCollection.jsx`, `AnalyticsDashboard.jsx`
สำหรับ KAPE Files, Full Forensic Triage

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/forensic-triage-collection/recent` | ดึงประวัติ collection ล่าสุด | Recent collections |
| **GET** | `/api/forensic-triage-collection/client/{client_id}` | ดึงประวัติของ Client เฉพาะ | Client history |
| **POST** | `/api/forensic-triage-collection/prepare-download` | เตรียม download package | Prepare download |
| **GET** | `/api/forensic-triage-collection/prepare-download/status/{task_id}` | เช็คสถานะ download | Progress status |
| **GET** | `/api/forensic-triage-collection/prepare-download/check-flow/{flow_id}` | เช็คสถานะจาก Flow ID | Flow status |

---

## ⏳ หมวด Forensic Triage Progress (ติดตามสถานะแบบ Real-time)

**ไฟล์ที่เกี่ยวข้อง:** `forensic_triage_progress.py` (Prefix: `/api/forensic-triage`)
**Frontend Components:** `ForensicTriageProgress.jsx`, `forensic_triage_progress_frontend.js`

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/forensic-triage/start-tracking` | เริ่มติดตาม Flow | Start tracking |
| **GET** | `/api/forensic-triage/progress/{client_id}/{flow_id}` | ดึงความคืบหน้า (Percentage) | Progress bar (Polling) |
| **GET** | `/api/forensic-triage/state/{client_id}/{flow_id}` | ดึง state ปัจจุบัน | State display |
| **GET** | `/api/forensic-triage/active-flows` | ดึง Flow ที่กำลังทำงานอยู่ | Active flows list |
| **POST** | `/api/forensic-triage/prepare-download` | เตรียม download | Prepare download |
| **DELETE** | `/api/forensic-triage/state/{client_id}/{flow_id}` | ลบ state | Clear state |

---

## 📊 หมวด Dashboard Analytics (สถิติและวิเคราะห์)

**ไฟล์ที่เกี่ยวข้อง:** `dashboard.py` (Direct endpoints)
**Frontend Components:** `AnalyticsDashboard.jsx`

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/analyses` | ดึงรายการ Analysis ทั้งหมด | Analysis list |
| **GET** | `/api/analyses/{analysis_id}` | ดึง Analysis เฉพาะ | Analysis detail |
| **GET** | `/api/stats` | ดึงสถิติรวม | KPI cards |
| **GET** | `/api/timeline/{analysis_id}` | ดึง Timeline | Timeline view |

---

## 🛠️ หมวด Artifact Management (จัดการ Custom Artifacts)

**ไฟล์ที่เกี่ยวข้อง:** `artifact_management.py` (Prefix: `/api/artifact-management`)
**Frontend Components:** `ArtifactManagement.jsx`

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/artifact-management/clients` | ดึงรายการ Client | Client dropdown |
| **GET** | `/api/artifact-management/list` | ดึงรายการ Artifacts | Artifact list |
| **GET** | `/api/artifact-management/detail/{artifact_name}` | ดึงรายละเอียด Artifact | Artifact detail |
| **POST** | `/api/artifact-management/create` | สร้าง Artifact ใหม่ | Create form |
| **PUT** | `/api/artifact-management/update` | อัปเดต Artifact | Update form |
| **DELETE** | `/api/artifact-management/delete` | ลบ Artifact | Delete button |
| **POST** | `/api/artifact-management/execute` | สั่งรัน Artifact | Run button |
| **GET** | `/api/artifact-management/flow-status/{client_id}/{flow_id}` | เช็คสถานะ Flow | Status display |

---

## 🦠 หมวด Malware Download (ดาวน์โหลดมัลแวร์ตัวอย่าง)

**ไฟล์ที่เกี่ยวข้อง:** `malware_download.py` (Direct endpoints)
**Frontend Components:** `TriageAnalysis.jsx` (MalwareBazaar section)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/malware/download-sample` | ดาวน์โหลดตัวอย่างมัลแวร์จาก MalwareBazaar | Download button |
| **GET** | `/api/malware/samples` | ดึงรายการ samples | Samples list |

---

## 🔧 Linux Network Config APIs

**ไฟล์ที่เกี่ยวข้อง:** `api.py`
**Frontend Components:** `TriageAnalysis.jsx` (Linux Network Config section)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/triage/linux-network-config/prepare-download` | เตรียมดาวน์โหลด Network Config | ปุ่ม Download (multiple tools) |
| **GET** | `/api/triage/linux-network-config/prepare-download/status/{task_id}` | เช็คสถานะ | Progress bar |
| **GET** | `/api/triage/linux-network-config/prepare-download/check-flow/{flow_id}` | เช็คจาก Flow ID | Status check |

---

## 💡 สิ่งจำเป็นต้องรับทราบ สำหรับทีมพัฒนา

### 1. 🔐 Authentication Token
* API ทุกตัวถูกป้องกันด้วย `auth.require_authorization` (Role: `"dfir"`)
* ทุก request ต้องมี Header: `Authorization: Bearer <token>`
* หากไม่มี token จะได้ **401 Unauthorized**

### 2. 🖥️ Client ID Standardization
* ระบบ Velociraptor ไม่ใช้ Hostname/IP ตรงๆ แต่ใช้ `client_id` (เช่น `C.123456789`)
* **Flow มาตรฐาน:**
  1. เรียก `/api/triage/available-clients` หรือ `/api/triage/search-client`
  2. ได้ `client_id` มา
  3. ใช้ `client_id` กับ endpoints อื่นๆ ต่อ

### 3. ⏱️ Asynchronous & Polling
* งาน Memory Collection, Forensic Triage ใช้เวลานาน (10 วิ - ชั่วโมง)
* **Backend ไม่ใช้ Long-Polling** - จะคืน `flow_id` ทันที
* **Frontend ต้องทำ Polling:**
  ```javascript
  // เมื่อได้ flow_id กลับมา
  const interval = setInterval(() => {
    fetch(`/api/forensic-triage/progress/${client_id}/${flow_id}`)
      .then(res => res.json())
      .then(data => {
        updateProgressBar(data.percentage);
        if (data.completed) clearInterval(interval);
      });
  }, 2000); // Poll ทุก 2 วินาที
  ```

### 4. 📦 Response Patterns

**Success:**
```json
{
  "success": true,
  "message": "Operation completed",
  "data": { ... }
}
```

**Error:**
```json
{
  "success": false,
  "message": "Error description",
  "error": "Detailed error message"
}
```

**Collection History:**
```json
{
  "success": true,
  "collections": [
    {
      "client_id": "C.123456789",
      "hostname": "DESKTOP-ABC",
      "flow_id": "F.12345678",
      "artifact_name": "Windows.KapeFiles.Targets",
      "status": "COMPLETE",
      "create_time": 1678867200,
      "duration": 300,
      "total_bytes": 1073741824
    }
  ],
  "count": 1
}
```

### 5. 🔌 SSE Connection Fallback
* ระบบหลักใช้ SSE (Server-Sent Events) ติดต่อกับ MCP
* หาก SSE ล้มเหลว ให้ใช้ **Direct APIs** (suffix: `-direct`)
* Direct APIs จะเรียก gRPC โดยตรง

---

## 📚 เอกสารที่เกี่ยวข้อง

* [API_DOCUMENTATION.md](../API_DOCUMENTATION.md) - รายละเอียด API specs แบบละเอียด
* [ARCHITECTURE.md](../docs/ARCHITECTURE.md) - สถาปัตยกรรมระบบ
* [README.md](../README.md) - วิธีการติดตั้งและใช้งาน

---

## 📊 สรุปจำนวน Endpoints

| Module | Endpoints | Prefix |
|--------|-----------|--------|
| api.py (main) | 40+ | หลากหลาย |
| memory_collection.py | 5 | `/api/memory-collection/*` |
| forensic_triage.py | 5 | `/api/forensic-triage-collection/*` |
| forensic_triage_progress.py | 6 | `/api/forensic-triage/*` |
| dashboard.py | 4 | `/api/analyses`, `/api/stats` |
| artifact_management.py | 8 | `/api/artifact-management/*` |
| malware_download.py | 2 | `/api/malware/*` |
| **TOTAL** | **~70 endpoints** | |

---

**เอกสาร Version:** 1.0
**Last Updated:** 2026-03-16
**Maintained By:** Development Team
