# Forensic Triage Progress Integration Guide

## วิธี Integrate Progress Bar เข้ากับ TriageAnalysis Component

### ขั้นตอนที่ 1: Import Component

เพิ่ม import ที่ด้านบนของไฟล์ `src/components/TriageAnalysis.jsx`:

```jsx
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import ProcessTreeVisualization from './ProcessTreeVisualization';
import ProcessTreeFromFile from './ProcessTreeFromFile';
import Timeline from './Timeline';
import './TriageAnalysis.css';

// เพิ่มบรรทัดนี้
import { ForensicTriageProgressContainer, startForensicTriageTracking } from './ForensicTriageProgress';
```

### ขั้นตอนที่ 2: เพิ่ม State สำหรับ Progress Tracking

ในฟังก์ชัน `TriageAnalysis()` เพิ่ม state:

```jsx
const TriageAnalysis = () => {
  const [clientId, setClientId] = useState('');
  const [selectedTools, setSelectedTools] = useState([]);
  // ... existing states

  // เพิ่ม states เหล่านี้
  const [activeForensicFlows, setActiveForensicFlows] = useState([]);

  // ... rest of component
```

### ขั้นตอนที่ 3: เพิ่ม Event Listener สำหรับ Progress

เพิ่ม useEffect เพื่อรับ events จาก progress tracker:

```jsx
// เพิ่ม useEffect นี้หลัง existing useEffects
useEffect(() => {
  // Listen for forensic triage start events
  const handleForensicTriageStart = (event) => {
    const { clientId, flowId, hostname } = event.detail;

    setActiveForensicFlows(prev => {
      const exists = prev.find(f => f.clientId === clientId && f.flowId === flowId);
      if (!exists) {
        return [...prev, { clientId, flowId, hostname }];
      }
      return prev;
    });
  };

  window.addEventListener('forensic-triage-start', handleForensicTriageStart);

  return () => {
    window.removeEventListener('forensic-triage-start', handleForensicTriageStart);
  };
}, []);
```

### ขั้นตอนที่ 4: แก้ไข handleAnalyze เพื่อเริ่ม Progress Tracking

แก้ไขฟังก์ชัน `handleAnalyze` ประมาณบรรทัด 730-745:

```jsx
if (response.ok) {
  console.log('Setting analysis results:', data.data);

  // Merge new results with existing results
  setAnalysisResults(prevResults => ({
    ...prevResults,
    ...data.data
  }));
  setSelectedClient(clientId);

  // ⭐ เพิ่มส่วนนี้: เริ่ม Progress Tracking สำหรับ Forensic Triage
  if (selectedTools.includes('forensic_triage') && data.data?.flow_id) {
    console.log('Starting forensic triage progress tracking...');

    // ดึง hostname จาก data หรือใช้ clientId
    const hostname = data.data?.hostname || clientId;

    // เริ่ม progress tracking
    startForensicTriageTracking(clientId, data.data.flow_id, hostname);
  }

  // ... rest of existing code (Installed Programs logging, etc.)
}
```

### ขั้นตอนที่ 5: เพิ่ม Progress Container ใน JSX

ในส่วน return ของ component ให้เพิ่ม Progress Container **ก่อน** Analysis Results section:

```jsx
return (
  <div className="triage-analysis-container">
    <h2 className="text-2xl font-bold mb-4">{t.triageAnalysisTitle}</h2>

    {/* Client Selection Section */}
    <div className="client-selection-section">
      {/* ... existing client selection code ... */}
    </div>

    {/* ⭐ เพิ่มส่วนนี้: Progress Bars Section */}
    {activeForensicFlows.length > 0 && (
      <div className="forensic-progress-section" style={{ marginBottom: '20px' }}>
        <ForensicTriageProgressContainer
          apiBaseUrl={API_BASE_URL}
        />
      </div>
    )}

    {/* Analysis Results Section */}
    {isAnalyzing && (
      <div className="analysis-status">
        {/* ... existing loading animation ... */}
      </div>
    )}

    {/* ... rest of existing JSX ... */}
  </div>
);
```

### ขั้นตอนที่ 6: อัพเดท Backend API

เพิ่ม progress tracking endpoints ใน backend:

```python
# ใน velociraptor_api.py หรือไฟล์ main API
from velociraptor_agent.forensic_triage_progress_api import router as progress_router

app = FastAPI()

# เพิ่ม router นี้
app.include_router(progress_router)
```

### ขั้นตอนที่ 7 (Optional): แก้ไข Backend Response

แก้ไข backend API response ให้ return flow_id เมื่อเริ่ม forensic triage:

