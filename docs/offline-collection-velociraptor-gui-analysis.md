# วิธีวิเคราะห์หลักฐานจาก Imported Offline Collection ผ่าน Velociraptor GUI

หลังจาก import offline collector (.zip) เข้า Velociraptor ด้วย `Server.Utils.ImportCollection` แล้ว ข้อมูลจะถูกเก็บเป็น virtual client สามารถวิเคราะห์ผ่าน Velociraptor GUI ได้ดังนี้

---

## 1. เข้าถึง Imported Client

1. เปิด Velociraptor GUI
2. ไปที่ **Search** (แถบค้นหาด้านบน)
3. ค้นหาด้วย hostname หรือ client_id ที่ได้จากการ import (เช่น `C.a23eeb8b-21e5-4b09-b632-ef134a82efe9`)
4. คลิกเลือก client

---

## 2. ดูข้อมูลที่ Import มา

### 2.1 ดูไฟล์ที่ collect มา
- ไปที่ **Collected Artifacts** tab
- เลือก flow ที่ import มา (เช่น `Windows.KapeFiles.Targets`)
- คลิก **Uploaded Files** tab → เห็นรายการไฟล์ทั้งหมด
- คลิก **Results** tab → เห็น file metadata

### 2.2 Browse ไฟล์ผ่าน VFS
- ไปที่ **VFS** (Virtual File System) tab
- Navigate ไปที่ `collections/<flow_id>/uploads/` 
- สามารถ browse และ download ไฟล์ที่ collect มาได้

---

## 3. วิเคราะห์ด้วย Notebook (VQL)

ไปที่ **Notebooks** → **New Notebook** → เพิ่ม VQL cell แล้วรัน query ต่อไปนี้

### 3.1 ดู File Metadata ทั้งหมด

```sql
SELECT SourceFile, FileSize, SourceFileSha256, Created, Modified
FROM source(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U',
    artifact='Windows.KapeFiles.Targets/Uploads'
)
ORDER BY Modified DESC
```

### 3.2 Parse Registry — UserAssist (โปรแกรมที่เคยรัน)

```sql
LET ntuser_files = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'NTUSER.DAT$'
  AND NOT OSPath =~ '(LOG|\.TM\.)'

SELECT * FROM foreach(
    row=ntuser_files,
    query={
        SELECT Name, NumberOfExecutions, LastExecution, _Source
        FROM Artifact.Windows.Registry.UserAssist(
            source=OSPath,
            accessor='collector'
        )
    }
)
```

### 3.3 Parse Registry — AppCompatCache (ShimCache)

```sql
LET system_hive = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'config\\\\SYSTEM$'
LIMIT 1

SELECT * FROM foreach(
    row=system_hive,
    query={
        SELECT ModificationTime, Path, ExecutionFlag
        FROM Artifact.Windows.Registry.AppCompatCache(
            source=OSPath,
            accessor='collector'
        )
    }
)
```

### 3.4 Parse Amcache

```sql
LET amcache_file = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'Amcache.hve$'
  AND NOT OSPath =~ 'LOG'
LIMIT 1

SELECT * FROM foreach(
    row=amcache_file,
    query={
        SELECT FullPath, SHA1, Publisher, CompileTime, LastModified
        FROM Artifact.Windows.Detection.Amcache(
            source=OSPath,
            accessor='collector'
        )
    }
)
```

### 3.5 Parse Prefetch

```sql
SELECT Executable, LastRunTimes, RunCount, PrefetchFileName, Hash
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ '\\.pf$'
```

> **หมายเหตุ**: ถ้า KAPE ไม่ได้เก็บ Prefetch files ไว้ (ขึ้นกับ target ที่เลือก) query นี้อาจไม่มีผลลัพธ์

### 3.6 Parse Event Logs — Security (Login/Logoff)

```sql
LET security_log = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'Security.evtx$'
LIMIT 1

SELECT * FROM foreach(
    row=security_log,
    query={
        SELECT System.TimeCreated.SystemTime AS Timestamp,
               System.EventID.Value AS EventID,
               EventData.TargetUserName AS User,
               EventData.LogonType AS LogonType,
               EventData.IpAddress AS SourceIP,
               System.Computer AS Computer
        FROM parse_evtx(filename=OSPath, accessor='collector')
        WHERE System.EventID.Value IN (4624, 4625, 4634, 4647, 4648)
    }
)
ORDER BY Timestamp DESC
LIMIT 500
```

**Event IDs:**
- `4624` — Successful logon
- `4625` — Failed logon
- `4634` — Logoff
- `4647` — User-initiated logoff
- `4648` — Explicit credentials (RunAs)

### 3.7 Parse Event Logs — PowerShell ScriptBlock

```sql
LET ps_log = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'PowerShell%4Operational.evtx$'
   OR OSPath =~ 'PowershellScriptblock'
LIMIT 1

SELECT * FROM foreach(
    row=ps_log,
    query={
        SELECT System.TimeCreated.SystemTime AS Timestamp,
               System.EventID.Value AS EventID,
               EventData.ScriptBlockText AS ScriptBlock
        FROM parse_evtx(filename=OSPath, accessor='collector')
        WHERE System.EventID.Value = 4104
    }
)
ORDER BY Timestamp DESC
LIMIT 100
```

### 3.8 Parse Event Logs — RDP Authentication

