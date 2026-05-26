# 1XS-DFIR PostgreSQL Database Schema

## Overview

ระบบ Triage Analysis ใช้ PostgreSQL เป็น backend database สำหรับเก็บผลลัพธ์การวิเคราะห์ ข้อมูล client และ timeline events โดยใช้ SQLAlchemy 2.0 ORM ผ่าน AsyncSession

---

## Tables

### 1. `triage_analyses`

**หน้าที่:** เก็บ record หลักของการวิเคราะห์แต่ละครั้ง เมื่อผู้ใช้เลือก tools แล้วกด Run Analysis ในหน้า Triage > Analysis จะสร้าง 1 record ต่อ 1 การวิเคราะห์

| Column | Type | Constraints | คำอธิบาย |
|--------|------|-------------|----------|
| `id` | UUID | PK, auto-generated | Primary key |
| `client_id` | String | NOT NULL, indexed | Velociraptor client ID เช่น `C.1dacb68f8d6a6c22` |
| `hostname` | String | nullable | ชื่อ hostname ของเครื่อง |
| `os_type` | String | nullable | ระบบปฏิบัติการ เช่น `windows`, `linux` |
| `tools_selected` | JSON | nullable, default `[]` | รายชื่อ tools ที่ผู้ใช้เลือก เช่น `["netstat", "pslist", "shimcache"]` |
| `status` | String | NOT NULL, indexed | สถานะ: `completed`, `failed` |
| `results_file` | String | nullable | path ไฟล์ JSON ที่เก็บผลลัพธ์ เช่น `triage_results/triage_C.xxx_20260330_...json` |
| `results_json` | JSON | nullable | ผลลัพธ์ทั้งหมดเป็น JSON (tool_name → data) |
| `summary` | JSON | nullable, default `{}` | สรุปสถิติ: `tools_requested`, `tools_returned`, `tool_row_counts`, `total_rows` |
| `analysis_metadata` | JSON | nullable, default `{}` | ข้อมูลเพิ่มเติม: `date_filters`, `custom_params` |
| `created_at` | DateTime(tz) | NOT NULL, default UTC now | เวลาที่เริ่มวิเคราะห์ |
| `updated_at` | DateTime(tz) | NOT NULL, auto-update | เวลาที่อัพเดทล่าสุด |

**ใช้งานใน:**
- `db_saver.py` — สร้าง record เมื่อวิเคราะห์เสร็จ (background task)
- `api.py` — endpoint `GET /api/triage/clients` ดึงรายการ client ที่วิเคราะห์แล้ว, `GET /api/triage/results/{client_id}` ดึงผลลัพธ์ล่าสุด
- `dashboard.py` — endpoint `GET /api/dashboard/stats` นับสถิติ, `GET /api/dashboard/analyses` แสดงรายการ
- `dashboard_analytics.py` — endpoint `GET /api/dashboard/clients` severity scoring, `GET /api/dashboard/timeseries` trend

**หมายเหตุ:** Analyses ที่มีเฉพาะ auto-run tools (`windows_sys_programs`, `analysis_info`, `timeline`) จะถูกกรองออกจาก dashboard และ Analyzed Client list

---

### 2. `triage_tool_results`

**หน้าที่:** เก็บผลลัพธ์แยกรายตัวของแต่ละ tool ที่ถูกรันใน analysis หนึ่งครั้ง ตัวอย่างเช่น analysis หนึ่งรัน 5 tools จะสร้าง 5 records ใน table นี้

| Column | Type | Constraints | คำอธิบาย |
|--------|------|-------------|----------|
| `id` | UUID | PK, auto-generated | Primary key |
| `analysis_id` | UUID | FK → `triage_analyses.id`, NOT NULL, indexed | ลิงก์กลับไปยัง analysis หลัก (CASCADE DELETE) |
| `tool_name` | String | NOT NULL, indexed | ชื่อ tool เช่น `netstat`, `pslist`, `shimcache`, `windows_event_logs` |
| `row_count` | Integer | nullable | จำนวนแถว/record ที่ tool คืนกลับมา |
| `results_json` | JSON | nullable | ผลลัพธ์ของ tool เป็น JSON (array ของ records หรือ dict) |
| `results_summary` | Text | nullable | สรุปผลลัพธ์เป็นข้อความ |
| `status` | String | NOT NULL, default `completed` | `completed` (มีข้อมูล), `empty` (0 rows), `failed` (error) |
| `error_message` | Text | nullable | ข้อความ error กรณี status = `failed` |
| `executed_at` | DateTime(tz) | NOT NULL, default UTC now | เวลาที่ tool ถูกรัน |

