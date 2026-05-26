# -*- coding: utf-8 -*-
"""
Offline Collection Analysis — analyze imported KAPE file metadata + hashes.
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
import logging
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import re
from datetime import datetime

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings

router = APIRouter(prefix="/api/offline-analysis", tags=["Offline Analysis"])

# ── Suspicious indicators ───────────────────────────────────────────────────

SUSPICIOUS_PATH_PATTERNS = [
    (100, r"\\temp\\", "File in Temp directory"),
    (100, r"\\tmp\\", "File in Tmp directory"),
    (90, r"\\users\\public\\", "File in Users\\Public"),
    (90, r"\\programdata\\(?!microsoft)", "File in ProgramData (non-Microsoft)"),
    (80, r"\\recycle\.bin\\", "File in Recycle Bin"),
    (80, r"\\appdata\\local\\temp\\", "File in AppData Temp"),
    (70, r"\\downloads\\", "File in Downloads"),
    (60, r"\\desktop\\", "File on Desktop"),
]

SUSPICIOUS_EXTENSIONS = {
    100: [".exe", ".dll", ".scr", ".pif", ".com"],
    80: [".ps1", ".bat", ".cmd", ".vbs", ".vbe", ".js", ".jse", ".wsf", ".wsh"],
    60: [".hta", ".cpl", ".msi", ".msp", ".reg"],
}

KNOWN_MALICIOUS_NAMES = {
    100: ["mimikatz", "mim.exe", "lazagne", "sharphound", "rubeus", "procdump", "nanodump"],
    80: ["psexec", "paexec", "remcom", "chisel", "plink", "ncat", "nc.exe", "cobalt"],
    70: ["winpeas", "linpeas", "bloodhound", "seatbelt", "certutil", "bitsadmin"],
    60: ["powerview", "powerup", "invoke-obfuscation", "empire"],
}

EVIDENCE_CATEGORIES = {
    "event_logs": {"ext": [".evtx"], "label": "Event Logs", "icon": "fas fa-scroll"},
    "registry": {"ext": [".dat", ".hve"], "paths": ["config\\", "ntuser", "usrclass"], "label": "Registry Hives", "icon": "fas fa-database"},
    "scheduled_tasks": {"paths": ["\\tasks\\"], "label": "Scheduled Tasks", "icon": "fas fa-clock"},
    "file_system": {"paths": ["$mft", "$logfile", "$usnjrnl", "$boot", "$secure"], "label": "File System Artifacts", "icon": "fas fa-hdd"},
    "user_activity": {"ext": [".lnk", ".automaticdestinations-ms", ".customdestinations-ms"], "label": "User Activity", "icon": "fas fa-user"},
    "execution": {"paths": ["amcache", "prefetch"], "label": "Execution Evidence", "icon": "fas fa-play"},
    "browser": {"paths": ["webcache", "internet explorer", "chrome", "firefox", "edge"], "label": "Browser Artifacts", "icon": "fas fa-globe"},
    "wmi": {"paths": ["wbem\\repository"], "label": "WMI Repository", "icon": "fas fa-cogs"},
    "crash_dumps": {"ext": [".dmp", ".hdmp", ".wer"], "label": "Crash Dumps / Error Reports", "icon": "fas fa-bug"},
    "srum": {"paths": ["\\sru\\"], "label": "SRUM (Network Usage)", "icon": "fas fa-chart-area"},
    "etl_traces": {"ext": [".etl"], "label": "ETL Traces", "icon": "fas fa-stream"},
}


class OfflineAnalysisResponse(BaseModel):
    client_id: str
    flow_id: str
    hostname: Optional[str] = None
    total_files: int = 0
    evidence_summary: Dict[str, Any] = {}
    suspicious_files: List[Dict[str, Any]] = []
    severity: Dict[str, Any] = {}
    timeline: List[Dict[str, Any]] = []
    file_type_breakdown: Dict[str, int] = {}


# ── gRPC helpers ────────────────────────────────────────────────────────────

def _get_stub():
    config_path = settings.velociraptor_api_config_path
    config = pyvelociraptor.LoadConfigFile(config_path)
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"),
    )
    options = (
        ("grpc.ssl_target_name_override", "VelociraptorServer"),
        ("grpc.max_receive_message_length", 500 * 1024 * 1024),
    )
    channel = grpc.secure_channel(config["api_connection_string"], creds, options)
    return api_pb2_grpc.APIStub(channel), channel


def _run_vql(stub, vql: str, timeout: int = 120):
    request = api_pb2.VQLCollectorArgs(
        Query=[api_pb2.VQLRequest(VQL=vql)]
    )
    results = []
    for resp in stub.Query(request, timeout=timeout):
        if resp.Response:
            results.extend(json.loads(resp.Response))
    return results


def _find_kape_flow(stub, client_id: str) -> str:
    """Find the latest KAPE flow with actual data for a client."""
    vql = (
        f"SELECT session_id FROM flows(client_id='{client_id}') "
        f"WHERE 'Windows.KapeFiles.Targets' IN request.artifacts "
        f"AND total_collected_rows > 0 "
        f"ORDER BY create_time DESC LIMIT 1"
    )
    flows = _run_vql(stub, vql)
    if not flows:
        raise HTTPException(status_code=404, detail="No KAPE collection found for this client")
    return flows[0]["session_id"]


# ── Analysis logic ──────────────────────────────────────────────────────────

def _categorize_file(source_file: str) -> str:
    """Categorize a file into evidence type."""
    sf_lower = source_file.lower()

    for cat, rules in EVIDENCE_CATEGORIES.items():
        # Check by extension
        if "ext" in rules:
            for ext in rules["ext"]:
                if sf_lower.endswith(ext):
                    return cat
        # Check by path pattern
        if "paths" in rules:
            for pattern in rules["paths"]:
                if pattern in sf_lower:
                    return cat
    return "other"


def _check_suspicious(source_file: str, file_size: int) -> List[Dict]:
    """Check if a file is suspicious."""
    findings = []
    sf_lower = source_file.lower()
    filename = source_file.rsplit("\\", 1)[-1].lower() if "\\" in source_file else source_file.lower()

    # Check known malicious tool names
    for score, names in KNOWN_MALICIOUS_NAMES.items():
        for name in names:
            if name in filename:
                findings.append({
                    "score": score,
                    "type": "known_malicious_tool",
                    "detail": f"Known offensive tool: {name}",
                })

    # Check suspicious paths with executable extensions
    has_suspicious_ext = False
    for score, exts in SUSPICIOUS_EXTENSIONS.items():
        for ext in exts:
            if filename.endswith(ext):
                has_suspicious_ext = True
                # Check if in suspicious path
                for path_score, pattern, desc in SUSPICIOUS_PATH_PATTERNS:
                    if re.search(pattern, sf_lower, re.IGNORECASE):
                        combined_score = min(100, (score + path_score) // 2 + 20)
                        findings.append({
                            "score": combined_score,
                            "type": "suspicious_path_executable",
                            "detail": f"{desc}: {filename}",
                        })
                        break

    # Script files anywhere unusual
    script_exts = [".ps1", ".bat", ".cmd", ".vbs", ".js", ".wsf"]
    if any(filename.endswith(ext) for ext in script_exts):
        if not any(p in sf_lower for p in ["\\windows\\", "\\program files", "\\programdata\\microsoft"]):
            findings.append({
                "score": 70,
                "type": "suspicious_script",
                "detail": f"Script file in unusual location: {filename}",
            })

    return findings


def _check_timestamp_anomaly(row: dict) -> Optional[Dict]:
    """Check for timestomping (Created > Modified)."""
    try:
        created = row.get("Created", "")
        modified = row.get("Modified", "")
        if created and modified and created > modified:
            return {
                "score": 60,
                "type": "timestamp_anomaly",
                "detail": f"Created ({created[:19]}) > Modified ({modified[:19]}) — possible timestomping",
            }
    except Exception:
        pass
    return None


def _calculate_severity(suspicious_files: list) -> dict:
    """Calculate overall severity from findings."""
    if not suspicious_files:
        return {"overall_score": 0, "overall_level": "low", "categories": {}}

    scores_by_type = {}
    for sf in suspicious_files:
        for finding in sf.get("findings", []):
            ftype = finding["type"]
            if ftype not in scores_by_type:
                scores_by_type[ftype] = 0
            scores_by_type[ftype] = max(scores_by_type[ftype], finding["score"])

    overall_score = max(scores_by_type.values()) if scores_by_type else 0

    if overall_score >= 80:
        level = "critical"
    elif overall_score >= 60:
        level = "high"
    elif overall_score >= 40:
        level = "medium"
    else:
        level = "low"

    return {
        "overall_score": overall_score,
        "overall_level": level,
        "total_suspicious": len(suspicious_files),
        "categories": scores_by_type,
    }


# ── API Endpoints ───────────────────────────────────────────────────────────

@router.get("/analyze/{client_id}")
async def analyze_offline_collection(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/analyze/*")
    ),
):
    """Analyze file metadata from an imported offline collection."""
    try:
        stub, channel = _get_stub()

        # Find the latest KAPE flow if not specified
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        logger.info(f"[OfflineAnalysis] Analyzing client={client_id} flow={flow_id}")

        # Get hostname
        hostname = None
        try:
            host_vql = f"SELECT os_info.hostname AS hostname FROM clients(client_id='{client_id}') LIMIT 1"
            host_result = _run_vql(stub, host_vql)
            if host_result:
                hostname = host_result[0].get("hostname")
        except Exception:
            pass

        # Query Uploads (has hashes)
        uploads_vql = (
            f"SELECT SourceFile, FileSize, SourceFileSha256, Created, Changed, Modified, LastAccessed "
            f"FROM source(client_id='{client_id}', flow_id='{flow_id}', "
            f"artifact='Windows.KapeFiles.Targets/Uploads')"
        )
        uploads = _run_vql(stub, uploads_vql, timeout=300)

        # Query All File Metadata
        metadata_vql = (
            f"SELECT SourceFile, Size, Created, Changed, Modified, LastAccessed "
            f"FROM source(client_id='{client_id}', flow_id='{flow_id}', "
            f"artifact='Windows.KapeFiles.Targets/All File Metadata')"
        )
        metadata = _run_vql(stub, metadata_vql, timeout=300)

        channel.close()

        # Use uploads (has hashes) as primary, metadata as fallback
        all_files = uploads if uploads else metadata
        total_files = len(all_files)

        if total_files == 0:
            raise HTTPException(status_code=404, detail="No file data found in this collection")

        # 1. Categorize files → evidence summary
        evidence_summary = {}
        for row in all_files:
            sf = row.get("SourceFile", "")
            cat = _categorize_file(sf)
            if cat not in evidence_summary:
                evidence_summary[cat] = {
                    "count": 0,
                    "files": [],
                    "label": EVIDENCE_CATEGORIES.get(cat, {}).get("label", cat.title()),
                    "icon": EVIDENCE_CATEGORIES.get(cat, {}).get("icon", "fas fa-file"),
                }
            evidence_summary[cat]["count"] += 1
            if len(evidence_summary[cat]["files"]) < 10:  # Keep top 10 per category
                evidence_summary[cat]["files"].append({
                    "path": sf,
                    "size": row.get("FileSize") or row.get("Size", 0),
                    "sha256": row.get("SourceFileSha256", ""),
                })

        # 2. Check for suspicious files
        suspicious_files = []
        for row in all_files:
            sf = row.get("SourceFile", "")
            file_size = row.get("FileSize") or row.get("Size", 0)
            findings = _check_suspicious(sf, file_size)

            # Timestamp anomaly
            ts_finding = _check_timestamp_anomaly(row)
            if ts_finding:
                findings.append(ts_finding)

            if findings:
                suspicious_files.append({
                    "path": sf,
                    "size": file_size,
                    "sha256": row.get("SourceFileSha256", ""),
                    "created": row.get("Created", ""),
                    "modified": row.get("Modified", ""),
                    "findings": findings,
                    "max_score": max(f["score"] for f in findings),
                })

        # Sort by score desc
        suspicious_files.sort(key=lambda x: x["max_score"], reverse=True)

        # 3. Severity
        severity = _calculate_severity(suspicious_files)

        # 4. File type breakdown
        file_type_breakdown = {}
        for row in all_files:
            sf = row.get("SourceFile", "")
            ext = sf.rsplit(".", 1)[-1].lower() if "." in sf.rsplit("\\", 1)[-1] else "no_ext"
            file_type_breakdown[ext] = file_type_breakdown.get(ext, 0) + 1

        # 5. Timeline (group by date)
        timeline = {}
        for row in all_files:
            modified = row.get("Modified", "")
            if modified:
                date = modified[:10]
                if date not in timeline:
                    timeline[date] = 0
                timeline[date] += 1
        timeline_list = [{"date": k, "count": v} for k, v in sorted(timeline.items())]

        return OfflineAnalysisResponse(
            client_id=client_id,
            flow_id=flow_id,
            hostname=hostname,
            total_files=total_files,
            evidence_summary=evidence_summary,
            suspicious_files=suspicious_files[:50],  # Top 50
            severity=severity,
            timeline=timeline_list,
            file_type_breakdown=file_type_breakdown,
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def _find_base_path(stub, client_id: str, flow_id: str) -> str:
    """Get base VFS path for uploaded files."""
    return f"clients/{client_id}/collections/{flow_id}/uploads/auto/"


def _find_hive_path(stub, client_id: str, flow_id: str, pattern: str) -> Optional[str]:
    """Find a specific hive file from uploads. Returns pathspec JSON for paths with special chars."""
    vql = (
        f"SELECT vfs_path, client_path FROM uploads("
        f"client_id='{client_id}', flow_id='{flow_id}'"
        f") WHERE client_path =~ '{pattern}' LIMIT 1"
    )
    results = _run_vql(stub, vql, timeout=30)
    if results:
        vfs = results[0].get("vfs_path", "")
        # Strip "fs:/" prefix
        path = vfs.replace("fs:/", "") if vfs.startswith("fs:/") else vfs
        return path
    return None


def _escape_vql_path(path: str) -> str:
    """Escape special characters in VFS path for use in VQL strings."""
    return path.replace("\\", "\\\\").replace("'", "\\'").replace('"', '\\"')


@router.get("/userassist/{client_id}")
async def get_userassist(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/userassist/*")
    ),
):
    """Parse UserAssist from imported NTUSER.DAT."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Find all NTUSER.DAT files
        ntuser_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ 'NTUSER\\\\.DAT$'"
            f" AND NOT client_path =~ '(LOG|TM\\\\.|systemprofile|ServiceProfiles)'"
        )
        ntuserfiles = _run_vql(stub, ntuser_vql, timeout=30)

        all_results = []
        for nf in ntuserfiles:
            vfs = nf.get("vfs_path", "").replace("fs:/", "")
            user = re.search(r'Users[/\\]([^/\\]+)', nf.get("client_path", ""))
            username = user.group(1) if user else "Unknown"

            vql = f"""
LET userAssistProfile = '''
[["Header", 0, [["NumberOfExecutions", 4, "uint32"], ["LastExecution", 60, "uint64"]]]]
'''
LET keys = SELECT OSPath, Data FROM glob(
    globs='**', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{vfs}',
        Path='Software/Microsoft/Windows/CurrentVersion/Explorer/UserAssist')
) WHERE OSPath =~ 'Count\\\\\\\\' AND Data.type =~ 'REG_BINARY' AND NOT OSPath =~ 'UEME_CTL'

SELECT rot13(string=split(string=OSPath.Path, sep='Count\\\\\\\\')[-1]) AS Program,
    parse_binary(filename=Data.value, accessor='data', profile=userAssistProfile, struct='Header').NumberOfExecutions AS RunCount,
    timestamp(winfiletime=parse_binary(filename=Data.value, accessor='data', profile=userAssistProfile, struct='Header').LastExecution) AS LastExecution
FROM keys WHERE RunCount > 0 ORDER BY LastExecution DESC
"""
            rows = _run_vql(stub, vql, timeout=60)
            for r in rows:
                r["User"] = username
            all_results.extend(rows)

        channel.close()
        all_results.sort(key=lambda x: x.get("LastExecution", ""), reverse=True)
        return {"client_id": client_id, "flow_id": flow_id, "tool": "userassist", "total": len(all_results), "data": all_results}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] UserAssist error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/services/{client_id}")
