# API Mapping - Triage > Analysis Page

> **สรุป API ทั้งหมดที่ถูกเรียกใช้ในหน้า Triage > Analysis** พร้อม Map เข้ากับ Function/Action ใน Frontend

**Last Updated:** 2026-03-30
**Route:** `/analysis`
**Frontend Component:** `TriageAnalysis.jsx`
**Backend Files:** `api.py` (Direct endpoints), `malware_download.py`

---

## 1. Client Discovery & Search

API สำหรับค้นหาและดึงข้อมูล Client จาก Velociraptor

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/triage/available-clients?online_only=true` | ดึงรายการ Client ที่ online อยู่ | `fetchOnlineClients()` | Component mount (useEffect) |
| **GET** | `/api/triage/clients` | ดึงรายการ Client ที่เคยวิเคราะห์แล้ว | `loadAnalyzedClients()` | Component mount (useEffect) |
| **POST** | `/api/triage/search-client` | ค้นหา Client ด้วย Hostname | `handleSearchClientByHostname()` | ปุ่ม Search / กรอก Hostname |
| **GET** | `/api/triage/client-info/{hostname}` | ดึงข้อมูล Client ตาม Hostname (ผ่าน MCP) | `handleSearchClientByHostname()` (internal) | หลัง search client สำเร็จ |
| **POST** | `/api/triage/generic-client-info` | ดึงข้อมูล Generic.Client.Info artifact เชิงลึก | `handleSearchClientByHostname()` (internal) | หลัง search client สำเร็จ |

**Request/Response ที่สำคัญ:**

```javascript
// POST /api/triage/search-client
Request:  { hostname: "DESKTOP-ABC" }
Response: { success: true, client: { client_id, hostname, OSType, ... }, client_info_full: {...} }

// POST /api/triage/generic-client-info
Request:  { client_id: "C.123456789" }
Response: { success: true, saved_to: "path", data: {...} }
```

---

## 2. Core Analysis (หัวใจหลัก)

API สำหรับสั่งรันและจัดการ Triage Analysis

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/triage/analyze` | **[Core]** สั่งรัน Triage Tools (pslist, netstat, etc.) | `handleAnalyze()` | ปุ่ม "Start Analysis" |
| **POST** | `/api/triage/stop/{client_id}` | หยุดการวิเคราะห์ที่กำลังทำงานอยู่ | `handleStop()` | ปุ่ม "Stop/Cancel" |
| **GET** | `/api/triage/results/{client_id}` | ดึงผลลัพธ์การวิเคราะห์ที่บันทึกไว้ | `handleLoadResults()` | คลิกเลือก Client ที่เคยวิเคราะห์ |
| **DELETE** | `/api/triage/results/{client_id}` | ลบผลลัพธ์การวิเคราะห์ | `handleDeleteResults()` | ปุ่ม "Delete Results" |

**Request/Response ที่สำคัญ:**

```javascript
// POST /api/triage/analyze
Request: {
  client_id: "C.123456789",
  hostname: "DESKTOP-ABC",
  selected_tools: ["pslist", "netstat", "autoruns", ...],
  custom_params: { ... },
  tool_date_filters: { ... }
}
Response: { data: { ...analysis_results } }

// รองรับ AbortController สำหรับยกเลิก request
```

---

## 3. Feature Flags

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/feature-flags` | ดึงค่า Feature Flags (เช่น ENABLE_YARA_GLOB_SCAN) | `loadFeatureFlags()` | Component mount (useEffect) |

---

## 4. Case Management (บันทึกผลเข้าคดี)

API สำหรับบันทึกผล Triage เข้า Case

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/cases?status=active` | ดึงรายการ Case ที่ active สำหรับ dropdown | `handleOpenSaveToCaseDialog()` | เปิด Dialog "Save to Case" |
| **POST** | `/api/cases/from-triage` | บันทึกผลวิเคราะห์เข้า Case (ใหม่หรือที่มีอยู่) | `handleSaveToCase()` | ปุ่ม "Save" ใน Dialog |

**Request/Response ที่สำคัญ:**

```javascript
// POST /api/cases/from-triage
Request: {
  case_id: "existing-case-id",     // optional - ถ้าเลือก case ที่มีอยู่
  case_name: "New Case Name",      // optional - ถ้าสร้างใหม่
  client_id: "C.123456789",
  hostname: "DESKTOP-ABC",
  analysis_data: { ...results },
  priority: "high"
}
Response: { success: true, case: { case_id, case_name, ... } }
```

---

## 5. Malware Analysis (MalwareBazaar)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/malware/download-sample` | ดาวน์โหลดตัวอย่างมัลแวร์จาก MalwareBazaar | `handleSubmitToAnalysis()` | ปุ่ม "Submit to Analysis" (จาก process ที่น่าสงสัย) |

**Request/Response ที่สำคัญ:**

```javascript
// POST /api/malware/download-sample
Request: {
  file_hash: "sha256_hash",
  client_id: "C.123456789",
  hostname: "DESKTOP-ABC",
  process_name: "suspicious.exe",
  process_pid: 1234
}
Response: { success: true, filename: "sample.zip", filepath: "/path/to/file", file_size: 12345 }
```

---

## 6. Velociraptor Download (Memory Dump)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/triage/velociraptor-download-url/{client_id}/{flow_id}` | ดึง Download URL สำหรับ Memory Dump | `handleGetDownloadLink()` (MemoryDownloadButton) | ปุ่ม "Get Download Link" |

---

## 7. Linux Artifact Download (Prepare & Poll Pattern)

API สำหรับดาวน์โหลด Artifact ของ Linux - ใช้ **Prepare-Poll-Download Pattern**:
1. `POST prepare-download` -> ได้ `task_id`
2. `GET status/{task_id}` -> Poll ทุก 2 วินาที (สูงสุด 60 ครั้ง)
3. เมื่อ `status: completed` -> เรียก `/api/vfs/download` เพื่อดาวน์โหลดไฟล์

