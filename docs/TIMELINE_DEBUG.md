# Timeline Debug Guide

## ปัญหา: ไม่พบข้อมูล timeline แสดงที่หน้า web interface

## ขั้นตอนการ Debug

### 1. ตรวจสอบว่า Backend สร้าง Timeline หรือไม่

#### วิธีที่ 1: ตรวจสอบจาก Log File

```bash
# ดู log ของ velociraptor agent
tail -f velociraptor_agent/velociraptor_agent_debug.log | grep -i timeline
```

ควรเห็น log เหล่านี้:
```
=== Creating Timeline ===
Processing timeline events from: netstat
Processing timeline events from: windows_eventlogs_rdp_auth
Timeline created with 150 events
Timeline saved to: triage_results/timeline_C.xxx_20251006_143000.json
```

#### วิธีที่ 2: ตรวจสอบไฟล์ Timeline ที่สร้าง

```bash
# ดูไฟล์ timeline ล่าสุด
ls -lht triage_results/timeline_*.json | head -n 1

# ดูเนื้อหาไฟล์
cat triage_results/timeline_C.xxx_20251006_143000.json | jq '.'
```

ไฟล์ควรมีโครงสร้างแบบนี้:
```json
{
  "client_id": "C.xxx",
  "generated_at": "2025-10-06T14:30:00",
  "total_events": 150,
  "events": [...],
  "summary": {...}
}
```

#### วิธีที่ 3: ใช้ Test Script

```bash
# Test Timeline Builder
python test_timeline_builder.py

# Test API Response
python test_api_timeline.py
```

### 2. ตรวจสอบว่า API ส่ง Timeline Data หรือไม่

#### ใช้ Browser Developer Tools

1. เปิด Developer Tools (F12)
2. ไปที่ tab **Network**
3. คลิก **Load Results** หรือ **Start Analysis**
4. ดู request ไปที่ `/api/triage/results/{client_id}`
5. ตรวจสอบ Response:

```json
{
  "status": "success",
  "data": {
    "pslist": [...],
    "netstat": [...],
    "timeline": {  // ← ตรงนี้ต้องมี
      "events": [...],
      "total_events": 150,
      "summary": {...}
    }
  }
}
```

#### ใช้ curl command

```bash
# Get list of clients
curl http://localhost:9001/api/triage/clients

# Get results for specific client
curl http://localhost:9001/api/triage/results/C.xxx | jq '.data.timeline'
```

### 3. ตรวจสอบ Frontend Console Logs

เปิด Browser Console (F12 > Console) และดู logs:

```javascript
// ควรเห็น logs เหล่านี้
Timeline: analysisResults keys: [..., "timeline", ...]
Using timeline data from backend: {events: Array(150), total_events: 150, ...}
```

ถ้าเห็น:
```javascript
Timeline: No analysisResults
// หรือ
Timeline: analysisResults keys: [...] // ไม่มี "timeline"
// หรือ
Extracting timeline from tool data...
```

แสดงว่า timeline data ไม่ถูกส่งมาจาก backend

### 4. ตรวจสอบ Timeline Component

ดูว่า Timeline component ได้รับข้อมูลหรือไม่:

```javascript
// เพิ่ม log ใน Timeline.jsx
console.log('analysisResults:', analysisResults);
console.log('timeline:', analysisResults?.timeline);
console.log('timeline events:', analysisResults?.timeline?.events);
```

### 5. แก้ปัญหาที่พบบ่อย

#### ปัญหา 1: Backend ไม่สร้าง Timeline

**สาเหตุ:**
- ไม่มีข้อมูลที่มี datetime fields
- Error ใน timeline_builder.py
- ไม่ได้ import TimelineBuilder

**วิธีแก้:**
```bash
# ตรวจสอบ log
grep "Error creating timeline" velociraptor_agent/velociraptor_agent_debug.log

# ตรวจสอบว่า import ถูกต้อง
grep "from timeline_builder import" velociraptor_agent/velociraptor_agent.py
```

