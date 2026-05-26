# Memory Analysis Web Application

แอปพลิเคชันสำหรับวิเคราะห์ Memory Dump ด้วย Volatility และ AI Analysis ด้วย Anthropic Claude

## การติดตั้ง

### 1. ติดตั้ง Dependencies

```bash
npm install
```

### 2. ตั้งค่า Environment Variables

สร้างไฟล์ `.env` ในโฟลเดอร์หลัก:

```env
# Anthropic API Key สำหรับ AI Analysis
REACT_APP_ANTHROPIC_API_KEY=your-anthropic-api-key-here

# Backend API URL
REACT_APP_API_URL=http://localhost:8100
```

และตั้งค่า environment variable สำหรับ backend:

```bash
export ANTHROPIC_API_KEY=your-anthropic-api-key-here
```

### 3. ตั้งค่า Backend

```bash
cd volatility_agent
pip install -r requirements.txt
python main.py
```

### 4. รัน Frontend

```bash
npm run dev
```

## ฟีเจอร์

### Memory Analysis
- อัพโหลดไฟล์ Memory Dump (.dmp, .raw, .bin, .mem, .hdd, .img)
- วิเคราะห์ด้วย Volatility Framework
- แสดงผลการวิเคราะห์แบบ JSON

### AI Analysis with Anthropic Claude
- **Individual Tool Analysis**: วิเคราะห์ผลลัพธ์ของแต่ละ Volatility tool แยกกัน
- **Anomaly Detection**: ตรวจจับสิ่งผิดปกติในแต่ละ tool
- **Malware Indicators**: ระบุสัญญาณของมัลแวร์
- **Risk Assessment**: ประเมินระดับความเสี่ยง (LOW/MEDIUM/HIGH/CRITICAL)
- **Executive Summary**: สรุปผลการวิเคราะห์ทั้งหมดสำหรับผู้บริหาร

### Volatility Tools ที่ใช้
1. **Image Info** - ข้อมูลระบบพื้นฐาน
2. **Process List (PsList)** - รายการ processes
3. **Process Scan (PsScan)** - สแกน processes ที่ซ่อนอยู่
4. **Process Tree (PsTree)** - ต้นไม้ของ processes
5. **Network Statistics (NetStat)** - การเชื่อมต่อเครือข่าย
6. **Malware Detection (Malfind)** - ตรวจจับมัลแวร์
7. **DLL List (DllList)** - รายการ DLLs
8. **Command Line (CmdLine)** - วิเคราะห์ command line arguments

## การใช้งาน

1. ไปที่หน้า Memory Analysis
2. อัพโหลดไฟล์ Memory Dump
3. กดปุ่ม "Submit" เพื่อวิเคราะห์
4. ระบบจะแสดง:
   - **AI Analysis Summary** - สรุปผลการวิเคราะห์ด้วย AI
   - **Individual Tool Analysis** - ผลการวิเคราะห์แต่ละ tool
   - **Raw Analysis Results** - ผลลัพธ์ดิบจาก Volatility

## API Endpoints

- `POST /analyze-memory/` - วิเคราะห์ Memory Dump พร้อม AI Analysis
- `GET /health` - ตรวจสอบสถานะ API

## เทคโนโลยีที่ใช้

- **Frontend**: React + Vite
- **Backend**: FastAPI + Python
- **Memory Analysis**: Volatility Framework
- **AI Analysis**: Anthropic Claude 3 Sonnet
- **Styling**: CSS3 + Tailwind-inspired design

## การทำงานของ AI Analysis

1. **Tool-by-Tool Analysis**: ส่งผลลัพธ์ของแต่ละ Volatility tool ไปยัง Claude
2. **Anomaly Detection**: Claude วิเคราะห์และระบุสิ่งผิดปกติ
3. **Malware Indicators**: ตรวจจับสัญญาณของมัลแวร์
4. **Risk Assessment**: ประเมินระดับความเสี่ยง
5. **Final Summary**: สรุปผลการวิเคราะห์ทั้งหมด

## ข้อกำหนด

- Python 3.8+
- Node.js 16+
- Anthropic API Key
- Volatility Framework 