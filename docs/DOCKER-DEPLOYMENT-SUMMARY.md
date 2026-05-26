# Docker Deployment - สรุปการติดตั้ง

## 📋 สถานะปัจจุบัน

### การใช้งานปกติ (ยังคงใช้ได้เหมือนเดิม)
```bash
# 1. Activate virtual environment
source /Users/arsene/code/velociraptor/env312/bin/python

# 2. Run FastAPI
cd /Users/arsene/code/consolidate_web_sse_v2/velociraptor_agent
python velociraptor_api.py
# หรือ
uvicorn velociraptor_api:app --reload --port 8000

# 3. Run React frontend (terminal อื่น)
cd /Users/arsene/code/consolidate_web_sse_v2
npm run dev
```

### MCP (Model Context Protocol)
- ใช้ผ่าน **supergateway** (Node.js)
- ไม่ได้รวมใน Docker deployment นี้
- หากต้องการใช้ MCP ให้รัน supergateway แยกต่างหาก

---

## 🐳 Docker Deployment (สำหรับติดตั้งเครื่องอื่น)

### สิ่งที่ Docker รวมไว้:
- ✅ React Frontend (build แล้ว)
- ✅ FastAPI Backend (velociraptor_api.py)
- ✅ Python dependencies
- ✅ Static file serving

### สิ่งที่ไม่รวม (ต้องรันแยก):
- ❌ MCP Bridge (supergateway) - ต้องการ Node.js และ setup พิเศษ
- ℹ️ หากไม่ใช้ Triage Analysis ไม่จำเป็นต้องมี MCP

---

## 🚀 วิธีการ Deploy Docker

### ขั้นตอนที่ 1: เตรียมไฟล์

```bash
cd /Users/arsene/code/consolidate_web_sse_v2

# ตรวจสอบไฟล์ที่จำเป็น
ls -la Dockerfile docker-compose.yml requirements.docker.txt
```

### ขั้นตอนที่ 2: ตั้งค่า Environment

```bash
# สร้าง .env file
cp .env.docker.example .env

# แก้ไข .env
nano .env
```

**ตัวอย่าง .env:**
```bash
WEB_PORT=8000
VELOCIRAPTOR_CONFIG_PATH=/path/to/api.config.yaml
MALWAREBAZAAR_API_KEY=your_key
VIRUSTOTAL_API_KEY=your_key
```

### ขั้นตอนที่ 3: Deploy

**วิธีที่ 1: ใช้ Script อัตโนมัติ**
```bash
./deploy-production.sh
# เลือก option 2: Clean rebuild
```

**วิธีที่ 2: Manual**
```bash
# Build
docker compose build --no-cache

# Start
docker compose up -d

# View logs
docker compose logs -f
```

### ขั้นตอนที่ 4: ทดสอบ

```bash
# ตรวจสอบ status
docker compose ps

# เปิดบราวเซอร์
# http://localhost:8000
```

---

## 📦 การย้ายไปติดตั้งเครื่องอื่น

### สร้าง Package

```bash
cd /Users/arsene/code/consolidate_web_sse_v2

# สร้าง tar file
tar czf velociraptor-web-docker.tar.gz \
  Dockerfile \
  docker-compose.yml \
  .dockerignore \
  requirements.docker.txt \
  requirements.txt \
  package.json \
  package-lock.json \
  vite.config.js \
  index.html \
  .env.docker.example \
  deploy-production.sh \
  src/ \
  public/ \
  velociraptor_agent/ \
  volatility_agent/ \
  *.md
```

### ติดตั้งบนเครื่องปลายทาง

```bash
# 1. แตกไฟล์
tar xzf velociraptor-web-docker.tar.gz
cd velociraptor-web-docker/

# 2. เตรียม config
cp .env.docker.example .env
nano .env  # แก้ไข VELOCIRAPTOR_CONFIG_PATH

# 3. Deploy
./deploy-production.sh
```

---

## ⚠️ ข้อควรระวัง

### 1. การเปลี่ยนแปลงที่ทำไว้

