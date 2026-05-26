# Docker Compose V2 Support

## สรุปการเปลี่ยนแปลง

แอปพลิเคชันนี้รองรับทั้ง **Docker Compose V1** และ **Docker Compose V2**:

### Docker Compose V1 (Legacy)
```bash
docker-compose --version
# docker-compose version 1.29.2

docker-compose build
docker-compose up -d
docker-compose logs -f
docker-compose down
```

### Docker Compose V2 (Modern)
```bash
docker compose version
# Docker Compose version v2.x.x

docker compose build
docker compose up -d
docker compose logs -f
docker compose down
```

## ความแตกต่างหลัก

| Feature | V1 (`docker-compose`) | V2 (`docker compose`) |
|---------|----------------------|----------------------|
| **คำสั่ง** | `docker-compose` (แยกคำ) | `docker compose` (เว้นวรรค) |
| **ติดตั้ง** | Binary แยก | Built-in Docker CLI plugin |
| **Performance** | ช้ากว่า | เร็วกว่า (Go-based) |
| **Status** | Deprecated | Official, Recommended |

## 🔍 ตรวจสอบว่าคุณใช้เวอร์ชันไหน

```bash
# ตรวจสอบ V1
docker-compose --version

# ตรวจสอบ V2
docker compose version

# ตรวจสอบทั้งคู่
which docker-compose && docker-compose --version
docker compose version 2>/dev/null && echo "V2 installed" || echo "V2 not installed"
```

## ✅ สคริปต์ deploy-production.sh รองรับอัตโนมัติ

[deploy-production.sh](deploy-production.sh) จะ detect และใช้เวอร์ชันที่มีอยู่อัตโนมัติ:

```bash
# ตรวจสอบและเลือก command ที่เหมาะสม
if docker compose version &> /dev/null; then
    # ใช้ V2
    DOCKER_COMPOSE_CMD="docker compose"
elif command -v docker-compose &> /dev/null; then
    # ใช้ V1
    DOCKER_COMPOSE_CMD="docker-compose"
fi
```

### การใช้งาน

```bash
# รันสคริปต์ (รองรับทั้ง V1 และ V2 อัตโนมัติ)
./deploy-production.sh
```

## 📝 วิธีใช้แบบ Manual

### ถ้าคุณมี Docker Compose V2

```bash
# Build
docker compose build --no-cache

# Start
docker compose up -d

# View logs
docker compose logs -f

# Check status
docker compose ps

# Stop
docker compose down
```

### ถ้าคุณมี Docker Compose V1

```bash
# Build
docker-compose build --no-cache

# Start
docker-compose up -d

# View logs
docker-compose logs -f

# Check status
docker-compose ps

# Stop
docker-compose down
```

## 🔄 Migration จาก V1 ไป V2

### macOS
```bash
# V2 มาพร้อม Docker Desktop
# อัปเดต Docker Desktop ไปเวอร์ชันล่าสุด
```

### Linux
```bash
# ติดตั้ง Docker Compose V2 plugin
mkdir -p ~/.docker/cli-plugins
curl -SL https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64 -o ~/.docker/cli-plugins/docker-compose
chmod +x ~/.docker/cli-plugins/docker-compose

# ตรวจสอบ
docker compose version
```

### Windows
```bash
# V2 มาพร้อม Docker Desktop
# อัปเดต Docker Desktop ไปเวอร์ชันล่าสุด
```

## ⚠️ สิ่งที่ต้องรู้

### 1. ไฟล์ docker-compose.yml ใช้ได้ทั้ง 2 เวอร์ชัน
- ไม่ต้องแก้ไขไฟล์ [docker-compose.yml](docker-compose.yml)
- Syntax เหมือนกันทั้งคู่

### 2. เครื่องบางเครื่องมีทั้ง V1 และ V2
```bash
# ตรวจสอบ
which docker-compose  # V1
docker compose version  # V2

# สามารถใช้ทั้งคู่ได้
```

### 3. Production ควรใช้ V2
- เร็วกว่า
- Maintained โดย Docker
- Bug fixes และ features ใหม่

## 🚀 Quick Reference

### สำหรับ V2 (แนะนำ)
```bash
# Deploy
docker compose up -d

# Rebuild
docker compose build --no-cache && docker compose up -d

# View logs
docker compose logs -f

# Stop
docker compose down

# Restart
docker compose restart
```

### สำหรับ V1
```bash
# Deploy
docker-compose up -d

# Rebuild
docker-compose build --no-cache && docker-compose up -d

# View logs
docker-compose logs -f

# Stop
docker-compose down

# Restart
docker-compose restart
```

## 📚 เอกสารเพิ่มเติม

- [Docker Compose V2 Official Docs](https://docs.docker.com/compose/)
- [Migrating to Compose V2](https://docs.docker.com/compose/migrate/)

## 🎯 สรุป

- ✅ แอปรองรับทั้ง V1 และ V2
- ✅ [deploy-production.sh](deploy-production.sh) detect อัตโนมัติ
- ✅ ไม่ต้องแก้ไข [docker-compose.yml](docker-compose.yml)
- ✅ ใช้ได้ทั้ง `docker-compose` และ `docker compose`
- ✅ แนะนำให้ใช้ V2 สำหรับ production

**ใช้สคริปต์ [deploy-production.sh](deploy-production.sh) เพื่อความสะดวก - รองรับทุกเวอร์ชันอัตโนมัติ!**
