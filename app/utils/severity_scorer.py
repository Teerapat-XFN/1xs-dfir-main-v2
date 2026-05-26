# -*- coding: utf-8 -*-
"""
Severity scoring engine for triage analysis results.

Computes a 0-100 severity score per category and an overall score (max of all categories).

Severity levels:
  critical >= 80
  high     >= 60
  medium   >= 40
  low      <  40
"""

import re
from typing import Any, Dict, List, Optional

# ---------------------------------------------------------------------------
# Rule definitions
# ---------------------------------------------------------------------------

MALICIOUS_PROCESSES = {
    100: ["mimikatz", "mim.exe", "lazagne", "sharphound", "rubeus"],
    80: ["psexec", "paexec", "remcom"],
    70: ["procdump", "nanodump"],
    60: ["nc.exe", "ncat", "plink", "chisel"],
    50: [
        "certutil", "bitsadmin", "mshta", "wscript", "cscript",
        "regsvr32", "rundll32", "msbuild",
    ],
}

SUSPICIOUS_PATH_FRAGMENTS = [
    r"\\tmp\\", r"\\temp\\", r"\\public\\", r"\\programdata\\",
    r"/tmp/", r"/var/tmp/", r"/dev/shm/",
]

SUSPICIOUS_CMDLINE_PATTERNS = [
    (100, r"sekurlsa"),
    (100, r"invoke[\-_]mimikatz"),
    (80, r"encodedcommand"),
    (80, r"frombase64string"),
    (70, r"downloadstring"),
    (70, r"invoke[\-_]expression"),
    (60, r"bypass"),
]

HIGH_RISK_PORTS = {4444, 5555, 8888, 1234, 1337, 9999, 31337}

PERSISTENCE_TEMP_DIRS = re.compile(
    r"(\\temp\\|\\tmp\\|\\public\\|\\programdata\\|/tmp/|/var/tmp/)", re.IGNORECASE
)

OFFENSIVE_TOOL_NAMES = {
    "mimikatz", "lazagne", "sharphound", "rubeus", "procdump",
    "psexec", "paexec", "remcom", "nanodump", "chisel", "plink",
    "nc", "ncat", "cobalt",
}


