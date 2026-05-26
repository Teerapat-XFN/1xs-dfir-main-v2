# -*- coding: utf-8 -*-
"""
Diff engine for comparing two triage analysis results.

Compares results_json of matching tools between two analyses,
producing added/removed/changed rows per tool.
"""

from typing import Any, Dict, List, Tuple

MAX_ROWS_PER_TOOL = 10000

# Composite key definitions per tool type
TOOL_KEY_MAP: Dict[str, List[str]] = {
    # Process tools
    "pslist": ["Name", "Pid"],
    "process_tracker": ["Name", "Pid"],
    "process_list": ["Name", "Pid"],
    "processes": ["Name", "Pid"],
    # Network tools
    "netstat": ["Laddr", "Lport", "Raddr", "Rport"],
    "network": ["Laddr", "Lport", "Raddr", "Rport"],
    "connections": ["Laddr", "Lport", "Raddr", "Rport"],
    "network_connections": ["Laddr", "Lport", "Raddr", "Rport"],
    # Persistence tools
    "scheduled_tasks": ["Name"],
    "startup_items": ["Name"],
    "autoruns": ["Name"],
    "crontab": ["Command"],
    "services": ["Name"],
    # Programs / installed software
    "programs": ["Name"],
    "installed_software": ["Name"],
    # Execution evidence
    "prefetch": ["Name"],
    "amcache": ["Name"],
    "userassist": ["Name"],
    "shimcache": ["Path"],
    "bam": ["Path"],
}

# Fallback: use all fields as key
DEFAULT_KEY_FIELDS: List[str] = ["Name", "name"]


def _extract_rows(tool_data: Any) -> List[dict]:
    """Extract row list from various tool result formats."""
    if isinstance(tool_data, list):
        return [r for r in tool_data if isinstance(r, dict)][:MAX_ROWS_PER_TOOL]
    if isinstance(tool_data, dict):
        for key in ("content", "rows", "data", "results"):
            inner = tool_data.get(key)
            if isinstance(inner, list):
                return [r for r in inner if isinstance(r, dict)][:MAX_ROWS_PER_TOOL]
    return []


def _make_key(row: dict, key_fields: List[str]) -> str:
    """Create a composite key string from the row's key fields."""
    parts = []
    for field in key_fields:
        # Try exact field and lowercase version
        val = row.get(field)
        if val is None:
            val = row.get(field.lower(), "")
        parts.append(str(val).strip().lower() if val else "")
    return "||".join(parts)


def _find_key_fields(tool_name: str, rows: List[dict]) -> List[str]:
    """Determine which key fields to use for a given tool."""
    tool_lower = tool_name.lower().strip()
    if tool_lower in TOOL_KEY_MAP:
        return TOOL_KEY_MAP[tool_lower]

    # Fallback: try to find a sensible key from the row data
    if rows:
        sample = rows[0]
        for candidate in DEFAULT_KEY_FIELDS:
            if candidate in sample:
                return [candidate]
        # Use first 3 fields as key
        keys = list(sample.keys())[:3]
        if keys:
            return keys

    return ["__all__"]


def _row_to_comparable(row: dict) -> dict:
    """Normalize row values for comparison."""
    return {k: str(v).strip() if v is not None else "" for k, v in row.items()}


def diff_tool_results(
    rows_a: List[dict],
    rows_b: List[dict],
    key_fields: List[str],
) -> Dict[str, list]:
    """
    Compare two sets of rows using composite key.

    Returns:
        {"added": [...], "removed": [...], "changed": [...]}
    """
    # Build indexes
    index_a: Dict[str, dict] = {}
    for row in rows_a:
        key = _make_key(row, key_fields)
        index_a[key] = _row_to_comparable(row)

    index_b: Dict[str, dict] = {}
    for row in rows_b:
        key = _make_key(row, key_fields)
        index_b[key] = _row_to_comparable(row)

    keys_a = set(index_a.keys())
    keys_b = set(index_b.keys())

    added = [index_b[k] for k in (keys_b - keys_a)]
    removed = [index_a[k] for k in (keys_a - keys_b)]

    changed = []
    for k in (keys_a & keys_b):
        row_a = index_a[k]
        row_b = index_b[k]
        if row_a != row_b:
            # Find which fields changed
            diffs = {}
            all_keys = set(row_a.keys()) | set(row_b.keys())
            for field in all_keys:
                va = row_a.get(field, "")
                vb = row_b.get(field, "")
                if va != vb:
                    diffs[field] = {"old": va, "new": vb}
            changed.append({"key": k, "before": row_a, "after": row_b, "diffs": diffs})

    return {"added": added, "removed": removed, "changed": changed}


def compare_analyses(
    tool_results_a: List[dict],
    tool_results_b: List[dict],
) -> Dict[str, Any]:
    """
    Compare tool results from two analyses.

    Each input is a list of dicts with: tool_name, results_json.

    Returns per-tool diff plus summary counts.
    """
    # Index by tool_name
    tools_a: Dict[str, Any] = {}
    for tr in tool_results_a:
        name = tr.get("tool_name", "").strip().lower()
        if name:
            tools_a[name] = tr.get("results_json")

    tools_b: Dict[str, Any] = {}
    for tr in tool_results_b:
        name = tr.get("tool_name", "").strip().lower()
        if name:
            tools_b[name] = tr.get("results_json")

    all_tools = sorted(set(tools_a.keys()) | set(tools_b.keys()))

    per_tool: Dict[str, dict] = {}
    total_added = 0
    total_removed = 0
    total_changed = 0

    for tool_name in all_tools:
        data_a = tools_a.get(tool_name)
        data_b = tools_b.get(tool_name)

        rows_a = _extract_rows(data_a) if data_a else []
        rows_b = _extract_rows(data_b) if data_b else []

        key_fields = _find_key_fields(tool_name, rows_a or rows_b)
        diff = diff_tool_results(rows_a, rows_b, key_fields)

        per_tool[tool_name] = {
            "key_fields": key_fields,
            "rows_a_count": len(rows_a),
            "rows_b_count": len(rows_b),
            "added": diff["added"],
            "removed": diff["removed"],
            "changed": diff["changed"],
            "added_count": len(diff["added"]),
            "removed_count": len(diff["removed"]),
            "changed_count": len(diff["changed"]),
        }

        total_added += len(diff["added"])
        total_removed += len(diff["removed"])
        total_changed += len(diff["changed"])

    return {
        "tools": per_tool,
        "summary": {
            "total_tools": len(all_tools),
            "total_added": total_added,
            "total_removed": total_removed,
            "total_changed": total_changed,
        },
    }
