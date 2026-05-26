# VQL Queries สำหรับวิเคราะห์ Imported Offline Collection

## Pattern พื้นฐาน

```sql
-- อ่าน registry hive จาก imported collection
glob(
    globs='**',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath='clients/<CLIENT_ID>/collections/<FLOW_ID>/uploads/auto/<HIVE_PATH>',
        Path='<REGISTRY_KEY_PATH>'
    )
)

-- อ่าน event log จาก imported collection
parse_evtx(
    filename=pathspec(
        DelegateAccessor='fs',
        DelegatePath='clients/<CLIENT_ID>/collections/<FLOW_ID>/uploads/auto/<EVTX_PATH>'
    ),
    accessor='fs'
)
```

---

## ตัวแปรที่ใช้ร่วมกัน

```sql
-- เปลี่ยนค่าเหล่านี้ตาม imported collection
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET BASE_PATH <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/'
```

---

## 1. UserAssist (โปรแกรมที่เคยรัน)

**Registry Hive:** NTUSER.DAT  
**ข้อมูลที่ได้:** ชื่อโปรแกรม, จำนวนครั้งที่รัน, เวลาที่รันล่าสุด

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET hive_path <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Users/Administrator/NTUSER.DAT'

LET userAssistProfile = '''
[
  ["Header", 0, [
    ["NumberOfExecutions", 4, "uint32"],
    ["LastExecution", 60, "uint64"]
  ]]
]
'''

LET keys = SELECT OSPath, Data
FROM glob(
    globs='**',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=hive_path,
        Path='Software/Microsoft/Windows/CurrentVersion/Explorer/UserAssist'
    )
)
WHERE OSPath =~ 'Count\\\\'
  AND Data.type =~ 'REG_BINARY'
  AND NOT OSPath =~ 'UEME_CTL'

SELECT
    rot13(string=split(string=OSPath.Path, sep='Count\\\\')[-1]) AS Program,
    parse_binary(
        filename=Data.value,
        accessor='data',
        profile=userAssistProfile,
        struct='Header'
    ).NumberOfExecutions AS RunCount,
    timestamp(winfiletime=parse_binary(
        filename=Data.value,
        accessor='data',
        profile=userAssistProfile,
        struct='Header'
    ).LastExecution) AS LastExecution
FROM keys
WHERE RunCount > 0
ORDER BY LastExecution DESC
```

---

## 2. ShimCache / AppCompatCache (โปรแกรมที่เคย execute)

**Registry Hive:** SYSTEM  
**ข้อมูลที่ได้:** Path ของโปรแกรม, เวลา modification, execution flag

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET system_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/config/SYSTEM'

SELECT OSPath, Data
FROM glob(
    globs='**',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=system_hive,
        Path='ControlSet001/Control/Session Manager/AppCompatCache'
    )
)
```

---

## 3. Windows Services (จาก SYSTEM registry)

**Registry Hive:** SYSTEM  
**ข้อมูลที่ได้:** ชื่อ service, image path, start type

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET system_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/config/SYSTEM'

SELECT
    OSPath.Path AS ServiceName,
    Data.value AS Value,
    Name
FROM glob(
    globs='*/*',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=system_hive,
        Path='ControlSet001/Services'
    )
)
WHERE Name IN ('ImagePath', 'DisplayName', 'Start', 'Type', 'Description')
ORDER BY ServiceName
```

---

## 4. Installed Programs (จาก SOFTWARE registry)

**Registry Hive:** SOFTWARE  
**ข้อมูลที่ได้:** ชื่อโปรแกรม, version, publisher, install date

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET software_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/config/SOFTWARE'

SELECT
    OSPath.Path AS KeyPath,
    Name,
    Data.value AS Value
FROM glob(
    globs='*/*',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=software_hive,
        Path='Microsoft/Windows/CurrentVersion/Uninstall'
    )
)
WHERE Name IN ('DisplayName', 'DisplayVersion', 'Publisher', 'InstallDate', 'InstallLocation')
  AND Data.value
ORDER BY KeyPath
```