### 7.1 Network Config

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/triage/linux-network-config/prepare-download` | เตรียมดาวน์โหลด Network Config | `handlePrepareDownload()` | ปุ่ม Download ใน Network Config section |
| **GET** | `/api/triage/linux-network-config/prepare-download/status/{task_id}` | เช็คสถานะการเตรียมไฟล์ | `pollDownloadStatus()` | Polling อัตโนมัติ (2s interval) |

### 7.2 Command History

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/triage/linux-command-history/prepare-download` | เตรียมดาวน์โหลด Command History | `handlePrepareDownload()` | ปุ่ม Download ใน Command History section |
| **GET** | `/api/triage/linux-command-history/prepare-download/status/{task_id}` | เช็คสถานะการเตรียมไฟล์ | `pollCommandHistoryDownloadStatus()` | Polling อัตโนมัติ (2s interval) |

### 7.3 SysConfig / UserConfig / Autoruns / Syslogs (Reuse Endpoint)

> **หมายเหตุ:** Section เหล่านี้ใช้ endpoint เดียวกันกับ Network Config (`/api/triage/linux-network-config/prepare-download`) แต่แยก Function กัน

| Section | Function Prepare | Function Poll | หน้าที่ |
| :--- | :--- | :--- | :--- |
| **SysConfig** | `handlePrepareDownload()` | `pollSysConfigDownloadStatus()` | ดาวน์โหลด System Configuration |
| **UserConfig** | `handlePrepareDownload()` | `pollUserConfigDownloadStatus()` | ดาวน์โหลด User Configuration |
| **Autoruns** | `handlePrepareDownload()` | `pollAutorunDownloadStatus()` | ดาวน์โหลด Autorun Items |
| **Syslogs** | `handlePrepareDownload()` | `pollSyslogsDownloadStatus()` | ดาวน์โหลด System Logs |

### 7.4 VFS File Download (ตัวดาวน์โหลดไฟล์จริง)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | Function ที่เรียกใช้ | UI Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **GET** | `/api/vfs/download?path={vfsPath}` | ดาวน์โหลดไฟล์จริงจาก VFS | `handleDownload()` | หลัง prepare สำเร็จ (status: completed) |

---

## 8. Direct APIs (Fallback - กรณี SSE ล้มเหลว)

API สำรองที่เรียก gRPC โดยตรง (ไม่ผ่าน SSE/MCP)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | เป็น Fallback ของ |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/triage/available-clients-direct` | ดึง Client list แบบ direct | `/api/triage/available-clients` |
| **POST** | `/api/triage/search-client-direct` | ค้นหา Client แบบ direct | `/api/triage/search-client` |
| **GET** | `/api/triage/client-info-direct/{hostname}` | ดึง Client info แบบ direct | `/api/triage/client-info/{hostname}` |
| **POST** | `/api/triage/generic-client-info-direct` | ดึง Generic info แบบ direct | `/api/triage/generic-client-info` |

---

## สรุปจำนวน Endpoints

| หมวด | Endpoints | Prefix |
|-------|-----------|--------|
| Client Discovery & Search | 5 | `/api/triage/*` |
| Core Analysis | 4 | `/api/triage/*` |
| Feature Flags | 1 | `/api/feature-flags` |
| Case Management | 2 | `/api/cases/*` |
| Malware Analysis | 1 | `/api/malware/*` |
| Velociraptor Download | 1 | `/api/triage/*` |
| Linux Network Config Download | 2 | `/api/triage/linux-network-config/*` |
| Linux Command History Download | 2 | `/api/triage/linux-command-history/*` |
| VFS File Download | 1 | `/api/vfs/*` |
| Direct APIs (Fallback) | 4 | `/api/triage/*-direct` |
| **TOTAL** | **23 unique endpoints** | |

---

## Polling Pattern (สำคัญ)

หน้านี้ใช้ Polling Pattern สำหรับ Prepare-Download ทุกตัว:

```javascript
// 1. เริ่มเตรียมไฟล์
const res = await fetch(`${API_URL}/api/triage/linux-network-config/prepare-download`, {
  method: 'POST',
  body: JSON.stringify({ client_id, flow_id })
});
const { task_id } = await res.json();

// 2. Poll สถานะทุก 2 วินาที (สูงสุด 60 ครั้ง = 2 นาที)
const interval = setInterval(async () => {
  const status = await fetch(`${API_URL}/api/triage/linux-network-config/prepare-download/status/${task_id}`);
  const data = await status.json();

  if (data.status === 'completed') {
    clearInterval(interval);
    // 3. ดาวน์โหลดไฟล์
    window.open(`${API_URL}/api/vfs/download?path=${encodeURIComponent(data.download_info.vfs_path)}`);
  } else if (data.status === 'failed') {
    clearInterval(interval);
    showError(data.error);
  }
}, 2000);
```

---

## AbortController (Cancel Analysis)

หน้านี้รองรับการยกเลิก Analysis ผ่าน AbortController:

```javascript
const controller = new AbortController();
fetch(`${API_URL}/api/triage/analyze`, {
  method: 'POST',
  signal: controller.signal,  // ใช้ signal เพื่อยกเลิก
  body: JSON.stringify({ client_id, hostname, selected_tools, ... })
});

// เมื่อกด Stop
controller.abort();                                          // ยกเลิก request ฝั่ง frontend
fetch(`${API_URL}/api/triage/stop/${client_id}`, { method: 'POST' }); // แจ้ง backend หยุด
```

---

**เอกสาร Version:** 1.0
**Last Updated:** 2026-03-30
**Maintained By:** Development Team
