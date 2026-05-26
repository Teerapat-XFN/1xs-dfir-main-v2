# Production-Ready Docker Deployment

## ✅ การแก้ไขที่ทำแล้ว

การ Deploy ครั้งนี้ได้แก้ไขปัญหาทั้งหมดจากการทดสอบครั้งก่อน:

### 1. ✅ แก้ไข Import Error
**ปัญหา**: `ImportError: cannot import name 'analyze' from 'velociraptor_agent'`

**การแก้ไข**:
- เปลี่ยนจาก `from velociraptor_agent import analyze`
- เป็น `from velociraptor_agent.velociraptor_agent import analyze`
- ไฟล์: [velociraptor_agent/velociraptor_api.py:13](velociraptor_agent/velociraptor_api.py#L13)

### 2. ✅ แก้ไข MCP Bridge Architecture Issue
**ปัญหา**: `No module named mcp.main` และต้องการ supergateway (Node.js)

**การแก้ไข**:
- ปิดการใช้งาน MCP Bridge service
- แอปใช้ Direct gRPC เชื่อมต่อกับ Velociraptor โดยตรง
- Memory/Disk/Client Info operations ไม่ต้องการ MCP
- ไฟล์: [docker-compose.yml](docker-compose.yml)

### 3. ✅ แก้ไข Dependency Conflicts
**ปัญหา**: `pip install failed (exit code: 1)` จาก version conflicts

**การแก้ไข**:
- สร้าง [requirements.docker.txt](requirements.docker.txt) ที่มี compatible versions
- ใช้เวอร์ชันที่ทดสอบแล้วว่าทำงานร่วมกันได้
- Dockerfile ใช้ requirements.docker.txt แทน

---

## 🚀 Quick Start (3 Steps)

### Step 1: คัดลอกและแก้ไข Environment

```bash
# คัดลอกไฟล์ตัวอย่าง
cp .env.docker.example .env

# แก้ไขให้ตรงกับ environment ของคุณ
nano .env
```

**ตัวอย่าง .env file:**
```bash
# ⚠️ จำเป็นต้องแก้
VELOCIRAPTOR_CONFIG_PATH=/opt/velociraptor/api.config.yaml

# 🔑 แนะนำให้ตั้ง (Optional)
MALWAREBAZAAR_API_KEY=your_key_here
VIRUSTOTAL_API_KEY=your_key_here

# 🌐 Port (ค่า default = 8000)
WEB_PORT=8000
```

### Step 2: Deploy ด้วย Script

```bash
# ทำให้ script เป็น executable
chmod +x deploy-production.sh

# รัน deployment script
./deploy-production.sh
```

Script จะทำอัตโนมัติ:
1. ✓ ตรวจสอบ Docker และ Docker Compose
2. ✓ ตรวจสอบไฟล์ .env และ config
3. ✓ Build Docker image
4. ✓ Start services
5. ✓ รอจนกว่า service พร้อม
6. ✓ แสดงข้อมูลการเข้าถึง

### Step 3: เข้าถึงแอปพลิเคชัน

```
🌐 Web UI:     http://localhost:8000
📚 API Docs:   http://localhost:8000/docs
```

---

## 🗂️ โครงสร้างไฟล์ที่สำคัญ

```
consolidate_web_sse_v2/
├── Dockerfile                    # ✅ Multi-stage build (React + Python)
├── docker-compose.yml            # ✅ Single service (ไม่มี MCP bridge)
├── requirements.docker.txt       # ✅ Compatible dependencies
├── .env.docker.example           # ✅ Environment template
├── deploy-production.sh          # ✅ Automated deployment script
├── PRODUCTION-READY.md           # 📄 เอกสารนี้
├── DEPLOYMENT.md                 # 📄 Deployment guide
├── DOCKER-TROUBLESHOOTING.md     # 📄 Troubleshooting guide
│
├── src/                          # React frontend source
├── velociraptor_agent/           # Python backend
│   ├── velociraptor_api.py       # ✅ Fixed import (line 13)
│   ├── velociraptor_agent.py     # Analysis functions
│   ├── memory_collection_api.py  # Memory operations
│   ├── forensic_triage_collection_api.py
│   └── .env                      # Agent config (สร้างจาก env.example)
│
└── logs/                         # Application logs
```

---

## 📦 ไฟล์ที่ต้องย้ายไปเครื่องอื่น

### สำหรับ Production Deployment:

```bash
# สร้าง deployment package
tar czf velociraptor-web-production.tar.gz \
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
  DEPLOYMENT.md \
  PRODUCTION-READY.md \
  DOCKER-TROUBLESHOOTING.md

# อัปโหลดไปยัง production server
scp velociraptor-web-production.tar.gz user@production-server:/opt/

# บน production server
cd /opt/
tar xzf velociraptor-web-production.tar.gz
cd velociraptor-web-production/
```

---

## 🔧 Manual Deployment (Alternative)

หากไม่ต้องการใช้ script อัตโนมัติ:

```bash
# 1. ตรวจสอบ environment
cp .env.docker.example .env
nano .env

# 2. Build image
docker-compose build --no-cache

# 3. Start services
docker-compose up -d

# 4. ตรวจสอบสถานะ
docker-compose ps
docker-compose logs -f
```

---

## 🔍 Troubleshooting

### Container ไม่ start
```bash
# ดู logs ละเอียด
docker-compose logs consolidate-web

# Rebuild จากศูนย์
docker-compose down
docker system prune -f
docker-compose build --no-cache
docker-compose up -d
```

### ไม่สามารถเชื่อมต่อ Velociraptor
```bash
# ตรวจสอบว่า config file มีอยู่จริง
ls -la $VELOCIRAPTOR_CONFIG_PATH

# Test เข้าถึง config จาก container
docker-compose exec consolidate-web ls -la /app/config/api.config.yaml

# ตรวจสอบ environment variables
docker-compose exec consolidate-web env | grep VELOCIRAPTOR
```

### Port already in use
```bash
# หา process ที่ใช้ port 8000
lsof -i :8000

# หรือเปลี่ยน port ใน .env
echo "WEB_PORT=9000" >> .env
docker-compose up -d
```

### เข้าถึง API ไม่ได้
```bash
# ตรวจสอบว่า service ทำงานอยู่
docker-compose ps

# ตรวจสอบ health status
docker inspect --format='{{json .State.Health}}' velociraptor-web | jq

# Curl test
curl http://localhost:8000/docs
```

สำหรับปัญหาอื่นๆ ดูที่: [DOCKER-TROUBLESHOOTING.md](DOCKER-TROUBLESHOOTING.md)

---

## 📊 Architecture Overview

### เดิม (มีปัญหา):
```
┌─────────────────┐      ┌──────────────────┐
│  React Frontend │◄────►│  FastAPI Backend │
└─────────────────┘      └──────────────────┘
                                   │
                         ┌─────────┴──────────┐
                         │                    │
                    ┌────▼────┐        ┌─────▼────────┐
                    │Direct   │        │MCP Bridge    │
                    │gRPC     │        │(Broken!)     │
                    └────┬────┘        └─────┬────────┘
                         │                   │
                    ┌────▼───────────────────▼────┐
                    │   Velociraptor Server       │
                    └─────────────────────────────┘
```

### ใหม่ (แก้ไขแล้ว):
```
┌─────────────────┐      ┌──────────────────┐
│  React Frontend │◄────►│  FastAPI Backend │
└─────────────────┘      └──────────────────┘
                                   │
                              ┌────▼────┐
                              │Direct   │
                              │gRPC     │
                              └────┬────┘
                                   │
                         ┌─────────▼────────┐
                         │ Velociraptor     │
                         │ Server           │
                         └──────────────────┘
```

**Key Points:**
- ✅ ใช้ Direct gRPC เท่านั้น (เร็วกว่า, เสถียรกว่า)
- ✅ ไม่ต้องการ MCP Bridge หรือ supergateway
- ✅ Memory/Disk/Client Info operations ทำงานโดยตรง
- ✅ Triage Analysis ยังใช้ได้ (ผ่าน velociraptor_agent.py)

---

## 🔐 Security Best Practices

### 1. ใช้ HTTPS ใน Production
```bash
# ติดตั้ง Let's Encrypt
certbot --nginx -d forensics.yourcompany.com
```

### 2. Firewall Configuration
```bash
# อนุญาตเฉพาะ HTTPS
ufw allow 443/tcp
ufw deny 8000/tcp  # ปิดการเข้าถึง direct
ufw enable
```

### 3. Environment Variables
- ❌ **อย่า commit** `.env` เข้า Git
- ✅ ใช้ Docker secrets หรือ vault ใน production
- ✅ Rotate API keys เป็นประจำ

### 4. Updates
```bash
# ตรวจสอบ updates
docker-compose pull
docker-compose build --no-cache
docker-compose up -d
```

---

## 📈 Monitoring

### View Logs
```bash
# Real-time logs
docker-compose logs -f

# Last 100 lines
docker-compose logs --tail=100

# Specific service
docker-compose logs -f consolidate-web
```

### Resource Usage
```bash
# Monitor CPU/Memory
docker stats

# Detailed container info
docker inspect velociraptor-web
```

### Health Checks
```bash
# Check health status
docker-compose ps

# Manual health check
curl http://localhost:8000/docs
```

---

## 🎯 Production Checklist

ก่อน deploy production ตรวจสอบ:

- [ ] ✅ แก้ไข `.env` file และตั้งค่าที่ถูกต้อง
- [ ] ✅ Velociraptor config file มีอยู่จริงและเข้าถึงได้
- [ ] ✅ Docker และ Docker Compose ติดตั้งแล้ว
- [ ] ✅ API keys ตั้งค่าแล้ว (MalwareBazaar, VirusTotal)
- [ ] ✅ Firewall rules ตั้งค่าแล้ว
- [ ] ✅ HTTPS/SSL certificate ติดตั้งแล้ว (production)
- [ ] ✅ Backup strategy วางแผนไว้แล้ว
- [ ] ✅ Monitoring และ alerting ตั้งค่าแล้ว
- [ ] ✅ ทดสอบการเชื่อมต่อ Velociraptor
- [ ] ✅ ทดสอบ Memory/Disk/Client Info operations

---

## 📞 Support

หากพบปัญหา:

1. ✅ ตรวจสอบ [DOCKER-TROUBLESHOOTING.md](DOCKER-TROUBLESHOOTING.md)
2. ✅ ดู logs: `docker-compose logs -f`
3. ✅ ตรวจสอบ health: `docker-compose ps`
4. ✅ Rebuild: `docker-compose build --no-cache`

---

## 🎉 สรุป

การ Deploy นี้:
- ✅ **พร้อมใช้งาน Production**: แก้ไขปัญหาทั้งหมดแล้ว
- ✅ **Simple Architecture**: ใช้ Direct gRPC, ไม่ต้องการ MCP Bridge
- ✅ **Automated Deployment**: Script ทำทุกอย่างอัตโนมัติ
- ✅ **Portable**: Copy ไปเครื่องไหนก็ใช้ได้
- ✅ **Tested**: แก้ไข import error และ dependency conflicts แล้ว

**เพียง 3 คำสั่ง:**
```bash
cp .env.docker.example .env && nano .env
./deploy-production.sh
# เสร็จสิ้น! 🎉
```