async def get_services(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/services/*")
    ),
):
    """Parse Windows Services from imported SYSTEM hive."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        hive_path = _find_hive_path(stub, client_id, flow_id, r'config\\\\SYSTEM$')
        if not hive_path:
            raise HTTPException(status_code=404, detail="SYSTEM hive not found")

        vql = f"""
SELECT OSPath.Path AS ServiceName, Name, Data.value AS Value
FROM glob(globs='*/*', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{hive_path}',
        Path='ControlSet001/Services'))
WHERE Name IN ('ImagePath', 'DisplayName', 'Start', 'Type', 'Description', 'ObjectName')
ORDER BY ServiceName
"""
        rows = _run_vql(stub, vql, timeout=60)

        # Group by service name
        services_raw = {}
        for r in rows:
            svc = r.get("ServiceName", "").split("/")[-1] if "/" in r.get("ServiceName", "") else r.get("ServiceName", "")
            if svc not in services_raw:
                services_raw[svc] = {}
            services_raw[svc][r["Name"]] = r["Value"]

        # Convert numeric Start codes to human-readable
        start_type_map = {"0": "Boot", "1": "System", "2": "Auto", "3": "Manual", "4": "Disabled"}

        # Transform to match live triage format
        result = []
        for svc_name, vals in sorted(services_raw.items()):
            start_raw = str(vals.get("Start", ""))
            result.append({
                "Name": svc_name,
                "DisplayName": vals.get("DisplayName", ""),
                "State": "—",
                "StartType": start_type_map.get(start_raw, start_raw),
                "PathName": vals.get("ImagePath", ""),
                "Description": vals.get("Description", ""),
                "ObjectName": vals.get("ObjectName", ""),
            })
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "services", "total": len(result), "data": result}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Services error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/autoruns/{client_id}")
async def get_autoruns(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/autoruns/*")
    ),
):
    """Parse Run/RunOnce keys from imported registry hives."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        all_results = []
        run_keys = [
            "Microsoft/Windows/CurrentVersion/Run",
            "Microsoft/Windows/CurrentVersion/RunOnce",
        ]

        # Machine-level (SOFTWARE hive)
        sw_path = _find_hive_path(stub, client_id, flow_id, r'config\\\\SOFTWARE$')
        if sw_path:
            for key in run_keys:
                vql = f"""
SELECT 'HKLM' AS Hive, '{key}' AS KeyPath, Name, Data.value AS Command
FROM glob(globs='*', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{sw_path}', Path='{key}'))
"""
                rows = _run_vql(stub, vql, timeout=30)
                all_results.extend(rows)

        # User-level (NTUSER.DAT)
        ntuser_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ 'Users\\\\\\\\[^\\\\\\\\]+\\\\\\\\NTUSER\\\\.DAT$'"
            f" AND NOT client_path =~ '(LOG|TM\\\\.|Default)'"
        )
        ntuserfiles = _run_vql(stub, ntuser_vql, timeout=30)
        for nf in ntuserfiles:
            vfs = nf.get("vfs_path", "").replace("fs:/", "")
            user = re.search(r'Users[/\\]([^/\\]+)', nf.get("client_path", ""))
            username = user.group(1) if user else "Unknown"
            for key in run_keys:
                key_path = f"Software/{key}"
                vql = f"""
SELECT 'HKCU ({username})' AS Hive, '{key}' AS KeyPath, Name, Data.value AS Command
FROM glob(globs='*', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{vfs}', Path='{key_path}'))
"""
                rows = _run_vql(stub, vql, timeout=30)
                all_results.extend(rows)

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "autoruns", "total": len(all_results), "data": all_results}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Autoruns error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


def _find_evtx(stub, client_id, flow_id, pattern):
    """Find an evtx file by pattern, return vfs_path or None."""
    vql = (
        f"SELECT vfs_path FROM uploads("
        f"client_id='{client_id}', flow_id='{flow_id}'"
        f") WHERE client_path =~ '{pattern}' LIMIT 1"
    )
    results = _run_vql(stub, vql, timeout=30)
    if results:
        return results[0]["vfs_path"].replace("fs:/", "")
    return None


