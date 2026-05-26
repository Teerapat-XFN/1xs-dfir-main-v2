# Linux Tools Summary - Forensic Triage Analysis

## ✅ เพิ่ม Backend Functions เรียบร้อยแล้ว!

วันที่: 2025-01-07

---

## 📊 สรุป Linux Tools ทั้งหมด (23 tools)

### **1. Process & System Info (3 tools)** ⚙️

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_pslist | `linux_pslist()` | Linux.Sys.Pslist | ✅ พร้อมใช้งาน |
| linux_cputime | `linux_cputime()` | Linux.Sys.CPUTime | ✅ เพิ่มใหม่ |
| linux_services | `linux_services()` | Linux.Sys.Services | ✅ เพิ่มใหม่ |

**Use Cases:**
- ตรวจสอบ processes ที่กำลังทำงาน
- วิเคราะห์การใช้ CPU
- ตรวจสอบ services ที่เปิดใช้งาน

---

### **2. Network Analysis (2 tools)** 🌐

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_netstat_enriched | `linux_netstat_enriched()` | Linux.Network.NetstatEnriched | ✅ พร้อมใช้งาน |
| linux_collection_networkconfig | `linux_collection_networkconfig()` | Exchange.Linux.Collection.NetworkConfig | ✅ เพิ่มใหม่ |

**Use Cases:**
- ตรวจสอบ network connections
- วิเคราะห์การตั้งค่าเครือข่าย
- ตรวจหา suspicious connections

---

### **3. User & Group Management (5 tools)** 👥

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_users | `linux_users()` | Linux.Sys.Users | ✅ พร้อมใช้งาน |
| linux_groups | `linux_groups()` | Linux.Sys.Groups | ✅ พร้อมใช้งาน |
| linux_users_interactive | `linux_users_interactive()` | Linux.Users.InteractiveUsers | ✅ เพิ่มใหม่ |
| linux_users_root | `linux_users_root()` | Linux.Users.RootUsers | ✅ เพิ่มใหม่ |
| linux_last_user_login | `linux_last_user_login()` | Linux.Sys.LastUserLogin | ✅ เพิ่มใหม่ |

**Use Cases:**
- ตรวจสอบ user accounts
- ตรวจหา unauthorized users
- วิเคราะห์ login history
- ตรวจสอบ root access

---

### **4. System Configuration (3 tools)** ⚙️

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_collection_sysconfig | `linux_collection_sysconfig()` | Exchange.Linux.Collection.SysConfig | ✅ เพิ่มใหม่ |
| linux_collection_userconfig | `linux_collection_userconfig()` | Exchange.Linux.Collection.UserConfig | ✅ เพิ่มใหม่ |
| linux_system_pam | `linux_system_pam()` | Exchange.Linux.System.PAM | ✅ เพิ่มใหม่ |

**Use Cases:**
- ตรวจสอบการตั้งค่าระบบ
- วิเคราะห์ไฟล์ config ของ users
- ตรวจสอบ authentication mechanisms

---

### **5. Persistence & Scheduling (2 tools)** 🚀

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_collection_autoruns | `linux_collection_autoruns()` | Exchange.Linux.Collection.Autoruns | ✅ เพิ่มใหม่ |
| linux_crontab | `linux_crontab()` | Linux.Sys.Crontab | ✅ เพิ่มใหม่ |

**Use Cases:**
- ตรวจหา persistence mechanisms
- วิเคราะห์ scheduled tasks
- ตรวจจับ malware autoruns

---

### **6. Logs & History (3 tools)** 📝

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_collection_syslogs | `linux_collection_syslogs()` | Exchange.Linux.Collection.SysLogs | ✅ เพิ่มใหม่ |
| linux_collection_history | `linux_collection_history()` | Exchange.Linux.Collection.History | ✅ เพิ่มใหม่ |
| linux_apt_history | `linux_apt_history()` | Exchange.Linux.Sys.APTHistory | ✅ เพิ่มใหม่ |

**Use Cases:**
- วิเคราะห์ system logs
- ตรวจสอบคำสั่งที่ผู้ใช้รัน
- ตรวจสอบประวัติการติดตั้ง packages

---

### **7. Storage & Filesystem (1 tool)** 💾

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_mounts | `linux_mounts()` | Linux.Mounts | ✅ พร้อมใช้งาน |

**Use Cases:**
- ตรวจสอบ mounted filesystems
- วิเคราะห์ storage configuration

---

### **8. Package Management (3 tools)** 📦

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_debian_packages | `linux_debian_packages()` | Linux.Debian.Packages | ✅ พร้อมใช้งาน |
| linux_rhel_packages | `linux_rhel_packages()` | Linux.RHEL.Packages | ✅ พร้อมใช้งาน |
| linux_suse_packages | `linux_suse_packages()` | Linux.SuSE.Packages | ✅ พร้อมใช้งาน |

**Use Cases:**
- Software inventory
- Vulnerability assessment
- Compliance checking

---

### **9. Memory Acquisition (1 tool)** 🐧

