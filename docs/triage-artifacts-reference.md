# Triage Artifacts Reference

รายการ Velociraptor artifacts ทั้งหมดที่ถูกเรียกใช้งานใน 1XS-DFIR Triage Tool

---

## Windows Artifacts (36)

| # | Artifact | หมวด | คำอธิบาย |
|---|---|---|---|
| 1 | `Windows.System.Pslist` | Process | รายการ process ที่กำลังรัน |
| 2 | `Custom.Windows.ProcessTracker.PSList` | Process | Process tracker (custom) |
| 3 | `Windows.Network.NetstatEnriched/Netstat` | Network | Network connections + process info |
| 4 | `Windows.System.TaskScheduler` | Persistence | Scheduled tasks |
| 5 | `Windows.System.Services` | Persistence | Windows services |
| 6 | `Windows.Sys.StartupItems` | Persistence | Startup items |
| 7 | `Windows.Sys.Programs` | System | Installed programs |
| 8 | `Windows.Registry.RecentDocs` | User Activity | เอกสารที่เปิดล่าสุด |
| 9 | `Windows.Forensics.Shellbags` | User Activity | Explorer navigation history |
| 10 | `Windows.Registry.UserAssist` | Execution | โปรแกรมที่เคยรัน (UserAssist) |
| 11 | `Windows.Detection.Amcache` | Execution | Program execution history |
| 12 | `Windows.Forensics.Bam` | Execution | Background Activity Moderator |
| 13 | `Windows.Registry.AppCompatCache` | Execution | ShimCache |
| 14 | `Windows.Forensics.Prefetch` | Execution | Prefetch files |
| 15 | `Windows.Forensics.Timeline` | Timeline | Windows Timeline |
| 16 | `Windows.NTFS.MFT` | File System | Master File Table |
| 17 | `Windows.Mounted.Mass.Storage` | Device | USB/Mass storage history |
| 18 | `Windows.Analysis.EvidenceOfDownload` | User Activity | Download evidence |
| 19 | `Windows.Registry.MountPoints2` | Device | Mounted drives history |
| 20 | `Windows.Memory.Acquisition` | Memory | Memory dump |
| 21 | `Windows.KapeFiles.Targets` | Disk Collection | KAPE SANS Triage |
| 22 | `Windows.EventLogs.Cleared` | Event Log | Log clearing detection |
| 23 | `Windows.EventLogs.DHCP` | Event Log | DHCP events |
| 24 | `Windows.EventLogs.Evtx` | Event Log | Generic EVTX parser |
| 25 | `Windows.EventLogs.EvtxHunter` | Event Log | EVTX keyword search |
| 26 | `Windows.EventLogs.ExplicitLogon` | Event Log | Explicit logon (RunAs) |
| 27 | `Windows.EventLogs.Kerberoasting` | Event Log | Kerberoasting detection |
| 28 | `Windows.EventLogs.Modifications` | Event Log | Event log modifications |
| 29 | `Windows.EventLogs.PowershellModule` | Event Log | PowerShell module logging |
| 30 | `Windows.EventLogs.PowershellScriptblock` | Event Log | PowerShell ScriptBlock |
| 31 | `Windows.EventLogs.RDPAuth` | Event Log | RDP authentication |
| 32 | `Windows.EventLogs.ScheduledTasks` | Event Log | Task scheduler events |
| 33 | `Windows.System.PowerShell` | Utility | Run PowerShell commands |
| 34 | `Generic.Detection.Yara.Glob` | Scan | YARA rule scanning |
| 35 | `Generic.Collectors.File` | File | File collection (File Browser) |
| 36 | `Custom.Artifact.TEST` | Utility | Glob file listing (File Browser) |

---

## Linux Artifacts (24)

| # | Artifact | หมวด | คำอธิบาย |
|---|---|---|---|
| 1 | `Linux.Sys.Pslist` | Process | รายการ process |
| 2 | `Linux.Network.NetstatEnriched` | Network | Network connections |
| 3 | `Linux.Sys.Users` | System | User accounts |
| 4 | `Linux.Sys.Groups` | System | Groups |
| 5 | `Linux.Mounts` | System | Mounted filesystems |
| 6 | `Linux.Sys.CPUTime` | System | CPU usage |
| 7 | `Linux.Sys.Services` | Persistence | Systemd services |
| 8 | `Linux.Sys.Crontab` | Persistence | Cron jobs |
| 9 | `Linux.Sys.LastUserLogin` | User Activity | Last login records |
| 10 | `Linux.Debian.Packages` | Packages | Debian/Ubuntu packages |
| 11 | `Linux.RHEL.Packages` | Packages | RHEL/CentOS packages |
| 12 | `Linux.SuSE.Packages` | Packages | SuSE packages |
| 13 | `Linux.Users.InteractiveUsers` | User Activity | Interactive user sessions |
| 14 | `Linux.Users.RootUsers` | User Activity | Root users |
| 15 | `Exchange.Linux.Collection.NetworkConfig` | Network | Network configuration |
| 16 | `Exchange.Linux.Collection.SysConfig` | System | System configuration |
| 17 | `Exchange.Linux.Collection.UserConfig` | User Activity | User configuration |
| 18 | `Exchange.Linux.System.PAM` | Security | PAM configuration |
| 19 | `Exchange.Linux.Collection.Autoruns` | Persistence | Autoruns |
| 20 | `Exchange.Linux.Collection.SysLogs` | Logs | System logs |
| 21 | `Exchange.Linux.Collection.History` | User Activity | Shell command history |
| 22 | `Exchange.Linux.Sys.APTHistory` | Packages | APT install/remove history |
| 23 | `Exchange.Linux.Memory.AVML` | Memory | Memory dump (AVML) |
| 24 | `Exchange.Linux.Forensics.Targets` | Disk Collection | Linux forensic triage |