def _query_rdp_multi_source(stub, client_id, flow_id, limit=1000):
    """Query RDP events from multiple log sources (matches Windows.EventLogs.RDPAuth)."""
    all_rows = []

    # 1. Security.evtx — 4624/4634 with LogonType 3,7,10 + 4778,4625,4779,4647
    sec_path = _find_evtx(stub, client_id, flow_id, r'Logs\\\\Security\\.evtx$')
    if sec_path:
        vql = f"""
SELECT System.TimeCreated.SystemTime AS EventTime, System.Computer AS Computer,
       System.Channel AS Channel, System.EventID.Value AS EventID,
       EventData.TargetUserName AS UserName, EventData.LogonType AS LogonType,
       EventData.IpAddress AS SourceIP, EventData.TargetDomainName AS DomainName,
       'Security' AS LogSource
FROM parse_evtx(filename='{sec_path}', accessor='fs')
WHERE (System.EventID.Value IN (4778, 4625, 4779, 4647))
   OR (System.EventID.Value IN (4624, 4634) AND EventData.LogonType IN ('3', '7', '10', 3, 7, 10))
"""
        try:
            rows = _run_vql(stub, vql, timeout=120)
            all_rows.extend(rows)
            logger.info(f"[RDP] Security.evtx: {len(rows)} events")
        except Exception as e:
            logger.warning(f"[RDP] Security.evtx error: {e}")

    # 2. System.evtx — EventID 9009
    sys_path = _find_evtx(stub, client_id, flow_id, r'Logs\\\\System\\.evtx$')
    if sys_path:
        vql = f"""
SELECT System.TimeCreated.SystemTime AS EventTime, System.Computer AS Computer,
       System.Channel AS Channel, System.EventID.Value AS EventID,
       '' AS UserName, '' AS LogonType, '' AS SourceIP, '' AS DomainName,
       'System' AS LogSource
FROM parse_evtx(filename='{sys_path}', accessor='fs')
WHERE System.EventID.Value = 9009
"""
        try:
            rows = _run_vql(stub, vql, timeout=60)
            all_rows.extend(rows)
            logger.info(f"[RDP] System.evtx: {len(rows)} events")
        except Exception as e:
            logger.warning(f"[RDP] System.evtx error: {e}")

    # 3. TerminalServices-RemoteConnectionManager — EventID 1149
    rcm_path = _find_evtx(stub, client_id, flow_id, r'(?i)RemoteConnectionManager.*Operational\\.evtx$')
    if rcm_path:
        vql = f"""
SELECT System.TimeCreated.SystemTime AS EventTime, System.Computer AS Computer,
       System.Channel AS Channel, System.EventID.Value AS EventID,
       UserData.EventXML.Param1 AS UserName, '' AS LogonType,
       UserData.EventXML.Param3 AS SourceIP, UserData.EventXML.Param2 AS DomainName,
       'RemoteConnectionManager' AS LogSource
FROM parse_evtx(filename='{rcm_path}', accessor='fs')
WHERE System.EventID.Value = 1149
"""
        try:
            rows = _run_vql(stub, vql, timeout=60)
            all_rows.extend(rows)
            logger.info(f"[RDP] RemoteConnectionManager: {len(rows)} events")
        except Exception as e:
            logger.warning(f"[RDP] RemoteConnectionManager error: {e}")

    # 4. TerminalServices-LocalSessionManager — EventID 21,22,23,24,25,39,40
    lsm_path = _find_evtx(stub, client_id, flow_id, r'(?i)LocalSessionManager.*Operational\\.evtx$')
    if lsm_path:
        vql = f"""
SELECT System.TimeCreated.SystemTime AS EventTime, System.Computer AS Computer,
       System.Channel AS Channel, System.EventID.Value AS EventID,
       UserData.EventXML.User AS UserName, '' AS LogonType,
       UserData.EventXML.Address AS SourceIP, '' AS DomainName,
       'LocalSessionManager' AS LogSource
FROM parse_evtx(filename='{lsm_path}', accessor='fs')
WHERE System.EventID.Value IN (21, 22, 23, 24, 25, 39, 40)
"""
        try:
            rows = _run_vql(stub, vql, timeout=60)
            all_rows.extend(rows)
            logger.info(f"[RDP] LocalSessionManager: {len(rows)} events")
        except Exception as e:
            logger.warning(f"[RDP] LocalSessionManager error: {e}")

    # Sort by EventTime descending and limit
    all_rows.sort(key=lambda r: r.get("EventTime", 0), reverse=True)
    return all_rows[:limit]


@router.get("/eventlogs/{client_id}")
async def get_eventlogs(
    client_id: str,
    flow_id: Optional[str] = None,
    log_type: str = "security",
    limit: int = 500,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/eventlogs/*")
    ),
):
    """Parse Event Logs from imported .evtx files."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        LOG_CONFIGS = {
            "security": {
                "pattern": r'(?i)Logs\\\\Security\\.evtx$',
                "event_ids": [4624, 4625, 4634, 4647, 4648],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.TargetUserName AS User, EventData.LogonType AS LogonType, EventData.IpAddress AS SourceIP, System.Computer AS Computer, EventData AS Data",
            },
            "powershell": {
                "pattern": r'(?i)Windows-PowerShell[^-].*Operational\\.evtx$',
                "event_ids": [4104],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.ScriptBlockText AS ScriptBlock",
                "extra_where": "AND EventData.ScriptBlockText != '$global:?'",
            },
            "powershell_module": {
                "pattern": r'(?i)Windows-PowerShell[^-].*Operational\\.evtx$',
                "event_ids": [4103],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.ContextInfo AS ContextInfo, EventData.Payload AS Payload, System.Computer AS Computer, System.Security.UserID AS UserID",
            },
            "powershell_scriptblock": {
                "pattern": r'(?i)Windows-PowerShell[^-].*Operational\\.evtx$',
                "event_ids": [4104],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.ScriptBlockText AS ScriptBlock, EventData.ScriptBlockId AS ScriptBlockId, EventData.Path AS Path, System.Computer AS Computer, System.Security.UserID AS UserID",
                "extra_where": "AND EventData.ScriptBlockText != '$global:?'",
            },
            "sysmon": {
                "pattern": r'(?i)Sysmon.*Operational\\.evtx$',
                "event_ids": [1, 3, 7, 11, 13, 22],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.Image AS Process, EventData.CommandLine AS CommandLine, EventData.ParentImage AS ParentProcess, EventData.User AS User",
            },
            "rdp": {
                "pattern": r'(?i)RemoteConnectionManager.*Operational\\.evtx$',
                "event_ids": [1149],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, UserData AS Data, System.Computer AS Computer",
            },
            "system": {
                "pattern": r'(?i)Logs\\\\System\\.evtx$',
                "event_ids": [104, 7045, 7040],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, System.Computer AS Computer, EventData AS Data",
            },
            "dhcp": {
                "pattern": r'(?i)Dhcp.Client.*Admin\\.evtx$',
                "event_ids": [1000, 1001, 1002, 1003, 50, 51, 60, 61],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, System.Computer AS Computer, EventData AS Data",
            },
            "kerberoasting": {
                "pattern": r'(?i)Logs\\\\Security\\.evtx$',
                "event_ids": [4769],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.TargetUserName AS User, EventData.ServiceName AS ServiceName, EventData.TicketEncryptionType AS EncryptionType, EventData.IpAddress AS SourceIP",
            },
            "explicit_logon": {
                "pattern": r'(?i)Logs\\\\Security\\.evtx$',
                "event_ids": [4648],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.SubjectUserName AS SubjectUser, EventData.TargetUserName AS TargetUser, EventData.TargetServerName AS TargetServer, EventData.IpAddress AS SourceIP",
            },
            "scheduled_tasks_evtx": {
                "pattern": r'(?i)TaskScheduler.*Operational\\.evtx$',
                "event_ids": [106, 140, 141, 200, 201],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, EventData.TaskName AS TaskName, EventData.UserContext AS User, System.Computer AS Computer",
            },
            "modifications": {
                "pattern": r'(?i)Logs\\\\System\\.evtx$',
                "event_ids": [104, 1102],
                "fields": "System.TimeCreated.SystemTime AS Timestamp, System.EventID.Value AS EventID, System.Computer AS Computer, UserData AS Data",
            },
        }

        config = LOG_CONFIGS.get(log_type)
        if not config:
            raise HTTPException(status_code=400, detail=f"Unknown log_type: {log_type}. Available: {list(LOG_CONFIGS.keys())}")

        # RDP: multi-source query (matches Live Windows.EventLogs.RDPAuth)
        if log_type == "rdp":
            rows = _query_rdp_multi_source(stub, client_id, flow_id, limit)
            channel.close()
            return {"client_id": client_id, "flow_id": flow_id, "tool": "eventlogs_rdp", "total": len(rows), "data": rows}

        # Find the evtx file
        evtx_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ '{config['pattern']}' LIMIT 1"
        )
        evtx_files = _run_vql(stub, evtx_vql, timeout=30)

        # Debug: list all evtx files if pattern didn't match
        if not evtx_files:
            debug_vql = (
                f"SELECT vfs_path, client_path FROM uploads("
                f"client_id='{client_id}', flow_id='{flow_id}'"
                f") WHERE client_path =~ '(?i)\\.evtx$' LIMIT 50"
            )
            debug_files = _run_vql(stub, debug_vql, timeout=30)
            evtx_list = [f.get("client_path", "") for f in debug_files]
            channel.close()
            return {"client_id": client_id, "flow_id": flow_id, "tool": f"eventlogs_{log_type}", "total": 0, "data": [],
                    "message": f"No {log_type} event log found. Pattern: {config['pattern']}",
                    "debug_evtx_files": evtx_list}

        evtx_path = evtx_files[0]["vfs_path"].replace("fs:/", "")
        matched_client_path = evtx_files[0].get("client_path", "")
        event_ids_str = ", ".join(str(eid) for eid in config["event_ids"])

        event_ids_str_quoted = ", ".join(f"'{eid}'" for eid in config["event_ids"])
        extra_where = config.get("extra_where", "")
        vql = f"""
SELECT {config['fields']}
FROM parse_evtx(filename='{evtx_path}', accessor='fs')
WHERE str(str=System.EventID.Value) IN ({event_ids_str_quoted}) {extra_where}
ORDER BY Timestamp DESC
LIMIT {limit}
"""
        rows = _run_vql(stub, vql, timeout=120)
        channel.close()

        # Debug info when 0 results
        debug_info = {}
        if not rows:
            debug_info = {"debug_matched_file": matched_client_path, "debug_vfs_path": evtx_path, "debug_pattern": config['pattern'], "debug_event_ids": config['event_ids']}
            # Try without EventID filter to see if file is parseable
            try:
                stub2, ch2 = _get_stub()
                test_vql = f"SELECT System.EventID AS FullEventID, System.EventID.Value AS EIDValue, System FROM parse_evtx(filename='{evtx_path}', accessor='fs') LIMIT 5"
                test_rows = _run_vql(stub2, test_vql, timeout=30)
                debug_info["debug_sample_rows"] = test_rows
                # Also try the exact WHERE clause
                test_vql2 = f"SELECT System.EventID.Value AS EID FROM parse_evtx(filename='{evtx_path}', accessor='fs') WHERE System.EventID.Value IN ({event_ids_str}) LIMIT 5"
                test_rows2 = _run_vql(stub2, test_vql2, timeout=30)
                debug_info["debug_filtered_count"] = len(test_rows2)
                # Try string comparison
                event_ids_str_quoted = ", ".join(f"'{eid}'" for eid in config["event_ids"])
                test_vql3 = f"SELECT System.EventID.Value AS EID FROM parse_evtx(filename='{evtx_path}', accessor='fs') WHERE str(str=System.EventID.Value) IN ({event_ids_str_quoted}) LIMIT 5"
                test_rows3 = _run_vql(stub2, test_vql3, timeout=30)
                debug_info["debug_str_filtered_count"] = len(test_rows3)
                ch2.close()
            except Exception as de:
                debug_info["debug_parse_error"] = str(de)

        return {"client_id": client_id, "flow_id": flow_id, "tool": f"eventlogs_{log_type}", "total": len(rows), "data": rows, **debug_info}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] EventLogs error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/amcache/{client_id}")
async def get_amcache(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/amcache/*")
    ),
):
    """Parse Amcache from imported Amcache.hve."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        hive_path = _find_hive_path(stub, client_id, flow_id, r'Amcache\\.hve$')
        if not hive_path:
            raise HTTPException(status_code=404, detail="Amcache.hve not found")

        vql = f"""
SELECT OSPath.Path AS KeyPath, Name, Data.value AS Value
FROM glob(globs='Root/InventoryApplicationFile/**', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{hive_path}'))
WHERE Name IN ('Name', 'LowerCaseLongPath', 'Publisher', 'BinFileVersion', 'FileId', 'LinkDate', 'Size', 'ProductName', 'BinaryType')
  AND Data.value
ORDER BY KeyPath
"""
        rows = _run_vql(stub, vql, timeout=120)

        # Group by program key (directory part before the value name)
        programs = {}
        for r in rows:
            kp = r.get("KeyPath", "")
            # KeyPath = \Root\InventoryApplicationFile\name|hash\ValueName — group by parent
            parts = kp.rsplit("\\", 1)
            parent = parts[0] if len(parts) > 1 else kp
            if parent not in programs:
                programs[parent] = {}
            programs[parent][r["Name"]] = r["Value"]

        # Format output like Live: Name, Path, SHA1, Publisher, Modified
        result = []
        for prog in sorted(programs.values(), key=lambda x: (x.get("Name") or "").lower()):
            sha1 = ""
            file_id = prog.get("FileId", "")
            if file_id and len(file_id) > 4:
                sha1 = file_id[4:]  # FileId format: 0000<sha1>
            result.append({
                "Name": prog.get("Name", ""),
                "Path": prog.get("LowerCaseLongPath", ""),
                "SHA1": sha1,
                "Publisher": prog.get("Publisher", ""),
                "Version": prog.get("BinFileVersion", ""),
                "LinkDate": prog.get("LinkDate", ""),
                "ProductName": prog.get("ProductName", ""),
                "BinaryType": prog.get("BinaryType", ""),
                "Size": prog.get("Size", ""),
            })
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "amcache", "total": len(result), "data": result}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Amcache error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/installed-programs/{client_id}")
async def get_installed_programs(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/installed-programs/*")),
):
    """Parse Installed Programs from SOFTWARE hive."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        hive_path = _find_hive_path(stub, client_id, flow_id, r'config\\\\SOFTWARE$')
        if not hive_path: raise HTTPException(status_code=404, detail="SOFTWARE hive not found")

        vql = f"""
SELECT OSPath.Path AS KeyPath, Name, Data.value AS Value
FROM glob(globs='*/*', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{hive_path}',
        Path='Microsoft/Windows/CurrentVersion/Uninstall'))
