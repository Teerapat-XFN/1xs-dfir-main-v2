# Timeline Builder Feature

## ภาพรวม

Timeline Builder เป็นฟีเจอร์ที่รวบรวมข้อมูล datetime จากเครื่องมือวิเคราะห์ต่างๆ และสร้างเป็น timeline แสดงลำดับเหตุการณ์

## Datetime Fields สำหรับแต่ละ Tool

| Tool | Primary Field | Alternative Fields |
|------|--------------|-------------------|
| **Netstat** | `Timestamp` | TimeStamp, timestamp |
| **Schedule Tasks** | `Mtime` | ModificationTime, ModTime, LastModified, CreationTime |
| **Amcache** | `KeyMTime` | LastModified, ModTime, CreationTime, CompileTime |
| **UserAssist** | `LastExecution` | LastExecuted, LastRun, Timestamp |
| **ShimCache** | `ModificationTime` | ModTime, LastModified, LastWriteTime |
| **Prefetch** | `LastRunTimes` | LastExecuted, LastRun, CreationTime |
| **BAM** | `ExecutionTime` | LastExecuted, Timestamp |
| **Windows Event Logs** | `EventTime` | TimeCreated, SystemTime, Timestamp |
| **Linux Process List** | `CreateTime` | StartTime, Timestamp |
| **Linux Netstat** | `Timestamp` | TimeStamp, timestamp |

## Automatic Timeline Generation

Timeline จะถูกสร้างโดยอัตโนมัติเมื่อรัน Triage Analysis และจะถูกบันทึกเป็น:
1. **ไฟล์ JSON แยกต่างหาก**: `triage_results/timeline_<client_id>_<timestamp>.json`
2. **ส่วนหนึ่งใน Analysis Results**: ภายใต้ key `timeline`

## โครงสร้างข้อมูล Timeline JSON

```json
{
  "client_id": "C.d08ff69ae98dc0c2",
  "generated_at": "2025-10-06T14:45:30.123456",
  "total_events": 1250,
  "events": [
    {
      "timestamp": "2025-10-05T18:30:15",
      "timestamp_unix": 1728154215,
      "tool_name": "windows_eventlogs_rdp_auth",
      "icon": "🖥️",
      "priority": "high",
      "event_type": "rdp_authentication",
      "title": "RDP Logon: Administrator",
      "description": "RDP authentication from 192.168.1.100",
      "details": {
        "eventid": 4624,
        "targetuser": "Administrator",
        "ipaddress": "192.168.1.100",
        "logontype": "10",
        "computer": "DESKTOP-ABC123"
      }
    },
    {
      "timestamp": "2025-10-05T18:25:42",
      "timestamp_unix": 1728153942,
      "tool_name": "prefetch",
      "icon": "⚡",
      "priority": "high",
      "event_type": "execution",
      "title": "Prefetch: mimikatz.exe",
      "description": "C:\\Users\\Admin\\Downloads\\mimikatz.exe (Run count: 3)",
      "details": {
        "path": "C:\\Users\\Admin\\Downloads\\mimikatz.exe",
        "runcount": 3,
        "hash": "AB12CD34"
      }
    }
  ],
  "summary": {
    "earliest_event": "2025-09-15T08:30:00",
    "latest_event": "2025-10-06T14:30:00",
    "event_types": [
      "rdp_authentication",
      "execution",
      "powershell_execution",
      "log_clearing",
      "network_connection"
    ],
    "tools_used": [
      "windows_eventlogs_rdp_auth",
      "prefetch",
      "windows_eventlogs_powershell_scriptblock",
      "windows_eventlogs_cleared",
      "netstat"
    ]
  }
}
```

## Event Types

| Event Type | Description | Tools |
|-----------|-------------|-------|
| `network_connection` | การเชื่อมต่อเครือข่าย | netstat, linux_netstat |
| `scheduled_task` | งานที่ตั้งเวลาไว้ | scheduled_tasks |
| `execution` | การรันโปรแกรม | amcache, prefetch, bam |
| `user_activity` | กิจกรรมของผู้ใช้ | userassist |
| `file_access` | การเข้าถึงไฟล์ | shimcache |
| `log_clearing` | การลบ logs | windows_eventlogs_cleared |
| `rdp_authentication` | RDP login | windows_eventlogs_rdp_auth |
| `powershell_execution` | การรัน PowerShell | windows_eventlogs_powershell_scriptblock |
| `powershell_module` | โหลด PowerShell module | windows_eventlogs_powershell_module |
| `explicit_logon` | Explicit credential use | windows_eventlogs_explicit_logon |
| `kerberoasting` | Kerberos attack | windows_eventlogs_kerberoasting |
| `log_modification` | แก้ไข log configuration | windows_eventlogs_modifications |
| `scheduled_task_event` | Scheduled task events | windows_eventlogs_scheduled_tasks |
| `dhcp_activity` | DHCP events | windows_eventlogs_dhcp |
| `evtx_event` | General event logs | windows_eventlogs_evtx |
| `evtx_hunt` | Hunted events | windows_eventlogs_evtxhunter |
| `process_start` | เริ่ม process | linux_pslist |