def _normalize_str(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip().lower()


def _extract_rows(tool_data: Any) -> List[dict]:
    """Extract row list from various tool result formats."""
    if isinstance(tool_data, list):
        return [r for r in tool_data if isinstance(r, dict)]
    if isinstance(tool_data, dict):
        for key in ("content", "rows", "data", "results"):
            inner = tool_data.get(key)
            if isinstance(inner, list):
                return [r for r in inner if isinstance(r, dict)]
    return []


# ---------------------------------------------------------------------------
# Category scorers
# ---------------------------------------------------------------------------

def _score_processes(rows: List[dict]) -> dict:
    """Score process-related tools (pslist, process_tracker)."""
    score = 0
    findings: List[dict] = []

    for row in rows:
        name = _normalize_str(row.get("Name") or row.get("name") or row.get("ImageName"))
        path = _normalize_str(row.get("Exe") or row.get("exe") or row.get("Path") or row.get("path") or "")
        cmdline = _normalize_str(row.get("CommandLine") or row.get("commandline") or row.get("Cmdline") or "")
        trusted = _normalize_str(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")
        elevated = _normalize_str(row.get("TokenIsElevated") or row.get("token_is_elevated") or row.get("Elevated") or "")

        # Check malicious process names
        for threshold, names in MALICIOUS_PROCESSES.items():
            for mal_name in names:
                if mal_name in name:
                    if threshold > score:
                        score = threshold
                    findings.append({
                        "type": "malicious_process",
                        "name": name,
                        "score": threshold,
                        "detail": f"Known offensive tool: {mal_name}",
                    })
                    break

        # Check Authenticode trust: untrusted + temp path = critical
        if trusted == "untrusted" and PERSISTENCE_TEMP_DIRS.search(path):
            s = 80
            if s > score:
                score = s
            findings.append({
                "type": "untrusted_temp_process",
                "name": name,
                "score": s,
                "detail": f"Untrusted process in temp path: {path}",
            })
        # Check Authenticode trust: elevated + untrusted = critical
        elif elevated in ("true", "yes", "1") and trusted == "untrusted":
            s = 80
            if s > score:
                score = s
            findings.append({
                "type": "elevated_untrusted_process",
                "name": name,
                "score": s,
                "detail": f"Elevated untrusted process: {name}",
            })
        # Check Authenticode trust: untrusted = high
        elif trusted == "untrusted":
            s = 60
            if s > score:
                score = s
            findings.append({
                "type": "untrusted_process",
                "name": name,
                "score": s,
                "detail": f"Untrusted Authenticode signature: {name}",
            })

        # Check suspicious paths
        for frag in SUSPICIOUS_PATH_FRAGMENTS:
            if re.search(frag, path, re.IGNORECASE):
                s = 80
                if s > score:
                    score = s
                findings.append({
                    "type": "suspicious_path",
                    "name": name,
                    "score": s,
                    "detail": f"Suspicious execution path: {path}",
                })
                break

        # Check suspicious command lines
        for s, pattern in SUSPICIOUS_CMDLINE_PATTERNS:
            if re.search(pattern, cmdline, re.IGNORECASE):
                if s > score:
                    score = s
                findings.append({
                    "type": "suspicious_cmdline",
                    "name": name,
                    "score": s,
                    "detail": f"Suspicious command line pattern: {pattern}",
                })
                break

    return {"score": min(score, 100), "findings": findings}


def _score_network(rows: List[dict]) -> dict:
    """Score network-related tools (netstat)."""
    score = 0
    findings: List[dict] = []

    for row in rows:
        rport_raw = row.get("Rport") or row.get("rport") or row.get("RemotePort") or row.get("remote_port") or 0
        lport_raw = row.get("Lport") or row.get("lport") or row.get("LocalPort") or row.get("local_port") or 0
        raddr = _normalize_str(row.get("Raddr") or row.get("raddr") or row.get("RemoteAddress") or row.get("remote_address"))
        status = _normalize_str(row.get("Status") or row.get("status") or row.get("State") or "")
        trusted = _normalize_str(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")

        try:
            rport = int(rport_raw)
        except (ValueError, TypeError):
            rport = 0
        try:
            lport = int(lport_raw)
        except (ValueError, TypeError):
            lport = 0

        is_external = raddr and raddr not in ("", "0.0.0.0", "::", "127.0.0.1", "::1")

        # High-risk ports (critical)
        if rport in HIGH_RISK_PORTS or lport in HIGH_RISK_PORTS:
            s = 80
            if s > score:
                score = s
            findings.append({
                "type": "high_risk_port",
                "score": s,
                "detail": f"High-risk port detected: rport={rport} lport={lport}",
            })

        # Untrusted process with established external connection (high)
        if trusted == "untrusted" and status in ("established", "syn_sent", "syn-sent") and is_external:
            s = 60
            if s > score:
                score = s
            findings.append({
                "type": "untrusted_network",
                "score": s,
                "detail": f"Untrusted process with external connection to {raddr}:{rport}",
            })

        # Non-standard outbound
        if rport > 49152 and status in ("established", "syn_sent", "syn-sent"):
            s = 40
            if s > score:
                score = s
            findings.append({
                "type": "non_standard_outbound",
                "score": s,
                "detail": f"Non-standard outbound port: {rport} to {raddr}",
            })

    return {"score": min(score, 100), "findings": findings}


def _score_persistence(rows: List[dict]) -> dict:
    """Score persistence tools (scheduled_tasks, startup_items, autoruns, crontab)."""
    score = 0
    findings: List[dict] = []

    for row in rows:
        path = _normalize_str(
            row.get("Command") or row.get("command") or
            row.get("Path") or row.get("path") or
            row.get("ImagePath") or row.get("Action") or ""
        )
        name = _normalize_str(row.get("Name") or row.get("name") or row.get("TaskName") or "")
        user = _normalize_str(row.get("User") or row.get("RunAs") or row.get("user") or "")
        trusted = _normalize_str(row.get("Authenticode.Trusted") or row.get("authenticode_trusted") or row.get("Trusted") or "")

        # Encoded commands in scheduled tasks
        if "encodedcommand" in path or "frombase64" in path:
            s = 90
            if s > score:
                score = s
            findings.append({
                "type": "encoded_persistence",
                "name": name,
                "score": s,
                "detail": f"Encoded command in persistence: {path[:100]}",
            })

        # Untrusted persistence entry + temp dir = critical
        if trusted == "untrusted" and PERSISTENCE_TEMP_DIRS.search(path):
            s = 80
            if s > score:
                score = s
            findings.append({
                "type": "untrusted_temp_persistence",
                "name": name,
                "score": s,
                "detail": f"Untrusted persistence from temp directory: {path[:100]}",
            })
        # Startup pointing to temp dirs
        elif PERSISTENCE_TEMP_DIRS.search(path):
            s = 80
            if s > score:
                score = s
            findings.append({
                "type": "temp_dir_persistence",
                "name": name,
                "score": s,
                "detail": f"Persistence from temp directory: {path[:100]}",
            })

        # Untrusted persistence entry = high
        if trusted == "untrusted":
            s = 60
            if s > score:
                score = s
            findings.append({
                "type": "untrusted_persistence",
                "name": name,
                "score": s,
                "detail": f"Untrusted Authenticode in persistence: {name}",
            })

        # SYSTEM tasks from unusual paths
        if "system" in user and PERSISTENCE_TEMP_DIRS.search(path):
            s = 70
            if s > score:
                score = s
            findings.append({
                "type": "system_unusual_path",
                "name": name,
                "score": s,
                "detail": f"SYSTEM task from unusual path: {path[:100]}",
            })

    return {"score": min(score, 100), "findings": findings}


def _score_execution_evidence(rows: List[dict]) -> dict:
    """Score execution evidence tools (prefetch, amcache, userassist, shimcache, bam)."""
    score = 0
    findings: List[dict] = []

    for row in rows:
        name = _normalize_str(
            row.get("Name") or row.get("name") or
            row.get("Executable") or row.get("executable") or
            row.get("Path") or row.get("path") or ""
        )
        path = _normalize_str(row.get("Path") or row.get("path") or row.get("FullPath") or "")
        publisher = _normalize_str(row.get("Publisher") or row.get("publisher") or row.get("CompanyName") or "")
        executed = _normalize_str(row.get("Executed") or row.get("executed") or "")
        exec_count_raw = row.get("NumberOfExecutions") or row.get("number_of_executions") or row.get("Count") or 0
        try:
            exec_count = int(exec_count_raw)
        except (ValueError, TypeError):
            exec_count = 0

        # Prefetch/UserAssist for offensive tools
        for tool_name in OFFENSIVE_TOOL_NAMES:
            if tool_name in name:
                s = 90
                if s > score:
                    score = s
                findings.append({
                    "type": "offensive_tool_evidence",
                    "name": name,
                    "score": s,
                    "detail": f"Execution evidence for offensive tool: {tool_name}",
                })
                break

        # No publisher + temp path (amcache pattern) = high
        if not publisher and PERSISTENCE_TEMP_DIRS.search(path):
            s = 70
            if s > score:
                score = s
            findings.append({
                "type": "unsigned_temp_execution",
                "name": name,
                "score": s,
                "detail": f"Unsigned program from temp path: {path or name}",
            })
        # ShimCache: executed from temp path = high
        elif PERSISTENCE_TEMP_DIRS.search(path) and executed in ("true", "yes", "1"):
            s = 70
            if s > score:
                score = s
            findings.append({
                "type": "temp_execution",
                "name": name,
                "score": s,
                "detail": f"Execution from temp path: {path or name}",
            })
        # ShimCache / execution from temp paths (not executed)
        elif PERSISTENCE_TEMP_DIRS.search(path) or PERSISTENCE_TEMP_DIRS.search(name):
            s = 50
            if s > score:
                score = s
            findings.append({
                "type": "temp_path_evidence",
                "name": name,
                "score": s,
                "detail": f"Temp path in execution evidence: {path or name}",
            })

    return {"score": min(score, 100), "findings": findings}


# ---------------------------------------------------------------------------
# Tool-to-category mapping
# ---------------------------------------------------------------------------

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


def severity_level(score: int) -> str:
    if score >= 80:
        return "critical"
    if score >= 60:
        return "high"
    if score >= 40:
        return "medium"
    return "low"


def compute_severity(tool_results: List[dict]) -> dict:
    """
    Compute severity from a list of tool result dicts.

    Each tool result should have: tool_name (str), results_json (dict/list).

    Returns:
        {
            "overall_score": int,
            "overall_level": str,
            "categories": {
                "processes": {"score": int, "level": str, "findings": [...]},
                "network": {...},
                "persistence": {...},
                "execution_evidence": {...},
            },
            "critical_findings": [...],
        }
    """
    categories: Dict[str, dict] = {
        "processes": {"score": 0, "findings": []},
        "network": {"score": 0, "findings": []},
        "persistence": {"score": 0, "findings": []},
        "execution_evidence": {"score": 0, "findings": []},
    }

    for tr in tool_results:
        tool_name = _normalize_str(tr.get("tool_name", ""))
        data = tr.get("results_json")
        if not data:
            continue

        rows = _extract_rows(data)
        if not rows:
            continue

        # Limit rows to prevent excessive computation
        rows = rows[:10000]

        if tool_name in PROCESS_TOOLS:
            result = _score_processes(rows)
            if result["score"] > categories["processes"]["score"]:
                categories["processes"]["score"] = result["score"]
            categories["processes"]["findings"].extend(result["findings"])

        elif tool_name in NETWORK_TOOLS:
            result = _score_network(rows)
            if result["score"] > categories["network"]["score"]:
                categories["network"]["score"] = result["score"]
            categories["network"]["findings"].extend(result["findings"])

        elif tool_name in PERSISTENCE_TOOLS:
            result = _score_persistence(rows)
            if result["score"] > categories["persistence"]["score"]:
                categories["persistence"]["score"] = result["score"]
            categories["persistence"]["findings"].extend(result["findings"])

        elif tool_name in EXECUTION_TOOLS:
            result = _score_execution_evidence(rows)
            if result["score"] > categories["execution_evidence"]["score"]:
                categories["execution_evidence"]["score"] = result["score"]
            categories["execution_evidence"]["findings"].extend(result["findings"])

    # Compute overall
    overall_score = max(cat["score"] for cat in categories.values())

    # Collect critical findings (score >= 80)
    critical_findings = []
    for cat_name, cat_data in categories.items():
        cat_data["level"] = severity_level(cat_data["score"])
        for f in cat_data["findings"]:
            if f["score"] >= 80:
                critical_findings.append({**f, "category": cat_name})

    return {
        "overall_score": overall_score,
        "overall_level": severity_level(overall_score),
        "categories": categories,
        "critical_findings": critical_findings,
    }