```python
# ใน /api/triage/analyze endpoint
async def analyze_triage(request: TriageAnalysisRequest):
    # ... existing code ...

    if 'forensic_triage' in request.tools:
        # Start forensic triage collection
        result = await start_forensic_triage(client_id, tools, date_filters)

        # ⭐ ตรวจสอบให้แน่ใจว่า return flow_id
        return {
            "success": True,
            "data": {
                "flow_id": result.flow_id,  # สำคัญ!
                "hostname": client_hostname,
                # ... other data
            }
        }
```

## การทดสอบ

### 1. ทดสอบ Progress Bar แบบ Standalone

```bash
# เปิดไฟล์ test
open /Users/arsene/code/consolidate_web_sse_v2/velociraptor_agent/test_progress_standalone.html
```

### 2. ทดสอบ Backend API

```bash
# Start API server
cd /Users/arsene/code/consolidate_web_sse_v2/velociraptor_agent
/Users/arsene/code/velociraptor/env312/bin/python forensic_triage_progress_api.py

# ใน browser อื่น เปิด
http://localhost:8000/docs
```

### 3. ทดสอบบน Web UI จริง

1. เปิด Web UI: `http://localhost:3000` (หรือ port ที่ใช้งาน)
2. ไปที่ **Forensic > Triage > Analysis**
3. เลือก Client
4. เลือก **Forensic Triage Collection** tool
5. กดปุ่ม **Analyze**
6. ควรเห็น Progress Bar ปรากฏขึ้นทันที

## โครงสร้างไฟล์

```
src/
├── components/
│   ├── TriageAnalysis.jsx           # แก้ไขไฟล์นี้
│   ├── ForensicTriageProgress.jsx   # ไฟล์ใหม่ ✨
│   └── ForensicTriageProgress.css   # ไฟล์ใหม่ ✨
│
velociraptor_agent/
├── Forensic_Triage_Progress.py           # Backend logic
├── forensic_triage_progress_api.py       # FastAPI endpoints
└── test_progress_standalone.html         # Standalone test
```

## ฟีเจอร์ที่ได้

✅ **Real-time Progress Tracking**
- แสดง progress bar แบบ real-time
- อัพเดตทุก 3 วินาที
- แสดงเปอร์เซ็นต์, rows, bytes, duration

✅ **Persistent Across Refresh**
- Refresh หน้าแล้วยัง restore progress ได้
- เก็บ state ไว้ที่ backend

✅ **Multiple Concurrent Flows**
- รันหลาย forensic triage พร้อมกันได้
- แต่ละ flow มี progress bar แยก

✅ **Auto-Download**
- เมื่อเสร็จแล้ว auto-prepare download
- เปิด browser tab ดาวน์โหลดอัตโนมัติ
- ปิด tab หลัง download 3 วินาที

✅ **Error Handling**
- แสดง error message ชัดเจน
- ผู้ใช้สามารถ dismiss ได้

## สถานะต่างๆ

- **PENDING**: กำลังรอเริ่มต้น
- **RUNNING**: กำลังเก็บหลักฐาน (แสดง progress %)
- **PREPARING**: กำลังเตรียม download package
- **READY**: พร้อมดาวน์โหลด (แสดงปุ่ม download)
- **ERROR**: เกิดข้อผิดพลาด

## Troubleshooting

### Progress bar ไม่แสดง

1. ตรวจสอบ import ถูกต้องหรือไม่
2. ตรวจสอบ backend API รันอยู่หรือไม่
3. เปิด browser console ดู error

### Backend API ไม่ทำงาน

```bash
# ตรวจสอบว่า API รันอยู่
lsof -i:8000

# ถ้ายังไม่ได้รัน ให้รัน
cd /Users/arsene/code/consolidate_web_sse_v2/velociraptor_agent
/Users/arsene/code/velociraptor/env312/bin/python forensic_triage_progress_api.py
```

### Flow ID ไม่ return มา

ตรวจสอบ backend response ให้ return `flow_id`:

```python
{
    "success": True,
    "data": {
        "flow_id": "F.ABC123",  # ⭐ สำคัญ!
        "hostname": "CLIENT-001",
        # ... other data
    }
}
```

## สรุป

หลังจาก integrate แล้ว workflow จะเป็น:

1. User เลือก **Forensic Triage Collection** tool
2. กดปุ่ม **Analyze**
3. **Progress bar ปรากฏทันที** ⭐
4. Progress bar update ทุก 3 วินาที
5. แสดง % completion, rows, bytes
6. เมื่อ 100% → auto-prepare download
7. ปุ่ม download ปรากฏ
8. Auto-download ใน browser tab ใหม่
9. Tab ปิดอัตโนมัติหลัง 3 วินาที

Perfect! 🎉