```sql
LET rdp_logs <= SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'TerminalServices-RemoteConnectionManager%4Operational.evtx$'
   OR OSPath =~ 'TerminalServices-LocalSessionManager%4Operational.evtx$'

SELECT * FROM foreach(
    row=rdp_logs,
    query={
        SELECT System.TimeCreated.SystemTime AS Timestamp,
               System.EventID.Value AS EventID,
               UserData AS Data,
               System.Computer AS Computer
        FROM parse_evtx(filename=OSPath, accessor='collector')
        WHERE System.EventID.Value IN (1149, 21, 22, 23, 24, 25)
    }
)
ORDER BY Timestamp DESC
```

### 3.9 Parse Event Logs — Process Creation (Sysmon Event ID 1)

```sql
LET sysmon_log = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'Sysmon%4Operational.evtx$'
   OR OSPath =~ 'Microsoft-Windows-Sysmon'
LIMIT 1

SELECT * FROM foreach(
    row=sysmon_log,
    query={
        SELECT System.TimeCreated.SystemTime AS Timestamp,
               EventData.Image AS Process,
               EventData.CommandLine AS CommandLine,
               EventData.ParentImage AS ParentProcess,
               EventData.User AS User,
               EventData.Hashes AS Hashes
        FROM parse_evtx(filename=OSPath, accessor='collector')
        WHERE System.EventID.Value = 1
    }
)
ORDER BY Timestamp DESC
LIMIT 500
```

### 3.10 Parse Scheduled Tasks (XML files)

```sql
SELECT OSPath,
       parse_xml(file=OSPath, accessor='collector') AS TaskConfig
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ '\\\\Tasks\\\\'
  AND NOT OSPath =~ '\\.(xml|log)$'
```

### 3.11 Parse Windows Services (จาก SYSTEM registry)

```sql
LET system_hive = SELECT OSPath
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
WHERE OSPath =~ 'config\\\\SYSTEM$'
LIMIT 1

SELECT * FROM foreach(
    row=system_hive,
    query={
        SELECT Name, Type, Start, ImagePath, DisplayName
        FROM Artifact.Windows.System.Services(
            source=OSPath,
            accessor='collector'
        )
    }
)
```

### 3.12 สร้าง Timeline รวม

```sql
LET all_events = SELECT Modified AS Timestamp, 'file_modified' AS Type, SourceFile AS Detail
FROM source(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U',
    artifact='Windows.KapeFiles.Targets/All File Metadata'
)
WHERE Modified > '2026-01-01'

SELECT * FROM all_events
ORDER BY Timestamp DESC
LIMIT 1000
```

---

## 4. ใช้ Hunt กับ Imported Data

> **หมายเหตุ**: Hunt จะไม่ทำงานกับ imported client เพราะ Hunt ส่ง artifact ให้ client agent รัน ซึ่ง imported client ไม่มี agent จริง ต้องใช้ **Notebook VQL** แทน

---

## 5. Tips & Tricks

### ดูรายการไฟล์ที่ import มาทั้งหมด
```sql
SELECT OSPath, Size
FROM uploads(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U'
)
ORDER BY Size DESC
```

### ค้นหาไฟล์ที่น่าสงสัย (exe/dll ใน temp paths)
```sql
SELECT SourceFile, FileSize, SourceFileSha256
FROM source(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U',
    artifact='Windows.KapeFiles.Targets/Uploads'
)
WHERE SourceFile =~ '\\.(exe|dll|ps1|bat|vbs)$'
  AND SourceFile =~ '(?i)(temp|tmp|public|appdata|downloads|desktop)'
```

### ตรวจสอบ hash กับ VirusTotal
```sql
SELECT SourceFile, SourceFileSha256,
       hash_lookup(sha256=SourceFileSha256) AS VTResult
FROM source(
    client_id='C.a23eeb8b-21e5-4b09-b632-ef134a82efe9',
    flow_id='F.D7UAJSJJJOK0U',
    artifact='Windows.KapeFiles.Targets/Uploads'
)
WHERE SourceFile =~ '\\.(exe|dll)$'
```

> **หมายเหตุ**: `hash_lookup()` ต้อง configure VT API key ใน Velociraptor server ก่อน

### Export ผลลัพธ์เป็น CSV
- หลังรัน VQL ใน Notebook → คลิกปุ่ม **Download CSV** หรือ **Download JSON**

---

## 6. สิ่งสำคัญที่ต้องระวัง

| ข้อจำกัด | คำอธิบาย |
|---|---|
| **ห้ามรัน Client Artifacts** | เช่น `Windows.Registry.UserAssist`, `Windows.System.Pslist` — จะค้างที่ "Scheduled" ตลอดเพราะไม่มี agent |
| **ใช้ Notebook VQL เท่านั้น** | วิเคราะห์ผ่าน VQL โดยอ่านจากไฟล์ที่ import มา ด้วย `accessor='collector'` |
| **accessor='collector'** | ต้องระบุ `accessor='collector'` เมื่อ parse ไฟล์จาก imported collection |
| **flow_id ต้องถูกต้อง** | ใช้ flow_id จากการ import (ดูได้จาก Collected Artifacts) |
| **ข้อมูลเป็น snapshot** | ข้อมูลเป็น ณ เวลาที่รัน offline collector ไม่ใช่ realtime |