WHERE Name IN ('DisplayName', 'DisplayVersion', 'Publisher', 'InstallDate', 'InstallLocation', 'UninstallString')
  AND Data.value
ORDER BY KeyPath
"""
        rows = _run_vql(stub, vql, timeout=60)
        programs = {}
        for r in rows:
            kp = r.get("KeyPath", "").rsplit("/", 1)[0]
            if kp not in programs: programs[kp] = {}
            programs[kp][r["Name"]] = r["Value"]
        result = [p for p in programs.values() if p.get("DisplayName")]
        result.sort(key=lambda x: x.get("DisplayName", ""))
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "installed_programs", "total": len(result), "data": result}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] InstalledPrograms error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/shimcache/{client_id}")
async def get_shimcache(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/shimcache/*")),
):
    """Parse ShimCache/AppCompatCache from SYSTEM hive."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        hive_path = _find_hive_path(stub, client_id, flow_id, r'config\\\\SYSTEM$')
        if not hive_path:
            raise HTTPException(status_code=404, detail="SYSTEM hive not found")

        # Try VQL appcompatcache(value=) first
        vql = f"""
LET cache_data = SELECT Data.value AS Value, OSPath
FROM glob(globs='ControlSet*/Control/Session Manager/AppCompatCache/AppCompatCache',
    accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{hive_path}'))
WHERE Data.type = 'REG_BINARY'

SELECT ModificationTime, Path, ExecutionFlag,
       OSPath.Components[0] AS ControlSet
FROM foreach(row=cache_data, query={{
    SELECT ModificationTime, Path, ExecutionFlag, OSPath
    FROM appcompatcache(value=Value)
}})
"""
        rows = _run_vql(stub, vql, timeout=60)
        channel.close()

        if rows:
            rows.sort(key=lambda x: x.get("ModificationTime", ""), reverse=True)
            return {"client_id": client_id, "flow_id": flow_id, "tool": "shimcache", "total": len(rows), "data": rows}

        # VQL returned 0 — likely dirty hive. Download and parse with regipy.
        logger.info("[OfflineAnalysis] ShimCache: VQL empty, trying regipy")
        stub2, channel2 = _get_stub()
        try:
            import base64, tempfile, os as _os
            dl_vql = f"SELECT base64encode(string=read_file(filename='{hive_path}', accessor='fs', offset=0, length=50000000)) AS B64 FROM scope()"
            dl_rows = _run_vql(stub2, dl_vql, timeout=120)
            channel2.close()
            if dl_rows and dl_rows[0].get("B64"):
                raw = base64.b64decode(dl_rows[0]["B64"])
                tmpf = tempfile.NamedTemporaryFile(delete=False, suffix='.hive')
                tmpf.write(raw)
                tmpf.close()

                from regipy.registry import RegistryHive
                from regipy.plugins.system.shimcache import ShimCachePlugin
                reg = RegistryHive(tmpf.name)
                plugin = ShimCachePlugin(reg, as_json=True)
                plugin.run()
                entries = plugin.entries if isinstance(plugin.entries, list) else []

                result = []
                for e in entries:
                    result.append({
                        "Path": e.get("path", ""),
                        "ModificationTime": e.get("last_mod_date", ""),
                        "ExecutionFlag": "Yes" if e.get("exec_flag") else "No",
                    })
                _os.unlink(tmpf.name)

                if result:
                    result.sort(key=lambda x: x.get("ModificationTime", ""), reverse=True)
                    return {"client_id": client_id, "flow_id": flow_id, "tool": "shimcache", "total": len(result), "data": result}
        except Exception as e:
            logger.warning(f"[OfflineAnalysis] ShimCache regipy fallback error: {e}")
            try:
                channel2.close()
            except Exception:
                pass

        return {"client_id": client_id, "flow_id": flow_id, "tool": "shimcache", "total": 0, "data": [],
                "message": "AppCompatCache data is empty — registry hive may be dirty (uncommitted transaction logs)"}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] ShimCache error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/bam/{client_id}")
