# Offline Collection Analysis Plan

## Evidence ที่ได้จาก KAPE SANS Triage

| หมวด | หลักฐาน | ตำแหน่งที่เก็บ | วิเคราะห์ได้อะไร |
|---|---|---|---|
| **Registry** | SAM, SYSTEM, SOFTWARE, SECURITY, NTUSER.DAT, UsrClass.dat | `C:\Windows\System32\config\`, User profiles | Autoruns, Services, Installed Programs, User activity, Network config |
| **Event Logs** | Security, System, Application, PowerShell, Sysmon, RDP ฯลฯ | `C:\Windows\System32\winevt\Logs\` | Login/Logout, Process creation, Network, Lateral movement |
| **Execution Evidence** | Prefetch, Amcache.hve, ShimCache (SYSTEM), BAM (SYSTEM) | `C:\Windows\Prefetch\`, Registry | โปรแกรมที่เคยรัน, เวลาที่รัน, จำนวนครั้ง |
| **Persistence** | Scheduled Tasks XML, Startup folders, Services (Registry) | `C:\Windows\System32\Tasks\`, Registry | Malware persistence mechanisms |
| **File System** | $MFT, $J (USN Journal) | `C:\` root | Timeline ไฟล์ทั้งหมด, deleted files |
| **User Activity** | Recent files (LNK), Jump Lists, Shellbags, UserAssist | User profile folders | ไฟล์ที่เปิด, โปรแกรมที่ใช้, folder ที่เข้าถึง |
| **Browser** | Chrome/Edge/Firefox history, downloads, cookies | AppData folders | เว็บที่เข้า, ไฟล์ที่ download |
| **Network** | SRUM (System Resource Usage Monitor) | `C:\Windows\System32\sru\` | Network usage per process, data transfer |
| **PowerShell** | ConsoleHost_history, ScriptBlock logs | User profile, Event Logs | คำสั่งที่รัน, scripts ที่ execute |

---

## Server-Side VQL Artifacts สำหรับ Parse ข้อมูล KAPE

| วิเคราะห์ | Velociraptor Artifact ที่ใช้ parse | เทียบกับ live tool |
|---|---|---|
| Registry → Autoruns/Services | `Windows.Analysis.EvidenceOfExecution` | `scheduled_tasks`, `services`, `startup_items` |
| Prefetch → Execution history | `Windows.Forensics.Prefetch` | `prefetch` |
| Amcache → Program execution | `Windows.Detection.Amcache` | `amcache` |
| Event Logs → Security events | `Windows.EventLogs.Evtx` | Event log analysis |
| $MFT → File timeline | `Windows.NTFS.MFT` | Timeline |
| SRUM → Network per process | `Windows.Forensics.SRUM` | Network analysis |

---

## Analysis Approach

### Phase 1: File Metadata + Hash Analysis (เร็ว, ได้ทันที)

ใช้ข้อมูลจาก `Windows.KapeFiles.Targets/All File Metadata` ที่ import มา

| การวิเคราะห์ | วิธีการ | ตัวอย่างผลลัพธ์ |
|---|---|---|
| **Suspicious File Paths** | ตรวจไฟล์ exe/dll/script ใน temp, public, recycle bin | `C:\Users\Public\payload.exe` → **Critical** |
| **Hash Reputation (VirusTotal)** | ส่ง SHA256/MD5 ไปเช็คกับ VirusTotal | `mimikatz.exe` → 58/72 engines detected → **Critical** |
| **Known Malicious Tools** | เทียบชื่อไฟล์กับรายชื่อ offensive tools | `psexec.exe`, `ncat.exe`, `chisel.exe` → **High** |
| **Unsigned Executables in System Paths** | ไฟล์ exe/dll ที่ไม่ควรอยู่ใน system folders | `C:\Windows\Temp\svc.exe` → **High** |
| **Recently Modified Files** | ไฟล์ที่ timestamp ผิดปกติ (Btime > Mtime = timestomping) | Timestamp anomaly detected → **Medium** |
| **File Size Anomalies** | ไฟล์ขนาดเล็กมากหรือใหญ่ผิดปกติใน paths ที่ไม่ควรมี | 0-byte exe in startup → **Medium** |
| **Script Files** | .ps1, .bat, .vbs, .js ใน paths ที่น่าสงสัย | `C:\ProgramData\update.ps1` → **High** |

#### สิ่งที่ไม่ได้จาก File Metadata

| ไม่ได้ | เหตุผล | ต้องใช้อะไร |
|---|---|---|
| Process ที่กำลังรันอยู่ | KAPE เก็บแค่ไฟล์ ไม่ได้ snapshot process | Live pslist |
| Network connections | ไม่มีข้อมูล network state | Live netstat หรือ SRUM parsing |
| Registry content (services, autoruns) | KAPE เก็บ registry hive เป็นไฟล์ แต่ต้อง parse | Server-side registry parsing |
| Event log entries | เก็บ .evtx เป็นไฟล์ แต่ต้อง parse | Server-side evtx parsing |
| Prefetch execution count | เก็บ .pf เป็นไฟล์ แต่ต้อง parse | Server-side prefetch parsing |

### Phase 2: Server-Side Parsing (ลึกกว่า, ซับซ้อนกว่า)

ใช้ Velociraptor server-side VQL artifacts parse ไฟล์ที่ KAPE เก็บมา

| ลำดับ | หลักฐาน | สิ่งที่ได้ | ความยากในการ implement |
|---|---|---|---|
| 1 | **Prefetch** | Execution history — โปรแกรมที่เคยรัน + จำนวนครั้ง | ง่าย |
| 2 | **Amcache** | Program execution + SHA1 hashes | ง่าย |
| 3 | **Event Logs** | Login/Logoff, Process creation, PowerShell, RDP | ปานกลาง |
| 4 | **Registry Hives** | Services, Scheduled Tasks, Autoruns, User activity | ปานกลาง |
| 5 | **$MFT** | Complete file timeline | ซับซ้อน |
| 6 | **SRUM** | Network usage per process | ซับซ้อน |

---

## Severity Scoring

ใช้ `severity_scorer.py` ที่มีอยู่ โดย map ข้อมูลจาก KAPE ไปยัง 4 categories:

| Category | Score Range | ข้อมูลจาก KAPE |
|---|---|---|
| **Processes** | 0-100 | File metadata (suspicious executables) |
| **Network** | 0-100 | SRUM data (Phase 2) |
| **Persistence** | 0-100 | Registry + Scheduled Tasks (Phase 2) |
| **Execution Evidence** | 0-100 | Prefetch + Amcache + File timestamps |

**Overall Score** = max ของทุก category

| Level | Score |
|---|---|
| Critical | >= 80 |
| High | >= 60 |
| Medium | >= 40 |
| Low | < 40 |

---

## Implementation Priority

1. **Phase 1**: File Metadata + Hash Analysis → Severity Score
2. **Phase 2a**: Prefetch + Amcache parsing → Execution Evidence
3. **Phase 2b**: Event Log parsing → Security Events
4. **Phase 2c**: Registry parsing → Persistence Analysis
5. **Phase 2d**: $MFT + SRUM → Timeline + Network