---

## 5. Run / RunOnce Keys (Autoruns / Persistence)

**Registry Hive:** SOFTWARE + NTUSER.DAT  
**ข้อมูลที่ได้:** Programs configured to run at startup

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET software_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/config/SOFTWARE'

-- Machine Run keys
SELECT
    'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' AS Source,
    Name,
    Data.value AS Command
FROM glob(
    globs='*',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=software_hive,
        Path='Microsoft/Windows/CurrentVersion/Run'
    )
)
```

```sql
-- User Run keys (from NTUSER.DAT)
LET ntuser_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Users/Administrator/NTUSER.DAT'

SELECT
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' AS Source,
    Name,
    Data.value AS Command
FROM glob(
    globs='*',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=ntuser_hive,
        Path='Software/Microsoft/Windows/CurrentVersion/Run'
    )
)
```

---

## 6. Event Logs — Security (Login/Logoff)

**File:** Security.evtx  
**ข้อมูลที่ได้:** Login events, failed logins, logoff

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET evtx_path <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/winevt/Logs/Security.evtx'

SELECT
    System.TimeCreated.SystemTime AS Timestamp,
    System.EventID.Value AS EventID,
    EventData.TargetUserName AS User,
    EventData.LogonType AS LogonType,
    EventData.IpAddress AS SourceIP,
    System.Computer AS Computer
FROM parse_evtx(
    filename=evtx_path,
    accessor='fs'
)
WHERE System.EventID.Value IN (4624, 4625, 4634, 4647, 4648)
ORDER BY Timestamp DESC
LIMIT 500
```

**Event IDs:**
- `4624` — Successful logon
- `4625` — Failed logon
- `4634` — Logoff
- `4647` — User-initiated logoff
- `4648` — Explicit credentials (RunAs)

---

## 7. Event Logs — PowerShell ScriptBlock

**File:** PowerShell Operational.evtx  
**ข้อมูลที่ได้:** PowerShell scripts ที่ถูก execute

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET evtx_path <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/winevt/Logs/Microsoft-Windows-PowerShell%4Operational.evtx'

SELECT
    System.TimeCreated.SystemTime AS Timestamp,
    System.EventID.Value AS EventID,
    EventData.ScriptBlockText AS ScriptBlock
FROM parse_evtx(
    filename=evtx_path,
    accessor='fs'
)
WHERE System.EventID.Value = 4104
ORDER BY Timestamp DESC
LIMIT 100
```

---

## 8. Event Logs — RDP Authentication

**File:** TerminalServices-RemoteConnectionManager Operational.evtx  
**ข้อมูลที่ได้:** RDP connection events

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET evtx_path <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/winevt/Logs/Microsoft-Windows-TerminalServices-RemoteConnectionManager%4Operational.evtx'

SELECT
    System.TimeCreated.SystemTime AS Timestamp,
    System.EventID.Value AS EventID,
    UserData AS Data,
    System.Computer AS Computer
FROM parse_evtx(
    filename=evtx_path,
    accessor='fs'
)
WHERE System.EventID.Value IN (1149, 21, 22, 23, 24, 25)
ORDER BY Timestamp DESC
```

---

## 9. Event Logs — Sysmon (Process Creation)

**File:** Sysmon Operational.evtx  
**ข้อมูลที่ได้:** Process creation, network connections, file creation

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET evtx_path <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/winevt/Logs/Microsoft-Windows-Sysmon%4Operational.evtx'

SELECT
    System.TimeCreated.SystemTime AS Timestamp,
    System.EventID.Value AS EventID,
    EventData.Image AS Process,
    EventData.CommandLine AS CommandLine,
    EventData.ParentImage AS ParentProcess,
    EventData.User AS User,
    EventData.Hashes AS Hashes
