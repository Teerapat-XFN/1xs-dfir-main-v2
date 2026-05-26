# -*- coding: utf-8 -*-
"""Per-tool row-level severity classifier for tool analytics dashboard.

Categorises every row of a tool result into critical / high / medium / low
and returns an aggregate distribution per tool.

Categories:
  severity_fields  – severity derived from Authenticode, elevation, etc.
  contextual       – severity computed from contextual interpretation
  flat             – row count only (no severity)
  binary           – presence / absence is the metric
"""

import re
from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------------------
# Shared constants (reuse patterns from severity_scorer.py)
# ---------------------------------------------------------------------------

MALICIOUS_NAMES = {
    "mimikatz", "mim.exe", "lazagne", "sharphound", "rubeus",
    "psexec", "paexec", "remcom", "procdump", "nanodump",
    "chisel", "plink", "nc.exe", "ncat", "cobalt",
}

OFFENSIVE_TOOL_NAMES = {
    "mimikatz", "lazagne", "sharphound", "rubeus", "procdump",
    "psexec", "paexec", "remcom", "nanodump", "chisel", "plink",
    "nc", "ncat", "cobalt", "bloodhound", "seatbelt", "certify",
    "krbrelayup", "printspoofer", "godpotato", "juicypotato",
}

HIGH_RISK_PORTS = {4444, 5555, 8443, 1337, 9999, 31337, 8888, 1234, 6666}

TEMP_PATH_RE = re.compile(
    r"(\\temp\\|\\tmp\\|\\public\\|\\programdata\\|/tmp/|/var/tmp/|/dev/shm/)",
    re.IGNORECASE,
)

HIGH_SEVERITY_EVENT_IDS = {4688, 4672, 4648, 4625, 1102, 7045, 4104}
MEDIUM_SEVERITY_EVENT_IDS = {4624, 4634, 4663}