**ใช้งานใน:**
- `db_saver.py` — สร้าง record ต่อ tool ใน loop (line 103-120)
- `dashboard.py` — `GET /api/dashboard/stats` นับ tool_usage, `GET /api/dashboard/analyses/{id}` แสดงรายละเอียด
- `dashboard_analytics.py` — `compute_severity()` คำนวณ severity จาก results_json ของแต่ละ tool
- `tool_analytics.py` — fallback hostname lookup จาก tool_name = `client_info`
- ใช้ subquery `_non_autorun_analysis_ids()` กรอง auto-run tools ออกจาก dashboard

**การกำหนด status:**
```
row_count > 0          → "completed"
row_count == 0         → "empty"
tool_data has error key → "failed"
```

---

### 3. `triage_timeline_events`

**หน้าที่:** เก็บ timeline events ที่ถูก extract จากผลลัพธ์ของ tool `timeline` ใช้สำหรับแสดง timeline view ในหน้า Dashboard

| Column | Type | Constraints | คำอธิบาย |
|--------|------|-------------|----------|
| `id` | UUID | PK, auto-generated | Primary key |
| `analysis_id` | UUID | FK → `triage_analyses.id`, NOT NULL, indexed | ลิงก์กลับไปยัง analysis (CASCADE DELETE) |
| `client_id` | String | NOT NULL, indexed | Velociraptor client ID |
| `tool_name` | String | nullable, indexed | ชื่อ tool ที่สร้าง event นี้ เช่น `pslist`, `netstat` |
| `event_timestamp` | DateTime(tz) | nullable, indexed | เวลาที่ event เกิดขึ้น |
| `event_type` | String | nullable | ประเภท event เช่น `process_create`, `file_write`, `registry_change` |
| `priority` | String | nullable | ระดับความสำคัญ: `critical`, `high`, `medium`, `low` |
| `title` | String | nullable | หัวข้อสั้นๆ ของ event |
| `description` | Text | nullable | รายละเอียด event |
| `details` | JSON | nullable | ข้อมูล event เต็มรูปแบบเป็น JSON |
| `tags` | JSON | nullable, default `[]` | tags สำหรับจัดกลุ่ม event |

**ใช้งานใน:**
- `db_saver.py` — extract จาก `results["timeline"]` ถ้ามี (line 122-142)
- `dashboard.py` — `GET /api/dashboard/timeline/{analysis_id}` แสดง timeline events

**การ extract fields:**
```python
tool_name       ← event["tool_name"] or event["source"]
event_timestamp ← event["timestamp"] or event["event_timestamp"]
event_type      ← event["event_type"] or event["type"]
```

---

### 4. `velociraptor_clients`

**หน้าที่:** เก็บข้อมูล Velociraptor client แบบ persist เพื่อไม่ต้อง query สดจาก Velociraptor server ทุกครั้ง ข้อมูลจะถูก upsert เมื่อผู้ใช้เลือก client ในหน้าต่างๆ

| Column | Type | Constraints | คำอธิบาย |
|--------|------|-------------|----------|
| `id` | UUID | PK, auto-generated | Primary key |
| `client_id` | String | UNIQUE, NOT NULL, indexed | Velociraptor client ID เช่น `C.1dacb68f8d6a6c22` |
| `hostname` | String | nullable, indexed | ชื่อ hostname |
| `fqdn` | String | nullable | Fully qualified domain name |
| `os_type` | String | nullable | ระบบปฏิบัติการ เช่น `windows` |
| `os_version` | String | nullable | เวอร์ชัน OS เช่น `10.0.14393` |
| `architecture` | String | nullable | สถาปัตยกรรม เช่น `amd64` |
| `platform` | String | nullable | Platform เช่น `windows` |
| `platform_family` | String | nullable | ครอบครัว platform เช่น `Standalone Workstation` |
| `kernel_version` | String | nullable | เวอร์ชัน kernel |
| `last_ip` | String | nullable | IP ล่าสุดที่เห็น |
| `last_seen_at` | DateTime(tz) | nullable | เวลาที่ client ติดต่อล่าสุด |
| `mac_addresses` | Text | nullable | MAC addresses คั่นด้วย comma |
| `client_info` | JSON | nullable | ข้อมูล Generic.Client.Info ดิบทั้งหมด |
| `created_at` | DateTime(tz) | NOT NULL, default UTC now | เวลาที่สร้าง record แรก |
| `updated_at` | DateTime(tz) | NOT NULL, auto-update | เวลาที่ upsert ล่าสุด |

