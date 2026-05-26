# -*- coding: utf-8 -*-
"""
Registry hive repair utility — apply transaction logs (LOG1/LOG2) to dirty hives.

KAPE copies registry hives while Windows is running, leaving uncommitted
transaction data in LOG1/LOG2 files. This utility applies those logs to
produce a clean hive that can be fully parsed.
"""
import os
import tempfile
import logging
import shutil

logger = logging.getLogger(__name__)


def repair_hive(hive_path: str, log1_path: str = None, log2_path: str = None) -> tuple:
    """
    Repair a dirty registry hive by applying transaction logs.

    Args:
        hive_path: Path to the dirty hive file
        log1_path: Path to LOG1 file (auto-detected if None)
        log2_path: Path to LOG2 file (auto-detected if None)

    Returns:
        tuple: (repaired_hive_path, applied_count) or (original_path, 0) if repair fails
    """
    try:
        from regipy.recovery import apply_transaction_logs
    except ImportError:
        logger.warning("regipy not installed — cannot repair dirty hives")
        return hive_path, 0

    # Auto-detect LOG files
    if not log1_path:
        for suffix in ['.LOG1', '.log1']:
            candidate = hive_path + suffix
            if os.path.exists(candidate):
                log1_path = candidate
                break
    if not log2_path:
        for suffix in ['.LOG2', '.log2']:
            candidate = hive_path + suffix
            if os.path.exists(candidate):
                log2_path = candidate
                break

    if not log1_path and not log2_path:
        logger.debug(f"No LOG files found for {hive_path}")
        return hive_path, 0

    try:
        # Create temp file for repaired hive
        fd, repaired_path = tempfile.mkstemp(suffix='.repaired')
        os.close(fd)

        # Copy original hive to temp
        shutil.copy2(hive_path, repaired_path)

        # Apply transaction logs
        result = apply_transaction_logs(
            repaired_path,
            primary_log_path=log1_path,
            secondary_log_path=log2_path,
        )

        # regipy returns (path, count) tuple
        if isinstance(result, tuple):
            restored_path, count = result
        else:
            restored_path = repaired_path
            count = 1

        logger.info(f"Hive repair: applied {count} transactions to {os.path.basename(hive_path)}")
        return restored_path, count

    except Exception as e:
        logger.warning(f"Hive repair failed for {hive_path}: {e}")
        # Cleanup temp file on failure
        if 'repaired_path' in locals() and os.path.exists(repaired_path):
            try:
                os.remove(repaired_path)
            except Exception:
                pass
        return hive_path, 0


def download_and_repair_hive(stub, client_id: str, flow_id: str, hive_pattern: str) -> str:
    """
    Download a hive + its LOG files from Velociraptor, repair it,
    then upload the repaired hive back and return the VFS path.

    For use with offline analysis — downloads via base64, repairs locally,
    then returns path to repaired file on disk.

    Args:
        stub: Velociraptor gRPC stub
        client_id: Client ID
        flow_id: Flow ID
        hive_pattern: Regex pattern to match hive (e.g., r'config\\\\SYSTEM$')

    Returns:
        str: Path to repaired hive on disk, or None if failed
    """
    import json
    from pyvelociraptor import api_pb2

    def _run_vql(vql, timeout=30):
        request = api_pb2.VQLCollectorArgs(Query=[api_pb2.VQLRequest(VQL=vql)])
        results = []
        for resp in stub.Query(request, timeout=timeout):
            if resp.Response:
                results.extend(json.loads(resp.Response))
        return results

    try:
        # Find hive and LOG files
        vql = (
            f"SELECT vfs_path, client_path, file_size FROM uploads("
            f"client_id='{client_id}', flow_id='{flow_id}'"
            f") WHERE client_path =~ '{hive_pattern}'"
            f" ORDER BY file_size DESC"
        )
        files = _run_vql(vql)

        if not files:
            return None

        # Separate hive from LOG files
        hive_file = None
        log1_file = None
        log2_file = None

        for f in files:
            cp = f.get("client_path", "")
            if cp.upper().endswith(".LOG1"):
                log1_file = f
            elif cp.upper().endswith(".LOG2"):
                log2_file = f
            elif not any(cp.upper().endswith(ext) for ext in [".LOG1", ".LOG2", ".LOG", ".TM.BLF", ".REGTRANS-MS"]):
                if not hive_file or f.get("file_size", 0) > hive_file.get("file_size", 0):
                    hive_file = f

        if not hive_file:
            return None

        # Download files to temp directory
        tmpdir = tempfile.mkdtemp(prefix="hive_repair_")

        def download_file(file_info, local_name):
            vfs = file_info["vfs_path"].replace("fs:/", "")
            local_path = os.path.join(tmpdir, local_name)
            # Read file via VQL
            vql = f"SELECT read_file(filename='{vfs}', accessor='fs', length=200000000) AS Data FROM scope()"
            rows = _run_vql(vql, timeout=120)
            if rows and rows[0].get("Data"):
                with open(local_path, 'wb') as fout:
                    data = rows[0]["Data"]
                    if isinstance(data, str):
                        import base64
                        fout.write(base64.b64decode(data))
                    else:
                        fout.write(data)
                return local_path
            return None

        hive_local = download_file(hive_file, "hive")
        if not hive_local:
            shutil.rmtree(tmpdir, ignore_errors=True)
            return None

        log1_local = download_file(log1_file, "hive.LOG1") if log1_file else None
        log2_local = download_file(log2_file, "hive.LOG2") if log2_file else None

        # Repair
        repaired_path, count = repair_hive(hive_local, log1_local, log2_local)

        if count > 0:
            logger.info(f"Repaired hive with {count} transactions: {hive_file.get('client_path')}")
            return repaired_path
        else:
            # No repair needed or failed — return original downloaded hive
            return hive_local

    except Exception as e:
        logger.error(f"download_and_repair_hive error: {e}")
        return None