async def get_bam(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/bam/*")),
):
    """Parse Background Activity Moderator from SYSTEM hive."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        hive_path = _find_hive_path(stub, client_id, flow_id, r'config\\\\SYSTEM$')
        if not hive_path: raise HTTPException(status_code=404, detail="SYSTEM hive not found")

        vql = f"""
SELECT OSPath.Path AS Path, Name, Data.value AS Value, Data.type AS Type
FROM glob(globs='**', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{hive_path}',
        Path='ControlSet001/Services/bam/State/UserSettings'))
WHERE Data.type =~ 'BINARY'
"""
        rows = _run_vql(stub, vql, timeout=60)
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "bam", "total": len(rows), "data": rows}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] BAM error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/recentdocs/{client_id}")
async def get_recentdocs(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/recentdocs/*")),
):
    """Parse RecentDocs from NTUSER.DAT."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        ntuser_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ 'Users\\\\\\\\[^\\\\\\\\]+\\\\\\\\NTUSER\\\\.DAT$'"
            f" AND NOT client_path =~ '(LOG|TM\\\\.|Default|systemprofile|ServiceProfiles)'"
        )
        import base64 as _b64
        ntuserfiles = _run_vql(stub, ntuser_vql, timeout=30)
        all_results = []
        for nf in ntuserfiles:
            vfs = nf.get("vfs_path", "").replace("fs:/", "")
            user = re.search(r'Users[/\\]([^/\\]+)', nf.get("client_path", ""))
            username = user.group(1) if user else "Unknown"
            vql = f"""
SELECT OSPath.Dirname.Basename AS Type, Name,
    base64encode(string=Data.value) AS B64,
    OSPath.Path AS KeyPath, ModTime
FROM glob(globs='Software/Microsoft/Windows/CurrentVersion/Explorer/RecentDocs/**',
    accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{vfs}'))
WHERE Data.type =~ 'BINARY' AND NOT Name = 'MRUListEx'
"""
            rows = _run_vql(stub, vql, timeout=60)
            for r in rows:
                # Parse document name from MRU binary (UTF-16LE null-terminated)
                doc_name = ""
                try:
                    raw = _b64.b64decode(r.get("B64", ""))
                    text = raw.decode("utf-16-le", errors="ignore")
                    doc_name = text.split("\x00")[0]
                except Exception:
                    pass
                all_results.append({
                    "User": username,
                    "Document": doc_name or r.get("Name", ""),
                    "Type": r.get("Type", "RecentDocs"),
                    "LastWriteTime": r.get("ModTime", ""),
                    "RegistryKey": r.get("KeyPath", ""),
                })

        channel.close()
        all_results.sort(key=lambda x: x.get("LastWriteTime", ""), reverse=True)
        return {"client_id": client_id, "flow_id": flow_id, "tool": "recentdocs", "total": len(all_results), "data": all_results}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] RecentDocs error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/shellbags/{client_id}")
async def get_shellbags(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/shellbags/*")),
):
    """Parse Shellbags from UsrClass.dat + NTUSER.DAT using regipy."""
    try:
        import base64 as _b64, tempfile, os as _os
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Collect UsrClass.dat + NTUSER.DAT files
        hive_patterns = [
            (r'UsrClass\\.dat$', '(LOG|TM\\\\.)', 'usrclass'),
            (r'Users\\\\[^\\\\]+\\\\NTUSER\\.DAT$', '(LOG|TM\\\\.|Default|systemprofile|ServiceProfiles)', 'ntuser'),
        ]
        all_results = []

        for pattern, exclude, hive_type in hive_patterns:
            files_vql = (
                f"SELECT vfs_path, client_path FROM uploads("
                f"client_id='{client_id}', flow_id='{flow_id}'"
                f") WHERE client_path =~ '{pattern}'"
                f" AND NOT client_path =~ '{exclude}'"
            )
            files = _run_vql(stub, files_vql, timeout=30)

            for f in files:
                vfs = f.get("vfs_path", "").replace("fs:/", "")
                user = re.search(r'Users[/\\]([^/\\]+)', f.get("client_path", ""))
                username = user.group(1) if user else "Unknown"

                try:
                    # Download hive
                    dl_vql = f"SELECT base64encode(string=read_file(filename='{vfs}', accessor='fs', offset=0, length=20000000)) AS B64 FROM scope()"
                    dl_rows = _run_vql(stub, dl_vql, timeout=120)
                    if not dl_rows or not dl_rows[0].get("B64"):
                        continue
                    raw = _b64.b64decode(dl_rows[0]["B64"])
                    tmpf = tempfile.NamedTemporaryFile(delete=False, suffix='.dat')
                    tmpf.write(raw)
                    tmpf.close()

                    from regipy.registry import RegistryHive
                    reg = RegistryHive(tmpf.name)

                    if hive_type == 'usrclass':
                        from regipy.plugins.usrclass.shellbags_usrclass import ShellBagUsrclassPlugin
                        plugin = ShellBagUsrclassPlugin(reg, as_json=True)
                    else:
                        from regipy.plugins.ntuser.shellbags_ntuser import ShellBagNtuserPlugin
                        plugin = ShellBagNtuserPlugin(reg, as_json=True)

                    plugin.run()
                    entries = plugin.entries if isinstance(plugin.entries, list) else []
                    for e in entries:
                        all_results.append({
                            "FullPath": e.get("value", ""),
                            "Name": e.get("value", "").split("\\")[-1] if e.get("value") else str(e.get("node_slot", "")),
                            "ModifiedTime": e.get("last_write", e.get("slot_modified_date", "")),
                            "User": username,
                            "RegistryPath": e.get("reg_path", ""),
                        })
                    _os.unlink(tmpf.name)
                except Exception as parse_err:
                    logger.warning(f"[OfflineAnalysis] ShellBags parse error for {username}: {parse_err}")

        channel.close()
        all_results.sort(key=lambda x: str(x.get("ModifiedTime", "")), reverse=True)
        return {"client_id": client_id, "flow_id": flow_id, "tool": "shellbags", "total": len(all_results), "data": all_results}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Shellbags error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/mountpoints/{client_id}")
async def get_mountpoints(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/mountpoints/*")),
):
    """Parse MountPoints2 from NTUSER.DAT (mounted drives/network shares)."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        ntuser_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ 'Users\\\\\\\\[^\\\\\\\\]+\\\\\\\\NTUSER\\\\.DAT$'"
            f" AND NOT client_path =~ '(LOG|TM\\\\.|Default|systemprofile|ServiceProfiles)'"
        )
        ntuserfiles = _run_vql(stub, ntuser_vql, timeout=30)
        all_results = []
        for nf in ntuserfiles:
            vfs = nf.get("vfs_path", "").replace("fs:/", "")
            user = re.search(r'Users[/\\]([^/\\]+)', nf.get("client_path", ""))
            username = user.group(1) if user else "Unknown"
            vql = f"""
SELECT OSPath.Path AS MountPoint, Name, Data.value AS Value
FROM glob(globs='*/*', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{vfs}',
        Path='Software/Microsoft/Windows/CurrentVersion/Explorer/MountPoints2'))
