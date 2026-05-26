# Docker Build Troubleshooting Guide

## ปัญหา: pip install failed (exit code: 1)

### สาเหตุ
มี version conflicts ระหว่าง dependencies

### วิธีแก้ ✅

ใช้ไฟล์ `requirements.docker.txt` ที่ปรับแล้ว:

```bash
# Build ใหม่
docker-compose build --no-cache
```

ไฟล์ `requirements.docker.txt` มี dependencies ที่เข้ากันได้แล้ว ไม่มี conflicts

## ตรวจสอบก่อน Build

```bash
# 1. ตรวจสอบไฟล์ที่จำเป็น
ls -la requirements.docker.txt
ls -la Dockerfile
ls -la docker-compose.yml

# 2. ตรวจสอบ Docker
docker --version
docker-compose --version

# 3. Clean up cache เก่า
docker system prune -f
```

## Build Step by Step

```bash
# 1. Build แบบดู log ละเอียด
docker-compose build --progress=plain

# 2. ถ้า error ให้ดู log
docker-compose build 2>&1 | tee build.log

# 3. หา error message
grep -i error build.log
```

## Error: Cannot find module 'xxx'

แก้โดยเพิ่ม module ใน `requirements.docker.txt`:

```bash
echo "module-name==version" >> requirements.docker.txt
docker-compose build --no-cache
```

## Error: npm ci failed

```bash
# ลบ cache
rm -rf node_modules package-lock.json

# สร้างใหม่
npm install
npm ci

# Build ใหม่
docker-compose build --no-cache
```

## Error: COPY failed - no such file

ตรวจสอบว่าไฟล์มีอยู่จริง:

```bash
ls -la src/
ls -la velociraptor_agent/
ls -la public/
```

## Quick Fix Script

```bash
#!/bin/bash
# fix-docker-build.sh

echo "Cleaning Docker cache..."
docker system prune -f

echo "Checking required files..."
[ -f requirements.docker.txt ] && echo "✓ requirements.docker.txt" || echo "✗ Missing requirements.docker.txt"
[ -f Dockerfile ] && echo "✓ Dockerfile" || echo "✗ Missing Dockerfile"
[ -f package.json ] && echo "✓ package.json" || echo "✗ Missing package.json"

echo "Building..."
docker-compose build --no-cache --progress=plain

echo "Done!"
```

## ติดต่อขอความช่วยเหลือ

ถ้าแก้ไม่ได้ ให้ส่งข้อมูลนี้:

1. Build log: `docker-compose build 2>&1 > build.log`
2. Docker version: `docker --version`
3. OS: `uname -a`
4. Error message จาก build.log