def _norm(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip().lower()


def _extract_rows(data: Any) -> List[dict]:
    """Extract row list from various tool result formats."""
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    if isinstance(data, dict):
        for key in ("content", "rows", "data", "results"):
            inner = data.get(key)
            if isinstance(inner, list):
                return [r for r in inner if isinstance(r, dict)]
    return []


# ---------------------------------------------------------------------------
# Per-tool classifiers  (each returns "critical" | "high" | "medium" | "low")
# ---------------------------------------------------------------------------

def _classify_pslist_row(row: dict) -> str:
    name = _norm(row.get("Name") or row.get("name") or row.get("ImageName"))
    path = _norm(row.get("Exe") or row.get("exe") or row.get("Path") or row.get("path") or "")
    trusted = _norm(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")

    # Critical: known malicious name OR untrusted + temp path
    for mal in MALICIOUS_NAMES:
        if mal in name:
            return "critical"
    if trusted == "untrusted" and TEMP_PATH_RE.search(path):
        return "critical"

    # High: untrusted authenticode
    if trusted == "untrusted":
        return "high"

    # Medium: unknown authenticode
    if trusted in ("unknown", ""):
        return "medium"

    return "low"


def _classify_netstat_row(row: dict) -> str:
    rport_raw = row.get("Rport") or row.get("rport") or row.get("RemotePort") or row.get("remote_port") or 0
    lport_raw = row.get("Lport") or row.get("lport") or row.get("LocalPort") or row.get("local_port") or 0
    raddr = _norm(row.get("Raddr") or row.get("raddr") or row.get("RemoteAddress") or row.get("remote_address"))
    status = _norm(row.get("Status") or row.get("status") or row.get("State") or "")
    trusted = _norm(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")

    try:
        rport = int(rport_raw)
    except (ValueError, TypeError):
        rport = 0
    try:
        lport = int(lport_raw)
    except (ValueError, TypeError):
        lport = 0

    # Critical: high-risk port
    if rport in HIGH_RISK_PORTS or lport in HIGH_RISK_PORTS:
        return "critical"

    # High: untrusted + established external
    is_external = raddr and raddr not in ("", "0.0.0.0", "::", "127.0.0.1", "::1")
    if trusted == "untrusted" and status in ("established", "syn_sent", "syn-sent") and is_external:
        return "high"

    # Medium: non-standard outbound >49152
    if rport > 49152 and status in ("established", "syn_sent", "syn-sent"):
        return "medium"

    return "low"


def _classify_scheduled_tasks_row(row: dict) -> str:
    path = _norm(
        row.get("Command") or row.get("command") or
        row.get("Action") or row.get("Path") or row.get("path") or ""
    )
    trusted = _norm(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")

    # Critical: encoded command
    if "encodedcommand" in path or "frombase64" in path:
        return "critical"

    # High: untrusted OR temp path
    if trusted == "untrusted" or TEMP_PATH_RE.search(path):
        return "high"

    return "low"


def _classify_process_tracker_row(row: dict) -> str:
    name = _norm(row.get("Name") or row.get("name") or row.get("ImageName") or "")
    trusted = _norm(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")
    elevated = _norm(row.get("TokenIsElevated") or row.get("token_is_elevated") or row.get("Elevated") or "")

    # Critical: known malicious OR elevated + untrusted
    for mal in MALICIOUS_NAMES:
        if mal in name:
            return "critical"
    if elevated in ("true", "yes", "1") and trusted == "untrusted":
        return "critical"

    # High: untrusted
    if trusted == "untrusted":
        return "high"

    # Medium: elevated system (trusted)
    if elevated in ("true", "yes", "1"):
        return "medium"

    return "low"


def _classify_startup_items_row(row: dict) -> str:
    path = _norm(row.get("Path") or row.get("path") or row.get("Command") or row.get("command") or "")
    enabled = _norm(row.get("Enabled") or row.get("enabled") or row.get("Status") or "")
    suspicious = TEMP_PATH_RE.search(path) is not None

    # High: enabled + suspicious path
    if suspicious and enabled in ("true", "yes", "1", "enabled"):
        return "high"

    # Medium: suspicious path but disabled
    if suspicious:
        return "medium"

    return "low"


def _classify_amcache_row(row: dict) -> str:
    publisher = _norm(row.get("Publisher") or row.get("publisher") or row.get("CompanyName") or "")
    path = _norm(row.get("Path") or row.get("path") or row.get("FullPath") or "")

    # High: no publisher + temp path
    if not publisher and TEMP_PATH_RE.search(path):
        return "high"

    # Medium: no publisher
    if not publisher:
        return "medium"

    return "low"


def _classify_shimcache_row(row: dict) -> str:
    path = _norm(row.get("Path") or row.get("path") or row.get("FullPath") or "")
    executed = _norm(row.get("Executed") or row.get("executed") or "")

    # High: executed from temp path
    if TEMP_PATH_RE.search(path) and executed in ("true", "yes", "1"):
        return "high"

    # Medium: temp path not executed
    if TEMP_PATH_RE.search(path):
        return "medium"

    return "low"


def _classify_userassist_row(row: dict) -> str:
    name = _norm(row.get("Name") or row.get("name") or row.get("Path") or row.get("path") or "")
    count_raw = row.get("NumberOfExecutions") or row.get("number_of_executions") or row.get("Count") or 0
    try:
        exec_count = int(count_raw)
    except (ValueError, TypeError):
        exec_count = 0

    for tool in OFFENSIVE_TOOL_NAMES:
        if tool in name:
            # Critical: offensive tool with executions
            if exec_count > 0:
                return "critical"
            # High: offensive tool name (0 execs)
            return "high"

    return "low"


def _classify_rdp_auth_row(row: dict) -> str:
    source_ip = _norm(row.get("SourceIP") or row.get("source_ip") or row.get("IpAddress") or "")
    logon_type = _norm(row.get("LogonType") or row.get("logon_type") or row.get("EventType") or "")

    is_internal = (
        source_ip.startswith("10.")
        or source_ip.startswith("192.168.")
        or source_ip.startswith("172.16.")
        or source_ip.startswith("172.17.")
        or source_ip.startswith("172.18.")
        or source_ip.startswith("172.19.")
        or source_ip.startswith("172.2")
        or source_ip.startswith("172.3")
        or source_ip in ("127.0.0.1", "::1", "", "-")
    )

    is_failed = "fail" in logon_type or logon_type in ("4625", "fail", "failed")

    if not is_internal:
        # High: external IP + failed logon
        if is_failed:
            return "high"
        # Medium: external IP + success
        return "medium"

    return "low"


def _classify_evtx_row(row: dict) -> str:
    event_id_raw = row.get("EventID") or row.get("event_id") or row.get("EventId") or 0
    try:
        event_id = int(event_id_raw)
    except (ValueError, TypeError):
        event_id = 0

    if event_id in HIGH_SEVERITY_EVENT_IDS:
        return "high"
    if event_id in MEDIUM_SEVERITY_EVENT_IDS:
        return "medium"
    return "low"


def _classify_linux_users_root_row(row: dict) -> str:
    uid_raw = row.get("Uid") or row.get("uid") or row.get("UID") or ""
    shell = _norm(row.get("Shell") or row.get("shell") or "")

    try:
        uid = int(uid_raw)
    except (ValueError, TypeError):
        uid = -1

    if uid == 0:
        # High: UID=0 + login shell
        if shell and "nologin" not in shell and "false" not in shell:
            return "high"
        # Medium: UID=0 + nologin
        return "medium"

    return "low"


# ---------------------------------------------------------------------------
# Tool → category / classifier mapping
# ---------------------------------------------------------------------------

TOOL_CLASSIFIERS: Dict[str, callable] = {
    "pslist": _classify_pslist_row,
    "netstat": _classify_netstat_row,
    "scheduled_tasks": _classify_scheduled_tasks_row,
    "process_tracker": _classify_process_tracker_row,
    "startup_items": _classify_startup_items_row,
}

CONTEXTUAL_CLASSIFIERS: Dict[str, callable] = {
    "amcache": _classify_amcache_row,
    "shimcache": _classify_shimcache_row,
    "userassist": _classify_userassist_row,
    "windows_eventlogs_rdp_auth": _classify_rdp_auth_row,
    "windows_eventlogs_evtx": _classify_evtx_row,
    "linux_users_root": _classify_linux_users_root_row,
}

FLAT_TOOLS = {"windows_sys_programs", "prefetch", "bam", "linux_users",
              "windows_services", "windows_recentdocs", "windows_shellbags"}

BINARY_TOOLS = {"windows_eventlogs_cleared", "windows_eventlogs_kerberoasting"}


def _get_category(tool_name: str) -> str:
    if tool_name in TOOL_CLASSIFIERS:
        return "severity_fields"
    if tool_name in CONTEXTUAL_CLASSIFIERS:
        return "contextual"
    if tool_name in FLAT_TOOLS:
        return "flat"
    if tool_name in BINARY_TOOLS:
        return "binary"
    return "flat"


# ---------------------------------------------------------------------------
# Main API
# ---------------------------------------------------------------------------

def compute_tool_severity(tool_name: str, results_json: Any) -> dict:
    """Compute per-row severity distribution for a single tool.

    Returns:
        {
            "tool_name": str,
            "total_rows": int,
            "severity_distribution": {"critical": N, "high": N, "medium": N, "low": N} | None,
            "category": "severity_fields" | "contextual" | "flat" | "binary",
            "has_severity": bool,
            "detected": bool | None  # only for binary tools
        }
    """
    rows = _extract_rows(results_json)
    total_rows = len(rows)
    category = _get_category(tool_name)

    # Binary tools: presence = detected
    if category == "binary":
        return {
            "tool_name": tool_name,
            "total_rows": total_rows,
            "severity_distribution": None,
            "category": category,
            "has_severity": False,
            "detected": total_rows > 0,
        }

    # Flat tools: row count only
    if category == "flat":
        return {
            "tool_name": tool_name,
            "total_rows": total_rows,
            "severity_distribution": None,
            "category": category,
            "has_severity": False,
            "detected": None,
        }

    # Severity-based tools
    classifier = TOOL_CLASSIFIERS.get(tool_name) or CONTEXTUAL_CLASSIFIERS.get(tool_name)
    if not classifier:
        return {
            "tool_name": tool_name,
            "total_rows": total_rows,
            "severity_distribution": None,
            "category": "flat",
            "has_severity": False,
            "detected": None,
        }

    dist = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for row in rows[:10000]:  # cap for performance
        level = classifier(row)
        dist[level] += 1

    return {
        "tool_name": tool_name,
        "total_rows": total_rows,
        "severity_distribution": dist,
        "category": category,
        "has_severity": True,
        "detected": None,
    }


def classify_tool_rows(tool_name: str, results_json: Any) -> dict:
    """Classify each row with its severity level.

    Returns:
        {
            "has_severity": bool,
            "rows": [{"_severity": "critical"|"high"|"medium"|"low", ...row}, ...]
        }
    """
    rows = _extract_rows(results_json)
    classifier = TOOL_CLASSIFIERS.get(tool_name) or CONTEXTUAL_CLASSIFIERS.get(tool_name)
    if not classifier:
        return {"has_severity": False, "rows": []}

    classified = []
    for row in rows[:10000]:
        level = classifier(row)
        classified.append({"_severity": level, **row})
    return {"has_severity": True, "rows": classified}