"""
            rows = _run_vql(stub, vql, timeout=60)
            for r in rows: r["User"] = username
            all_results.extend(rows)

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "mountpoints", "total": len(all_results), "data": all_results}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] MountPoints error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/mounted-storage/{client_id}")
async def get_mounted_storage(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/mounted-storage/*")),
):
    """Parse USB/Mass Storage history from SYSTEM hive."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        hive_path = _find_hive_path(stub, client_id, flow_id, r'config\\\\SYSTEM$')
        if not hive_path: raise HTTPException(status_code=404, detail="SYSTEM hive not found")

        vql = f"""
SELECT OSPath.Path AS DevicePath, Name, Data.value AS Value
FROM glob(globs='*/*', accessor='raw_reg',
    root=pathspec(DelegateAccessor='fs', DelegatePath='{hive_path}',
        Path='ControlSet001/Enum/USBSTOR'))
ORDER BY DevicePath
"""
        rows = _run_vql(stub, vql, timeout=60)
        # Group by device
        devices = {}
        for r in rows:
            dp = r.get("DevicePath", "").rsplit("/", 1)[0]
            if dp not in devices: devices[dp] = {"DevicePath": dp}
            devices[dp][r["Name"]] = r["Value"]
        result = list(devices.values())
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "mounted_storage", "total": len(result), "data": result}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] MountedStorage error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/scheduled-tasks/{client_id}")
async def get_scheduled_tasks(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/scheduled-tasks/*")),
):
    """Parse Scheduled Tasks XML files from imported collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Step 1: List task XML files
        list_vql = (
            f"SELECT client_path AS TaskPath, file_size AS Size, vfs_path "
            f"FROM uploads(client_id='{client_id}', flow_id='{flow_id}') "
            f"WHERE client_path =~ '\\\\\\\\Tasks\\\\\\\\' AND file_size > 0 "
            f"ORDER BY client_path"
        )
        file_rows = _run_vql(stub, list_vql, timeout=30)

        if not file_rows:
            channel.close()
            return {"client_id": client_id, "flow_id": flow_id, "tool": "scheduled_tasks", "total": 0, "data": []}

        # Step 2: Parse each task XML — download and parse with Python (handles UTF-16 + xmlns)
        import base64
        import xml.etree.ElementTree as ET
        tasks = []
        for fr in file_rows:
            vfs = fr.get("vfs_path", "")
            task_path = fr.get("TaskPath", "")
            if not vfs:
                continue

            parts = task_path.replace("\\", "/").split("/Tasks/")
            task_name = parts[-1] if len(parts) > 1 else task_path.split("\\")[-1]

            try:
                dl_vql = f"SELECT base64encode(string=read_file(filename='{vfs}', accessor='fs', length=500000)) AS B64 FROM scope()"
                dl_rows = _run_vql(stub, dl_vql, timeout=10)
                if dl_rows and dl_rows[0].get("B64"):
                    raw = base64.b64decode(dl_rows[0]["B64"])
                    # Try UTF-16 first, then UTF-8
                    try:
                        xml_str = raw.decode('utf-16')
                    except Exception:
                        xml_str = raw.decode('utf-8', errors='ignore')
                    # Strip xmlns namespace
                    xml_str = re.sub(r' xmlns="[^"]*"', '', xml_str)
                    root = ET.fromstring(xml_str)

                    tasks.append({
                        "TaskName": task_name,
                        "OSPath": task_path,
                        "Command": root.findtext('.//Actions/Exec/Command', ''),
                        "Arguments": root.findtext('.//Actions/Exec/Arguments', ''),
                        "UserId": root.findtext('.//Principals/Principal/UserId', ''),
                        "Author": root.findtext('.//RegistrationInfo/Author', ''),
                        "Description": root.findtext('.//RegistrationInfo/Description', ''),
                        "URI": root.findtext('.//RegistrationInfo/URI', ''),
                        "Date": root.findtext('.//RegistrationInfo/Date', ''),
                        "Enabled": root.findtext('.//Settings/Enabled', ''),
                    })
                    continue
            except Exception as parse_err:
                logger.debug(f"XML parse error for {task_name}: {parse_err}")

            # Fallback
            tasks.append({
                "TaskName": task_name,
                "OSPath": task_path,
                "Command": "", "Arguments": "", "UserId": "",
            })

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "scheduled_tasks", "total": len(tasks), "data": tasks}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] ScheduledTasks error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/mft/{client_id}")
async def get_mft(
    client_id: str, flow_id: Optional[str] = None,
    page: int = 1,
    page_size: int = 100,
    deleted_only: bool = False,
    search: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/mft/*")),
):
    """Parse $MFT with server-side pagination."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Build WHERE clause
        conditions = []
        if deleted_only:
            conditions.append("NOT InUse")
        if search:
            safe_search = search.replace("'", "\\'")
            conditions.append(f"FileName =~ '{safe_search}'")
        where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""

        # Find MFT via glob (handles ntfs accessor paths with special chars)
        # Use foreach to pass OSPath as object — string conversion breaks special paths
        fetch_limit = page_size * page + 1
        data_vql = f"""
LET mft <= SELECT OSPath FROM glob(
    globs="clients/{client_id}/collections/{flow_id}/uploads/ntfs/**",
    accessor="fs"
) WHERE Name = "$MFT" LIMIT 1

SELECT * FROM foreach(row=mft, query={{
    SELECT EntryNumber, InUse, ParentEntryNumber,
        FileName AS Name, FileSize AS Size,
        Created0x10 AS SI_Created, LastModified0x10 AS SI_Modified,
        LastAccess0x10 AS SI_Accessed, LastRecordChange0x10 AS SI_Changed,
        Created0x30 AS FN_Created, LastModified0x30 AS FN_Modified
    FROM parse_mft(filename=OSPath, accessor="fs")
    {where_clause}
    LIMIT {fetch_limit}
}})
"""
        all_rows = _run_vql(stub, data_vql, timeout=300)

        # Fallback: try auto uploads path if ntfs path not found
        if not all_rows:
            fallback_vql = f"""
LET mft <= SELECT OSPath FROM glob(
    globs="clients/{client_id}/collections/{flow_id}/uploads/**",
    accessor="fs"
) WHERE Name = "$MFT" LIMIT 1

SELECT * FROM foreach(row=mft, query={{
    SELECT EntryNumber, InUse, ParentEntryNumber,
        FileName AS Name, FileSize AS Size,
        Created0x10 AS SI_Created, LastModified0x10 AS SI_Modified,
        LastAccess0x10 AS SI_Accessed, LastRecordChange0x10 AS SI_Changed,
        Created0x30 AS FN_Created, LastModified0x30 AS FN_Modified
    FROM parse_mft(filename=OSPath, accessor="fs")
    {where_clause}
    LIMIT {fetch_limit}
}})
"""
            all_rows = _run_vql(stub, fallback_vql, timeout=300)

        if not all_rows:
            channel.close()
            return {
                "client_id": client_id, "flow_id": flow_id, "tool": "mft",
                "total": 0, "page": 1, "page_size": page_size, "total_pages": 0,
                "data": [], "message": "$MFT not found in this collection",
            }
        total = len(all_rows)
        has_more = total >= fetch_limit
        if has_more:
            total = fetch_limit  # at least this many

        # Python-side pagination (OFFSET not supported in parse_mft)
        offset = (page - 1) * page_size
        rows = all_rows[offset:offset + page_size]

        # Detect timestomping
        for r in rows:
            si_c = r.get("SI_Created", "")
            fn_c = r.get("FN_Created", "")
            r["Timestomped"] = bool(si_c and fn_c and str(si_c) < str(fn_c))

        channel.close()
        total_pages = (total + page_size - 1) // page_size if total > 0 else 0
        return {
            "client_id": client_id, "flow_id": flow_id, "tool": "mft",
            "total": total, "page": page, "page_size": page_size, "total_pages": total_pages,
            "data": rows,
        }
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] MFT error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/powershell-history/{client_id}")
async def get_powershell_history(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/powershell-history/*")),
):
    """Read PowerShell ConsoleHost_history.txt from imported collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Find ConsoleHost_history.txt files
        hist_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ '(?i)ConsoleHost_history\\.txt$'"
        )
        hist_files = _run_vql(stub, hist_vql, timeout=30)

        all_results = []
        debug_info = {}
        if not hist_files:
            # Debug: search for any history-like files
            debug_vql = (
                f"SELECT client_path FROM uploads("
                f"client_id='{client_id}', flow_id='{flow_id}'"
                f") WHERE client_path =~ '(?i)(history|powershell|PSReadLine)' LIMIT 30"
            )
            debug_files = _run_vql(stub, debug_vql, timeout=30)
            debug_info = {"debug_history_files": [f.get("client_path", "") for f in debug_files]}

        for hf in hist_files:
            vfs = hf.get("vfs_path", "").replace("fs:/", "")
            user = re.search(r'Users[/\\]([^/\\]+)', hf.get("client_path", ""))
            username = user.group(1) if user else "Unknown"

            vql = f"SELECT Data FROM read_file(filename='{vfs}', accessor='fs', length=1048576)"
            rows = _run_vql(stub, vql, timeout=30)

            if rows and rows[0].get("Data"):
                content = rows[0]["Data"]
                lines = [l.strip() for l in content.split("\n") if l.strip()]
                for i, line in enumerate(lines):
                    all_results.append({
                        "User": username,
                        "LineNumber": i + 1,
                        "Command": line,
                    })

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "powershell_history", "total": len(all_results), "data": all_results, **debug_info}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] PowerShellHistory error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/jumplists/{client_id}")
async def get_jumplists(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/jumplists/*")),
):
    """List Jump List files from imported collection with metadata."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        vql = (
            f"SELECT client_path AS FilePath, file_size AS Size, vfs_path "
            f"FROM uploads(client_id='{client_id}', flow_id='{flow_id}') "
            f"WHERE client_path =~ '\\\\.(automaticDestinations-ms|customDestinations-ms)$' "
            f"ORDER BY file_size DESC"
        )
        rows = _run_vql(stub, vql, timeout=30)

        for r in rows:
            fp = r.get("FilePath", "")
            user = re.search(r'Users[/\\]([^/\\]+)', fp)
            r["User"] = user.group(1) if user else "Unknown"
            r["FileName"] = fp.rsplit("\\", 1)[-1] if "\\" in fp else fp
            jl_type = "AutomaticDestinations" if "automatic" in fp.lower() else "CustomDestinations"
            r["Type"] = jl_type

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "jumplists", "total": len(rows), "data": rows}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] JumpLists error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/lnk-files/{client_id}")
async def get_lnk_files(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/lnk-files/*")),
):
    """List and parse LNK (shortcut) files from imported collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Find LNK files
        lnk_vql = (
            f"SELECT vfs_path, client_path, file_size FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ '\\\\.lnk$' "
            f"ORDER BY file_size DESC"
        )
        lnk_files = _run_vql(stub, lnk_vql, timeout=30)

        all_results = []
        for lf in lnk_files:
            vfs = lf.get("vfs_path", "").replace("fs:/", "")
            cp = lf.get("client_path", "")
            user = re.search(r'Users[/\\]([^/\\]+)', cp)
            username = user.group(1) if user else "Unknown"
            filename = cp.rsplit("\\", 1)[-1] if "\\" in cp else cp

            # Try to parse LNK
            try:
                vql = f"""
SELECT Name, TargetPath, Arguments, WorkingDir,
    IconLocation, HeaderSize, CreationTime, AccessTime, WriteTime
FROM parse_lnk(filename='{vfs}', accessor='fs')
"""
                rows = _run_vql(stub, vql, timeout=15)
                if rows:
                    row = rows[0]
                    row["User"] = username
                    row["SourceFile"] = filename
                    row["Size"] = lf.get("file_size", 0)
                    all_results.append(row)
                else:
                    all_results.append({
                        "User": username, "SourceFile": filename,
                        "TargetPath": "", "Size": lf.get("file_size", 0),
                        "Note": "Could not parse LNK"
                    })
            except Exception:
                all_results.append({
                    "User": username, "SourceFile": filename,
                    "TargetPath": "", "Size": lf.get("file_size", 0),
                    "Note": "Parse error"
                })

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "lnk_files", "total": len(all_results), "data": all_results}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] LNK Files error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/srum/{client_id}")
async def get_srum(
    client_id: str, flow_id: Optional[str] = None,
    limit: int = 500,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/srum/*")),
):
    """Parse SRUM (System Resource Usage Monitor) — network usage per process."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        srum_path = _find_hive_path(stub, client_id, flow_id, r'SRUDB\\.dat$')
        if not srum_path: raise HTTPException(status_code=404, detail="SRUDB.dat not found in collection")

        vql = f"""
SELECT * FROM parse_ese(file='{srum_path}', accessor='fs',
    table='{{D10CA2FE-6FCF-4F6D-848E-B2E99266FA89}}')
LIMIT {limit}
"""
        rows = _run_vql(stub, vql, timeout=120)
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "srum", "total": len(rows), "data": rows}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] SRUM error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/browser-history/{client_id}")
async def get_browser_history(
    client_id: str, flow_id: Optional[str] = None,
    limit: int = 500,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/browser-history/*")),
):
    """Parse browser history (Chrome/Edge/Firefox) from imported collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Find browser history SQLite files
        browser_vql = (
            f"SELECT vfs_path, client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ '(Chrome|Edge|Chromium).*/Default/History$'"
            f" OR client_path =~ 'Firefox.*/places\\\\.sqlite$'"
        )
        browser_files = _run_vql(stub, browser_vql, timeout=30)

        all_results = []
        for bf in browser_files:
            vfs = bf.get("vfs_path", "").replace("fs:/", "")
            cp = bf.get("client_path", "")
            user = re.search(r'Users[/\\]([^/\\]+)', cp)
            username = user.group(1) if user else "Unknown"

            if "firefox" in cp.lower() or "places.sqlite" in cp.lower():
                browser = "Firefox"
                query = "SELECT url, title, visit_count, last_visit_date/1000000 AS last_visit FROM moz_places ORDER BY last_visit_date DESC"
            else:
                browser = "Chrome" if "chrome" in cp.lower() else "Edge"
                query = "SELECT url, title, visit_count, (last_visit_time/1000000)-11644473600 AS last_visit FROM urls ORDER BY last_visit_time DESC"

            try:
                vql = f"""
SELECT * FROM sqlite(file='{vfs}', accessor='fs',
    query="{query}")
LIMIT {limit}
"""
                rows = _run_vql(stub, vql, timeout=60)
                for r in rows:
                    r["User"] = username
                    r["Browser"] = browser
                    if r.get("last_visit"):
                        try:
                            r["LastVisit"] = str(datetime.utcfromtimestamp(int(r["last_visit"])))
                        except Exception:
                            r["LastVisit"] = str(r["last_visit"])
                all_results.extend(rows)
            except Exception as e:
                logger.warning(f"[OfflineAnalysis] Browser parse error for {cp}: {e}")

        channel.close()
        all_results.sort(key=lambda x: x.get("last_visit", 0), reverse=True)
        return {"client_id": client_id, "flow_id": flow_id, "tool": "browser_history", "total": len(all_results), "data": all_results[:limit]}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] BrowserHistory error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/usn-journal/{client_id}")