FROM parse_evtx(
    filename=evtx_path,
    accessor='fs'
)
WHERE System.EventID.Value = 1
ORDER BY Timestamp DESC
LIMIT 500
```

**Sysmon Event IDs:**
- `1` — Process Creation
- `3` — Network Connection
- `7` — Image Loaded (DLL)
- `11` — File Created
- `13` — Registry Value Set
- `22` — DNS Query

---

## 10. Event Logs — Event Log Cleared

**File:** System.evtx  
**ข้อมูลที่ได้:** Evidence of log clearing (anti-forensics)

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET evtx_path <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/winevt/Logs/System.evtx'

SELECT
    System.TimeCreated.SystemTime AS Timestamp,
    System.EventID.Value AS EventID,
    UserData AS Data,
    System.Computer AS Computer
FROM parse_evtx(
    filename=evtx_path,
    accessor='fs'
)
WHERE System.EventID.Value = 104
ORDER BY Timestamp DESC
```

---

## 11. Scheduled Tasks (XML files)

**ข้อมูลที่ได้:** Task name, command, schedule, user

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'

SELECT 
    client_path AS TaskFile,
    file_size
FROM uploads(
    client_id=CLIENT_ID,
    flow_id=FLOW_ID
)
WHERE client_path =~ '\\\\Tasks\\\\'
  AND file_size > 0
ORDER BY client_path
```

---

## 12. Amcache (Program Execution History)

**Registry Hive:** Amcache.hve  
**ข้อมูลที่ได้:** Programs ที่เคยรัน, SHA1 hashes, publisher

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET amcache_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/AppCompat/Programs/Amcache.hve'

SELECT
    OSPath.Path AS KeyPath,
    Name,
    Data.value AS Value
FROM glob(
    globs='*/*',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=amcache_hive,
        Path='Root/InventoryApplicationFile'
    )
)
WHERE Name IN ('Name', 'LowerCaseLongPath', 'Publisher', 'BinFileVersion', 'FileId', 'LinkDate', 'Size')
  AND Data.value
ORDER BY KeyPath
```

---

## 13. SAM — Local Users

**Registry Hive:** SAM  
**ข้อมูลที่ได้:** Local user accounts

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'
LET sam_hive <= 'clients/' + CLIENT_ID + '/collections/' + FLOW_ID + '/uploads/auto/C:/Windows/System32/config/SAM'

SELECT
    OSPath.Path AS KeyPath,
    Name,
    Data.value AS Value
FROM glob(
    globs='*/*',
    accessor='raw_reg',
    root=pathspec(
        DelegateAccessor='fs',
        DelegatePath=sam_hive,
        Path='SAM/Domains/Account/Users/Names'
    )
)
```

---

## 14. File Metadata + Hash Analysis (ใช้ source() — ไม่ต้อง parse)

```sql
LET CLIENT_ID <= 'C.a23eeb8b-21e5-4b09-b632-ef134a82efe9'
LET FLOW_ID <= 'F.D7UAJSJJJOK0U'

-- ไฟล์ที่น่าสงสัย (exe/dll/script ใน temp/public/downloads)
SELECT SourceFile, FileSize, SourceFileSha256, Created, Modified
FROM source(
    client_id=CLIENT_ID,
    flow_id=FLOW_ID,
    artifact='Windows.KapeFiles.Targets/Uploads'
)
WHERE SourceFile =~ '\\.(exe|dll|ps1|bat|vbs|js)$'
  AND SourceFile =~ '(?i)(temp|tmp|public|appdata|downloads|desktop|recycle)'
ORDER BY Modified DESC
```

---

## สรุป Pattern

| ประเภทข้อมูล | Accessor | VQL Function | Source File |
|---|---|---|---|
| Registry Hive | `raw_reg` + `pathspec(DelegateAccessor='fs')` | `glob()` | NTUSER.DAT, SYSTEM, SOFTWARE, SAM, Amcache.hve |
| Event Log | `fs` | `parse_evtx()` | *.evtx |
| File Metadata | (ไม่ต้อง) | `source()` | Windows.KapeFiles.Targets/Uploads |
| Uploaded Files | `fs` | `uploads()` | ทุกไฟล์ที่ collect มา |
