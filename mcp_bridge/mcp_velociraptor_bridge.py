from mcp.server.fastmcp import FastMCP

import yaml, grpc, json, os
from pyvelociraptor import api_pb2, api_pb2_grpc
from velociraptor_api import *
import asyncio
import logging
from pathlib import Path
from dotenv import load_dotenv

# Load environment variables from .env file
env_path = Path(__file__).parent / '.env'
load_dotenv(dotenv_path=env_path)

# Setup logging for debugging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


mcp = FastMCP("velociraptor-mcp")

# Get API config path from environment variable
api_client_config = os.getenv(
    'VELOCIRAPTOR_API_CONFIG_PATH',
    'api.config.yaml'  # fallback default
)
logger.info(f"Using Velociraptor API config: {api_client_config}")

# Get API URL from environment
VELOCIRAPTOR_API_URL = os.getenv('VELOCIRAPTOR_API_URL', 'http://localhost:9001')
logger.info(f"Velociraptor API URL: {VELOCIRAPTOR_API_URL}")

init_stub(api_client_config)

# ---------- Customized MCP Tools ----------
@mcp.tool()
async def get_available_clients() -> dict:
    """
    Retrieve all available clients from the Velociraptor server.

    Args:
        None

    Returns:
        A dictionary containing a list of all available clients with their metadata, including client_id and hostname.
    """
    return list_available_clients()
# ---------- Customized MCP Tools ----------


@mcp.tool()
def client_info(hostname: str) -> dict:
    """
    Retrieve client information from the Velociraptor server.

    Args:
        hostname: Hostname or FQDN of the target endpoint.

    Returns:
        A dictionary containing client metadata, including the client_id,
        which can be used to target other artifact collections.
    """
    return find_client_info(hostname)

@mcp.tool()
async def generic_client_info(
    client_id: str,
    Fields: str = "*",
    OutputPath: str = "",
    MaxWaitSeconds: int = 180
) -> list:
    """
    Retrieve detailed client information using Generic.Client.Info artifact.
    This provides comprehensive system information from all available sources:
    - BasicInformation: Core client details (hostname, OS, version, etc.)
    - DetailedInfo: Key-value pairs of system information
    - LinuxInfo: Linux-specific system and network information
    - WindowsInfo: Windows-specific computer and network information
    - Users: Windows user accounts

    Args:
        client_id: The Velociraptor client ID.
        Fields: Comma-separated string of fields to return (default: "*" for all).
        OutputPath: Optional directory or full file path where results are saved.
            If a directory is provided (even if it does not yet exist) a timestamped
            JSON file will be created inside it. Defaults to /tmp.
        MaxWaitSeconds: How long to wait for the flow to signal completion before
            proceeding to gather any available results (default: 180 seconds).

    Returns:
        Combined client information from all sources as a list with one dictionary
        containing all collected data under their source name along with a
        `_metadata` entry describing flow status.
    """
    import os
    from pathlib import Path
    from datetime import datetime

    # Write debug to file
    debug_file = "/tmp/mcp_generic_client_info_debug.log"
    with open(debug_file, "a") as f:
        f.write(f"\n{'='*60}\n")
        f.write(f"[{datetime.now()}] generic_client_info called\n")
        f.write(f"  client_id: {client_id}\n")
        f.write(f"  Fields: {Fields}\n")

    try:
        # Start collection for the parent artifact (Generic.Client.Info)
        # This will collect ALL sources in a single flow
        with open(debug_file, "a") as f:
            f.write(f"  Starting collection for Generic.Client.Info\n")

        collection_result = await asyncio.to_thread(
            start_collection,
            client_id,
            "Generic.Client.Info",
            ""
        )

        with open(debug_file, "a") as f:
            f.write(f"  Collection started: {collection_result}\n")
            f.write(f"  Collection result type: {type(collection_result)}\n")

        if isinstance(collection_result, str) and "Error" in collection_result:
            return [{"error": collection_result}]

        # start_collection returns JSON string — parse it
        if isinstance(collection_result, str):
            try:
                collection_result = json.loads(collection_result)
                with open(debug_file, "a") as f:
                    f.write(f"  Parsed collection result: {collection_result}\n")
            except json.JSONDecodeError as e:
                with open(debug_file, "a") as f:
                    f.write(f"  Failed to parse collection result: {e}\n")
                return [{"error": f"Failed to parse collection result: {e}"}]

        if not isinstance(collection_result, list) or len(collection_result) == 0:
            return [{"error": "Failed to start collection"}]

        flow_id = collection_result[0].get("flow_id")
        if not flow_id:
            return [{"error": "No flow_id in collection result"}]

        with open(debug_file, "a") as f:
            f.write(f"  Flow ID: {flow_id}\n")
            f.write(f"  Waiting for flow completion...\n")

        # Wait for flow to complete
        max_wait = max(30, int(MaxWaitSeconds))
        wait_interval = 2
        elapsed = 0
        status = "RUNNING"

        while elapsed < max_wait and status not in ("FINISHED", "ERROR"):
            await asyncio.sleep(wait_interval)
            elapsed += wait_interval

            status = await asyncio.to_thread(
                get_flow_status,
                client_id,
                flow_id,
                "Generic.Client.Info"
            )

            with open(debug_file, "a") as f:
                f.write(f"  Status at {elapsed}s: {status}\n")

        if status.startswith("Error"):
            return [{"error": status}]

        # Discover all available sources from the collection spec so we don't miss any.
        raw_sources = []
        artifact_spec = collection_result[0].get("specs")
        if isinstance(artifact_spec, dict):
            raw_sources = artifact_spec.get("sources", [])
        elif isinstance(artifact_spec, list):
            for spec in artifact_spec:
                if isinstance(spec, dict):
                    raw_sources.extend(spec.get("sources", []))

        sources = []
        for source_entry in raw_sources:
            source_name = None
            if isinstance(source_entry, dict):
                source_name = (
                    source_entry.get("name")
                    or source_entry.get("artifact")
                    or source_entry.get("source")
                )
            elif isinstance(source_entry, str):
                source_name = source_entry

            if not source_name:
                continue

            # Normalize to bare source name (without artifact prefix) for readability.
            if source_name.startswith("Generic.Client.Info/"):
                source_name = source_name.split("/", 1)[1]

            if source_name not in sources:
                sources.append(source_name)

        # Fallback to known default sources if spec did not expose them.
        if not sources:
            sources = ["BasicInformation", "DetailedInfo", "LinuxInfo", "WindowsInfo", "Users"]

        combined_data = {}
        flow_complete = status == "FINISHED"

        with open(debug_file, "a") as f:
            f.write(f"  Flow status: {status}\n")
            f.write(f"  Fetching results from sources: {sources}\n")

        for source in sources:
            artifact_source = f"Generic.Client.Info/{source}"

            with open(debug_file, "a") as f:
                f.write(f"\n  Fetching source: {source}\n")

            try:
                result = await asyncio.to_thread(
                    get_flow_results,
                    client_id,
                    flow_id,
                    artifact_source,
                    Fields
                )

                # get_flow_results returns JSON string — parse it
                if isinstance(result, str):
                    try:
                        result = json.loads(result)
                    except (json.JSONDecodeError, TypeError):
                        pass  # keep as string if not valid JSON

                with open(debug_file, "a") as f:
                    f.write(f"    Result type: {type(result)}\n")
                    if isinstance(result, list):
                        f.write(f"    Result length: {len(result)}\n")
                        if len(result) > 0:
                            f.write(f"    Keys: {list(result[0].keys()) if isinstance(result[0], dict) else 'N/A'}\n")

                # Store result for this source
                if isinstance(result, list) and len(result) > 0:
                    # Preserve all rows but collapse single-item lists for compatibility.
                    combined_data[source] = result[0] if len(result) == 1 else result
                elif isinstance(result, list):
                    combined_data[source] = []
                elif isinstance(result, str):
                    combined_data[source] = {"message": result}
                elif result:
                    combined_data[source] = result
                # Skip if error or empty

            except Exception as e:
                with open(debug_file, "a") as f:
                    f.write(f"    Exception for {source}: {str(e)}\n")
                combined_data[source] = {"error": str(e)}

        with open(debug_file, "a") as f:
            f.write(f"\n  Combined data sources: {list(combined_data.keys())}\n")
            f.write(f"  Total sources collected: {len(combined_data)}\n")
            f.write(f"  Flow completed: {flow_complete}\n")

        if combined_data:
            combined_data["_metadata"] = {
                "flow_completed": flow_complete,
                "flow_status": status
            }

        # Return combined data as a list with single dictionary
        if combined_data:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

            output_path = OutputPath.strip()
            if output_path:
                destination = Path(output_path).expanduser()
                if destination.suffix.lower() != ".json":
                    safe_client = "".join(c if c.isalnum() else "_" for c in client_id)
                    destination = destination / f"generic_client_info_{safe_client}_{timestamp}.json"
            else:
                safe_client = "".join(c if c.isalnum() else "_" for c in client_id)
                destination = Path("/tmp") / f"generic_client_info_{safe_client}_{timestamp}.json"

            destination.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "artifact": "Generic.Client.Info",
                "client_id": client_id,
                "fields": Fields,
                "flow_completed": flow_complete,
                "generated_at": datetime.now().isoformat(),
                "sources": combined_data
            }
            with open(destination, "w", encoding="utf-8") as outfile:
                json.dump(payload, outfile, indent=2, ensure_ascii=False)

            with open(debug_file, "a") as f:
                f.write(f"  Results written to: {destination}\n")

            return [combined_data]
        else:
            message = "No data collected from any source"
            if not flow_complete:
                message += f" (flow status: {status})"
            return [{"error": message}]

    except Exception as e:
        with open(debug_file, "a") as f:
            f.write(f"  FATAL ERROR: {str(e)}\n")
            import traceback
            f.write(traceback.format_exc())
        return [{"error": str(e)}]

