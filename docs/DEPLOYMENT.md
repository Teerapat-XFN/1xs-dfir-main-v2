# Quick Deployment Guide

## สำหรับการ Deploy แอปพลิเคชัน Velociraptor Forensic Triage บน Production

### 🚀 วิธีการ Deploy แบบรวดเร็ว (3 นาที)

#### 1. เตรียม Environment Variables

```bash
# คัดลอกไฟล์ตัวอย่าง
cp .env.docker.example .env

# แก้ไขค่าที่จำเป็น
nano .env
```

**ค่าที่ต้องตั้ง (Required):**
```bash
VELOCIRAPTOR_CONFIG_PATH=/path/to/api.config.yaml
```

**ค่าที่แนะนำ (Recommended):**
```bash
MALWAREBAZAAR_API_KEY=your_key_here
VIRUSTOTAL_API_KEY=your_key_here
```

#### 2. Deploy ด้วย Script อัตโนมัติ

```bash
# Deploy แบบ interactive (แนะนำ)
./deploy-production.sh

# หรือ manual deployment
docker-compose build --no-cache
docker-compose up -d
```

#### 3. เข้าถึงแอปพลิเคชัน

เปิดบราวเซอร์:
- **Web UI**: http://localhost:8000
- **API Docs**: http://localhost:8000/docs

### 📝 สิ่งที่เปลี่ยนแปลง (สำคัญ!)

- **ไม่ต้องการ MCP Bridge Service**: แอปใช้ Direct gRPC เชื่อมต่อกับ Velociraptor โดยตรง
- **บริการเดียวเท่านั้น**: มีเพียง `consolidate-web` service (ไม่มี mcp-velociraptor แล้ว)
- **ปรับปรุงการ import**: แก้ไข import error ใน velociraptor_api.py
- **ใช้ requirements.docker.txt**: แก้ปัญหา dependency conflicts

---

### 📋 คำสั่งที่ใช้บ่อย

```bash
# ดูสถานะ
docker-compose ps

# ดู logs
docker-compose logs -f

# Restart
docker-compose restart

# Stop
docker-compose stop

# Remove ทั้งหมด
docker-compose down
```

---

### 🔧 การ Deploy แบบ Manual

#### Build Images

```bash
docker-compose build
```

#### Start Services

```bash
docker-compose up -d
```

#### ตรวจสอบสถานะ

```bash
docker-compose ps
docker-compose logs --tail=50
```

---

### 🌍 การ Deploy บน Production Server

#### 1. ย้ายไฟล์ไปยัง Server

```bash
# บน local machine
tar czf velociraptor-web.tar.gz \
  Dockerfile \
  docker-compose.yml \
  .dockerignore \
  package.json \
  package-lock.json \
  src/ \
  velociraptor_agent/ \
  volatility_agent/ \
  requirements.txt

# อัปโหลดไปยัง server
scp velociraptor-web.tar.gz user@production-server:/opt/

# บน production server
cd /opt/
tar xzf velociraptor-web.tar.gz
```

#### 2. ตั้งค่า Environment

```bash
# สร้างไฟล์ .env
cat > .env << 'EOF'
WEB_PORT=8000
MCP_PORT=8001
VELOCIRAPTOR_CONFIG_PATH=/opt/velociraptor/api.config.yaml
VELOCIRAPTOR_API_URL=https://velociraptor.company.com
MALWAREBAZAAR_API_KEY=your_production_key
VIRUSTOTAL_API_KEY=your_production_key
ENVIRONMENT=production
EOF
```

#### 3. Deploy

```bash
docker-compose up -d
```

#### 4. ตั้งค่า Reverse Proxy (Nginx)

```nginx
# /etc/nginx/sites-available/velociraptor-web
server {
    listen 80;
    server_name forensics.company.com;

    # Redirect to HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name forensics.company.com;

    ssl_certificate /etc/ssl/certs/forensics.crt;
    ssl_certificate_key /etc/ssl/private/forensics.key;

    location / {
        proxy_pass http://localhost:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
# Enable site
ln -s /etc/nginx/sites-available/velociraptor-web /etc/nginx/sites-enabled/
nginx -t
systemctl reload nginx
```

---

### 🔒 Security Best Practices

#### 1. ใช้ HTTPS เสมอใน Production

```bash
# ใช้ Let's Encrypt
certbot --nginx -d forensics.company.com
```

#### 2. ตั้งค่า Firewall

```bash
# อนุญาตเฉพาะ HTTPS
ufw allow 443/tcp
ufw deny 8000/tcp  # ปิดการเข้าถึงโดยตรง
ufw enable
```

#### 3. เก็บ Secrets อย่างปลอดภัย

```bash
# ใช้ Docker secrets แทน environment variables
echo "your_api_key" | docker secret create virustotal_api_key -
```

#### 4. Update เป็นประจำ

```bash
# Pull latest changes
git pull

# Rebuild
docker-compose build --no-cache
docker-compose up -d
```

---

### 📊 Monitoring & Logging