| Tool ID | Function | Artifact | Status |
|---------|----------|----------|--------|
| linux_memory_avml | `linux_memory_avml()` | Exchange.Linux.Memory.AVML | ✅ พร้อมใช้งาน |

**Use Cases:**
- Memory forensics
- Malware analysis
- Incident response

---

## 🎯 สถิติ

- **Total Linux Tools:** 23 tools
- **ที่มีอยู่แล้ว:** 9 tools
- **เพิ่มใหม่:** 14 tools
- **Coverage:** 100% ของ artifacts ที่ขอ

---

## 📝 ไฟล์ที่อัพเดท

### 1. Backend (MCP Server)
- **File:** `/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/mcp_velociraptor_bridge.py`
- **เพิ่ม:** 14 async functions
- **Line:** ~492-787

### 2. Frontend (React UI)
- **File:** `/Users/arsene/code/consolidate_web_sse_v2/src/components/TriageAnalysis.jsx`
- **เพิ่ม:** 16 tools ใน linuxTools array (รวม 25 tools)
- **อัพเดท:** iconMap, getToolDisplayName, getToolDescription, toolMapping

---

## 🚀 การทดสอบ

### ขั้นตอนการทดสอบ:

1. **Restart MCP Server:**
   ```bash
   cd /Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2
   # หยุด server เดิม (Ctrl+C)
   # เริ่ม server ใหม่
   python mcp_velociraptor_bridge.py
   ```

2. **ทดสอบจาก UI:**
   - เปิด http://localhost:3000
   - ไปที่ Forensic > Triage > Analysis
   - เลือก Linux client
   - เลือก Linux tools ที่ต้องการ
   - กด Analyze

3. **ตรวจสอบผลลัพธ์:**
   - ดูใน Results section
   - ตรวจสอบว่าข้อมูลครบถ้วน
   - ดาวน์โหลด JSON results

---

## ⚠️ หมายเหตุสำคัญ

### Artifacts ที่ต้องติดตั้งใน Velociraptor:

**Exchange Artifacts (ต้องติดตั้งก่อนใช้งาน):**
- Exchange.Linux.Collection.Autoruns
- Exchange.Linux.Collection.History
- Exchange.Linux.Collection.NetworkConfig
- Exchange.Linux.Collection.SysConfig
- Exchange.Linux.Collection.SysLogs
- Exchange.Linux.Collection.UserConfig
- Exchange.Linux.Sys.APTHistory
- Exchange.Linux.System.PAM
- Exchange.Linux.Memory.AVML

**วิธีติดตั้ง Exchange Artifacts:**
1. เปิด Velociraptor Web UI
2. ไปที่ View Artifacts
3. ค้นหา "Exchange.Linux"
4. กด Import artifact
5. หรือดาวน์โหลดจาก: https://docs.velociraptor.app/exchange/

**Standard Linux Artifacts (มีอยู่แล้วใน Velociraptor):**
- Linux.Sys.*
- Linux.Users.*
- Linux.Debian.*
- Linux.RHEL.*
- Linux.SuSE.*
- Linux.Mounts
- Linux.Network.*

---

## 🔧 Troubleshooting

### ถ้า Artifact ไม่พบ:
```
Error: Artifact not found: Exchange.Linux.Collection.Autoruns
```

**แก้ไข:**
1. ติดตั้ง Exchange artifact ใน Velociraptor
2. หรือใช้ alternative artifact แทน
3. หรือ disable tool นั้นใน UI

### ถ้า MCP Server ไม่ตอบสนอง:
1. ตรวจสอบว่า server ทำงานอยู่
2. ตรวจสอบ logs
3. Restart server

### ถ้า Client ไม่รองรับ:
- บาง artifacts อาจไม่รองรับบางรุ่นของ Linux
- ตรวจสอบ compatibility ใน Velociraptor docs

---

## 📚 เอกสารอ้างอิง

- [Velociraptor Documentation](https://docs.velociraptor.app/)
- [Velociraptor Exchange](https://docs.velociraptor.app/exchange/)
- [Linux Artifacts Reference](https://docs.velociraptor.app/artifact_references/pages/linux/)
- [Exchange Linux Artifacts](https://docs.velociraptor.app/exchange/?tag=Linux)

---

## ✅ Checklist

- [x] เพิ่ม 14 backend functions ใน mcp_velociraptor_bridge.py
- [x] เพิ่ม 16 tools ใน TriageAnalysis.jsx
- [x] อัพเดท iconMap
- [x] อัพเดท getToolDisplayName
- [x] อัพเดท getToolDescription
- [x] อัพเดท toolMapping
- [ ] ทดสอบทุก tool กับ Linux client จริง
- [ ] ติดตั้ง Exchange artifacts ใน Velociraptor
- [ ] สร้าง documentation สำหรับผู้ใช้

---

**สถานะ:** ✅ พร้อมทดสอบ
**วันที่อัพเดท:** 2025-01-07
**ผู้อัพเดท:** Claude Sonnet 4.5