**ใช้งานใน:**
- `client_saver.py` — 2 functions:
  - `upsert_client_basic()` — เรียกจาก `get_client_info_direct` endpoint (ข้อมูลพื้นฐาน)
  - `upsert_client_detailed()` — เรียกจาก `get_generic_client_info_direct` endpoint (ข้อมูลละเอียดจาก Generic.Client.Info)
- `api.py` — `GET /api/clients` แสดงรายการ clients, `GET /api/clients/{client_id}` ดึงข้อมูล client
- `tool_analytics.py` — fallback hostname lookup

**Upsert pattern:** ใช้ PostgreSQL `INSERT ... ON CONFLICT (client_id) DO UPDATE` อัพเดทเฉพาะ field ที่ไม่เป็น null เพื่อไม่ให้ overwrite ข้อมูลเดิม

---

## Relationships (ER Diagram)

```
velociraptor_clients
  └─ client_id (unique)

triage_analyses
  ├─ id (PK)
  ├─ client_id ──── (logical link to velociraptor_clients.client_id)
  │
  ├──< triage_tool_results
  │      └─ analysis_id (FK → triage_analyses.id, CASCADE DELETE)
  │
  └──< triage_timeline_events
         └─ analysis_id (FK → triage_analyses.id, CASCADE DELETE)
```

---

## Data Flow

```
User เลือก Client ในหน้า Triage > Analysis
  │
  ├─→ Frontend เรียก /api/triage/client-info-direct/{hostname}
  │     └─→ Backend: upsert_client_basic() → velociraptor_clients (background)
  │
  ├─→ Frontend เรียก /api/triage/generic-client-info-direct
  │     └─→ Backend: upsert_client_detailed() → velociraptor_clients (background)
  │
  └─→ User เลือก Tools แล้วกด Run Analysis
        │
        ├─→ Backend: รัน Velociraptor artifacts ผ่าน gRPC
        ├─→ บันทึกผลลัพธ์เป็น JSON file (triage_results/)
        └─→ save_triage_to_db() (background task):
              ├─→ INSERT triage_analyses        (1 record)
              ├─→ INSERT triage_tool_results    (N records, 1 per tool)
              └─→ INSERT triage_timeline_events (M records, from timeline tool)
```

---

## Auto-Run Filtering

เมื่อผู้ใช้เลือก client ระบบจะเรียก `windows_sys_programs` อัตโนมัติ ทำให้เกิด analysis record ที่ไม่ใช่การวิเคราะห์จริง

**AUTO_RUN_TOOLS:** `{"windows_sys_programs", "analysis_info", "timeline"}`

Dashboard และ Analyzed Client list จะกรอง analysis ที่มี **เฉพาะ** auto-run tools ออก โดยใช้ subquery:

```sql
-- analysis ที่มี tool result อย่างน้อย 1 ตัวที่ไม่ใช่ auto-run
SELECT analysis_id FROM triage_tool_results
WHERE tool_name NOT IN ('windows_sys_programs', 'analysis_info', 'timeline')
GROUP BY analysis_id
```

---

## Key Queries

| Endpoint | Query Pattern |
|----------|--------------|
| `GET /api/dashboard/stats` | COUNT + GROUP BY on `triage_analyses` filtered by non-auto-run |
| `GET /api/dashboard/stats` (OS) | GROUP BY `os_type` WHERE `os_type IS NOT NULL AND os_type != ''` |
| `GET /api/dashboard/stats` (tools) | COUNT on `triage_tool_results` GROUP BY `tool_name` |
| `GET /api/triage/clients` | Latest non-auto-run analysis per client_id, ORDER BY created_at DESC |
| `GET /api/triage/results/{id}` | Latest analysis + eager load tool_results, skip auto-run |
| `GET /api/dashboard/clients` | Latest analysis per client + severity scoring via `compute_severity()` |
| `GET /api/dashboard/timeseries` | `date_trunc()` aggregation by day/week/month |
