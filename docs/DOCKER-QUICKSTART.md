# Docker Quick Start Guide

## 🚀 Deploy ใน 3 ขั้นตอน

### 1. ตั้งค่า Environment

```bash
cp .env.docker.example .env
nano .env  # แก้ไข VELOCIRAPTOR_CONFIG_PATH และ API URLs
```

### 2. Deploy

```bash
./docker-deploy.sh
```

### 3. เข้าใช้งาน

เปิดบราวเซอร์: http://localhost:8000

---

## 📖 คำสั่งพื้นฐาน

```bash
# Start
docker-compose up -d

# Stop
docker-compose stop

# Logs
docker-compose logs -f

# Status
docker-compose ps

# Restart
docker-compose restart

# Remove
docker-compose down
```

---

## 📚 เอกสารเพิ่มเติม

- [DEPLOYMENT.md](DEPLOYMENT.md) - คู่มือ Deploy แบบละเอียด (ภาษาไทย)
- [DOCKER.md](DOCKER.md) - Docker Documentation (English)

---

## ⚙️ ค่า Environment ที่จำเป็น

```bash
# .env file
VELOCIRAPTOR_CONFIG_PATH=/path/to/api.config.yaml
VELOCIRAPTOR_API_URL=http://localhost:9001
WEB_PORT=8000
MCP_PORT=8001
```

---

## 🆘 ช่วยเหลือ

ปัญหา? ตรวจสอบ:
1. Logs: `docker-compose logs`
2. Status: `docker-compose ps`
3. Config: `docker-compose config`