async def get_usn_journal(
    client_id: str, flow_id: Optional[str] = None,
    limit: int = 1000,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/usn-journal/*")),
):
    """Parse USN Journal ($J) — file change history."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        vql = f"""
LET mft_file = SELECT OSPath FROM glob(
    globs="clients/{client_id}/collections/{flow_id}/uploads/**",
    accessor="fs"
) WHERE OSPath =~ "MFT$" LIMIT 1

LET usn_file = SELECT OSPath FROM glob(
    globs="clients/{client_id}/collections/{flow_id}/uploads/**",
    accessor="fs"
) WHERE OSPath =~ "UsnJrnl" AND NOT OSPath =~ "Max" LIMIT 1

SELECT Timestamp, Filename, FullPath, Reason, FileAttributes, SourceInfo, Usn
FROM parse_usn(filename=usn_file[0].OSPath, accessor="fs")
ORDER BY Timestamp DESC
LIMIT {limit}
"""
        rows = _run_vql(stub, vql, timeout=180)
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "usn_journal", "total": len(rows), "data": rows}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] USN Journal error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/recycle-bin/{client_id}")
async def get_recycle_bin(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/recycle-bin/*")),
):
    """List files in Recycle Bin from imported collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Find $I files (metadata) and $R files (content) in Recycle Bin
        recycle_vql = (
            f"SELECT client_path AS FilePath, file_size AS Size, vfs_path "
            f"FROM uploads(client_id='{client_id}', flow_id='{flow_id}') "
            f"WHERE client_path =~ '\\\\\\$Recycle\\\\.Bin\\\\\\\\'"
            f" ORDER BY file_size DESC"
        )
        rows = _run_vql(stub, recycle_vql, timeout=30)

        for r in rows:
            fp = r.get("FilePath", "")
            filename = fp.rsplit("\\", 1)[-1] if "\\" in fp else fp
            r["FileName"] = filename
            r["IsMetadata"] = filename.startswith("$I")
            r["IsContent"] = filename.startswith("$R")
            # Extract SID from path
            sid_match = re.search(r'Recycle\.Bin[/\\](S-[\d-]+)', fp)
            r["SID"] = sid_match.group(1) if sid_match else ""

        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "recycle_bin", "total": len(rows), "data": rows}
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] RecycleBin error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/wmi-persistence/{client_id}")
async def get_wmi_persistence(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis/wmi-persistence/*")),
):
    """Analyze WMI Repository for persistence (event subscriptions, consumers, filters)."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        objects_path = _find_hive_path(stub, client_id, flow_id, r'wbem\\\\Repository\\\\OBJECTS\\.DATA$')
        if not objects_path: raise HTTPException(status_code=404, detail="WMI OBJECTS.DATA not found in collection")

        # Search for WMI persistence indicators in OBJECTS.DATA
        # WMI persistence uses: EventFilter, EventConsumer, FilterToConsumerBinding
        vql = f"""
LET data <= read_file(filename='{objects_path}', accessor='fs', length=10485760)

LET event_filters = SELECT
    str(str=Data) AS RawContent,
    'EventFilter' AS Type
FROM foreach(row={{
    SELECT regex_replace(
        source=format(format='%s', args=[data]),
        re='[^\\x20-\\x7E]',
        replace=' '
    ) AS CleanData FROM scope()
}})
WHERE CleanData =~ '__EventFilter'

LET consumers = SELECT
    str(str=Data) AS RawContent,
    'EventConsumer' AS Type
FROM foreach(row={{
    SELECT regex_replace(
        source=format(format='%s', args=[data]),
        re='[^\\x20-\\x7E]',
        replace=' '
    ) AS CleanData FROM scope()
}})
WHERE CleanData =~ 'CommandLineEventConsumer|ActiveScriptEventConsumer'

SELECT * FROM chain(
    a=event_filters,
    b=consumers
)
"""
        # Simpler approach: search for suspicious strings in WMI repository
        vql_simple = f"""
LET wmi_data = SELECT
    read_file(filename='{objects_path}', accessor='fs', length=10485760) AS Data
FROM scope()

LET suspicious_patterns = SELECT * FROM foreach(
    row=wmi_data,
    query={{
        SELECT
            Pattern,
            if(condition=str(str=Data) =~ Pattern, then=true, else=false) AS Found
        FROM foreach(row=(
            'CommandLineEventConsumer',
            'ActiveScriptEventConsumer',
            '__EventFilter',
            '__FilterToConsumerBinding',
            'powershell',
            'cmd.exe',
            'wscript',
            'cscript',
            'mshta'
        ), column='Pattern')
    }}
)
WHERE Found

SELECT * FROM suspicious_patterns
"""

        # Also list WMI repository files for context
        wmi_files_vql = (
            f"SELECT client_path AS FilePath, file_size AS Size "
            f"FROM uploads(client_id='{client_id}', flow_id='{flow_id}') "
            f"WHERE client_path =~ 'wbem\\\\\\\\Repository\\\\\\\\' "
            f"ORDER BY file_size DESC"
        )
        wmi_files = _run_vql(stub, wmi_files_vql, timeout=30)

        # Try to find suspicious WMI content
        suspicious = []
        try:
            results = _run_vql(stub, vql_simple, timeout=60)
            suspicious = results
        except Exception as e:
            logger.warning(f"[OfflineAnalysis] WMI pattern search error: {e}")

        channel.close()

        for f in wmi_files:
            f["FileName"] = f.get("FilePath", "").rsplit("\\", 1)[-1]

        return {
            "client_id": client_id,
            "flow_id": flow_id,
            "tool": "wmi_persistence",
            "total": len(wmi_files),
            "data": wmi_files,
            "suspicious_patterns": suspicious,
            "has_persistence_indicators": len(suspicious) > 0,
        }
    except HTTPException: raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] WMI error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/available-tools/{client_id}")
async def get_available_tools(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/available-tools/*")
    ),
):
    """List which analysis tools are available for this imported collection based on collected files."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # Get all uploaded file paths
        vql = f"SELECT client_path FROM uploads(client_id='{client_id}', flow_id='{flow_id}')"
        files = _run_vql(stub, vql, timeout=30)
        all_paths = [f.get("client_path", "").lower() for f in files]
        channel.close()

        tools = []
        checks = [
            # (id, label, pattern, icon, description_th)
            # Execution Evidence
            ("userassist", "UserAssist (Program Execution)", r"ntuser\.dat", "fas fa-play",
             "แสดงโปรแกรมที่ผู้ใช้เปิดใช้งาน พร้อมจำนวนครั้งและเวลาล่าสุด — ใช้พิสูจน์ว่าผู้ใช้เคยรัน malware หรือเครื่องมือโจมตี"),
            ("amcache", "Amcache (Execution History)", r"amcache\.hve", "fas fa-history",
             "บันทึกประวัติการติดตั้งและรันโปรแกรม รวมถึง SHA1 hash — ใช้ยืนยันว่าไฟล์เคยถูกรันบนเครื่องจริง"),
            ("shimcache", "ShimCache / AppCompatCache", r"config\\system$", "fas fa-layer-group",
             "บันทึกไฟล์ที่ Windows ตรวจสอบความเข้ากันได้ — พิสูจน์ว่าไฟล์เคยอยู่บนเครื่องแม้จะถูกลบไปแล้ว"),
            ("bam", "BAM (Background Activity)", r"config\\system$", "fas fa-running",
             "ตรวจสอบโปรแกรมที่ทำงานเบื้องหลัง พร้อมเวลาที่รันล่าสุด — ตรวจจับ backdoor หรือ malware ที่ซ่อนตัว"),
            # Persistence
            ("services", "Windows Services", r"config\\system$", "fas fa-cogs",
             "แสดงรายการ Windows Services ทั้งหมด — ตรวจจับ service ที่ผู้โจมตีสร้างขึ้นเพื่อฝังตัวในระบบ"),
            ("autoruns", "Autoruns (Run/RunOnce Keys)", r"(ntuser\.dat|config\\software)$", "fas fa-rocket",
             "ตรวจสอบ Registry Run/RunOnce keys — จุดที่มักถูกใช้ฝัง malware ให้ทำงานอัตโนมัติเมื่อเปิดเครื่อง"),
            ("scheduled-tasks", "Scheduled Tasks", r"\\tasks\\", "fas fa-clock",
             "วิเคราะห์ Scheduled Tasks จากไฟล์ XML — ตรวจจับงานที่ตั้งเวลาไว้เพื่อรัน malware ซ้ำ"),
            # System Info
            ("installed-programs", "Installed Programs", r"config\\software$", "fas fa-box",
             "แสดงรายการซอฟต์แวร์ที่ติดตั้ง — ตรวจสอบว่ามีเครื่องมือโจมตีหรือซอฟต์แวร์ต้องสงสัยถูกติดตั้ง"),
            # User Activity
            ("recentdocs", "Recent Documents", r"ntuser\.dat", "fas fa-file-alt",
             "แสดงเอกสารที่เปิดล่าสุด — ใช้ตรวจสอบว่าผู้ใช้หรือผู้โจมตีเข้าถึงไฟล์อะไรบ้าง"),
            ("shellbags", "Shellbags (Explorer History)", r"usrclass\.dat", "fas fa-folder-open",
             "บันทึกโฟลเดอร์ที่ผู้ใช้เคยเปิดใน Explorer — พิสูจน์การเข้าถึงโฟลเดอร์แม้จะถูกลบไปแล้ว"),
            ("mountpoints", "MountPoints2 (Drives/Shares)", r"ntuser\.dat", "fas fa-hdd",
             "แสดง USB drives และ Network Shares ที่เคยเชื่อมต่อ — ตรวจสอบการนำข้อมูลออก (data exfiltration)"),
            # Device
            ("mounted-storage", "USB/Mass Storage History", r"config\\system$", "fas fa-usb",
             "ประวัติอุปกรณ์ USB ที่เคยเสียบ — ใช้ระบุอุปกรณ์จัดเก็บข้อมูลภายนอกที่อาจใช้ขโมยข้อมูล"),
            # File System
            ("mft", "$MFT (File Timeline + Deleted Files)", r"\$mft$", "fas fa-sitemap",
             "วิเคราะห์ Master File Table — แสดง timeline ไฟล์ทั้งหมดรวมไฟล์ที่ถูกลบ และตรวจจับ timestomping"),
            # Additional Priority 1
            ("powershell-history", "PowerShell Command History", r"consolehost_history\.txt$", "fas fa-terminal",
             "แสดงคำสั่ง PowerShell ที่เคยรัน — ตรวจจับคำสั่งโจมตี เช่น download malware, lateral movement"),
            ("jumplists", "Jump Lists (App File Access)", r"\.(automaticdestinations-ms|customdestinations-ms)$", "fas fa-list-alt",
             "แสดงไฟล์ที่เปิดล่าสุดของแต่ละโปรแกรม — พิสูจน์ว่าไฟล์ใดถูกเข้าถึงผ่านโปรแกรมไหน"),
            ("lnk-files", "LNK Shortcuts (Recent Files)", r"\.lnk$", "fas fa-external-link-alt",
             "วิเคราะห์ไฟล์ Shortcut (.lnk) — เก็บข้อมูลเส้นทางไฟล์ต้นทาง เวลาที่เข้าถึง และ MAC address ของเครื่อง"),
            # Priority 2
            ("srum", "SRUM (Network Usage per Process)", r"srudb\.dat$", "fas fa-chart-area",
             "แสดงปริมาณการใช้เครือข่ายของแต่ละโปรแกรม — ตรวจจับ malware ที่ส่งข้อมูลออกทางเครือข่าย"),
            ("browser-history", "Browser History (Chrome/Edge/Firefox)", r"(chrome|edge|chromium).*/history$|places\.sqlite$", "fas fa-globe",
             "แสดงประวัติการเข้าเว็บ — ตรวจสอบการดาวน์โหลด malware หรือเข้าถึงเว็บไซต์อันตราย"),
            ("usn-journal", "USN Journal (File Changes)", r"\$usnjrnl", "fas fa-exchange-alt",
             "บันทึกการเปลี่ยนแปลงไฟล์ระดับ NTFS — ตรวจจับไฟล์ที่ถูกสร้าง แก้ไข หรือลบในช่วงเวลาที่สนใจ"),
            ("recycle-bin", "Recycle Bin (Deleted Files)", r"\$recycle\.bin", "fas fa-trash-alt",
             "วิเคราะห์ถังขยะ — กู้ข้อมูลไฟล์ที่ถูกลบพร้อมเส้นทางเดิมและเวลาที่ลบ"),
            # Priority 3
            ("wmi-persistence", "WMI Persistence (APT Detection)", r"wbem\\\\repository\\\\objects\.data$", "fas fa-spider",
             "ตรวจสอบ WMI Repository — เทคนิคฝังตัวขั้นสูงที่กลุ่ม APT มักใช้ ซ่อน malware ไว้ใน WMI"),
            # Event Logs
            ("eventlogs_security", "Security Events (Login/Logoff)", r"security\.evtx$", "fas fa-shield-alt",
             "วิเคราะห์ Security Event Log — ดูประวัติ login/logoff, brute force, การใช้สิทธิ์ผิดปกติ"),
            ("eventlogs_powershell_module", "PowerShell Module Loading", r"powershell.*operational\.evtx$", "fas fa-puzzle-piece",
             "บันทึก PowerShell module ที่ถูกโหลด (EventID 4103) — ตรวจจับ module ที่ใช้โจมตี เช่น Invoke-Mimikatz"),
            ("eventlogs_powershell_scriptblock", "PowerShell Script Execution", r"powershell.*operational\.evtx$", "fas fa-code",
             "บันทึก PowerShell ScriptBlock (EventID 4104) — เปิดเผยคำสั่งที่ถูกรันแม้จะถูก obfuscate/encode พร้อม ScriptBlockId และ Path"),
            ("eventlogs_sysmon", "Sysmon (Process/Network)", r"sysmon.*operational\.evtx$", "fas fa-eye",
             "วิเคราะห์ Sysmon logs — ติดตามการสร้าง process, เชื่อมต่อเครือข่าย, โหลด DLL ผิดปกติ"),
            ("eventlogs_rdp", "RDP Authentication", r"terminalservices.*operational\.evtx$", "fas fa-desktop",
             "ตรวจสอบการเชื่อมต่อ Remote Desktop — ดู IP ต้นทาง, ผู้ใช้, และเวลาที่เชื่อมต่อ"),
            ("eventlogs_system", "System Events", r"logs\\system\.evtx$", "fas fa-server",
             "วิเคราะห์ System Event Log — ตรวจจับการติดตั้ง service ใหม่, driver โหลด, ระบบ shutdown/restart"),
            ("eventlogs_dhcp", "DHCP Events", r"dhcp.*\.evtx$", "fas fa-network-wired",
             "ดูประวัติ DHCP — ติดตามการรับ IP address ของเครื่อง ใช้ระบุช่วงเวลาที่เครื่องเชื่อมต่อเครือข่าย"),
            ("eventlogs_kerberoasting", "Kerberoasting Detection", r"security\.evtx$", "fas fa-key",
             "ตรวจจับการโจมตี Kerberoasting — วิเคราะห์ TGS ticket requests ที่ใช้ encryption type อ่อน"),
            ("eventlogs_explicit_logon", "Explicit Logon (RunAs)", r"security\.evtx$", "fas fa-user-secret",
             "ตรวจสอบการใช้ RunAs หรือ Explicit Logon — ดูว่ามีการใช้บัญชีอื่นรันโปรแกรมหรือไม่"),
            ("eventlogs_scheduled_tasks_evtx", "Scheduled Tasks Events", r"taskscheduler.*operational\.evtx$", "fas fa-tasks",
             "ดู event log ของ Task Scheduler — ตรวจจับ task ที่ถูกสร้าง แก้ไข หรือรันในช่วงเวลาต้องสงสัย"),
            ("eventlogs_modifications", "Log Clearing Detection", r"(system\.evtx|security\.evtx)$", "fas fa-eraser",
             "ตรวจจับการลบ Event Log — สัญญาณว่าผู้โจมตีพยายามลบร่องรอย (anti-forensics)"),
        ]

        for tool_id, label, pattern, icon, desc in checks:
            available = any(re.search(pattern, p) for p in all_paths)
            tools.append({"id": tool_id, "label": label, "available": available, "icon": icon, "description": desc})

        return {"client_id": client_id, "flow_id": flow_id, "tools": tools}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Available tools error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/health-check/{client_id}")