#### 1. ดู Logs แบบ Real-time

```bash
docker-compose logs -f
```

#### 2. ตรวจสอบ Resource Usage

```bash
docker stats
```

#### 3. Health Check

```bash
# Check health status
curl http://localhost:8000/docs
curl http://localhost:8001/health

# Detailed health check
docker inspect --format='{{json .State.Health}}' velociraptor-web | jq
```

#### 4. ตั้งค่า Log Rotation

```yaml
# ใน docker-compose.yml
services:
  consolidate-web:
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"
```

---

### 🆘 Troubleshooting

#### ปัญหา: Container ไม่ start

```bash
# ดู logs
docker-compose logs consolidate-web

# ตรวจสอบ config
docker-compose config

# Rebuild
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

#### ปัญหา: Cannot connect to Velociraptor

```bash
# Test connectivity
docker-compose exec consolidate-web curl -k https://velociraptor-server:8001

# Check environment variables
docker-compose exec consolidate-web env | grep VELOCIRAPTOR
```

#### ปัญหา: Port already in use

```bash
# หา process ที่ใช้ port
lsof -i :8000

# เปลี่ยน port ใน .env
WEB_PORT=9000
```

#### ปัญหา: Out of memory

```bash
# เพิ่ม memory limit
# ใน docker-compose.yml
services:
  consolidate-web:
    deploy:
      resources:
        limits:
          memory: 4G
```

---

### 📦 Backup & Restore

#### Backup

```bash
# Backup volumes
docker run --rm \
  -v consolidate_web_sse_v2_triage_results:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/triage_backup_$(date +%Y%m%d).tar.gz /data

# Backup database (if any)
docker-compose exec -T postgres pg_dump -U user database > backup.sql
```

#### Restore

```bash
# Restore volumes
docker run --rm \
  -v consolidate_web_sse_v2_triage_results:/data \
  -v $(pwd):/backup \
  alpine tar xzf /backup/triage_backup_20260115.tar.gz -C /
```

---

### 🔄 Update & Maintenance

#### Update Application

```bash
# 1. Backup current state
docker-compose down
cp -r . ../velociraptor-web-backup-$(date +%Y%m%d)

# 2. Pull updates
git pull

# 3. Rebuild
docker-compose build --no-cache

# 4. Start
docker-compose up -d

# 5. Verify
docker-compose ps
docker-compose logs --tail=50
```

#### Maintenance Mode

```bash
# Stop services
docker-compose stop

# Do maintenance...

# Start services
docker-compose start
```

---

### 📝 Configuration Files Reference

1. **Dockerfile** - Multi-stage build สำหรับ React + FastAPI
2. **docker-compose.yml** - Orchestration configuration
3. **.env** - Environment variables (ห้าม commit!)
4. **.env.docker.example** - Template สำหรับ .env
5. **.dockerignore** - ไฟล์ที่ไม่ต้องการใน Docker image
6. **docker-deploy.sh** - Automated deployment script

---

### 📚 เอกสารเพิ่มเติม

- **[DOCKER.md](DOCKER.md)** - คู่มือการใช้งาน Docker แบบละเอียด
- **[CONFIG.md](../velociraptor/mcp-velociraptor-sse-v2/CONFIG.md)** - การตั้งค่า Environment Variables

---

### 💡 Tips

1. **ใช้ script อัตโนมัติ** - `./docker-deploy.sh` สะดวกกว่าพิมพ์คำสั่งเอง
2. **ตรวจสอบ logs เป็นประจำ** - `docker-compose logs -f`
3. **Backup ก่อน update** - สร้าง snapshot หรือ backup volumes
4. **ใช้ environment แยก** - dev, staging, production มี config แยกกัน
5. **Monitor resources** - ใช้ `docker stats` ตรวจสอบ CPU/Memory

---

### ✅ Deployment Checklist

สำหรับ Production:

- [ ] ตั้งค่า HTTPS/TLS certificate
- [ ] ตั้งค่า API keys ทั้งหมด
- [ ] ตั้งค่า firewall rules
- [ ] ตั้งค่า log rotation
- [ ] ตั้งค่า backup automation
- [ ] ทดสอบ disaster recovery
- [ ] ตั้งค่า monitoring/alerting
- [ ] จัดทำ runbook documentation
- [ ] Review security settings
- [ ] Test health checks

---

### 🎯 Next Steps

หลังจาก deploy สำเร็จ:

1. ทดสอบการเชื่อมต่อ Velociraptor
2. ทดสอบการ collect และ analyze ข้อมูล
3. ตั้งค่า user authentication (ถ้ามี)
4. ตั้งค่า monitoring และ alerting
5. สร้างแผน backup และ disaster recovery

---

### 📞 Support

หากพบปัญหา:
1. ตรวจสอบ logs: `docker-compose logs`
2. ตรวจสอบ health: `docker-compose ps`
3. ตรวจสอบ config: `docker-compose config`
4. อ่าน [DOCKER.md](DOCKER.md) สำหรับข้อมูลเพิ่มเติม