**ไฟล์ที่แก้ไข:**
- [velociraptor_agent/velociraptor_api.py](velociraptor_agent/velociraptor_api.py#L13-L18)
  - เพิ่ม try/except สำหรับ import
  - ยังคงรันได้ปกติด้วย virtual environment

**การเปลี่ยนแปลง:**
```python
# เดิม:
from velociraptor_agent import analyze

# ใหม่ (รองรับทั้ง 2 โหมด):
try:
    from velociraptor_agent.velociraptor_agent import analyze  # Docker
except ImportError:
    from velociraptor_agent import analyze  # Virtual env
```

### 2. ฟีเจอร์ที่ใช้ได้

#### ✅ ใช้ได้ใน Docker:
- Memory Collection
- Disk Info
- Client Info
- Process Tree
- Timeline
- File Download
- Malware Analysis (ถ้ามี API keys)

#### ⚠️ ต้องการ MCP (ไม่รวมใน Docker):
- Triage Analysis (ต้อง setup supergateway แยก)
- Advanced AI Analysis

### 3. การใช้งาน MCP แยกต่างหาก

ถ้าต้องการ Triage Analysis บนเครื่อง production:

```bash
# บนเครื่อง production (นอก Docker)
# ติดตั้ง Node.js และ supergateway
npm install -g supergateway

# Run MCP bridge
npx supergateway \
  --stdio "python /path/to/mcp_velociraptor_bridge.py" \
  --port 8800 \
  --baseUrl http://localhost:8800 \
  --ssePath /sse \
  --messagePath /message \
  --cors \
  --healthEndpoint /health
```

---

## 🔧 Troubleshooting

### Container ไม่ start

```bash
# ดู logs
docker compose logs -f

# Common issues:
# 1. api.config.yaml ไม่มี หรือ path ผิด
# 2. velociraptor_agent/.env ไม่มี
# 3. Port 8000 ถูกใช้อยู่
```

### แก้ไข:

```bash
# 1. ตรวจสอบ config path
ls -la /path/to/api.config.yaml

# 2. สร้าง velociraptor_agent/.env
echo "MALWAREBAZAAR_API_KEY=" > velociraptor_agent/.env
echo "VIRUSTOTAL_API_KEY=" >> velociraptor_agent/.env

# 3. เปลี่ยน port
# แก้ WEB_PORT=9000 ใน .env

# 4. Rebuild
docker compose down
docker compose build --no-cache
docker compose up -d
```

---

## 📊 เปรียบเทียบ

| ด้าน | Virtual Env (เดิม) | Docker |
|------|-------------------|---------|
| **Setup** | ซับซ้อน | ง่าย (1 command) |
| **Dependencies** | ต้องติดตั้งเอง | รวมไว้แล้ว |
| **Portable** | ❌ | ✅ |
| **Development** | ✅ Hot reload | ❌ ต้อง rebuild |
| **MCP Support** | ✅ ใช้ supergateway | ⚠️ ต้อง setup แยก |
| **Production** | ⚠️ ต้อง setup ทุกครั้ง | ✅ Deploy ง่าย |

---

## 💡 คำแนะนำ

### สำหรับ Development (ที่กำลังทำอยู่):
```bash
# ใช้ virtual environment เหมือนเดิม
source /Users/arsene/code/velociraptor/env312/bin/activate
cd velociraptor_agent
uvicorn velociraptor_api:app --reload
```

### สำหรับ Production (นำไปติดตั้งเครื่องอื่น):
```bash
# ใช้ Docker
./deploy-production.sh
```

### ถ้าต้องการ Triage Analysis:
```bash
# Run MCP bridge แยกต่างหาก (นอก Docker)
npx supergateway --stdio "python mcp_velociraptor_bridge.py" --port 8800
```

---

## 📝 สรุป

### ✅ สิ่งที่พร้อมใช้งาน:
1. Docker deployment พร้อมแล้ว
2. สามารถนำไปติดตั้งเครื่องอื่นได้
3. การใช้งานปกติยังคงเหมือนเดิม

### ⚠️ ข้อจำกัด:
1. MCP (Triage Analysis) ไม่รวมใน Docker
2. ต้อง setup supergateway แยกถ้าต้องการใช้ MCP

### 🎯 การใช้งานแนะนำ:
- **Development**: ใช้ virtual environment เหมือนเดิม
- **Production**: ใช้ Docker (ไม่ต้อง setup dependencies)
- **Triage Analysis**: Run supergateway แยกต่างหาก

---

## 📞 คำสั่งที่ใช้บ่อย

```bash
# ตรวจสอบแอปยังรันได้ปกติ (virtual env)
source /Users/arsene/code/velociraptor/env312/bin/activate
cd velociraptor_agent && uvicorn velociraptor_api:app --reload

# Deploy Docker
./deploy-production.sh

# ดู Docker logs
docker compose logs -f

# Stop Docker
docker compose down

# Rebuild Docker
docker compose build --no-cache && docker compose up -d
```

---

**สรุป: แอปยังใช้งานได้เหมือนเดิม + มี Docker option สำหรับ deploy เครื่องอื่น**