async def collection_health_check(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis/health-check/*")
    ),
):
    """Check completeness of an imported offline collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_kape_flow(stub, client_id)

        # 1. Flow info
        flow_vql = (
            f"SELECT session_id, total_collected_rows, total_uploaded_files, "
            f"total_uploaded_bytes, create_time, active_time, state, "
            f"request.artifacts AS artifacts "
            f"FROM flows(client_id='{client_id}', flow_id='{flow_id}') LIMIT 1"
        )
        flow_info = _run_vql(stub, flow_vql, timeout=30)
        flow = flow_info[0] if flow_info else {}

        # 2. All uploaded files with sizes
        files_vql = (
            f"SELECT client_path, file_size FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}')"
        )
        files = _run_vql(stub, files_vql, timeout=60)
        total_files = len(files)
        total_bytes = sum(f.get("file_size", 0) for f in files)

        # 3. Check each expected evidence category
        EVIDENCE_CHECKS = [
            {
                "category": "Registry Hives",
                "icon": "fas fa-database",
                "critical": True,
                "items": [
                    ("SOFTWARE", r'config\\software$', "System configuration, installed programs, network settings"),
                    ("SYSTEM", r'config\\system$', "Services, drivers, USB history, ShimCache, BAM"),
                    ("SAM", r'config\\sam$', "Local user accounts and groups"),
                    ("SECURITY", r'config\\security$', "Security policies, cached credentials"),
                    ("NTUSER.DAT", r'ntuser\.dat$', "Per-user settings, UserAssist, RecentDocs, Run keys"),
                    ("UsrClass.dat", r'usrclass\.dat$', "ShellBags (Explorer folder navigation)"),
                    ("Amcache.hve", r'amcache\.hve$', "Program execution and installation history"),
                ],
            },
            {
                "category": "Event Logs",
                "icon": "fas fa-scroll",
                "critical": True,
                "items": [
                    ("Security.evtx", r'logs\\security\.evtx$', "Logon/logoff, authentication, audit events"),
                    ("System.evtx", r'logs\\system\.evtx$', "Service changes, driver loads, system errors"),
                    ("Application.evtx", r'logs\\application\.evtx$', "Application errors and warnings"),
                    ("PowerShell Operational", r'powershell.*operational\.evtx$', "PowerShell ScriptBlock logging"),
                    ("Sysmon Operational", r'sysmon.*operational\.evtx$', "Process creation, network, file events"),
                    ("TS-LocalSessionMgr", r'localsessionmanager.*operational\.evtx$', "RDP session events"),
                    ("TS-RemoteConnMgr", r'remoteconnectionmanager.*operational\.evtx$', "RDP connection events"),
                    ("TaskScheduler", r'taskscheduler.*operational\.evtx$', "Scheduled task events"),
                    ("DHCP Client", r'dhcp-client.*\.evtx$', "DHCP lease events"),
                ],
            },
            {
                "category": "File System",
                "icon": "fas fa-hdd",
                "critical": False,
                "items": [
                    ("$MFT", r'\$mft$', "Master File Table — file timeline, deleted files, timestomping"),
                    ("$UsnJrnl", r'\$usnjrnl', "USN Journal — recent file changes"),
                    ("$Recycle.Bin", r'\$recycle\.bin', "Deleted files with original paths"),
                ],
            },
            {
                "category": "User Activity",
                "icon": "fas fa-user",
                "critical": False,
                "items": [
                    ("Scheduled Tasks XML", r'\\tasks\\', "Scheduled task definitions"),
                    ("LNK Shortcuts", r'\.lnk$', "Recently accessed files"),
                    ("Jump Lists", r'\.(automaticdestinations-ms|customdestinations-ms)$', "App file access history"),
                    ("PowerShell History", r'consolehost_history\.txt$', "PowerShell command history"),
                    ("SRUDB.dat", r'srudb\.dat$', "Network usage per process"),
                    ("Browser History", r'(chrome|edge|chromium).*/history$|places\.sqlite$', "Web browsing history"),
                ],
            },
            {
                "category": "Persistence",
                "icon": "fas fa-spider",
                "critical": False,
                "items": [
                    ("WMI Repository", r'wbem\\repository\\objects\.data$', "WMI persistence (APT technique)"),
                ],
            },
        ]

        all_paths_lower = [f.get("client_path", "").lower() for f in files]
        categories = []
        total_found = 0
        total_expected = 0

        for cat in EVIDENCE_CHECKS:
            items = []
            for name, pattern, description in cat["items"]:
                total_expected += 1
                matching = [p for p in all_paths_lower if re.search(pattern, p, re.IGNORECASE)]
                found = len(matching) > 0
                if found:
                    total_found += 1
                    sizes = [f.get("file_size", 0) for f in files if re.search(pattern, f.get("client_path", "").lower(), re.IGNORECASE)]
                    total_size = sum(sizes)
                    count = len(sizes)
                    # Flag suspiciously small files
                    warning = None
                    if total_size < 1024 and name not in ("PowerShell History",):
                        warning = "File is very small — may be empty or corrupted"
                else:
                    total_size = 0
                    count = 0
                    warning = None

                items.append({
                    "name": name,
                    "description": description,
                    "found": found,
                    "count": count,
                    "total_size": total_size,
                    "warning": warning,
                })

            cat_found = sum(1 for i in items if i["found"])
            categories.append({
                "category": cat["category"],
                "icon": cat["icon"],
                "critical": cat["critical"],
                "found": cat_found,
                "total": len(items),
                "completeness": round(cat_found / len(items) * 100) if items else 0,
                "items": items,
            })

        # 4. Overall health score
        completeness_pct = round(total_found / total_expected * 100) if total_expected else 0
        if completeness_pct >= 80:
            health = "good"
        elif completeness_pct >= 50:
            health = "fair"
        else:
            health = "poor"

        channel.close()

        return {
            "client_id": client_id,
            "flow_id": flow_id,
            "health": health,
            "completeness": completeness_pct,
            "total_files": total_files,
            "total_bytes": total_bytes,
            "total_collected_rows": flow.get("total_collected_rows", 0),
            "artifacts": flow.get("artifacts", []),
            "evidence_found": total_found,
            "evidence_expected": total_expected,
            "categories": categories,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OfflineAnalysis] Health check error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