---

## Shared / Server Artifacts (4)

| # | Artifact | คำอธิบาย |
|---|---|---|
| 1 | `Generic.Client.Info` | Client system information (all OS) |
| 2 | `Server.Utils.ImportCollection` | Import offline collector zip |
| 3 | `Generic.Collectors.File` | Collect specific files from endpoint |
| 4 | `Generic.Detection.Yara.Glob` | YARA rule scanning (all OS) |

---

## Artifacts จัดกลุ่มตามหมวด

### Process Analysis
| OS | Artifact |
|---|---|
| Windows | `Windows.System.Pslist`, `Custom.Windows.ProcessTracker.PSList` |
| Linux | `Linux.Sys.Pslist` |

### Network Analysis
| OS | Artifact |
|---|---|
| Windows | `Windows.Network.NetstatEnriched/Netstat` |
| Linux | `Linux.Network.NetstatEnriched`, `Exchange.Linux.Collection.NetworkConfig` |

### Persistence / Autoruns
| OS | Artifact |
|---|---|
| Windows | `Windows.System.TaskScheduler`, `Windows.System.Services`, `Windows.Sys.StartupItems` |
| Linux | `Linux.Sys.Services`, `Linux.Sys.Crontab`, `Exchange.Linux.Collection.Autoruns` |

### Execution Evidence
| OS | Artifact |
|---|---|
| Windows | `Windows.Detection.Amcache`, `Windows.Forensics.Bam`, `Windows.Registry.UserAssist`, `Windows.Registry.AppCompatCache`, `Windows.Forensics.Prefetch` |
| Linux | (ไม่มี artifact เฉพาะ — ใช้ shell history แทน) |

### User Activity
| OS | Artifact |
|---|---|
| Windows | `Windows.Registry.RecentDocs`, `Windows.Forensics.Shellbags`, `Windows.Analysis.EvidenceOfDownload`, `Windows.Forensics.Timeline` |
| Linux | `Linux.Users.InteractiveUsers`, `Linux.Users.RootUsers`, `Linux.Sys.LastUserLogin`, `Exchange.Linux.Collection.History`, `Exchange.Linux.Collection.UserConfig` |

### Event Logs
| OS | Artifact |
|---|---|
| Windows | `Windows.EventLogs.Cleared`, `Windows.EventLogs.DHCP`, `Windows.EventLogs.Evtx`, `Windows.EventLogs.EvtxHunter`, `Windows.EventLogs.ExplicitLogon`, `Windows.EventLogs.Kerberoasting`, `Windows.EventLogs.Modifications`, `Windows.EventLogs.PowershellModule`, `Windows.EventLogs.PowershellScriptblock`, `Windows.EventLogs.RDPAuth`, `Windows.EventLogs.ScheduledTasks` |
| Linux | `Exchange.Linux.Collection.SysLogs` |

### System Information
| OS | Artifact |
|---|---|
| Windows | `Windows.Sys.Programs` |
| Linux | `Linux.Sys.Users`, `Linux.Sys.Groups`, `Linux.Mounts`, `Linux.Sys.CPUTime`, `Exchange.Linux.Collection.SysConfig`, `Exchange.Linux.System.PAM` |

### Packages
| OS | Artifact |
|---|---|
| Linux | `Linux.Debian.Packages`, `Linux.RHEL.Packages`, `Linux.SuSE.Packages`, `Exchange.Linux.Sys.APTHistory` |

### Device / Storage
| OS | Artifact |
|---|---|
| Windows | `Windows.Mounted.Mass.Storage`, `Windows.Registry.MountPoints2` |

### File System
| OS | Artifact |
|---|---|
| Windows | `Windows.NTFS.MFT` |

### Memory Acquisition
| OS | Artifact |
|---|---|
| Windows | `Windows.Memory.Acquisition` |
| Linux | `Exchange.Linux.Memory.AVML` |

### Disk Collection (Forensic Triage)
| OS | Artifact | Parameters |
|---|---|---|
| Windows | `Windows.KapeFiles.Targets` | `_SANS_Triage='Y'` |
| Linux | `Exchange.Linux.Forensics.Targets` | (none) |

---

## Severity Scoring Categories

`severity_scorer.py` จัดกลุ่ม tools เป็น 4 categories สำหรับคำนวณ score:

```python
PROCESS_TOOLS = {"pslist", "process_tracker", "process_list", "processes"}
NETWORK_TOOLS = {"netstat", "network", "connections", "network_connections"}
PERSISTENCE_TOOLS = {
    "scheduled_tasks", "startup_items", "autoruns", "crontab",
    "services", "startup", "tasks", "windows_services",
}
EXECUTION_TOOLS = {
    "prefetch", "amcache", "userassist", "shimcache", "bam",
    "execution_evidence", "srum",
}
```

| Level | Score Range |
|---|---|
| Critical | >= 80 |
| High | >= 60 |
| Medium | >= 40 |
| Low | < 40 |

**Overall Score** = max(score ของทุก category)