## Priority Levels

- **critical**: ภัยคุกคามร้ายแรงที่สุด (เช่น Kerberoasting)
- **high**: ภัยคุกคามสูง (เช่น Log clearing, Explicit logon, PowerShell execution)
- **medium**: ภัยคุกคามปานกลาง (เช่น Program execution, RDP auth)
- **low**: ภัยคุกคามต่ำ (เช่น DHCP events)

## การแสดงผลใน Web Interface

Timeline จะแสดงอัตโนมัติใน **Triage Analysis** page โดย:

1. **Timeline Component** (`src/components/Timeline.jsx`):
   - แสดง events เรียงตามเวลา
   - กรองตาม Event Type
   - กรองตามช่วงเวลา (1h, 6h, 24h, 7d, 30d, all time)
   - แสดงรายละเอียดแต่ละ event
   - Color coding ตาม priority

2. **Features**:
   - 🎨 Color-coded timeline dots ตาม priority
   - 📊 Summary statistics
   - 🔍 Filtering options
   - 📱 Responsive design
   - ⚡ Animation effects

## ตัวอย่างการใช้งาน

### 1. ผ่าน Triage Analysis (Automatic)

Timeline จะถูกสร้างอัตโนมัติเมื่อรัน triage analysis:

```bash
# เริ่ม API server
cd velociraptor_agent
python velociraptor_api.py

# Timeline จะถูกสร้างอัตโนมัติเมื่อ analysis เสร็จสิ้น
```

### 2. สร้าง Timeline แบบ Manual

```python
from timeline_builder import create_timeline

# สร้าง timeline จาก analysis results
timeline_data = create_timeline(
    client_id="C.d08ff69ae98dc0c2",
    analysis_results=results,
    output_dir="triage_results"
)

print(f"Timeline events: {timeline_data['total_events']}")
print(f"Timeline file: {timeline_data['timeline_file']}")
```

### 3. ใช้ TimelineBuilder Class

```python
from timeline_builder import TimelineBuilder

# สร้าง timeline builder instance
builder = TimelineBuilder(
    client_id="C.d08ff69ae98dc0c2",
    output_dir="triage_results"
)

# Build timeline จาก analysis results
timeline_events = builder.build_timeline(analysis_results)

# บันทึก timeline
timeline_file = builder.save_timeline(timeline_events)

print(f"Timeline saved to: {timeline_file}")
print(f"Total events: {len(timeline_events)}")
```

## การอ่านไฟล์ Timeline

```python
import json

# อ่าน timeline file
with open("triage_results/timeline_C.d08ff69ae98dc0c2_20251006_144530.json", "r") as f:
    timeline_data = json.load(f)

# แสดงข้อมูลสรุป
print(f"Total events: {timeline_data['total_events']}")
print(f"Event types: {timeline_data['summary']['event_types']}")
print(f"Time range: {timeline_data['summary']['earliest_event']} to {timeline_data['summary']['latest_event']}")

# วนลูปดู events
for event in timeline_data['events'][:10]:  # แสดง 10 events แรก
    print(f"{event['timestamp']} - {event['title']}")
```

## Datetime Parsing

Timeline Builder รองรับหลายรูปแบบ datetime:

1. **ISO 8601**: `2025-10-06T14:30:15Z`, `2025-10-06T14:30:15.123456Z`
2. **Standard formats**: `2025-10-06 14:30:15`, `2025-10-06`
3. **Unix timestamps**: `1728154215` (seconds), `1728154215000` (milliseconds)
4. **datetime objects**: Python datetime objects

## Error Handling

Timeline Builder จะ:
- ⏩ ข้าม events ที่ไม่มี datetime ที่ valid
- 📝 Log warnings สำหรับ datetime ที่ parse ไม่ได้
- ✅ ดำเนินการต่อแม้เจอ errors บางส่วน
- 🔄 ใช้ alternative datetime fields ถ้า primary field ไม่พบ

## API Response Structure

```json
{
  "status": "success",
  "message": "Analysis completed",
  "data": {
    "pslist": [...],
    "netstat": [...],
    "windows_eventlogs_rdp_auth": [...],
    "timeline": {
      "events": [...],
      "total_events": 1250,
      "timeline_file": "triage_results/timeline_C.d08ff69ae98dc0c2_20251006_144530.json",
      "summary": {
        "earliest_event": "2025-09-15T08:30:00",
        "latest_event": "2025-10-06T14:30:00",
        "event_types": [...],
        "tools_used": [...]
      }
    },
    "ai_analysis": {...},
    "analysis_info": {...}
  }
}
```

## Notes

1. Timeline events จะถูกเรียงลำดับจาก **ล่าสุดไปเก่าสุด** (newest first)
2. Events จะถูกกรองอัตโนมัติโดยไม่รวม events ที่ไม่มี valid timestamp
3. Timeline file จะถูกบันทึกใน `triage_results/` directory
4. แต่ละ analysis run จะสร้าง timeline file ใหม่พร้อม timestamp
5. Frontend Timeline component จะอ่านข้อมูลจาก `analysis_results.timeline.events`
