# -*- coding: utf-8 -*-
"""
Linux Offline Collection Analysis — parse forensic artifacts from imported Linux collections.
"""
from fastapi import APIRouter, HTTPException, Depends
from typing import Optional, List, Dict, Any
import logging
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import re

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings

router = APIRouter(prefix="/api/offline-analysis-linux", tags=["Offline Analysis Linux"])


# ── gRPC helpers ───────────────────────────────────────────────────────────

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
        ("grpc.max_receive_message_length", 50 * 1024 * 1024),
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


def _find_linux_flow(stub, client_id: str) -> str:
    """Find the latest flow with data for a Linux client."""
    # Try known Linux collection artifacts, then fallback
    for artifact_filter in [
        "WHERE 'Exchange.Linux.Forensics.Targets' IN request.artifacts AND total_collected_rows > 0",
        "WHERE request.artifacts =~ 'Linux' AND total_collected_rows > 0",
        "WHERE total_collected_rows > 0",
    ]:
        vql = (
            f"SELECT session_id FROM flows(client_id='{client_id}') "
            f"{artifact_filter} "
            f"ORDER BY create_time DESC LIMIT 1"
        )
        flows = _run_vql(stub, vql)
        if flows:
            return flows[0]["session_id"]
    raise HTTPException(status_code=404, detail="No Linux collection found for this client")


def _find_file(stub, client_id, flow_id, pattern):
    """Find a file in uploads by path pattern, return vfs_path or None."""
    vql = (
        f"SELECT vfs_path, client_path, file_size FROM uploads("
        f"client_id='{client_id}', flow_id='{flow_id}'"
        f") WHERE client_path =~ '{pattern}' LIMIT 1"
    )
    results = _run_vql(stub, vql, timeout=30)
    if results:
        return results[0]
    return None


def _read_file_lines(stub, client_id, flow_id, pattern, limit=5000):
    """Read a text file from collection and return lines."""
    f = _find_file(stub, client_id, flow_id, pattern)
    if not f:
        return None, []
    vfs = f["vfs_path"].replace("fs:/", "")
    vql = f"SELECT * FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT {limit}"
    rows = _run_vql(stub, vql, timeout=60)
    lines = [r.get("Line", "") for r in rows if r.get("Line")]
    return f, lines


def _list_files(stub, client_id, flow_id, pattern, limit=100):
    """List files matching pattern in uploads."""
    vql = (
        f"SELECT vfs_path, client_path, file_size FROM uploads("
        f"client_id='{client_id}', flow_id='{flow_id}'"
        f") WHERE client_path =~ '{pattern}' LIMIT {limit}"
    )
    return _run_vql(stub, vql, timeout=30)


# ── Tool Endpoints ─────────────────────────────────────────────────────────

