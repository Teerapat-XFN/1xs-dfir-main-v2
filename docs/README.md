# Velociraptor Triage Analysis Agent

AI Agent สำหรับวิเคราะห์ Velociraptor Triage ด้วย MCP (Model Context Protocol) และ OpenRouter AI

## คุณสมบัติ

- เชื่อมต่อกับ Velociraptor MCP Server
- วิเคราะห์ข้อมูล Triage แบบครบวงจร
- ใช้ OpenRouter AI ในการวิเคราะห์และสรุปผล
- API สำหรับ frontend integration
- บันทึกผลลัพธ์เป็นไฟล์ JSON

## การติดตั้ง

### 1. ตรวจสอบ Velociraptor MCP Server

ตรวจสอบว่า Velociraptor MCP Server ตั้งค่าถูกต้องที่:
```
/Users/arsene/code/velociraptor/mcp-velociraptor/mcp_velociraptor_bridge.py
```

### 2. ติดตั้ง Dependencies

```bash
cd velociraptor_agent
pip install -r requirements.txt
```

### 3. ตั้งค่า Environment Variables

สร้างไฟล์ `.env` ในโฟลเดอร์ `velociraptor_agent`:

```env
OPENROUTER_API_KEY=your_openrouter_api_key_here
```

## การใช้งาน

### รัน API Server

```bash
# ใช้ script
./run_velociraptor_api.sh

# หรือรันโดยตรง
python velociraptor_api.py
```

API จะรันที่: `http://localhost:8001`

### API Endpoints

#### 1. วิเคราะห์ Triage
```
POST /api/triage/analyze
```

Request Body:
```json
{
  "client_id": "C.1234567890abcdef",
  "openrouter_api_key": "optional_api_key"
}
```

#### 2. ดึงรายการ Clients ที่วิเคราะห์แล้ว
```
GET /api/triage/clients
```

#### 3. ดึงผลลัพธ์การวิเคราะห์
```
GET /api/triage/results/{client_id}
```

#### 4. ลบผลลัพธ์การวิเคราะห์
```
DELETE /api/triage/results/{client_id}
```

#### 5. ตรวจสอบสถานะ API
```
GET /api/triage/status
```

## Tools ที่ใช้วิเคราะห์

### 1. Process Analysis
- `windows_pslist` - รายการ processes ที่กำลังทำงาน

### 2. Network Analysis
- `windows_netstat_enriched` - การเชื่อมต่อเครือข่าย

### 3. Scheduled Tasks
- `windows_scheduled_tasks` - งานที่ตั้งเวลาไว้

### 4. Execution Evidence
- `windows_execution_amcache` - หลักฐานการรันโปรแกรมจาก Amcache
- `windows_execution_bam` - หลักฐานการรันโปรแกรมจาก BAM
- `windows_execution_userassist` - หลักฐานการรันโปรแกรมจาก UserAssist
- `windows_execution_shimcache` - หลักฐานการรันโปรแกรมจาก ShimCache
- `windows_execution_prefetch` - หลักฐานการรันโปรแกรมจาก Prefetch

### 5. Forensic Triage
- `collect_forensic_triage` - รวบรวมข้อมูล forensic triage

## การวิเคราะห์ด้วย AI

ระบบจะใช้ OpenRouter API เพื่อวิเคราะห์ผลลัพธ์จากแต่ละ tool และสร้าง:

1. **Tool Analysis** - วิเคราะห์แต่ละ tool แยกกัน
2. **Final Summary** - สรุปผลการวิเคราะห์ทั้งหมด

### ระดับความเสี่ยง
- **LOW** - ความเสี่ยงต่ำ
- **MEDIUM** - ความเสี่ยงปานกลาง
- **HIGH** - ความเสี่ยงสูง
- **CRITICAL** - ความเสี่ยงวิกฤต

## โครงสร้างไฟล์

```
velociraptor_agent/
├── velociraptor_agent.py      # AI Agent หลัก
├── velociraptor_api.py        # FastAPI server
├── requirements.txt           # Python dependencies
├── run_velociraptor_api.sh   # Script สำหรับรัน API
├── README.md                 # เอกสารนี้
├── triage_results/           # โฟลเดอร์เก็บผลลัพธ์
└── .env                      # Environment variables
```

## การ Debug

### Log Files
- `velociraptor_api_debug.log` - API logs
- `velociraptor_agent_debug.log` - Agent logs

### การตรวจสอบ
1. ตรวจสอบว่า Velociraptor MCP Server รันได้
2. ตรวจสอบ API key ในไฟล์ `.env`
3. ตรวจสอบ log files สำหรับข้อผิดพลาด

## การใช้งานกับ Frontend

Frontend สามารถเรียกใช้ API ผ่าน endpoints ที่มีให้ โดยใช้:

```javascript
const response = await fetch('http://localhost:8001/api/triage/analyze', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    client_id: 'C.1234567890abcdef',
    openrouter_api_key: 'optional'
  })
});
```

## หมายเหตุ

- ต้องมี Velociraptor server ที่รันอยู่
- ต้องมี client_id ที่ถูกต้อง
- การวิเคราะห์ด้วย AI ต้องมี OpenRouter API key
- ผลลัพธ์จะถูกบันทึกในโฟลเดอร์ `triage_results/` 