#### ปัญหา 2: API ไม่ส่ง Timeline Data

**สาเหตุ:**
- Timeline data ไม่ถูก serialize
- JSON serialization error

**วิธีแก้:**
```python
# ตรวจสอบ json_serializer.py
# ตรวจสอบว่า timeline data ถูก handle ถูกต้อง
```

#### ปัญหา 3: Frontend ไม่แสดง Timeline

**สาเหตุ:**
- Timeline component ไม่ได้รับ analysisResults
- Timeline data format ไม่ตรง
- Timeline component ถูก hide ด้วย CSS

**วิธีแก้:**

ตรวจสอบ TriageAnalysis.jsx:
```jsx
{/* Timeline Section */}
{analysisResults && (
  <div className="timeline-section">
    <Timeline analysisResults={analysisResults} />
  </div>
)}
```

ตรวจสอบ Timeline.css:
```css
.timeline-section {
  display: block; /* ไม่ใช่ display: none */
}
```

### 6. ตรวจสอบ Timeline Data Structure

Timeline events จาก backend ต้องมี fields เหล่านี้:

```javascript
{
  "timestamp": "2025-10-05T18:30:15",  // ISO string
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
    ...
  }
}
```

Frontend จะแปลงเป็น:
```javascript
{
  "timestamp": Date object,
  "type": "rdp_authentication",  // จาก event_type
  "icon": "🖥️",
  "title": "RDP Logon: Administrator",
  "description": "RDP authentication from 192.168.1.100",
  "source": "Windows Eventlogs Rdp Auth",  // จาก tool_name
  "details": {...},
  "priority": "high"
}
```

### 7. Force Refresh Data

ลองทำการวิเคราะห์ใหม่:

1. ลบ cache และ results เก่า:
```bash
rm -rf triage_results/triage_*.json
rm -rf triage_results/timeline_*.json
```

2. รัน analysis ใหม่:
   - เลือก client
   - เลือก tools (ต้องเลือกอย่างน้อย 1 tool ที่มี datetime data)
   - คลิก Start Analysis

3. ตรวจสอบ console logs

### 8. ตัวอย่างการ Debug แบบเต็ม

```bash
# 1. เริ่ม API server
cd velociraptor_agent
python velociraptor_api.py

# 2. ใน terminal อื่น - ดู logs
tail -f velociraptor_agent_debug.log

# 3. รัน analysis ผ่าน web interface

# 4. ตรวจสอบผลลัพธ์
ls -lht triage_results/timeline_*.json | head -n 1
python test_api_timeline.py

# 5. ตรวจสอบ browser console
# F12 > Console tab
```

## ผลลัพธ์ที่ควรเห็น

### Backend Log:
```
=== Creating Timeline ===
Processing timeline events from: netstat
Processing timeline events from: windows_eventlogs_rdp_auth
Processing timeline events from: prefetch
Timeline created with 150 events
Timeline saved to: triage_results/timeline_C.xxx_20251006_143000.json
```

### Browser Console:
```javascript
Timeline: analysisResults keys: ["pslist", "netstat", "timeline", "ai_analysis", ...]
Using timeline data from backend: {events: Array(150), total_events: 150, summary: {...}}
```

### Web Interface:
- เห็น section "🕐 Activity Timeline"
- เห็น "📊 Total Events: 150"
- เห็น timeline events เรียงตามวันที่
- มี filter options (Event Type, Time Range)

## ติดต่อสอบถาม

ถ้ายังพบปัญหา ให้เก็บข้อมูลเหล่านี้:

1. Backend logs: `velociraptor_agent_debug.log`
2. Timeline files: `ls -la triage_results/timeline_*.json`
3. API response: `curl http://localhost:9001/api/triage/results/C.xxx`
4. Browser console logs (screenshot)
5. Network tab จาก Developer Tools (screenshot)