@router.get("/users/{client_id}")
async def get_users(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/users/*")),
):
    """Parse /etc/passwd for user accounts."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)

        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/passwd$')
        channel.close()
        if not lines:
            return {"client_id": client_id, "flow_id": flow_id, "tool": "users", "total": 0, "data": []}

        data = []
        for line in lines:
            if line.startswith('#') or ':' not in line:
                continue
            parts = line.split(':')
            if len(parts) >= 7:
                uid = int(parts[2]) if parts[2].isdigit() else 0
                data.append({
                    "Username": parts[0],
                    "UID": uid,
                    "GID": int(parts[3]) if parts[3].isdigit() else 0,
                    "Description": parts[4],
                    "HomeDir": parts[5],
                    "Shell": parts[6],
                    "HasLogin": parts[6] not in ('/usr/sbin/nologin', '/bin/false', '/sbin/nologin', '/bin/sync'),
                    "IsRoot": uid == 0,
                })
        return {"client_id": client_id, "flow_id": flow_id, "tool": "users", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Users error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/groups/{client_id}")
async def get_groups(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/groups/*")),
):
    """Parse /etc/group."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/group$')
        channel.close()
        if not lines:
            return {"client_id": client_id, "flow_id": flow_id, "tool": "groups", "total": 0, "data": []}
        data = []
        for line in lines:
            if line.startswith('#') or ':' not in line:
                continue
            parts = line.split(':')
            if len(parts) >= 4:
                members = [m for m in parts[3].split(',') if m]
                data.append({
                    "GroupName": parts[0],
                    "GID": int(parts[2]) if parts[2].isdigit() else 0,
                    "Members": ', '.join(members) if members else '-',
                    "MemberCount": len(members),
                })
        return {"client_id": client_id, "flow_id": flow_id, "tool": "groups", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Groups error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/sudoers/{client_id}")
async def get_sudoers(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/sudoers/*")),
):
    """Parse /etc/sudoers and /etc/sudoers.d/."""
    try:
        import re as _re
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/sudoers$')
        # Also check sudoers.d
        sudoersd_files = _list_files(stub, client_id, flow_id, r'/etc/sudoers\.d/')
        # Collect lines with source file info
        tagged_lines = [("sudoers", line) for line in lines]
        for sf in sudoersd_files:
            vfs = sf["vfs_path"].replace("fs:/", "")
            fname = sf.get('client_path', '').split('/')[-1]
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 200"
            rows = _run_vql(stub, vql, timeout=30)
            for r in rows:
                if r.get("Line"):
                    tagged_lines.append((f"sudoers.d/{fname}", r['Line']))
        channel.close()

        data = []
        # Regex: user/group  host=(runas) optional_tags: commands
        rule_re = _re.compile(
            r'^(%?\S+)\s+'           # user or %group
            r'(\S+)\s*=\s*'          # host=
            r'(?:\(([^)]*)\)\s*)?'   # optional (runas)
            r'(.+)$'                 # rest: tags + commands
        )
        defaults_re = _re.compile(r'^Defaults\s+(.+)$', _re.IGNORECASE)

        for source, line in tagged_lines:
            stripped = line.strip()
            if not stripped or stripped.startswith('#') or stripped.startswith('@'):
                continue

            # Defaults lines
            dm = defaults_re.match(stripped)
            if dm:
                setting = dm.group(1)
                risk = "High" if _re.search(r'!authenticate|!logfile|!syslog|!log_', setting, _re.IGNORECASE) else "Info"
                data.append({
                    "Type": "Defaults",
                    "User/Group": "-",
                    "Host": "-",
                    "RunAs": "-",
                    "Commands": setting,
                    "NOPASSWD": "-",
                    "Risk": risk,
                    "Source": source,
                })
                continue

            # User/group rules
            rm = rule_re.match(stripped)
            if rm:
                user_group = rm.group(1)
                host = rm.group(2)
                runas = rm.group(3) or "root"
                rest = rm.group(4).strip()

                # Extract NOPASSWD/PASSWD tags
                nopasswd = "Yes" if "NOPASSWD" in rest.upper() else "No"
                commands = _re.sub(r'(NOPASSWD|PASSWD|NOEXEC|EXEC|SETENV|NOSETENV)\s*:\s*', '', rest).strip()

                # Risk assessment
                if nopasswd == "Yes" and commands.strip().upper() == "ALL":
                    risk = "Critical"
                elif nopasswd == "Yes":
                    risk = "High"
                elif commands.strip().upper() == "ALL":
                    risk = "Medium"
                else:
                    risk = "Low"

                data.append({
                    "Type": "Rule",
                    "User/Group": user_group,
                    "Host": host,
                    "RunAs": f"({runas})",
                    "Commands": commands,
                    "NOPASSWD": nopasswd,
                    "Risk": risk,
                    "Source": source,
                })
                continue

            # Unrecognized non-comment lines
            data.append({
                "Type": "Other",
                "User/Group": "-",
                "Host": "-",
                "RunAs": "-",
                "Commands": stripped,
                "NOPASSWD": "-",
                "Risk": "Info",
                "Source": source,
            })

        # Sort: Critical/High first
        risk_order = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3, "Info": 4}
        data.sort(key=lambda x: risk_order.get(x.get("Risk", "Info"), 5))
        return {"client_id": client_id, "flow_id": flow_id, "tool": "sudoers", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Sudoers error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/auth-logs/{client_id}")
async def get_auth_logs(
    client_id: str, flow_id: Optional[str] = None,
    page: int = 1, page_size: int = 100,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/auth-logs/*")),
):
    """Parse auth.log / secure log for authentication events (server-side pagination)."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        # Read all rotated + current files
        all_lines = []
        for pattern in [r'/var/log/auth\.log\.1$', r'/var/log/auth\.log$', r'/var/log/secure\.1$', r'/var/log/secure$']:
            f, lines = _read_file_lines(stub, client_id, flow_id, pattern, limit=50000)
            if lines:
                all_lines.extend(lines)
        channel.close()
        if not all_lines:
            return {"client_id": client_id, "flow_id": flow_id, "tool": "auth_logs", "total": 0, "page": 1, "page_size": page_size, "total_pages": 0, "data": []}

        data = []
        ssh_pattern = re.compile(r'(Accepted|Failed|Invalid)\s+(password|publickey|keyboard-interactive)\s+for\s+(?:invalid user\s+)?(\S+)\s+from\s+(\S+)\s+port\s+(\d+)')
        sudo_pattern = re.compile(r'sudo:\s+(\S+)\s+:.*COMMAND=(.+)')
        session_user = re.compile(r'for user (\S+)')
        auth_fail = re.compile(r'authentication failure.*?user=(\S+)')
        from_ip = re.compile(r'from\s+(\d+\.\d+\.\d+\.\d+)')
        for line in all_lines:
            entry = {"Timestamp": "", "Host": "", "Type": "", "User": "", "SourceIP": "", "Detail": ""}
            parts = line.split()
            if parts and parts[0].startswith('20') and 'T' in parts[0]:
                entry["Timestamp"] = parts[0]
                entry["Host"] = parts[1] if len(parts) > 1 else ''
            elif len(parts) >= 3:
                entry["Timestamp"] = ' '.join(parts[:3])
                entry["Host"] = parts[3] if len(parts) > 3 else ''
            m = ssh_pattern.search(line)
            if m:
                entry["Type"] = f"SSH {m.group(1)}"
                entry["User"] = m.group(3)
                entry["SourceIP"] = m.group(4)
                entry["Detail"] = f"{m.group(2)} port {m.group(5)}"
            else:
                m2 = sudo_pattern.search(line)
                if m2:
                    entry["Type"] = "sudo"
                    entry["User"] = m2.group(1)
                    entry["Detail"] = m2.group(2).strip()
                elif 'session opened' in line:
                    entry["Type"] = "Session Opened"
                    mu = session_user.search(line)
                    if mu:
                        entry["User"] = mu.group(1)
                elif 'session closed' in line:
                    entry["Type"] = "Session Closed"
                    mu = session_user.search(line)
                    if mu:
                        entry["User"] = mu.group(1)
                elif 'authentication failure' in line:
                    entry["Type"] = "Auth Failure"
                    mu = auth_fail.search(line)
                    if mu:
                        entry["User"] = mu.group(1)
                elif 'Disconnected from' in line or 'Connection closed' in line:
                    entry["Type"] = "Disconnected"
                elif 'new user' in line.lower():
                    entry["Type"] = "User Created"
                elif 'password changed' in line.lower() or 'chpasswd' in line.lower():
                    entry["Type"] = "Password Changed"
                else:
                    entry["Type"] = "Other"
            if not entry["SourceIP"]:
                mi = from_ip.search(line)
                if mi:
                    entry["SourceIP"] = mi.group(1)
            data.append(entry)
        data.reverse()
        total = len(data)
        total_pages = (total + page_size - 1) // page_size if total > 0 else 0
        offset = (page - 1) * page_size
        paged = data[offset:offset + page_size]
        return {"client_id": client_id, "flow_id": flow_id, "tool": "auth_logs", "total": total, "page": page, "page_size": page_size, "total_pages": total_pages, "data": paged}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Auth logs error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/bash-history/{client_id}")
async def get_bash_history(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/bash-history/*")),
):
    """Collect all bash/zsh history files from all users."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        history_files = _list_files(stub, client_id, flow_id, r'(bash_history|zsh_history|\.history)$')
        data = []
        for hf in history_files:
            vfs = hf["vfs_path"].replace("fs:/", "")
            path = hf.get("client_path", "")
            user = re.search(r'/home/([^/]+)/', path)
            username = user.group(1) if user else ("root" if "/root/" in path else "unknown")
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 5000"
            rows = _run_vql(stub, vql, timeout=60)
            for i, r in enumerate(rows):
                line = r.get("Line", "").strip()
                if line:
                    data.append({"User": username, "LineNum": i + 1, "Command": line, "Source": path.split('/')[-1]})
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "bash_history", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Bash history error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/crontab/{client_id}")
async def get_crontab(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/crontab/*")),
):
    """Parse crontab files from /etc/crontab, /etc/cron.d/, /var/spool/cron/."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        cron_files = _list_files(stub, client_id, flow_id, r'(crontab$|/cron\.d/|/cron/crontabs/|/spool/cron/)')
        data = []
        for cf in cron_files:
            vfs = cf["vfs_path"].replace("fs:/", "")
            path = cf.get("client_path", "")
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 500"
            rows = _run_vql(stub, vql, timeout=30)
            for r in rows:
                line = r.get("Line", "").strip()
                if line and not line.startswith('#'):
                    data.append({"Source": path, "Entry": line})
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "crontab", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Crontab error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/services/{client_id}")
async def get_services(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/services/*")),
):
    """List systemd service files and init.d scripts."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        service_files = _list_files(stub, client_id, flow_id, r'(systemd/system/.*\.service$|init\.d/[^/]+$)')
        data = []
        for sf in service_files:
            path = sf.get("client_path", "")
            name = path.split('/')[-1]
            stype = "systemd" if "systemd" in path else "init.d"
            entry = {"Name": name, "Type": stype, "Path": path, "Size": sf.get("file_size", 0)}
            # Try to read ExecStart from systemd units
            if stype == "systemd" and sf.get("file_size", 0) < 50000:
                vfs = sf["vfs_path"].replace("fs:/", "")
                vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 100"
                rows = _run_vql(stub, vql, timeout=15)
                for r in rows:
                    line = r.get("Line", "").strip()
                    if line.startswith("ExecStart="):
                        entry["ExecStart"] = line.split("=", 1)[1]
                    elif line.startswith("Description="):
                        entry["Description"] = line.split("=", 1)[1]
            data.append(entry)
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "services", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Services error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/ssh-config/{client_id}")
async def get_ssh_config(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/ssh-config/*")),
):
    """Parse SSH config, authorized_keys, known_hosts."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        data = []
        # authorized_keys
        ak_files = _list_files(stub, client_id, flow_id, r'authorized_keys$')
        for af in ak_files:
            vfs = af["vfs_path"].replace("fs:/", "")
            path = af.get("client_path", "")
            user = re.search(r'/home/([^/]+)/', path)
            username = user.group(1) if user else ("root" if "/root/" in path else "unknown")
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 200"
            rows = _run_vql(stub, vql, timeout=15)
            for r in rows:
                line = r.get("Line", "").strip()
                if line and not line.startswith('#'):
                    parts = line.split()
                    key_type = parts[0] if parts else ""
                    key_comment = parts[-1] if len(parts) >= 3 else ""
                    data.append({"Type": "authorized_key", "User": username, "KeyType": key_type, "Comment": key_comment, "Source": path})
        # known_hosts
        kh_files = _list_files(stub, client_id, flow_id, r'known_hosts$')
        for kf in kh_files:
            vfs = kf["vfs_path"].replace("fs:/", "")
            path = kf.get("client_path", "")
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 500"
            rows = _run_vql(stub, vql, timeout=15)
            for r in rows:
                line = r.get("Line", "").strip()
                if line and not line.startswith('#'):
                    host = line.split()[0] if line.split() else ""
                    data.append({"Type": "known_host", "Host": host, "Source": path})
        # sshd_config
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/ssh/sshd_config$')
        for line in lines:
            stripped = line.strip()
            if stripped and not stripped.startswith('#'):
                data.append({"Type": "sshd_config", "Setting": stripped, "Source": "/etc/ssh/sshd_config"})
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "ssh_config", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] SSH config error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/syslog/{client_id}")
async def get_syslog(
    client_id: str, flow_id: Optional[str] = None,
    page: int = 1, page_size: int = 100,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/syslog/*")),
):
    """Parse /var/log/syslog or /var/log/messages (server-side pagination)."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        # Read current + rotated files
        all_lines = []
        for pattern in [r'/var/log/syslog\.1$', r'/var/log/syslog$', r'/var/log/messages\.1$', r'/var/log/messages$']:
            f, lines = _read_file_lines(stub, client_id, flow_id, pattern, limit=50000)
            if lines:
                all_lines.extend(lines)
        channel.close()
        if not all_lines:
            return {"client_id": client_id, "flow_id": flow_id, "tool": "syslog", "total": 0, "page": 1, "page_size": page_size, "total_pages": 0, "data": []}
        data = []
        for line in all_lines:
            parts = line.split(None, 4)
            entry = {}
            if len(parts) >= 5:
                entry["Timestamp"] = ' '.join(parts[:3])
                entry["Host"] = parts[3]
                entry["Message"] = parts[4]
            else:
                entry["Message"] = line
            data.append(entry)
        data.reverse()
        total = len(data)
        total_pages = (total + page_size - 1) // page_size if total > 0 else 0
        offset = (page - 1) * page_size
        paged = data[offset:offset + page_size]
        return {"client_id": client_id, "flow_id": flow_id, "tool": "syslog", "total": total, "page": page, "page_size": page_size, "total_pages": total_pages, "data": paged}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Syslog error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/network-config/{client_id}")
async def get_network_config(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/network-config/*")),
):
    """Parse /etc/hosts, /etc/hostname, /etc/resolv.conf, network interfaces."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        data = []
        for pattern, label in [
            (r'/etc/hostname$', 'hostname'),
            (r'/etc/hosts$', 'hosts'),
            (r'/etc/resolv\.conf$', 'resolv.conf'),
        ]:
            f, lines = _read_file_lines(stub, client_id, flow_id, pattern)
            for line in lines:
                stripped = line.strip()
                if stripped and not stripped.startswith('#'):
                    data.append({"Source": label, "Entry": stripped})
        # Network interface configs
        iface_files = _list_files(stub, client_id, flow_id, r'(interfaces$|ifcfg-|netplan/|\.network$)')
        for nf in iface_files:
            vfs = nf["vfs_path"].replace("fs:/", "")
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 200"
            rows = _run_vql(stub, vql, timeout=15)
            for r in rows:
                line = r.get("Line", "").strip()
                if line and not line.startswith('#'):
                    data.append({"Source": nf.get("client_path", "").split('/')[-1], "Entry": line})
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "network_config", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Network config error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/packages/{client_id}")
async def get_packages(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/packages/*")),
):
    """Parse dpkg status or rpm database for installed packages."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        # Try dpkg status
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/var/lib/dpkg/status$', limit=50000)
        data = []
        if lines:
            pkg = {}
            for line in lines:
                if line.startswith("Package: "):
                    if pkg.get("Package"):
                        data.append(pkg)
                    pkg = {"Package": line[9:].strip()}
                elif line.startswith("Status: "):
                    pkg["Status"] = line[8:].strip()
                elif line.startswith("Version: "):
                    pkg["Version"] = line[9:].strip()
                elif line.startswith("Architecture: "):
                    pkg["Architecture"] = line[14:].strip()
                elif line.startswith("Description: "):
                    pkg["Description"] = line[13:].strip()
            if pkg.get("Package"):
                data.append(pkg)
            # Filter installed only
            data = [d for d in data if 'install ok installed' in d.get('Status', '')]
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "packages", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Packages error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/apt-history/{client_id}")
async def get_apt_history(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/apt-history/*")),
):
    """Parse APT history log for package install/remove/upgrade events."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        history_files = _list_files(stub, client_id, flow_id, r'/var/log/apt/history\.log')
        data = []
        for hf in history_files:
            vfs = hf["vfs_path"].replace("fs:/", "")
            vql = f"SELECT Line FROM parse_lines(filename='{vfs}', accessor='fs') LIMIT 5000"
            rows = _run_vql(stub, vql, timeout=30)
            entry = {}
            for r in rows:
                line = r.get("Line", "")
                if line.startswith("Start-Date: "):
                    if entry.get("Date"):
                        data.append(entry)
                    entry = {"Date": line[12:].strip()}
                elif line.startswith("Commandline: "):
                    entry["Commandline"] = line[13:].strip()
                elif line.startswith("Install: "):
                    entry["Action"] = "Install"
                    entry["Packages"] = line[9:].strip()
                elif line.startswith("Upgrade: "):
                    entry["Action"] = "Upgrade"
                    entry["Packages"] = line[9:].strip()
                elif line.startswith("Remove: "):
                    entry["Action"] = "Remove"
                    entry["Packages"] = line[8:].strip()
                elif line.startswith("Purge: "):
                    entry["Action"] = "Purge"
                    entry["Packages"] = line[7:].strip()
                elif line.startswith("Requested-By: "):
                    entry["RequestedBy"] = line[14:].strip()
            if entry.get("Date"):
                data.append(entry)
        channel.close()
        data.reverse()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "apt_history", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] APT history error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/autoruns/{client_id}")
async def get_autoruns(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/autoruns/*")),
):
    """Check persistence: rc.local, init.d, systemd enabled, ld.so.preload."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        data = []
        # rc.local
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/rc\.local$')
        for line in lines:
            stripped = line.strip()
            if stripped and not stripped.startswith('#') and stripped != 'exit 0':
                data.append({"Type": "rc.local", "Entry": stripped, "Risk": "Medium"})
        # ld.so.preload (rootkit indicator)
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/ld\.so\.preload$')
        for line in lines:
            stripped = line.strip()
            if stripped and not stripped.startswith('#'):
                data.append({"Type": "ld.so.preload", "Entry": stripped, "Risk": "Critical"})
        # systemd enabled services (symlinks in multi-user.target.wants)
        enabled = _list_files(stub, client_id, flow_id, r'multi-user\.target\.wants/')
        for ef in enabled:
            name = ef.get("client_path", "").split('/')[-1]
            data.append({"Type": "systemd-enabled", "Entry": name, "Risk": "Low"})
        # init.d scripts
        initd = _list_files(stub, client_id, flow_id, r'/etc/init\.d/[^/]+$')
        for sf in initd:
            name = sf.get("client_path", "").split('/')[-1]
            if name not in ('README', '.legacy-bootordering'):
                data.append({"Type": "init.d", "Entry": name, "Risk": "Low"})
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "autoruns", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Autoruns error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/last-logins/{client_id}")
async def get_last_logins(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/last-logins/*")),
):
    """Parse wtmp/btmp for login history (if collected as text log)."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        # Try lastlog or auth.log for login entries
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/var/log/auth\.log$', limit=2000)
        if not lines:
            f, lines = _read_file_lines(stub, client_id, flow_id, r'/var/log/secure$', limit=2000)
        channel.close()
        data = []
        login_pattern = re.compile(r'(Accepted|Failed)\s+\S+\s+for\s+(\S+)\s+from\s+(\S+)\s+port\s+(\d+)')
        for line in lines:
            m = login_pattern.search(line)
            if m:
                parts = line.split(None, 3)
                data.append({
                    "Timestamp": ' '.join(parts[:3]) if len(parts) >= 3 else '',
                    "Status": m.group(1),
                    "User": m.group(2),
                    "SourceIP": m.group(3),
                    "Port": m.group(4),
                })
        data.reverse()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "last_logins", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Last logins error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/os-info/{client_id}")
async def get_os_info(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/os-info/*")),
):
    """Parse /etc/os-release, hostname, fstab for system info."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        data = []
        # os-release
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/os-release$')
        for line in lines:
            if '=' in line:
                k, v = line.split('=', 1)
                data.append({"Category": "OS", "Key": k.strip(), "Value": v.strip().strip('"')})
        # hostname
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/hostname$')
        if lines:
            data.append({"Category": "System", "Key": "Hostname", "Value": lines[0].strip()})
        # fstab
        f, lines = _read_file_lines(stub, client_id, flow_id, r'/etc/fstab$')
        for line in lines:
            stripped = line.strip()
            if stripped and not stripped.startswith('#'):
                data.append({"Category": "Mount", "Key": "fstab", "Value": stripped})
        channel.close()
        return {"client_id": client_id, "flow_id": flow_id, "tool": "os_info", "total": len(data), "data": data}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] OS info error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/audit-log/{client_id}")
async def get_audit_log(
    client_id: str, flow_id: Optional[str] = None,
    page: int = 1, page_size: int = 100,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/audit-log/*")),
):
    """Parse /var/log/audit/audit.log (server-side pagination)."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)
        # Read current + rotated files
        all_lines = []
        for pattern in [r'/var/log/audit/audit\.log\.1$', r'/var/log/audit/audit\.log$']:
            f, lines = _read_file_lines(stub, client_id, flow_id, pattern, limit=50000)
            if lines:
                all_lines.extend(lines)
        channel.close()
        if not all_lines:
            return {"client_id": client_id, "flow_id": flow_id, "tool": "audit_log", "total": 0, "page": 1, "page_size": page_size, "total_pages": 0, "data": []}
        data = []
        for line in all_lines:
            entry = {}
            for m in re.finditer(r'(\w+)=(".*?"|\S+)', line):
                entry[m.group(1)] = m.group(2).strip('"')
            if not entry:
                entry["Message"] = line
            data.append(entry)
        data.reverse()
        total = len(data)
        total_pages = (total + page_size - 1) // page_size if total > 0 else 0
        offset = (page - 1) * page_size
        paged = data[offset:offset + page_size]
        return {"client_id": client_id, "flow_id": flow_id, "tool": "audit_log", "total": total, "page": page, "page_size": page_size, "total_pages": total_pages, "data": paged}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Audit log error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ── Analyze (Evidence Overview) ─────────────────────────────────────────────

LINUX_EVIDENCE_CATEGORIES = {
    "auth_logs": {"paths": ["/var/log/auth", "/var/log/secure"], "label": "Authentication Logs", "icon": "fas fa-shield-alt"},
    "system_logs": {"paths": ["/var/log/syslog", "/var/log/messages", "/var/log/kern"], "label": "System Logs", "icon": "fas fa-scroll"},
    "user_config": {"paths": ["/etc/passwd", "/etc/shadow", "/etc/group", "/etc/sudoers"], "label": "User & Access Config", "icon": "fas fa-users"},
    "ssh": {"paths": ["/etc/ssh/", "authorized_keys", "known_hosts", ".ssh/"], "label": "SSH Configuration & Keys", "icon": "fas fa-key"},
    "network": {"paths": ["/etc/hosts", "/etc/hostname", "/etc/resolv", "/etc/network", "/etc/netplan"], "label": "Network Configuration", "icon": "fas fa-network-wired"},
    "persistence": {"paths": ["/etc/crontab", "/cron.d/", "/cron/", "/etc/init.d/", "systemd/system/", "rc.local"], "label": "Persistence & Scheduled Jobs", "icon": "fas fa-rocket"},
    "packages": {"paths": ["/var/lib/dpkg/", "/var/log/apt/", "/var/log/yum", "/var/log/zypp"], "label": "Package Management", "icon": "fas fa-box"},
    "shell_history": {"paths": ["bash_history", "zsh_history", ".history"], "label": "Shell Command History", "icon": "fas fa-terminal"},
    "boot": {"paths": ["/boot/", "/grub/"], "label": "Boot Configuration", "icon": "fas fa-power-off"},
    "certificates": {"paths": ["/etc/ssl/", "/etc/pki/", ".pem", ".crt", ".key"], "label": "Certificates & Keys", "icon": "fas fa-certificate"},
    "audit": {"paths": ["/var/log/audit/"], "label": "Audit Logs", "icon": "fas fa-eye"},
    "services": {"paths": ["systemd/system/", "/etc/init.d/"], "label": "Services", "icon": "fas fa-cogs"},
}


@router.get("/analyze/{client_id}")
async def analyze_linux_collection(
    client_id: str,
    flow_id: Optional[str] = None,
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/analyze/*")
    ),
):
    """Analyze file metadata from an imported Linux offline collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)

        # Get hostname
        hostname = None
        try:
            host_result = _run_vql(stub, f"SELECT os_info.hostname AS hostname FROM clients(client_id='{client_id}') LIMIT 1")
            if host_result:
                hostname = host_result[0].get("hostname")
        except Exception:
            pass

        # Get all uploaded files
        files_vql = f"SELECT client_path, file_size FROM uploads(client_id='{client_id}', flow_id='{flow_id}')"
        files = _run_vql(stub, files_vql, timeout=60)
        channel.close()

        total_files = len(files)
        total_bytes = sum(f.get("file_size", 0) for f in files)

        # Categorize files
        evidence_summary = {}
        for f in files:
            path = f.get("client_path", "").lower()
            matched = False
            for cat_id, cat_info in LINUX_EVIDENCE_CATEGORIES.items():
                for p in cat_info["paths"]:
                    if p.lower() in path:
                        if cat_id not in evidence_summary:
                            evidence_summary[cat_id] = {
                                "count": 0, "files": [],
                                "label": cat_info["label"], "icon": cat_info["icon"],
                            }
                        evidence_summary[cat_id]["count"] += 1
                        if len(evidence_summary[cat_id]["files"]) < 10:
                            evidence_summary[cat_id]["files"].append({
                                "path": f.get("client_path", ""),
                                "size": f.get("file_size", 0),
                            })
                        matched = True
                        break
                if matched:
                    break
            if not matched:
                if "other" not in evidence_summary:
                    evidence_summary["other"] = {"count": 0, "files": [], "label": "Other Files", "icon": "fas fa-file"}
                evidence_summary["other"]["count"] += 1

        return {
            "client_id": client_id,
            "flow_id": flow_id,
            "hostname": hostname,
            "total_files": total_files,
            "total_bytes": total_bytes,
            "evidence_summary": evidence_summary,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Analyze error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ── Available Tools ────────────────────────────────────────────────────────

@router.get("/available-tools/{client_id}")
async def get_available_tools(
    client_id: str, flow_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/offline-analysis-linux/available-tools/*")),
):
    """Detect available Linux forensic tools based on files in the collection."""
    try:
        stub, channel = _get_stub()
        if not flow_id:
            flow_id = _find_linux_flow(stub, client_id)

        files_vql = (
            f"SELECT client_path FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}')"
        )
        files = _run_vql(stub, files_vql, timeout=60)
        all_paths = [f.get("client_path", "").lower() for f in files]
        channel.close()

        checks = [
            # (id, label, pattern, icon, description_th)
            ("os-info", "OS / System Info", r"/etc/(os-release|hostname|fstab)", "fas fa-info-circle",
             "แสดงข้อมูลระบบปฏิบัติการ, hostname, และ mount points — ใช้ระบุเวอร์ชัน OS และ disk layout"),
            ("users", "User Accounts (/etc/passwd)", r"/etc/passwd", "fas fa-users",
             "แสดงบัญชีผู้ใช้ทั้งหมด — ตรวจจับ user ที่ถูกสร้างโดยผู้โจมตี, UID 0 (root) ที่ซ่อนอยู่"),
            ("groups", "Groups (/etc/group)", r"/etc/group", "fas fa-user-friends",
             "แสดงกลุ่มผู้ใช้ — ตรวจสอบว่า user ใดอยู่ในกลุ่ม sudo, admin หรือกลุ่มสิทธิ์สูง"),
            ("sudoers", "Sudoers (Privilege Escalation)", r"/etc/sudoers", "fas fa-user-shield",
             "วิเคราะห์กฎ sudoers — ตรวจจับการให้สิทธิ์ sudo ผิดปกติ เช่น NOPASSWD ที่ผู้โจมตีเพิ่มเข้ามา"),
            ("auth-logs", "Auth Logs (Login/SSH)", r"/var/log/(auth\.log|secure)", "fas fa-shield-alt",
             "วิเคราะห์ log การ login — ดู SSH login สำเร็จ/ล้มเหลว, sudo commands, session events พร้อม IP ต้นทาง"),
            ("last-logins", "Login History (SSH Accepted/Failed)", r"/var/log/(auth\.log|secure)", "fas fa-sign-in-alt",
             "สรุปเฉพาะ SSH login — แสดง IP, user, port ของทุกครั้งที่ login สำเร็จหรือล้มเหลว"),
            ("bash-history", "Command History (bash/zsh)", r"(bash_history|zsh_history)", "fas fa-terminal",
             "รวบรวมคำสั่งที่ผู้ใช้ทุกคนเคยรัน — ตรวจจับคำสั่งโจมตี, การดาวน์โหลด malware, lateral movement"),
            ("crontab", "Cron Jobs (Persistence)", r"(crontab|cron\.d/|cron/crontabs)", "fas fa-clock",
             "แสดง cron jobs ทั้งหมด — ตรวจจับงานที่ตั้งเวลาไว้เพื่อรัน backdoor หรือ cryptominer"),
            ("services", "Services (systemd/init.d)", r"(systemd/system/.*\.service|init\.d/)", "fas fa-cogs",
             "แสดง services ทั้งหมด พร้อม ExecStart — ตรวจจับ service ที่ผู้โจมตีสร้างขึ้นเพื่อฝังตัว"),
            ("autoruns", "Autoruns / Persistence", r"(rc\.local|ld\.so\.preload|target\.wants|init\.d/)", "fas fa-rocket",
             "ตรวจสอบจุดฝังตัว — rc.local, ld.so.preload (rootkit), systemd enabled services, init.d scripts"),
            ("ssh-config", "SSH Config & Keys", r"(sshd_config|authorized_keys|known_hosts)", "fas fa-key",
             "ดู SSH config และ authorized_keys — ตรวจจับ SSH key ที่ผู้โจมตีเพิ่มเข้ามาเพื่อเข้าถึงระบบ"),
            ("network-config", "Network Configuration", r"/etc/(hosts|hostname|resolv\.conf)", "fas fa-network-wired",
             "ดูการตั้งค่าเครือข่าย — ตรวจจับ DNS hijacking (/etc/hosts), nameserver ที่ถูกเปลี่ยน"),
            ("packages", "Installed Packages (dpkg)", r"/var/lib/dpkg/status", "fas fa-box",
             "แสดงรายการ packages ที่ติดตั้ง — ตรวจสอบซอฟต์แวร์ที่ผู้โจมตีติดตั้ง หรือ trojanized packages"),
            ("apt-history", "APT Install History", r"/var/log/apt/history", "fas fa-history",
             "ประวัติการ install/upgrade/remove packages — ดูว่ามีการติดตั้งอะไรเพิ่มในช่วงที่ถูกโจมตี"),
            ("syslog", "System Log (syslog/messages)", r"/var/log/(syslog|messages)", "fas fa-scroll",
             "วิเคราะห์ system log — ดู error, warning, kernel messages เพื่อสร้าง timeline เหตุการณ์"),
            ("audit-log", "Audit Log", r"/var/log/audit/audit\.log", "fas fa-eye",
             "วิเคราะห์ Linux Audit log — ติดตามการเข้าถึงไฟล์, การเปลี่ยนสิทธิ์, syscall ที่ผิดปกติ"),
        ]

        tools = []
        for tool_id, label, pattern, icon, desc in checks:
            available = any(re.search(pattern, p, re.IGNORECASE) for p in all_paths)
            tools.append({"id": tool_id, "label": label, "available": available, "icon": icon, "description": desc})

        return {"client_id": client_id, "flow_id": flow_id, "os": "linux", "tools": tools}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[LinuxOffline] Available tools error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
