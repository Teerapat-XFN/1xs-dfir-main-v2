# หลักฐาน DFIR เพิ่มเติมที่สกัดได้จาก Offline Collector

นอกเหนือจากที่ implement แล้ว (UserAssist, Amcache, ShimCache, BAM, Services, Autoruns, Scheduled Tasks, Installed Programs, RecentDocs, Shellbags, MountPoints, USB Storage, Event Logs 10 ประเภท)

---

## 1. Browser Forensics

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ | ประโยชน์ DFIR |
|---|---|---|---|
| **Chrome History** | `AppData/Local/Google/Chrome/User Data/Default/History` (SQLite) | URLs, visit timestamps, visit count | เว็บที่ attacker เข้าถึง, C2 panels, download pages |
| **Chrome Downloads** | เดียวกับ History | Downloaded files, source URLs | Malware delivery vector |
| **Chrome Cookies** | `Cookies` (SQLite) | Session cookies, domains | Session hijacking evidence |
| **Chrome Login Data** | `Login Data` (SQLite) | Saved credentials (encrypted) | Credential theft indicator |
| **Edge History** | `AppData/Local/Microsoft/Edge/User Data/Default/History` | เหมือน Chrome | |
| **Firefox History** | `AppData/Roaming/Mozilla/Firefox/Profiles/*/places.sqlite` | URLs, bookmarks | |
| **IE/Edge Legacy** | `WebCacheV01.dat` (ESE DB) | Browsing history, cache | |

### วิธี Parse
```sql
-- Chrome History (SQLite in VFS)
SELECT url, title, visit_count, 
    timestamp(epoch=last_visit_time/1000000 - 11644473600) AS LastVisit
FROM sqlite(file=<vfs_path>, query="SELECT * FROM urls ORDER BY last_visit_time DESC")
```

---

## 2. PowerShell History

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **ConsoleHost_history.txt** | `AppData/Roaming/Microsoft/Windows/PowerShell/PSReadLine/ConsoleHost_history.txt` | คำสั่ง PowerShell ทั้งหมดที่ user พิมพ์ |

### วิธี Parse
```sql
SELECT * FROM read_file(
    filename=<vfs_path_to_history_txt>,
    accessor='fs'
)
```

### ประโยชน์
- เห็นคำสั่งที่ attacker รันโดยตรง
- Lateral movement commands (Enter-PSSession, Invoke-Command)
- Download cradles (IEX, WebClient)

---

## 3. Windows Search Index

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **Windows.edb** | `ProgramData/Microsoft/Search/Data/Applications/Windows/Windows.edb` | ข้อมูลทุกไฟล์ที่ Windows index ไว้ รวมถึงไฟล์ที่ถูกลบแล้ว |

### ประโยชน์
- เห็นไฟล์ที่ถูกลบไปแล้ว (evidence destruction)
- Email content ที่ถูก index
- Document content fragments

---

## 4. SRUM (System Resource Usage Monitor)

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **SRUDB.dat** | `Windows/System32/sru/SRUDB.dat` (ESE DB) | Network usage per process, CPU/memory usage per process, ย้อนหลัง 30-60 วัน |

### ประโยชน์
- เห็น process ที่ส่ง data ออกจำนวนมาก (data exfiltration)
- Process ที่เคยรันแม้จะถูกลบไปแล้ว
- Network usage timeline

---

## 5. Jump Lists

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **AutomaticDestinations** | `AppData/Roaming/Microsoft/Windows/Recent/AutomaticDestinations/*.automaticDestinations-ms` | ไฟล์ที่เปิดล่าสุดจากแต่ละ application + timestamps |
| **CustomDestinations** | `*.customDestinations-ms` | Pinned items + recent items |

### ประโยชน์
- ไฟล์ที่ attacker เปิดดู
- Applications ที่ใช้ + ไฟล์ที่เข้าถึง
- Evidence ของ lateral movement (RDP jump lists)

---

## 6. LNK Files (Shortcuts)

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **Recent LNK files** | `AppData/Roaming/Microsoft/Windows/Recent/*.lnk` | Target path, MAC timestamps, volume serial, network paths |

### ประโยชน์
- ไฟล์ที่เคยเปิด (แม้ไฟล์ต้นทางถูกลบแล้ว)
- Network shares ที่เคย access
- USB drive serial numbers

---

## 7. $MFT Analysis (Master File Table)

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **$MFT** | `$MFT` (collected by KAPE) | ข้อมูลทุกไฟล์บน NTFS volume รวมถึง deleted files |