# ---------- Linux Tools ----------
@mcp.tool()
async def linux_pslist(
    client_id: str,
    ProcessRegex: str = ".",
    Fields: str = "*"
) -> str:
    """
    List running processes on a Linux host.

    Args:
        client_id: The Velociraptor client ID.
        ProcessRegex: Case-insensitive regex to filter process names.
        Fields: Comma-separated string of fields to return.

    Returns:
        Process list as a string or error message.

    """
    artifact = "Linux.Sys.Pslist"
    result_scope = ""
    parameters = (
        f"ProcessRegex='{ProcessRegex}'"
    )

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_groups(
    client_id: str,
    GroupFile: str = "/etc/group",
    Fields: str = "*"
) -> str:
    """
    List groups on a Linux host.
    
    Args:
        client_id: The Velociraptor client ID.
        GroupFile: The location of the group file
        Fields: Comma-separated string of fields to return.

    Returns:
        The group names as a string or error message.

    """
    artifact = "Linux.Sys.Groups"
    result_scope = ""
    parameters = (
        f"GroupFile='{GroupFile}'"
    )

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_mounts(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List mounts on a Linux host.
    
    Args:
        client_id: The Velociraptor client ID.
        Fields: Comma-separated string of fields to return.

    Returns:
        The mounted filesystems as a string or error message.

    """
    artifact = "Linux.Mounts"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_netstat_enriched(
    client_id: str,
    IPRegex: str = ".",
    PortRegex: str = ".",
    ProcessNameRegex: str = ".",
    UsernameRegex: str = ".",
    ConnectionStatusRegex: str= "LISTEN|ESTAB",
    ProcessPathRegex: str = ".",
    CommandLineRegex: str = ".",
    CallChainRegex: str = ".",
    Fields: str = "*"
) -> str:
    """
    List network connections (netstat) with process metadata on a Linux host.
    
    Args:
        client_id: The Velociraptor client ID.
        IPRegex: Regex to filter remote/local IP addresses.
        PortRegex: Regex to filter local/remote ports (e.g., '^443$').
        ProcessNameRegex: Regex to filter process names.
        UsernameRegex: Regex to filter user accounts associated with the process.
        ConnectionStatusRegex: Regex to filter connection status.
        ProcessPathRegex: Regex to filter full process paths.
        CommandLineRegex: Regex to filter command-line arguments.
        CallChainRegex: Regex to filter process callchain.
        Fields: Comma-separated string of fields to return.

    Returns:
        Netstat results as a string or error message.

    """
    artifact = "Linux.Network.NetstatEnriched"
    result_scope = ""
    parameters = (
    f"IPRegex='{IPRegex}',"
    f"PortRegex='{PortRegex}',"
    f"ProcessNameRegex='{ProcessNameRegex}',"
    f"UsernameRegex='{UsernameRegex}',"
    f"ConnectionStatusRegex='{ConnectionStatusRegex}',"
    f"ProcessPathRegex='{ProcessPathRegex}',"
    f"CommandLineRegex='{CommandLineRegex}',"
    f"CallChainRegex='{CallChainRegex}'"
)

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_users(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List users on a Linux host.
    
    Args:
        client_id: The Velociraptor client ID.
        Fields: Comma-separated string of fields to return.

    Returns:
        The user results as a string or error message.

    """
    artifact = "Linux.Sys.Users"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_debian_packages(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List installed packages on Debian-based Linux distributions (Debian, Ubuntu, etc.).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with package information including name, version, architecture, and description.
    """
    artifact = "Linux.Debian.Packages"
    parameters = ""  # No parameters for this artifact

    # Linux.Debian.Packages has two named sources: DebPackages and Snaps
    deb_result = realtime_collection(client_id, artifact, parameters, Fields, "/DebPackages")
    snaps_result = realtime_collection(client_id, artifact, parameters, Fields, "/Snaps")

    # Parse and merge results into a flat array
    all_packages = []
    try:
        if isinstance(deb_result, str):
            parsed = json.loads(deb_result)
            if isinstance(parsed, list):
                all_packages.extend(parsed)
        elif isinstance(deb_result, list):
            all_packages.extend(deb_result)
    except (json.JSONDecodeError, TypeError):
        pass

    try:
        if isinstance(snaps_result, str):
            parsed = json.loads(snaps_result)
            if isinstance(parsed, list):
                all_packages.extend(parsed)
        elif isinstance(snaps_result, list):
            all_packages.extend(snaps_result)
    except (json.JSONDecodeError, TypeError):
        pass

    return json.dumps(all_packages, default=str)

@mcp.tool()
async def linux_rhel_packages(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List installed packages on RHEL-based Linux distributions (RHEL, CentOS, Fedora, etc.).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with package information including name, version, architecture, and description.
    """
    artifact = "Linux.RHEL.Packages"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_suse_packages(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List installed packages on SuSE-based Linux distributions (openSUSE, SLES, etc.).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with package information including name, version, architecture, and description.
    """
    artifact = "Linux.SuSE.Packages"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_cputime(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Show CPU time usage by processes on a Linux host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with CPU time information for each process.
    """
    artifact = "Linux.Sys.CPUTime"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_services(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List systemd/init services on a Linux host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with service information including name, state, and status.
    """
    artifact = "Linux.Sys.Services"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_collection_networkconfig(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect network configuration from a Linux host (ifconfig, ip addr, routing table).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with network configuration details.
    """
    artifact = "Exchange.Linux.Collection.NetworkConfig"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_users_interactive(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List interactive users (users with shell access) on a Linux host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with interactive user information.
    """
    artifact = "Linux.Users.InteractiveUsers"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_users_root(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List users with root privileges (UID 0) on a Linux host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with root user information.
    """
    artifact = "Linux.Users.RootUsers"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_last_user_login(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Show last login information for users on a Linux host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with last login information.
    """
    artifact = "Linux.Sys.LastUserLogin"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_collection_sysconfig(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect system configuration from a Linux host (hostname, timezone, kernel parameters).
    This artifact uploads files rather than returning structured data,
    so we return the flow_id for download instead of source results.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with flow_id and status for download-based retrieval.
    """
    import time

    artifact = "Exchange.Linux.Collection.SysConfig"
    parameters = ""

    # Start collection and return flow_id (artifact uploads files, not structured data)
    start_result = start_collection(client_id, artifact, parameters)
    if isinstance(start_result, str) and start_result.startswith("Error"):
        return json.dumps({"error": start_result})

    # Extract flow_id
    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    elif isinstance(start_result, dict):
        flow_id = start_result.get("flow_id")

    if not flow_id:
        return json.dumps({"error": f"Could not extract flow_id from collection start result: {start_result}"})

    logger.info(f"SysConfig collection started with flow_id: {flow_id}, polling for completion...")

    # Poll until finished
    timeout = 300
    elapsed = 0
    poll_interval = 5
    while elapsed < timeout:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            logger.info(f"SysConfig flow {flow_id} completed after {elapsed}s")
            return json.dumps({"flow_id": flow_id, "status": "completed", "artifact": artifact})
        if status == "ERROR":
            logger.error(f"SysConfig flow {flow_id} ended with ERROR after {elapsed}s")
            return json.dumps({"error": f"Flow {flow_id} ended with error state"})
        if isinstance(status, str) and status.startswith("Error"):
            return json.dumps({"error": status})
        logger.info(f"SysConfig flow {flow_id} state={status}, still running... ({elapsed}s elapsed)")
        time.sleep(poll_interval)
        elapsed += poll_interval

    return json.dumps({"error": f"Timeout waiting for flow {flow_id} after {timeout}s"})

@mcp.tool()
async def linux_collection_userconfig(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect user configuration files from a Linux host (.bashrc, .profile, .ssh/authorized_keys).
    This artifact uploads files rather than returning structured data,
    so we return the flow_id for download instead of source results.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with flow_id and status for download-based retrieval.
    """
    import time

    artifact = "Exchange.Linux.Collection.UserConfig"
    parameters = ""

    start_result = start_collection(client_id, artifact, parameters)
    if isinstance(start_result, str) and start_result.startswith("Error"):
        return json.dumps({"error": start_result})

    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    elif isinstance(start_result, dict):
        flow_id = start_result.get("flow_id")

    if not flow_id:
        return json.dumps({"error": f"Could not extract flow_id from collection start result: {start_result}"})

    logger.info(f"UserConfig collection started with flow_id: {flow_id}, polling for completion...")

    timeout = 300
    elapsed = 0
    poll_interval = 5
    while elapsed < timeout:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            logger.info(f"UserConfig flow {flow_id} completed after {elapsed}s")
            return json.dumps({"flow_id": flow_id, "status": "completed", "artifact": artifact})
        if status == "ERROR":
            logger.error(f"UserConfig flow {flow_id} ended with ERROR after {elapsed}s")
            return json.dumps({"error": f"Flow {flow_id} ended with error state"})
        if isinstance(status, str) and status.startswith("Error"):
            return json.dumps({"error": status})
        logger.info(f"UserConfig flow {flow_id} state={status}, still running... ({elapsed}s elapsed)")
        time.sleep(poll_interval)
        elapsed += poll_interval

    return json.dumps({"error": f"Timeout waiting for flow {flow_id} after {timeout}s"})

@mcp.tool()
async def linux_system_pam(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect PAM (Pluggable Authentication Modules) configuration from a Linux host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with PAM configuration details.
    """
    artifact = "Exchange.Linux.System.PAM"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def linux_collection_autoruns(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect autorun/autostart programs from a Linux host (rc.local, init.d, systemd).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with flow_id for download (artifact uploads files).
    """
    import time
    artifact = "Exchange.Linux.Collection.Autoruns"
    parameters = ""

    start_result = start_collection(client_id, artifact, parameters)

    if isinstance(start_result, str) and start_result.startswith("Error"):
        return json.dumps({"error": start_result})

    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    elif isinstance(start_result, dict):
        flow_id = start_result.get("flow_id")

    if not flow_id:
        return json.dumps({"error": f"Could not extract flow_id from collection start result: {start_result}"})

    timeout = 300
    elapsed = 0
    poll_interval = 5
    while elapsed < timeout:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            return json.dumps({"flow_id": flow_id, "status": "completed", "artifact": artifact})
        if status == "ERROR":
            return json.dumps({"error": f"Flow {flow_id} ended with error state"})
        if isinstance(status, str) and status.startswith("Error"):
            return json.dumps({"error": status})
        time.sleep(poll_interval)
        elapsed += poll_interval

    return json.dumps({"error": f"Timeout waiting for flow {flow_id} after {timeout}s"})

@mcp.tool()
async def linux_crontab(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List crontab scheduled tasks on a Linux host (CronTabs + CronScripts).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with crontabs and cronscripts data.
    """
    artifact = "Linux.Sys.Crontab"
    parameters = ""

    crontabs_result = realtime_collection(client_id, artifact, parameters, Fields, "/CronTabs")
    cronscripts_result = realtime_collection(client_id, artifact, parameters, Fields, "/CronScripts")

    # Parse results
    crontabs = []
    cronscripts = []
    try:
        if isinstance(crontabs_result, str):
            crontabs = json.loads(crontabs_result)
        elif isinstance(crontabs_result, list):
            crontabs = crontabs_result
    except (json.JSONDecodeError, TypeError):
        pass

    try:
        if isinstance(cronscripts_result, str):
            cronscripts = json.loads(cronscripts_result)
        elif isinstance(cronscripts_result, list):
            cronscripts = cronscripts_result
    except (json.JSONDecodeError, TypeError):
        pass

    return json.dumps({"crontabs": crontabs, "cronscripts": cronscripts}, default=str)

@mcp.tool()
async def linux_collection_syslogs(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect system log files from a Linux host (/var/log/).

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with flow_id for download (artifact uploads files).
    """
    import time
    artifact = "Exchange.Linux.Collection.SysLogs"
    parameters = ""

    start_result = start_collection(client_id, artifact, parameters)

    if isinstance(start_result, str) and start_result.startswith("Error"):
        return json.dumps({"error": start_result})

    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    elif isinstance(start_result, dict):
        flow_id = start_result.get("flow_id")

    if not flow_id:
        return json.dumps({"error": f"Could not extract flow_id from collection start result: {start_result}"})

    timeout = 1800  # 30 minutes — log files can be large
    elapsed = 0
    poll_interval = 5
    while elapsed < timeout:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            return json.dumps({"flow_id": flow_id, "status": "completed", "artifact": artifact})
        if status == "ERROR":
            return json.dumps({"error": f"Flow {flow_id} ended with error state"})
        if isinstance(status, str) and status.startswith("Error"):
            return json.dumps({"error": status})
        time.sleep(poll_interval)
        elapsed += poll_interval

    return json.dumps({"error": f"Timeout waiting for flow {flow_id} after {timeout}s"})

@mcp.tool()
async def linux_collection_history(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect command history files from a Linux host (.bash_history, .zsh_history).
    This artifact uploads files rather than returning structured data,
    so we return the flow_id for download instead of source results.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with flow_id and status for download-based retrieval.
    """
    import time

    artifact = "Exchange.Linux.Collection.History"
    parameters = ""

    # Start collection and return flow_id (artifact uploads files, not structured data)
    start_result = start_collection(client_id, artifact, parameters)
    if isinstance(start_result, str) and start_result.startswith("Error"):
        return json.dumps({"error": start_result})

    # Extract flow_id
    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    elif isinstance(start_result, dict):
        flow_id = start_result.get("flow_id")

    if not flow_id:
        return json.dumps({"error": f"Could not extract flow_id from collection start result: {start_result}"})

    logger.info(f"Command History collection started with flow_id: {flow_id}, polling for completion...")

    # Poll until finished
    timeout = 300  # 5 min max
    elapsed = 0
    poll_interval = 5
    while elapsed < timeout:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            logger.info(f"Command History flow {flow_id} completed after {elapsed}s")
            return json.dumps({"flow_id": flow_id, "status": "completed", "artifact": artifact})
        if status == "ERROR":
            logger.error(f"Command History flow {flow_id} ended with ERROR after {elapsed}s")
            return json.dumps({"error": f"Flow {flow_id} ended with error state"})
        if isinstance(status, str) and status.startswith("Error"):
            return json.dumps({"error": status})
        logger.info(f"Command History flow {flow_id} state={status}, still running... ({elapsed}s elapsed)")
        time.sleep(poll_interval)
        elapsed += poll_interval

    return json.dumps({"error": f"Timeout waiting for flow {flow_id} after {timeout}s"})

@mcp.tool()
async def linux_apt_history(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Show APT package installation/removal history on Debian-based Linux systems.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        JSON string with APT history details.
    """
    artifact = "Exchange.Linux.Sys.APTHistory"
    result_scope = ""
    parameters = ""

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

# ---------- Windows Tools ----------

@mcp.tool()
async def windows_pslist(
    client_id: str,
    ProcessRegex: str = ".",
    PidRegex: str = ".",
    ExePathRegex: str = ".",
    CommandLineRegex: str = ".",
    UsernameRegex: str = ".",
    # Fields: str = "Pid, Ppid, TokenIsElevated, Name, Exe, CommandLine, Username, Authenticode.Trusted"
    Fields: str = "*"
) -> str:
    """
    List running processes on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        ProcessRegex: Case-insensitive regex to filter process names.
        PidRegex: Regex to filter process IDs.
        ExePathRegex: Regex to filter executable path on disk.
        CommandLineRegex: Regex to filter process command line.
        UsernameRegex: Regex to filter user context of the process.
        Fields: Comma-separated list of fields to return.

    Returns:
        Process list results as a string or error message.
    """
    artifact = "Windows.System.Pslist"
    result_scope = ""
    parameters = (
        f"ProcessRegex='{ProcessRegex}',"
        f"PidRegex='{PidRegex}',"
        f"ExePathRegex='{ExePathRegex}',"
        f"CommandLineRegex='{CommandLineRegex}',"
        f"UsernameRegex='{UsernameRegex}'"
    )

    return realtime_collection(client_id,artifact,parameters,Fields,result_scope)

@mcp.tool()
async def windows_process_tracker(
    client_id: str,
    ProcessRegex: str = ".",
    PidRegex: str = ".",
    Fields: str = "*"
) -> str:
    """
    Track running processes on a Windows host using Custom.Windows.ProcessTracker.PSList artifact.
    This artifact provides enhanced process tracking capabilities.

    Args:
        client_id: Velociraptor client ID.
        ProcessRegex: Case-insensitive regex to filter process names.
        PidRegex: Regex to filter process IDs.
        Fields: Comma-separated list of fields to return (default is '*').

    Returns:
        Process tracking results as a string or error message.
    """
    artifact = "Custom.Windows.ProcessTracker.PSList"
    result_scope = "/ProcessTrackerPSList"  # The actual source name from the artifact
    parameters = ""

    # Use the existing realtime_collection function
    logger.info(f"Calling realtime_collection for {artifact}{result_scope} on client {client_id}")
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_memory_acquisition(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Acquire memory dump from a Windows host using Windows.Memory.Acquisition artifact.
    This creates a memory dump file that can be downloaded for analysis.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').

    Returns:
        Memory acquisition results including file path and status.
    """
    artifact = "Windows.Memory.Acquisition"
    result_scope = ""
    parameters = ""

    logger.info(f"Starting memory acquisition for {artifact} on client {client_id}")
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope, include_flow_id=True)

@mcp.tool()
async def linux_memory_avml(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Acquire memory dump from a Linux host using Exchange.Linux.Memory.AVML artifact.
    AVML (Acquire Volatile Memory for Linux) creates a memory dump file that can be downloaded for analysis.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').

    Returns:
        Memory acquisition results including file path and status.
    """
    artifact = "Exchange.Linux.Memory.AVML"
    result_scope = ""
    parameters = ""

    logger.info(f"Starting Linux memory acquisition for {artifact} on client {client_id}")
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope, include_flow_id=True)

@mcp.tool()
async def windows_netstat_enriched(
    client_id: str,
    IPRegex: str = ".",
    PortRegex: str = ".",
    ProcessNameRegex: str = ".",
    ProcessPathRegex: str = ".",
    CommandLineRegex: str = ".",
    UsernameRegex: str = ".",
    # Fields: str = "Pid,Ppid,Name,Path,CommandLine,Username,Authenticode.Trusted,Type,Status,Laddr,Lport,Raddr,Rport"
    Fields: str = "*"
) -> str:
    """
    List network connections (netstat) with process metadata on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        IPRegex: Regex to filter remote/local IP addresses.
        PortRegex: Regex to filter local/remote ports (e.g., '^443$').
        ProcessNameRegex: Regex to filter process names.
        ProcessPathRegex: Regex to filter full process paths.
        CommandLineRegex: Regex to filter command-line arguments.
        UsernameRegex: Regex to filter user accounts associated with the process.
        Fields: Comma-separated list of fields to return.

    Returns:
        Netstat results as a string or error message.
    """
    artifact = "Windows.Network.NetstatEnriched/Netstat"
    result_scope = ""
    parameters = (
        f"IPRegex='{IPRegex}',"
        f"PortRegex='{PortRegex}',"
        f"ProcessNameRegex='{ProcessNameRegex}',"
        f"ProcessPathRegex='{ProcessPathRegex}',"
        f"CommandLineRegex='{CommandLineRegex}',"
        f"UsernameRegex='{UsernameRegex}'"
    )

    return realtime_collection(client_id,artifact,parameters,Fields,result_scope)

# ---------- Persistent ----------------
@mcp.tool()
async def windows_scheduled_tasks(
    client_id: str,
    #Fields: str = "OSPath,Mtime,Command,ExpandedCommand,Arguments,ComHandler,UserId,StartBoundary,Authenticode"
    Fields: str = "*"
) -> str:
    """
    List scheduled tasks (persistance) with metadata on a Windows host

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Scheduled task results as a string or error message.
    """
    artifact = "Windows.System.TaskScheduler"
    result_scope = "/Analysis"
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_services(
    client_id: str,
    # Fields: str = "UserAccount,Created,ServiceDll,FailureCommand,FailureActions,AbsoluteExePath,HashServiceExe,CertinfoServiceExe,HashServiceDll,CertinfoServiceDll"
    Fields: str = "*"
) -> str:
    """
    List services with metadata on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Service artifact results as a string or error message.
    """
    artifact = "Windows.System.Services"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_sys_programs(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    List installed programs on a Windows host from registry and filesystem.

    This artifact collects information about installed software from multiple sources:
    - Uninstall registry keys (HKLM and HKCU)
    - Windows Installer database
    - Programs listed in common installation directories

    Useful for software inventory, detecting unauthorized software, and identifying
    potential persistence mechanisms.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Installed programs artifact results as a string or error message.
    """
    artifact = "Windows.Sys.Programs"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)


##
## User Activity 

@mcp.tool()
async def windows_recentdocs(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Collect RecentDocs from Registry on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        RecentDocs artifact results as a string or error message.
    """
    artifact = "Windows.Registry.RecentDocs"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)


@mcp.tool()
async def windows_shellbags(
    client_id: str,
    # Fields: str = "ModTime,Name,_OSPath,Hive,KeyPath,Description,Path,_RawData,_Parsed"
    Fields: str = "*"
) -> str:
    """
     Collect Shellbags from Registry on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Shellbags artifact results as a string or error message.
    """
    artifact = "Windows.Forensics.Shellbags"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)


@mcp.tool()
async def windows_mounted_mass_storage_usb(
    client_id: str,
    # Fields: str = "KeyLastWriteTimestamp, KeyName, FriendlyName, HardwareID"
    Fields: str = "*"
) -> str:
    """
        Collect evidence of mounted mass storage from Registry on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Mounted mass storage artifact results as a string or error message.
    """
    artifact = "Windows.Mounted.Mass.Storage"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_evidence_of_download(
    client_id: str,
    # Fields: str = "DownloadedFilePath,_ZoneIdentifierContent,FileHash,HostUrl,ReferrerUrl"
    Fields: str = "*"
) -> str:
    """
    Collect evidence of download from a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Evidence of Download artifact results as a string or error message.
    """
    artifact = "Windows.Analysis.EvidenceOfDownload"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_mountpoints2(
    client_id: str,
    # Fields: str = "ModifiedTime, MountPoint, Hive, Key"
    Fields: str = "*"
) -> str:
    """
    Collect evidence of download from a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Evidence of Download artifact results as a string or error message.
    """
    artifact = "Windows.Registry.MountPoints2"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

## Evidence of execution
@mcp.tool()
async def windows_execution_amcache(
    client_id: str,
    #Fields: str = "FullPath,SHA1,ProgramID,FileDescription,FileVersion,Publisher,CompileTime,LastModified,LastRunTime"
    Fields: str = "*"
) -> str:
    """
    Collect evidence of execution from Amcache on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Amcache artifact results as a string or error message.
    """
    artifact = "Windows.Detection.Amcache"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)


@mcp.tool()
async def windows_execution_bam(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Extract evidence of execution from the BAM (Background Activity Moderator) registry key on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        BAM artifact results as a string or error message.
    """
    artifact = "Windows.Forensics.Bam"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_execution_activitiesCache(
    client_id: str,
    Fields: str = "*"
) -> str:
    """
    Evidence of execution from activitiesCache.db (windows timeline) of system activity on a Windows host.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Timeline artifact results as a string or error message.
    """
    artifact = "Windows.Forensics.Timeline"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_execution_userassist(
    client_id: str,
    #Fields: str = "Name,User,LastExecution,NumberOfExecutions"
    Fields: str = "*"
) -> str:
    """
    Extract evidence of execution from UserAssist registry keys.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        UserAssist artifact results as a string or error message.
    """
    artifact = "Windows.Registry.UserAssist"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_execution_shimcache(
    client_id: str,
    #Fields: str = "Position,ModificationTime,Path,ExecutionFlag,ControlSet"
    Fields: str = "*"
) -> str:
    """
    Parse ShimCache (AppCompatCache) entries from the registry on a Windows host.

    Note:
        Presence of a ShimCache entry may not indicate actual execution—only that the file was accessed or observed by the system.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        ShimCache (AppCompatCache) artifact results as a string or error message.
    """
    artifact = "Windows.Registry.AppCompatCache"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)


@mcp.tool()
async def windows_execution_prefetch(
    client_id: str,
    #Fields: str = "Binary,CreationTime,LastRunTimes,RunCount,Hash" 
    Fields: str = "*"
    #"Executable,LastRunTimes,RunCount,PrefetchFileName,Version,Hash,CreationTime,ModificationTime,Binary"
) -> str:
    """
    Parse Prefetch files on a Windows host to identify previously executed programs.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return.

    Returns:
        Prefetch artifact results as a string or error message.
    """
    artifact = "Windows.Forensics.Prefetch"
    result_scope = ""
    parameters = ""  # No parameters for this artifact

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)


@mcp.tool()
async def windows_ntfs_mft(
    client_id: str,
    MFTDrive: str = "C:",
    PathRegex: str = ".",
    FileRegex: str = "^velociraptor\\.exe$",
    DateAfter: str = "",
    DateBefore: str = "",
    Fields: str = "*"
) -> str:
    """
    Search MFT for filename or path on a Windows machine. This is a forensic collection and may return many rows. If failure retry with collect_artifact().
    Args:
        client_id: The Velociraptor client ID.
        MFTDrive: Target drive letter (default is C:).
        FileRegex: Regex to match filenames or folders.
        PathRegex: Regex to match file paths (more costly).
        DateAfter: Filter for files modified/created after this timestamp.
        DateBefore: Filter for files modified/created before this timestamp.
        Fields: Comma-separated string of fields to return.

    Returns:
        A result string or error message.

    """
    artifact = "Windows.NTFS.MFT"
    result_scope = ""
    parameters = (
        f"MFTDrive='{MFTDrive}',"
        f"PathRegex='{PathRegex}',"
        f"FileRegex='{FileRegex}',"
        f"DateAfter='{DateAfter}',"
        f"DateBefore='{DateBefore}'"
    )

    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def generic_detection_yara_glob(
    client_id: str,
    PathGlob: str = "C:/Users/**/*.{exe,dll,ps1,bat}",
    YaraRule: str = None,
    YaraUrl: str = None,
    UploadHits: bool = False,
    SizeMin: int = None,
    SizeMax: int = None,
    DateAfter: str = None,
    DateBefore: str = None,
    NumberOfHits: int = 1,
    ContextBytes: int = 0,
    Fields: str = "*"
) -> str:
    """
    Scan files on the endpoint using the Generic.Detection.Yara.Glob artifact (Yara scan with globbing).

    Args:
        client_id: Velociraptor client ID.
        PathGlob: Glob pattern for target files (default: Windows executables/scripts).
        YaraRule: Yara rule as a string (optional, mutually exclusive with YaraUrl).
        YaraUrl: URL to Yara rule file (optional, mutually exclusive with YaraRule).
        UploadHits: If True, upload files with Yara hits.
        SizeMin: Minimum file size (bytes).
        SizeMax: Maximum file size (bytes).
        DateAfter: Only scan files after this date (YYYY-MM-DDTHH:MM:SSZ).
        DateBefore: Only scan files before this date (YYYY-MM-DDTHH:MM:SSZ).
        NumberOfHits: Number of Yara hits per file (default: 1).
        ContextBytes: Number of bytes of context to include around hit (default: 0).
        Fields: Comma-separated fields to return (default: all).

    Returns:
        Yara scan results as a string or error message.
    """
    artifact = "Generic.Detection.Yara.Glob"
    result_scope = ""
    # Build parameters string for Velociraptor env=dict(...)
    params = []
    if PathGlob: params.append(f"PathGlob='{PathGlob}'")
    if YaraRule: params.append(f"YaraRule='''{YaraRule}'''")
    if YaraUrl: params.append(f"YaraUrl='{YaraUrl}'")
    if UploadHits: params.append(f"UploadHits='Y'")
    if SizeMin is not None: params.append(f"SizeMin={SizeMin}")
    if SizeMax is not None: params.append(f"SizeMax={SizeMax}")
    if DateAfter: params.append(f"DateAfter='{DateAfter}'")
    if DateBefore: params.append(f"DateBefore='{DateBefore}'")
    if NumberOfHits is not None: params.append(f"NumberOfHits={NumberOfHits}")
    if ContextBytes is not None: params.append(f"ContextBytes={ContextBytes}")
    parameters = ",".join(params)

    return poll_collection(client_id, artifact, parameters, Fields, result_scope, timeout=900, poll_interval=15)

@mcp.tool()
async def get_collection_results(
    client_id: str,
    flow_id: str,
    artifact: str,
    fields: str = "*",
    max_retries: int = 10,
    retry_delay: int = 30
) -> str:
    """
    Retrieve Velociraptor collection results for a given client, flow ID, and artifact.
    Waits and retries if the flow hasn't finished or if no results are immediately available.

    Args:
        client_id: The Velociraptor client ID.
        flow_id: The flow ID returned from the initial collection.
        artifact: The name of the artifact collected (e.g., Windows.NTFS.MFT).
        fields: Comma-separated string of fields to return (default is "*").
        max_retries: Number of times to retry if the flow hasn't finished or no results yet.
        retry_delay: Time (in seconds) to wait between retries.

    Returns:
        Collection results as a string or an error message.
    """
    for attempt in range(max_retries):
        status = get_flow_status(client_id, flow_id, artifact)
        if status != "FINISHED":
            await asyncio.sleep(retry_delay)
            continue

        result = get_flow_results(client_id, flow_id, artifact, fields)
        if isinstance(result, (list, dict)):
            return json.dumps(result, default=str)
        return result

    return "No results found after multiple retries or the flow did not finish."


@mcp.tool()
async def collect_artifact(
    client_id: str,
    artifact: str,
    parameters: str = ""
) -> str:
    """
    Start a Velociraptor artifact collection and wait for results (up to 10 minutes).

    Args:
        client_id: Velociraptor client ID to target.
        artifact: Name of the Velociraptor artifact to collect.
        parameters: A comma-separated string of key='value' pairs to pass to the artifact.
        fields: Comma-separated fields to return.
        check_interval: Number of seconds to wait before checking for results again.
        timeout: Maximum number of seconds to wait for the collection to complete.

    Returns:
        The collection results or the initial collection output if it times out.
    """

    # Start the collection
    response = start_collection(client_id, artifact, parameters)

    # Ensure the response contains the flow ID
    if not isinstance(response, list) or not response or "flow_id" not in response[0]:
        return f"Failed to start collection: {response}"

    result = response[0]
    if isinstance(result, (list, dict)):
        return json.dumps(result, default=str)
    return result


@mcp.tool()
async def collect_forensic_triage(
    client_id: str,
    artifact: str = "Windows.KapeFiles.Targets",
    Fields: str = "*"
) -> str:
    """
    Collect forensic triage files using specified artifact.

    Args:
        client_id: Velociraptor client ID.
        artifact: Artifact name (default: Windows.KapeFiles.Targets for Windows, or Exchange.Linux.Forensics.Targets for Linux).
        Fields: Comma-separated list of fields to return (default is '*').

    Returns:
        Collection results or flow metadata.
    """
    # Use appropriate parameters based on artifact
    if "Linux" in artifact:
        # Linux forensic triage - no special parameters needed
        parameters = ""
    else:
        # Windows KAPE Files - use SANS Triage collection
        parameters = "_SANS_Triage='Y'"

    timeout = 3600  # 60 minutes (3600 seconds)

    result = start_collection(client_id, artifact, parameters, timeout)
    if isinstance(result, (list, dict)):
        return json.dumps(result, default=str)
    return result

@mcp.tool()
async def get_client_timezone(client_id: str) -> str:
    """
    Retrieve timezone information for a Windows client.

    Args:
        client_id: Velociraptor client ID.

    Returns:
        Timezone information as a string or error message.
    """
    artifact = "Windows.System.PowerShell"
    result_scope = ""
    # PowerShell command to get timezone
    command = "Get-TimeZone | Select-Object Id, DisplayName, StandardName | ConvertTo-Json -Compress"
    parameters = f"Command='{command}'"

    try:
        result = realtime_collection(client_id, artifact, parameters, "Stdout,Stderr", result_scope)

        if result and isinstance(result, list) and len(result) > 0:
            # Extract stdout content which should contain timezone JSON
            stdout_content = result[0].get('Stdout', '')
            if stdout_content:
                return stdout_content.strip()

        return "Unknown - No timezone data available"
    except Exception as e:
        return f"Error retrieving timezone: {str(e)}"

# ============== Windows Event Logs Collection Tools ==============

@mcp.tool()
async def windows_eventlogs_cleared(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect information about cleared Windows Event Logs using Windows.EventLogs.Cleared artifact.

    This artifact searches for evidence of event log clearing activities, which can indicate
    potential tampering or attempts to hide malicious activity.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing cleared event logs information.
    """
    artifact = "Windows.EventLogs.Cleared"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_dhcp(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect DHCP-related events from Windows Event Logs using Windows.EventLogs.DHCP artifact.

    This artifact extracts DHCP lease information, IP assignments, and network activity
    from the DHCP server event logs.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing DHCP events and network activity.
    """
    artifact = "Windows.EventLogs.DHCP"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)

    # This artifact has multiple sources: /AssignedDHCP and /RejectedDHCP
    # Start ONE collection, then query each source after completion
    import json as _json
    import time as _time

    start_result = start_collection(client_id, artifact, parameters, timeout=600)
    if isinstance(start_result, str) and start_result.startswith("Error"):
        return start_result

    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    if not flow_id:
        return f"Error: Could not extract flow_id: {start_result}"

    # Poll for completion
    elapsed = 0
    while elapsed < 600:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            break
        if status in ("ERROR",) or status.startswith("Error"):
            return f"Error: Flow {flow_id} failed: {status}"
        _time.sleep(10)
        elapsed += 10
    else:
        return f"Error: Collection timed out after 600s (flow_id: {flow_id})"

    # Get results from all sources
    all_results = []
    for scope in ["AssignedDHCP", "RejectedDHCP"]:
        full_artifact = f"{artifact}/{scope}"
        results = get_flow_results(client_id, flow_id, full_artifact, Fields)
        if isinstance(results, list):
            for item in results:
                item["_Source"] = scope
            all_results.extend(results)

    return _json.dumps(all_results, default=str) if all_results else "[]"

@mcp.tool()
async def windows_eventlogs_evtx(
    client_id: str,
    Fields: str = "*",
    StartDate: str = "",
    EndDate: str = "",
    ChannelRegex: str = "",
    IDRegex: str = ""
) -> str:
    """
    Collect Windows Event Logs (.evtx files) using Windows.EventLogs.Evtx artifact.

    This artifact provides general access to Windows Event Log files for analysis
    and forensic investigation.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        StartDate: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        EndDate: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        ChannelRegex: (Required) Regex pattern to filter by channel name (e.g., '^Security$', '^(Security|System)$').
        IDRegex: Regex pattern to filter by Event ID (e.g., '^(4624|4625|4648)$').

    Returns:
        Collection results from Windows Event Log files.
    """
    artifact = "Windows.EventLogs.Evtx"

    # ChannelRegex is required to prevent fetching all channels (can return 100K+ rows)
    if not ChannelRegex:
        return json.dumps({"error": "ChannelRegex is required. Please specify a channel filter (e.g., '^Security$', '^(Security|System)$')."})

    # Build parameters for date filtering
    param_parts = []
    if StartDate:
        param_parts.append(f"StartDate='{StartDate}'")
    if EndDate:
        param_parts.append(f"EndDate='{EndDate}'")
    param_parts.append(f"ChannelRegex='{ChannelRegex}'")
    if IDRegex:
        param_parts.append(f"IDRegex='{IDRegex}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_evtxhunter(
    client_id: str,
    Fields: str = "*",
    IocRegex: str = "",
    IdRegex: str = "",
    DateAfter: str = "",
    DateBefore: str = "",
    EvtxGlob: str = "",
    WhitelistRegex: str = "",
    PathRegex: str = "",
    ChannelRegex: str = "",
    ProviderRegex: str = ""
) -> str:
    """
    Hunt for specific events across Windows Event Logs using Windows.EventLogs.EvtxHunter artifact.

    This artifact allows for targeted hunting and analysis of specific event types
    across multiple event log files.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        IocRegex: (Required) IOC Regex pattern to search for in event logs.
        IdRegex: Event ID Regex pattern to filter events.
        DateAfter: (Required) Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: (Required) End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        EvtxGlob: Glob pattern of EventLogs to target (default: %SystemRoot%\\System32\\Winevt\\Logs\\*.evtx).
        WhitelistRegex: Regex pattern to whitelist certain events.
        PathRegex: Event log path regex for filtering.
        ChannelRegex: Channel regex for filtering.
        ProviderRegex: Provider regex for filtering.

    Returns:
        Collection results from event log hunting activities.
    """
    artifact = "Windows.EventLogs.EvtxHunter"

    # Validate required parameters
    missing = []
    if not IocRegex:
        missing.append("IocRegex")
    if not DateAfter:
        missing.append("DateAfter")
    if not DateBefore:
        missing.append("DateBefore")
    if missing:
        return json.dumps({"error": f"Required parameters missing: {', '.join(missing)}. Please specify DateAfter, DateBefore, and IocRegex."})

    # Build parameters
    param_parts = []
    if IocRegex:
        param_parts.append(f"IocRegex='{IocRegex}'")
    if IdRegex:
        param_parts.append(f"IdRegex='{IdRegex}'")
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")
    if EvtxGlob:
        param_parts.append(f"EvtxGlob='{EvtxGlob}'")
    if WhitelistRegex:
        param_parts.append(f"WhitelistRegex='{WhitelistRegex}'")
    if PathRegex:
        param_parts.append(f"PathRegex='{PathRegex}'")
    if ChannelRegex:
        param_parts.append(f"ChannelRegex='{ChannelRegex}'")
    if ProviderRegex:
        param_parts.append(f"ProviderRegex='{ProviderRegex}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_explicit_logon(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect explicit logon events from Windows Event Logs using Windows.EventLogs.ExplicitLogon artifact.

    This artifact focuses on Event ID 4648 (explicit credential use) which can indicate
    lateral movement, privilege escalation, or credential usage patterns.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing explicit logon events and credential usage.
    """
    artifact = "Windows.EventLogs.ExplicitLogon"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_kerberoasting(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Detect Kerberoasting attacks from Windows Event Logs using Windows.EventLogs.Kerberoasting artifact.

    This artifact identifies potential Kerberoasting attack patterns by analyzing
    Kerberos ticket request events and unusual service principal name (SPN) requests.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing potential Kerberoasting attack indicators.
    """
    artifact = "Windows.EventLogs.Kerberoasting"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_modifications(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Detect event log modifications and tampering using Windows.EventLogs.Modifications artifact.

    This artifact identifies changes to event log configuration, clearing activities,
    and other modifications that might indicate tampering attempts.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing event log modification activities.
    """
    artifact = "Windows.EventLogs.Modifications"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)

    # This artifact has two named sources: /Channels and /Providers
    # Start ONE collection, then query each source after completion
    import json as _json
    import time as _time

    start_result = start_collection(client_id, artifact, parameters, timeout=600)
    if isinstance(start_result, str) and start_result.startswith("Error"):
        return start_result

    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    if not flow_id:
        return f"Error: Could not extract flow_id: {start_result}"

    # Poll for completion
    elapsed = 0
    while elapsed < 600:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            break
        if status in ("ERROR",) or status.startswith("Error"):
            return f"Error: Flow {flow_id} failed: {status}"
        _time.sleep(10)
        elapsed += 10
    else:
        return f"Error: Collection timed out after 600s (flow_id: {flow_id})"

    # Get results from both sources
    all_results = []
    for scope in ["Channels", "Providers"]:
        full_artifact = f"{artifact}/{scope}"
        results = get_flow_results(client_id, flow_id, full_artifact, Fields)
        if isinstance(results, list):
            for item in results:
                item["_Source"] = scope
            all_results.extend(results)

    return _json.dumps(all_results, default=str) if all_results else "[]"

@mcp.tool()
async def windows_eventlogs_powershell_module(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect PowerShell module loading events using Windows.EventLogs.PowershellModule artifact.

    This artifact captures PowerShell module loading activities from Event ID 4103,
    which can reveal PowerShell usage patterns and potential malicious activity.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing PowerShell module loading events.
    """
    artifact = "Windows.EventLogs.PowershellModule"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_powershell_scriptblock(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect PowerShell script block logging events using Windows.EventLogs.PowershellScriptblock artifact.

    This artifact captures PowerShell script execution from Event ID 4104,
    providing detailed visibility into PowerShell commands and scripts executed.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing PowerShell script block execution events.
    """
    artifact = "Windows.EventLogs.PowershellScriptblock"

    # Build parameters — LogLevel=All to include all severity levels (default is Warning which misses most 4104 events)
    param_parts = ["LogLevel='All'"]
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    result = realtime_collection(client_id, artifact, parameters, Fields, result_scope)

    # Filter out $global:? noise entries
    if isinstance(result, str):
        try:
            import json as _json
            data = _json.loads(result)
            if isinstance(data, list):
                filtered = [r for r in data if r.get("ScriptBlockText", "") != "$global:?"]
                return _json.dumps(filtered, default=str)
        except Exception:
            pass
    return result

@mcp.tool()
async def windows_eventlogs_rdp_auth(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect RDP authentication events using Windows.EventLogs.RDPAuth artifact.

    This artifact focuses on Remote Desktop Protocol authentication events,
    including successful and failed RDP login attempts.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing RDP authentication events and activities.
    """
    artifact = "Windows.EventLogs.RDPAuth"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    return realtime_collection(client_id, artifact, parameters, Fields, result_scope)

@mcp.tool()
async def windows_eventlogs_scheduled_tasks(
    client_id: str,
    Fields: str = "*",
    DateAfter: str = "",
    DateBefore: str = ""
) -> str:
    """
    Collect scheduled task events from Windows Event Logs using Windows.EventLogs.ScheduledTasks artifact.

    This artifact captures scheduled task creation, execution, and modification events,
    which can reveal persistence mechanisms and automated malicious activities.

    Args:
        client_id: Velociraptor client ID.
        Fields: Comma-separated list of fields to return (default is '*').
        DateAfter: Start date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).
        DateBefore: End date for filtering events (ISO format: YYYY-MM-DDTHH:mm:ssZ).

    Returns:
        Collection results showing scheduled task events and activities.
    """
    artifact = "Windows.EventLogs.ScheduledTasks"

    # Build parameters for date filtering
    param_parts = []
    if DateAfter:
        param_parts.append(f"DateAfter='{DateAfter}'")
    if DateBefore:
        param_parts.append(f"DateBefore='{DateBefore}'")

    parameters = ", ".join(param_parts)
    result_scope = ""
    # Use poll_collection to avoid watch_monitoring race condition
    return poll_collection(client_id, artifact, parameters, Fields, result_scope)

# ============== General Artifacts and Utilities ==============

@mcp.tool()
async def list_windows_artifacts() -> list[dict]:
    """
    Finds Availible Windows artifacts. 

    Generally paramaters that target filename regexs are more performant in NTFS queries: MFT, USN and can also be used to target top level folders.
    A Path glob is performant, and path regex is useful to specifically filter locations.
    """
    vql = """
    LET params(data) = SELECT name FROM data
    SELECT name, description, params(data=parameters) AS parameters
    FROM artifact_definitions()
    WHERE type =~ 'client' AND name =~ '^windows\\.'
    """

    def shorten(desc: str) -> str:
        return desc.strip().split(".")[0][:120].rstrip() + "..." if desc else ""

    try:
        results = run_vql_query(vql)
        summaries = []
        for r in results:
            summaries.append({
                "name": r["name"],
                "short_description": shorten(r.get("description", "")),
                "parameters": [p["name"] for p in r.get("parameters", [])]
            })
        return summaries
    except Exception as e:
        return [{"error": f"Failed to summarize artifact definitions: {str(e)}"}]


@mcp.tool()
async def get_artifact_details(artifact_name: str) -> dict:
    """
    Get detailed information about a specific artifact including its parameters and sources.

    Args:
        artifact_name: Full name of the artifact (e.g., 'Custom.Windows.ProcessTracker.PSList')

    Returns:
        Detailed artifact information including parameters, description, and sources.
    """
    vql = f"""
    SELECT name, description, parameters, sources, type
    FROM artifact_definitions()
    WHERE name = '{artifact_name}'
    """

    try:
        results = run_vql_query(vql)
        if results and len(results) > 0:
            artifact = results[0]
            return {
                "name": artifact.get("name"),
                "description": artifact.get("description"),
                "type": artifact.get("type"),
                "parameters": artifact.get("parameters", []),
                "sources": artifact.get("sources", [])
            }
        else:
            return {"error": f"Artifact '{artifact_name}' not found"}
    except Exception as e:
        return {"error": f"Failed to get artifact details: {str(e)}"}

@mcp.tool()
async def list_linux_artifacts() -> list[dict]:
    """
    Finds Availible Linux artifacts.

    """
    vql = """
    LET params(data) = SELECT name FROM data
    SELECT name, description, params(data=parameters) AS parameters
    FROM artifact_definitions()
    WHERE type =~ 'client' AND name =~ 'linux\\.'
    """

    def shorten(desc: str) -> str:
        return desc.strip().split(".")[0][:120].rstrip() + "..." if desc else ""

    try:
        results = run_vql_query(vql)
        summaries = []
        for r in results:
            summaries.append({
                "name": r["name"],
                "short_description": shorten(r.get("description", "")),
                "parameters": [p["name"] for p in r.get("parameters", [])]
            })
        return summaries
    except Exception as e:
        return [{"error": f"Failed to summarize artifact definitions: {str(e)}"}]


# ---------- File Browser & Collection Tools ----------

@mcp.tool()
async def vql_glob_files(
    client_id: str,
    glob_path: str,
    Fields: str = "*"
) -> str:
    """
    List files matching a glob pattern using VQL on the client.

    This tool executes a VQL query to list all files matching the specified glob pattern.
    Useful for browsing directories and selecting files to collect.

    Args:
        client_id: Velociraptor client ID.
        glob_path: Glob pattern to match files (e.g., "C:\\Users\\*\\*.txt", "/var/log/*.log")
        Fields: Comma-separated list of fields to return (default is '*').

    Returns:
        List of files matching the glob pattern with metadata (Name, Size, ModTime, etc.)
    """
    try:
        logger.info("=== MCP vql_glob_files called ===")
        logger.info(f"Client ID: {client_id}")
        logger.info(f"Glob Path (original): {glob_path}")

        # Use Custom.Artifact.TEST artifact
        artifact = "Custom.Artifact.TEST"

        # Escape backslashes for VQL string (\ -> \\)
        # Windows paths like C:\Users\* need to become C:\\Users\\*
        escaped_glob_path = glob_path.replace('\\', '\\\\')
        logger.info(f"Glob Path (escaped): {escaped_glob_path}")

        # Build parameters for the artifact
        parameters = f'GlobPath="{escaped_glob_path}"'
        logger.info(f"Parameters: {parameters}")

        # Start collection
        logger.info("Starting collection...")
        collection_result = await asyncio.to_thread(
            start_collection,
            client_id,
            artifact,
            parameters
        )

        if not collection_result:
            return json.dumps({"error": "Failed to start collection", "glob_path": glob_path})

        # start_collection returns a list, get first item
        if isinstance(collection_result, list) and len(collection_result) > 0:
            flow_id = collection_result[0].get('flow_id')
        elif isinstance(collection_result, dict):
            flow_id = collection_result.get('flow_id')
        else:
            return json.dumps({"error": "Invalid collection result format", "result": str(collection_result)})

        # Poll for flow completion before querying results
        max_wait = 30
        elapsed = 0
        while elapsed < max_wait:
            await asyncio.sleep(2)
            elapsed += 2
            status = await asyncio.to_thread(
                get_flow_status,
                client_id,
                flow_id,
                artifact
            )
            logger.info(f"vql_glob_files flow {flow_id} status: {status} (elapsed: {elapsed}s)")
            if status in ("FINISHED", "ERROR"):
                break

        # Get flow results
        results = await asyncio.to_thread(
            get_flow_results,
            client_id,
            flow_id,
            artifact,
            "*"
        )

        # results is already a list from get_flow_results
        if results and isinstance(results, list):
            return json.dumps(results)
        else:
            return json.dumps([])

    except Exception as e:
        import traceback
        error_details = {
            "error": str(e),
            "traceback": traceback.format_exc(),
            "glob_path": glob_path
        }
        return json.dumps(error_details)

@mcp.tool()
async def collect_files(
    client_id: str,
    file_paths: str,
    Root: str = "C:",
    Accessor: str = "auto",
    NTFS_CACHE_TIME: int = 1000000,
    UPLOAD_IS_RESUMABLE: str = "Y",
    MaxFileSize: int = 18446744073709551615
) -> str:
    """
    Collect and upload specific files from the client using Generic.Collectors.File artifact.

    This tool collects specified files from the client and uploads them to the Velociraptor server.
    Files can then be downloaded from the server.

    Args:
        client_id: Velociraptor client ID.
        file_paths: Comma-separated list of file paths or glob patterns to collect.
        Root: Root device/path to search. Default "C:" for Windows, use "/" for *NIX.
        Accessor: Accessor to use for file access. Default "auto", can be "ntfs", "file", etc.
        NTFS_CACHE_TIME: How often to flush the NTFS cache. Default 1000000.
        UPLOAD_IS_RESUMABLE: If "Y" uploads can be resumed if flow times out. Default "Y".
        MaxFileSize: Max size in bytes of individual files to collect. Default unlimited.

    Returns:
        Collection results including flow ID and uploaded file information.

    Reference: https://docs.velociraptor.app/artifact_references/pages/generic.collectors.file/
    """
    logger.info("=== MCP collect_files called ===")
    logger.info(f"Client ID: {client_id}")
    logger.info(f"File Paths: {file_paths}")
    logger.info(f"Root: {Root}")
    logger.info(f"Accessor: {Accessor}")

    # Linux/macOS (Root="/") requires "file" accessor, not "auto"
    if Root == "/" and Accessor == "auto":
        Accessor = "file"
        logger.info(f"Auto-corrected Accessor to 'file' for Linux/macOS (Root=/)")

    artifact = "Generic.Collectors.File"

    # Build CSV format for collectionSpec
    # NOTE: Globs must NOT have leading device (no C:, D:, etc.)
    # Remove drive letter from paths if present
    cleaned_paths = []
    for path in file_paths.split(","):
        path = path.strip()
        # Remove drive letter (C:, D:, etc.) if present
        if len(path) > 2 and path[1] == ':':
            path = path[2:]  # Remove "C:" part, e.g. "C:\Windows" -> "\Windows"
        # Remove only the FIRST leading slash/backslash if any
        if path.startswith('\\') or path.startswith('/'):
            path = path[1:]  # e.g. "\Windows\Temp" -> "Windows\Temp"
        # Escape backslashes for VQL string (\ -> \\)
        path = path.replace('\\', '\\\\')
        cleaned_paths.append(path)

    # Format: Glob header + paths (one per line)
    # Need to escape newlines for VQL string
    csv_paths_list = ["Glob"] + cleaned_paths
    csv_paths = "\\n".join(csv_paths_list)  # Use \\n for VQL string literal
    logger.info(f"CSV Paths (cleaned): {csv_paths}")

    # Build parameters with defaults from Velociraptor documentation
    param_parts = [f'collectionSpec="{csv_paths}"']

    # Always include parameters with their default values
    param_parts.append(f"Root='{Root}'")
    param_parts.append(f"Accessor='{Accessor}'")
    param_parts.append(f"NTFS_CACHE_TIME={NTFS_CACHE_TIME}")
    param_parts.append(f"UPLOAD_IS_RESUMABLE='{UPLOAD_IS_RESUMABLE}'")
    # Note: Do NOT pass MaxFileSize — the large int (18446744073709551615) gets
    # converted to scientific notation (1.8e+19) during VQL transport, which
    # causes int() to return 0 and the Size <= MaxFileSize filter rejects all files.
    # The artifact default is already unlimited.

    parameters = ", ".join(param_parts)
    logger.info(f"Parameters: {parameters}")

    try:
        # Use start_collection instead of realtime_collection for file uploads
        logger.info("Starting collection...")
        collection_result = await asyncio.to_thread(
            start_collection,
            client_id,
            artifact,
            parameters
        )

        logger.info(f"Collection result: {collection_result}")

        # Extract flow_id
        flow_id = None
        if isinstance(collection_result, list) and len(collection_result) > 0:
            flow_id = collection_result[0].get('flow_id')
        elif isinstance(collection_result, dict):
            flow_id = collection_result.get('flow_id')

        if not flow_id:
            error_msg = {"error": "Failed to get flow_id", "collection_result": str(collection_result)}
            logger.error(f"Error: {error_msg}")
            return json.dumps(error_msg)

        logger.info(f"Flow ID: {flow_id}")

        # Poll for flow completion (file uploads may take longer)
        max_wait = 60
        elapsed = 0
        flow_status = "RUNNING"
        while elapsed < max_wait:
            await asyncio.sleep(3)
            elapsed += 3
            flow_status = await asyncio.to_thread(
                get_flow_status,
                client_id,
                flow_id,
                artifact
            )
            logger.info(f"collect_files flow {flow_id} status: {flow_status} (elapsed: {elapsed}s)")
            if flow_status in ("FINISHED", "ERROR"):
                break

        # Get results from the Uploads source
        logger.info("Getting flow results from Generic.Collectors.File/Uploads...")
        results = await asyncio.to_thread(
            get_flow_results,
            client_id,
            flow_id,
            artifact + "/Uploads",  # Use /Uploads source for uploaded files
            "*"
        )

        logger.info(f"Results type: {type(results)}")
        logger.info(f"Results length: {len(results) if results else 0}")
        logger.info(f"Results preview: {str(results)[:1000] if results else 'None'}")

        # Add download links to results
        if results and isinstance(results, list):
            for item in results:
                if isinstance(item, dict):
                    # Generic.Collectors.File/Uploads returns SourceFile and DestinationFile
                    source_file = item.get('SourceFile', '')

                    if source_file:
                        # Build VFS path: clients/{client_id}/collections/{flow_id}/{artifact_name}/{source_file}
                        # VFS path format for uploaded files in Velociraptor
                        vfs_path = f"clients/{client_id}/collections/{flow_id}/uploads/{source_file}"

                        # Create download link for Velociraptor API
                        # Note: This needs to be proxied through your backend or use Velociraptor server URL
                        item['download_link'] = f"{VELOCIRAPTOR_API_URL}/api/download/{client_id}/{flow_id}/{source_file}"
                        item['vfs_path'] = vfs_path

                        logger.info(f"Added download link for {source_file}: {item['download_link']}")

        # Return response with flow_id and results
        response = {
            "flow_id": flow_id,
            "status": "success",
            "results": results if (results and isinstance(results, list)) else [],
            "message": f"Collected {len(results) if results else 0} files"
        }

        logger.info(f"Returning response with {len(results) if results else 0} files")
        return json.dumps(response)

    except Exception as e:
        logger.error(f"Error in collect_files: {e}")
        import traceback
        error_details = {
            "error": str(e),
            "traceback": traceback.format_exc()
        }
        return json.dumps(error_details)


@mcp.tool()
async def download_collected_file(
    client_id: str,
    flow_id: str,
    file_path: str
) -> str:
    """
    Download a collected file from Velociraptor VFS.

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID from the collection
        file_path: Path to the file on the client

    Returns:
        JSON with file data (base64 encoded) or error
    """
    try:
        logger.info(f"=== MCP download_collected_file called ===")
        logger.info(f"Client ID: {client_id}")
        logger.info(f"Flow ID: {flow_id}")
        logger.info(f"File Path: {file_path}")

        # Build VFS path for the uploaded file
        # Format: clients/{client_id}/collections/{flow_id}/uploads/...
        vfs_path = f"clients/{client_id}/collections/{flow_id}/uploads/{file_path}"
        logger.info(f"VFS Path: {vfs_path}")

        # Query to read file from VFS
        vql = f"""
        SELECT upload(file=read_file(filename="{vfs_path}", accessor="fs"), name="{file_path}") AS Content
        FROM scope()
        """

        logger.info(f"VQL Query: {vql}")

        # Execute VQL query
        results = await asyncio.to_thread(run_vql_query, vql)

        logger.info(f"Query results: {results}")

        if results and isinstance(results, list) and len(results) > 0:
            # Encode file content as base64
            import base64
            file_content = results[0].get('Content', b'')

            if isinstance(file_content, bytes):
                file_data_b64 = base64.b64encode(file_content).decode('utf-8')
            else:
                file_data_b64 = str(file_content)

            response = {
                "status": "success",
                "file_path": file_path,
                "file_data": file_data_b64,
                "size": len(file_content) if isinstance(file_content, bytes) else 0
            }

            return json.dumps(response)
        else:
            return json.dumps({"status": "error", "error": "File not found or empty"})

    except Exception as e:
        logger.error(f"Error downloading file: {e}")
        import traceback
        return json.dumps({
            "status": "error",
            "error": str(e),
            "traceback": traceback.format_exc()
        })


@mcp.tool()
async def check_flow_completion(
    client_id: str,
    flow_id: str
) -> str:
    """
    Check if a Velociraptor flow has completed (non-blocking, single check).

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID to check

    Returns:
        Flow status: completed, running, error, or unknown
    """
    from velociraptor_api import run_vql_query

    try:
        logger.info(f"Checking flow {flow_id} completion status")

        # Check for flow completion using flow_logs
        completion_vql = f"""
        SELECT message
        FROM flow_logs(client_id='{client_id}', flow_id='{flow_id}')
        WHERE message =~ 'is done after'
        ORDER BY timestamp DESC
        LIMIT 1
        """

        results = await asyncio.to_thread(run_vql_query, completion_vql)

        if results and len(results) > 0:
            # Flow completed!
            message = results[0].get('message', '')
            logger.info(f"Flow {flow_id} completed: {message}")

            # Get final stats
            stats_vql = f"""
            SELECT create_time, active_time, total_uploaded_bytes, total_expected_uploaded_bytes
            FROM flows(client_id='{client_id}', flow_id='{flow_id}')
            """
            stats = await asyncio.to_thread(run_vql_query, stats_vql)
            flow_stats = stats[0] if stats and len(stats) > 0 else {}

            return json.dumps({
                "status": "completed",
                "flow_id": flow_id,
                "completion_message": message,
                "total_uploaded_bytes": flow_stats.get('total_uploaded_bytes', 0),
                "total_expected_uploaded_bytes": flow_stats.get('total_expected_uploaded_bytes', 0)
            })

        # Check for errors
        error_vql = f"""
        SELECT message
        FROM flow_logs(client_id='{client_id}', flow_id='{flow_id}')
        WHERE message =~ 'Error|Failed|Cancelled'
        ORDER BY timestamp DESC
        LIMIT 1
        """

        error_results = await asyncio.to_thread(run_vql_query, error_vql)
        if error_results and len(error_results) > 0:
            error_msg = error_results[0].get('message', '')
            return json.dumps({
                "status": "error",
                "flow_id": flow_id,
                "error": error_msg
            })

        # Still running
        stats_vql = f"""
        SELECT total_uploaded_bytes
        FROM flows(client_id='{client_id}', flow_id='{flow_id}')
        """
        stats = await asyncio.to_thread(run_vql_query, stats_vql)
        uploaded = stats[0].get('total_uploaded_bytes', 0) if stats and len(stats) > 0 else 0

        return json.dumps({
            "status": "running",
            "flow_id": flow_id,
            "total_uploaded_bytes": uploaded
        })

    except Exception as e:
        logger.error(f"Error checking flow completion: {e}")
        return json.dumps({
            "status": "unknown",
            "flow_id": flow_id,
            "error": str(e)
        })


@mcp.tool()
async def wait_for_flow(
    client_id: str,
    flow_id: str,
    timeout: int = 600
) -> str:
    """
    Wait for a Velociraptor flow to complete.

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID to wait for
        timeout: Maximum time to wait in seconds (default: 600 = 10 minutes)

    Returns:
        Flow completion status and information
    """
    from velociraptor_api import run_vql_query
    import time

    logger.info(f"Waiting for flow {flow_id} to complete (timeout: {timeout}s)")

    # Use VQL to monitor flow completion
    # We'll use flow_logs to check for completion message
    vql = f"""
    SELECT * FROM watch_monitoring(
        artifact='System.Flow.Completion'
    )
    WHERE Flow.session_id = '{flow_id}'
    LIMIT 1
    """

    start_time = time.time()
    poll_interval = 5  # Check every 5 seconds

    try:
        while (time.time() - start_time) < timeout:
            # Check for flow completion using flow_logs
            completion_vql = f"""
            SELECT message
            FROM flow_logs(client_id='{client_id}', flow_id='{flow_id}')
            WHERE message =~ 'is done after'
            ORDER BY timestamp DESC
            LIMIT 1
            """

            results = await asyncio.to_thread(run_vql_query, completion_vql)

            if results and len(results) > 0:
                # Flow completed!
                message = results[0].get('message', '')
                logger.info(f"Flow {flow_id} completed: {message}")

                # Get final stats
                stats_vql = f"""
                SELECT create_time, active_time, total_uploaded_bytes, total_expected_uploaded_bytes
                FROM flows(client_id='{client_id}', flow_id='{flow_id}')
                """
                stats = await asyncio.to_thread(run_vql_query, stats_vql)
                flow_stats = stats[0] if stats and len(stats) > 0 else {}

                return json.dumps({
                    "status": "completed",
                    "flow_id": flow_id,
                    "state": "FINISHED",
                    "completion_message": message,
                    "total_uploaded_bytes": flow_stats.get('total_uploaded_bytes', 0),
                    "total_expected_uploaded_bytes": flow_stats.get('total_expected_uploaded_bytes', 0),
                    "create_time": str(flow_stats.get('create_time', '')),
                    "active_time": str(flow_stats.get('active_time', ''))
                })

            # Check for errors
            error_vql = f"""
            SELECT message
            FROM flow_logs(client_id='{client_id}', flow_id='{flow_id}')
            WHERE message =~ 'Error|Failed|Cancelled'
            ORDER BY timestamp DESC
            LIMIT 1
            """

            error_results = await asyncio.to_thread(run_vql_query, error_vql)
            if error_results and len(error_results) > 0:
                error_msg = error_results[0].get('message', '')
                logger.error(f"Flow {flow_id} error: {error_msg}")
                return json.dumps({
                    "status": "failed",
                    "flow_id": flow_id,
                    "state": "ERROR",
                    "error": error_msg
                })

            # Log progress
            stats_vql = f"""
            SELECT total_uploaded_bytes
            FROM flows(client_id='{client_id}', flow_id='{flow_id}')
            """
            stats = await asyncio.to_thread(run_vql_query, stats_vql)
            if stats and len(stats) > 0:
                uploaded = stats[0].get('total_uploaded_bytes', 0)
                logger.info(f"Flow {flow_id} still running, uploaded: {uploaded} bytes")

            # Wait before next check
            await asyncio.sleep(poll_interval)

        # Timeout reached
        logger.warning(f"Timeout waiting for flow {flow_id}")
        return json.dumps({
            "status": "timeout",
            "flow_id": flow_id,
            "error": f"Flow did not complete within {timeout} seconds"
        })

    except Exception as e:
        logger.error(f"Error waiting for flow: {e}")
        return json.dumps({
            "status": "error",
            "flow_id": flow_id,
            "error": str(e)
        })


@mcp.tool()
async def create_flow_download_pack(
    client_id: str,
    flow_id: str,
    wait: bool = True,
    password: str = "",
    format: str = "zip",
    name: str = ""
) -> str:
    """
    Create a download pack (ZIP file) for a completed flow's collected artifacts.

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID from the collection
        wait: Wait for download pack creation to complete (default: True)
        password: Optional password to encrypt the ZIP file
        format: Format of the download pack (default: "zip")
        name: Optional custom name for the download pack

    Returns:
        Download pack information including file path and VFS path
    """
    from velociraptor_api import run_vql_query

    params = []
    if wait:
        params.append("wait=TRUE")
    if password:
        params.append(f"password='{password}'")
    if format:
        params.append(f"format='{format}'")
    if name:
        params.append(f"name='{name}'")

    params_str = ", ".join(params) if params else ""

    vql = f"""
    SELECT * FROM create_flow_download(
        client_id='{client_id}',
        flow_id='{flow_id}'{', ' + params_str if params_str else ''}
    )
    """

    logger.info(f"Creating download pack with VQL: {vql}")

    try:
        results = await asyncio.to_thread(run_vql_query, vql)
        logger.info(f"Download pack creation results: {results}")
        return json.dumps(results)
    except Exception as e:
        logger.error(f"Error creating download pack: {e}")
        return json.dumps({"error": str(e)})


@mcp.tool()
async def get_startup_items(
    client_id: str,
    also_upload: bool = False
) -> str:
    """
    Get Windows startup items including registry run keys and startup folders.

    This tool enumerates applications that automatically start on Windows boot by:
    - Scanning registry "Run" keys
    - Checking startup folders
    - Determining if items are enabled or disabled

    Args:
        client_id: Velociraptor client ID
        also_upload: If True, upload startup files for analysis (default: False)

    Returns:
        JSON array of startup items with Name, OSPath, Details, Enabled status
    """
    try:
        logger.info("=== MCP get_startup_items called ===")
        logger.info(f"Client ID: {client_id}")
        logger.info(f"Also Upload: {also_upload}")

        artifact = "Windows.Sys.StartupItems"

        # Build parameters
        parameters = f'AlsoUpload="{str(also_upload).upper()}"'
        logger.info(f"Parameters: {parameters}")

        # Start collection
        logger.info("Starting collection...")
        collection_result = await asyncio.to_thread(
            start_collection,
            client_id,
            artifact,
            parameters
        )

        logger.info(f"Collection result: {collection_result}")

        # Extract flow_id
        flow_id = None
        if isinstance(collection_result, list) and len(collection_result) > 0:
            flow_id = collection_result[0].get('flow_id')
        elif isinstance(collection_result, dict):
            flow_id = collection_result.get('flow_id')

        if not flow_id:
            error_msg = {"error": "Failed to get flow_id", "collection_result": str(collection_result)}
            logger.error(f"Error: {error_msg}")
            return json.dumps(error_msg)

        logger.info(f"Flow ID: {flow_id}")

        # Wait for collection to complete
        logger.info("Waiting 3 seconds for collection...")
        await asyncio.sleep(3)

        # Get results
        logger.info("Getting flow results...")
        results = await asyncio.to_thread(
            get_flow_results,
            client_id,
            flow_id,
            artifact,
            "*"
        )

        logger.info(f"Results type: {type(results)}")
        logger.info(f"Results length: {len(results) if results else 0}")

        if results and isinstance(results, list):
            return json.dumps(results)
        else:
            return json.dumps([])

    except Exception as e:
        logger.error(f"Error in get_startup_items: {e}")
        import traceback
        return json.dumps({
            "error": str(e),
            "traceback": traceback.format_exc()
        })


# ============== Notebook Management Tools (Read-Only via VQL) ==============

@mcp.tool()
async def list_notebooks() -> str:
    """
    List all Velociraptor notebooks using VQL.

    Returns notebooks with metadata including:
    - notebook_id: Unique identifier
    - name: Notebook name
    - description: Notebook description
    - creator: Username who created it
    - created_time: Creation timestamp
    - modified_time: Last modified timestamp
    - collaborators: List of users with access

    Returns:
        JSON array of notebooks

    Example:
        [
            {
                "notebook_id": "N.F.ABC123",
                "name": "Incident Response 2024-01",
                "description": "Investigation notes",
                "creator": "analyst@company.com",
                "created_time": 1704067200,
                "modified_time": 1704153600
            }
        ]
    """
    try:
        logger.info("=== MCP list_notebooks called ===")

        # VQL query to list all notebooks
        vql_query = """
        SELECT notebook_id, name, description, creator,
               created_time, modified_time, collaborators
        FROM notebooks()
        ORDER BY modified_time DESC
        """

        logger.info(f"Running VQL: {vql_query[:100]}...")

        # Run VQL query using run_vql_query helper
        results = await asyncio.to_thread(
            run_vql_query,
            vql_query
        )

        logger.info(f"Found {len(results) if results else 0} notebooks")

        if results and isinstance(results, list):
            return json.dumps(results)
        else:
            return json.dumps([])

    except Exception as e:
        logger.error(f"Error in list_notebooks: {e}")
        import traceback
        return json.dumps({
            "error": str(e),
            "traceback": traceback.format_exc()
        })


@mcp.tool()
async def get_notebook(notebook_id: str) -> str:
    """
    Get complete notebook including metadata and all cells using VQL.

    Args:
        notebook_id: Notebook identifier (e.g., "N.F.ABC123")

    Returns:
        JSON with notebook metadata and cells:
        {
            "metadata": {...notebook info...},
            "cells": [
                {
                    "cell_id": "C.1",
                    "type": "markdown" or "vql",
                    "input": "cell content",
                    "output": "cell results (for VQL)",
                    "timestamp": 1704067200
                }
            ]
        }

    Example:
        {
            "metadata": {
                "notebook_id": "N.F.ABC123",
                "name": "IR Investigation"
            },
            "cells": [...]
        }
    """
    try:
        logger.info(f"=== MCP get_notebook called ===")
        logger.info(f"Notebook ID: {notebook_id}")

        # Get notebook metadata
        # Try with notebook_id parameter first (0.76.x), fallback to WHERE filter
        vql_metadata = f"""
        SELECT *
        FROM notebooks(notebook_id='{notebook_id}')
        """

        # Get notebook cells (use SELECT * for compatibility across versions)
        vql_cells = f"""
        SELECT *
        FROM notebook_cells(notebook_id='{notebook_id}')
        """

        logger.info("Getting notebook metadata...")
        metadata = await asyncio.to_thread(run_vql_query, vql_metadata)

        logger.info("Getting notebook cells...")
        cells = await asyncio.to_thread(run_vql_query, vql_cells)

        result = {
            "metadata": metadata[0] if metadata and len(metadata) > 0 else None,
            "cells": cells if cells else []
        }

        logger.info(f"Notebook retrieved: {len(cells) if cells else 0} cells")

        return json.dumps(result)

    except Exception as e:
        logger.error(f"Error in get_notebook: {e}")
        import traceback
        return json.dumps({
            "error": str(e),
            "traceback": traceback.format_exc()
        })


@mcp.tool()
async def get_notebook_cell(
    notebook_id: str,
    cell_id: str
) -> str:
    """
    Get a specific cell from a notebook using VQL.

    Args:
        notebook_id: Notebook identifier
        cell_id: Cell identifier (e.g., "C.1")

    Returns:
        JSON with cell data:
        {
            "cell_id": "C.1",
            "type": "markdown" or "vql",
            "input": "cell content",
            "output": "results (for VQL cells)",
            "timestamp": 1704067200
        }
    """
    try:
        logger.info(f"=== MCP get_notebook_cell called ===")
        logger.info(f"Notebook ID: {notebook_id}, Cell ID: {cell_id}")

        vql_query = f"""
        SELECT *
        FROM notebook_cells(notebook_id='{notebook_id}')
        WHERE cell_id = '{cell_id}'
        """

        results = await asyncio.to_thread(run_vql_query, vql_query)

        if results and len(results) > 0:
            logger.info(f"Cell retrieved: {results[0].get('type')}")
            return json.dumps(results[0])
        else:
            logger.warning(f"Cell not found: {cell_id}")
            return json.dumps({"error": "Cell not found"})

    except Exception as e:
        logger.error(f"Error in get_notebook_cell: {e}")
        import traceback
        return json.dumps({
            "error": str(e),
            "traceback": traceback.format_exc()
        })


@mcp.tool()
async def search_notebooks(
    query: str,
    search_cells: bool = False
) -> str:
    """
    Search for notebooks by name, description, or cell content using VQL.

    Args:
        query: Search term (regex pattern)
        search_cells: If True, also search within cell content (default: False)

    Returns:
        JSON array of matching notebooks

    Example:
        [
            {
                "notebook_id": "N.F.ABC123",
                "name": "Ransomware Investigation",
                "description": "...",
                "creator": "analyst@company.com"
            }
        ]
    """
    try:
        logger.info(f"=== MCP search_notebooks called ===")
        logger.info(f"Query: {query}, Search cells: {search_cells}")

        if search_cells:
            # Search in both notebook metadata and cells
            vql_query = f"""
            SELECT DISTINCT notebook_id, name, description, creator
            FROM notebooks()
            WHERE name =~ '{query}'
               OR description =~ '{query}'
               OR notebook_id IN (
                   SELECT notebook_id
                   FROM notebook_cells()
                   WHERE input =~ '{query}'
               )
            """
        else:
            # Search only in notebook metadata
            vql_query = f"""
            SELECT notebook_id, name, description, creator
            FROM notebooks()
            WHERE name =~ '{query}'
               OR description =~ '{query}'
            """

        results = await asyncio.to_thread(run_vql_query, vql_query)

        logger.info(f"Found {len(results) if results else 0} matching notebooks")

        if results and isinstance(results, list):
            return json.dumps(results)
        else:
            return json.dumps([])

    except Exception as e:
        logger.error(f"Error in search_notebooks: {e}")
        import traceback
        return json.dumps({
            "error": str(e),
            "traceback": traceback.format_exc()
        })


@mcp.tool()
async def export_notebook_markdown(notebook_id: str) -> str:
    """
    Export notebook as Markdown format using VQL.

    Args:
        notebook_id: Notebook identifier

    Returns:
        JSON with markdown content:
        {
            "notebook_id": "N.F.ABC123",
            "markdown": "# Notebook Title\\n\\n..."
        }

    The markdown includes:
    - Notebook metadata (title, creator, dates)
    - All cells (markdown and VQL with results)
    - Proper formatting and separators
    """
    try:
        logger.info(f"=== MCP export_notebook_markdown called ===")
        logger.info(f"Notebook ID: {notebook_id}")

        # Get complete notebook
        notebook_json = await get_notebook(notebook_id)
        notebook_data = json.loads(notebook_json)

        if "error" in notebook_data:
            return notebook_json

        metadata = notebook_data.get("metadata")
        cells = notebook_data.get("cells", [])

        if not metadata:
            return json.dumps({"error": "Notebook not found"})

        # Build markdown
        from datetime import datetime

        def safe_timestamp(ts):
            """Convert Velociraptor timestamp (may be seconds or microseconds) to datetime string."""
            try:
                if not ts or ts == 0:
                    return 'N/A'
                ts = float(ts)
                # If timestamp looks like microseconds (> year 2100 in seconds), convert
                if ts > 4102444800:
                    ts = ts / 1000000
                return datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')
            except (ValueError, OSError, OverflowError):
                return str(ts)

        markdown = f"""# {metadata.get('name', 'Untitled Notebook')}

**Created by**: {metadata.get('creator', 'Unknown')}
**Date**: {safe_timestamp(metadata.get('created_time', 0))}
**Last Modified**: {safe_timestamp(metadata.get('modified_time', 0))}

## Description

{metadata.get('description', 'No description')}

---

"""

        # Add cells — field names vary across Velociraptor versions
        for i, cell in enumerate(cells):
            cell_type = cell.get('type', cell.get('Type', 'unknown'))
            cell_input = cell.get('input', cell.get('Input', cell.get('data', '')))
            cell_output = cell.get('output', cell.get('Output', ''))

            if cell_type in ('markdown', 'Markdown'):
                markdown += (cell_input or '') + "\n\n"
            elif cell_type in ('vql', 'VQL', 'vql_v2'):
                markdown += f"### VQL Query {i+1}\n\n"
                markdown += f"```sql\n{cell_input or ''}\n```\n\n"

                if cell_output:
                    output_str = str(cell_output)
                    if len(output_str) > 500:
                        output_str = output_str[:500] + "..."
                    markdown += f"**Results:**\n\n```json\n{output_str}\n```\n\n"

            markdown += "---\n\n"

        # Add footer
        markdown += f"\n*Exported from Velociraptor Notebook at {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n"

        logger.info(f"Markdown export completed: {len(markdown)} characters")

        return json.dumps({
            "notebook_id": notebook_id,
            "markdown": markdown,
            "length": len(markdown)
        })

    except Exception as e:
        logger.error(f"Error in export_notebook_markdown: {e}")
        import traceback
        return json.dumps({
            "error": str(e),
            "traceback": traceback.format_exc()
        })


if __name__ == "__main__":
    # Note: FastMCP doesn't support HTTP/SSE mode natively
    # For concurrent access, use the Direct gRPC endpoints in velociraptor_api.py
    # which bypass MCP entirely for Memory/Disk/Client Info operations

    import sys
    print("🚀 Starting MCP stdio Server...", file=sys.stderr)
    print("   Mode: stdio (for Triage Analysis tools)", file=sys.stderr)
    print(file=sys.stderr)
    print("💡 Tips:", file=sys.stderr)
    print("   - Memory/Disk/Client Info APIs use Direct gRPC (non-blocking)", file=sys.stderr)
    print("   - Only Triage Analysis uses this MCP server", file=sys.stderr)
    print("   - Run via: npx supergateway --mcp 'python mcp_velociraptor_bridge.py' --port 8800", file=sys.stderr)
    print(file=sys.stderr)

    mcp.run()