### วิธี Parse
```sql
SELECT * FROM parse_mft(filename=<vfs_path_to_mft>, accessor='fs')
WHERE InUse = false  -- deleted files
ORDER BY SI_Modified DESC
```

### ประโยชน์
- **Deleted file recovery** — เห็นไฟล์ที่ attacker ลบ
- **Timestomping detection** — เปรียบเทียบ $SI timestamps vs $FN timestamps
- **Complete file timeline** — ทุกไฟล์ที่เคยมีบน disk

---

## 8. USN Journal ($J)

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **$UsnJrnl:$J** | `$Extend/$UsnJrnl:$J` | Change journal — ทุก file operation (create, modify, delete, rename) |

### วิธี Parse
```sql
SELECT * FROM parse_usn(filename=<vfs_path>, accessor='fs')
WHERE Reason =~ 'DATA_EXTEND|FILE_CREATE|FILE_DELETE'
ORDER BY Timestamp DESC
```

### ประโยชน์
- เห็น file operations ย้อนหลัง
- Malware staging (create → execute → delete pattern)
- Data exfiltration evidence (large file copies)

---

## 9. WMI Repository

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **OBJECTS.DATA** | `Windows/System32/wbem/Repository/OBJECTS.DATA` | WMI subscriptions, event filters, consumers |

### ประโยชน์
- WMI persistence mechanisms (มักใช้โดย APT)
- Event subscriptions ที่ suspicious
- Fileless malware indicators

---

## 10. RDP Bitmap Cache

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **bcache*.bmc** | `AppData/Local/Microsoft/Terminal Server Client/Cache/bcache*.bmc` | Screenshots fragments จาก RDP sessions |

### ประโยชน์
- เห็นหน้าจอของเครื่องที่ attacker RDP ไป
- Visual evidence ของ lateral movement

---

## 11. Recycle Bin

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **$I files** | `$Recycle.Bin/<SID>/$I*` | Original filename, path, deletion time, file size |
| **$R files** | `$Recycle.Bin/<SID>/$R*` | Actual deleted file content |

### ประโยชน์
- ไฟล์ที่ attacker ลบลง Recycle Bin
- Recovery ของ deleted evidence

---

## 12. ETL Traces (Event Trace Logs)

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **WMI RtBackup ETL** | `Windows/System32/LogFiles/WMI/RtBackup/*.etl` | Real-time event traces |
| **Sysmon ETL** | `EtwRTSYSMON TRACE.etl` | Sysmon events ก่อนเขียนลง evtx |

---

## 13. Group Policy

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **GroupPolicy** | `Windows/System32/GroupPolicy/**` | Applied policies |
| **gpt.ini** | `GroupPolicy/gpt.ini` | GPO version |

### ประโยชน์
- ตรวจสอบว่า policy ถูกเปลี่ยนแปลง
- Persistence ผ่าน GPO

---

## 14. Crypto / Certificate

| หลักฐาน | ไฟล์ | ข้อมูลที่ได้ |
|---|---|---|
| **Certificate Store** | Registry `SOFTWARE/Microsoft/SystemCertificates` | Installed certificates |
| **Crypto keys** | `AppData/Roaming/Microsoft/Crypto/RSA` | Encrypted private keys |

### ประโยชน์
- Rogue certificates (MITM)
- Certificate-based persistence

---

## สรุปลำดับความสำคัญสำหรับ DFIR

### Priority 1 — High Impact, ง่าย implement
| หลักฐาน | เหตุผล |
|---|---|
| **$MFT** | เห็น deleted files + timestomping + complete timeline |
| **PowerShell History** | เห็นคำสั่งที่ attacker รันโดยตรง |
| **Jump Lists** | ไฟล์ที่เปิด + RDP targets |
| **LNK Files** | Network shares + USB evidence |

### Priority 2 — High Impact, ปานกลาง
| หลักฐาน | เหตุผล |
|---|---|
| **SRUM** | Network usage per process = data exfiltration detection |
| **Browser History** | C2 panels, download sources |
| **USN Journal** | File operation timeline |
| **Recycle Bin** | Deleted evidence recovery |

### Priority 3 — Specialized
| หลักฐาน | เหตุผล |
|---|---|
| **WMI Repository** | APT persistence |
| **RDP Bitmap Cache** | Visual lateral movement evidence |
| **Windows Search Index** | Content of deleted files |
| **ETL Traces** | Low-level event data |
