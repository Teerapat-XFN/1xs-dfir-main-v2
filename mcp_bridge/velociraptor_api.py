import yaml, grpc, json
import logging
from pyvelociraptor import api_pb2, api_pb2_grpc
from velociraptor_api import *

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

stub = None

def init_stub(config_path):
    global stub
    config = yaml.safe_load(open(config_path))
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf-8"),
        private_key=config["client_private_key"].encode("utf-8"),
        certificate_chain=config["client_cert"].encode("utf-8")
    )
    channel_opts = (('grpc.ssl_target_name_override', "VelociraptorServer"),)
    channel = grpc.secure_channel(config["api_connection_string"], creds, options=channel_opts)
    stub = api_pb2_grpc.APIStub(channel)


def run_vql_query(vql: str, timeout: int = 1800):
    if stub is None:
        raise RuntimeError("Stub not initialized. Call init_stub() first.")
    request = api_pb2.VQLCollectorArgs(Query=[api_pb2.VQLRequest(VQL=vql)])
    results = []
    # Commented out debug print to prevent SSE parsing errors
    # print(request)

    for resp in stub.Query(request, timeout=timeout):
        if hasattr(resp, "error") and resp.error:
            raise RuntimeError(f"Velociraptor API error: {resp.error}")
        if hasattr(resp, "Response") and resp.Response:
            results.extend(json.loads(resp.Response))
    return results


def find_client_info(hostname: str) -> dict:
    # Use case-insensitive regex search with (?i) flag
    vql = (
        f"SELECT client_id,"
        "timestamp(epoch=first_seen_at) as FirstSeen,"
        "timestamp(epoch=last_seen_at) as LastSeen,"
        "os_info.hostname as Hostname,"
        "os_info.fqdn as Fqdn,"
        "os_info.system as OSType,"
        "os_info.release as OS,"
        "os_info.machine as Machine,"
        "agent_information.version as AgentVersion,"
        "last_ip as LastIP "
        f"FROM clients() WHERE os_info.hostname =~ '(?i)^{hostname}$' OR os_info.fqdn =~ '(?i)^{hostname}$' ORDER BY LastSeen DESC LIMIT 1"
        )

    result = run_vql_query(vql)
    if not result:
        return None
    return result[0]


def realtime_collection(client_id: str, artifact: str, parameters: str = "", fields: str = "*", result_scope: str = "", include_flow_id: bool = False, timeout: int = 600, max_rows: int = 10000, max_bytes: int = 107374182400) -> str:
    """
    Run a realtime collection and wait for completion.

    Args:
        client_id: Velociraptor client ID
        artifact: Artifact name to collect
        parameters: VQL parameters for the artifact
        fields: Fields to select from results (default: "*")
        result_scope: Optional source/scope within the artifact
        include_flow_id: If True, include flow_id in the results (useful for download pack creation)
        max_bytes: Per-flow upload byte limit. Default 100 GB to support memory
            dumps and large file uploads. Velociraptor's own default is only
            1 GiB which is too small for memory acquisition (e.g. AVML).
            NOTE: The VQL `collect_client()` parameter is `max_bytes`, NOT
            `max_upload_bytes` (that latter name is the gRPC FlowRequest
            field).

    Returns:
        Collection results
    """
    limit_clause = f" LIMIT {max_rows}" if max_rows > 0 else ""
    if include_flow_id:
        vql = (
            f"LET collection <= collect_client(urgent='TRUE',client_id='{client_id}', artifacts='{artifact}', max_bytes={max_bytes}, env=dict({parameters})) "
            f"LET get_monitoring = SELECT * FROM watch_monitoring(artifact='System.Flow.Completion') WHERE FlowId = collection.flow_id LIMIT 1 "
            f"LET get_results = SELECT *, collection.flow_id AS flow_id FROM source(client_id=collection.request.client_id, flow_id=collection.flow_id,artifact='{artifact}{result_scope}') "
            f"SELECT {fields}, flow_id FROM foreach(row= get_monitoring ,query= get_results){limit_clause} "
        )
    else:
        vql = (
            f"LET collection <= collect_client(urgent='TRUE',client_id='{client_id}', artifacts='{artifact}', max_bytes={max_bytes}, env=dict({parameters})) "
            f"LET get_monitoring = SELECT * FROM watch_monitoring(artifact='System.Flow.Completion') WHERE FlowId = collection.flow_id LIMIT 1 "
            f"LET get_results = SELECT * FROM source(client_id=collection.request.client_id, flow_id=collection.flow_id,artifact='{artifact}{result_scope}') "
            f"SELECT {fields} FROM foreach(row= get_monitoring ,query= get_results){limit_clause} "
        )

    logger.info(f"VQL Query in realtime_collection: {vql}")
    try:
        results = run_vql_query(vql, timeout=timeout)
    except Exception as e:
        return f"Error starting collection: {e}"

    # MCP tools expect string return — serialize list to JSON
    if isinstance(results, (list, dict)):
        return json.dumps(results, default=str)
    return results

def start_collection(client_id: str, artifact: str, parameters: str = "", timeout: int = 600):
    # NOTE: VQL collect_client() uses `max_bytes` (not `max_upload_bytes`).
    # 107374182400 = 100 GB upload limit per flow.
    vql = (
        f"LET collection <= collect_client(urgent='TRUE',client_id='{client_id}', artifacts='{artifact}', "
        f"timeout={timeout}, max_bytes=107374182400, env=dict({parameters})) "
        f" SELECT flow_id,request.artifacts as artifacts,request.specs[0] as specs FROM foreach(row= collection) "
        )

    logger.info(f"VQL Query in start_collection: {vql}")

    try:
        results = run_vql_query(vql)
        logger.info(f"start_collection results: {results}")
        return results
    except Exception as e:
        logger.error(f"Error in start_collection: {e}")
        return f"Error starting collection: {e}"


def get_flow_status(client_id: str, flow_id: str, artifact: str) -> str:
    """
    Check flow completion status.
    Velociraptor flows() returns numeric state:
      0=UNSET, 1=RUNNING, 2=FINISHED, 3=ERROR, 4=ARCHIVED
    We normalize to string: "RUNNING", "FINISHED", "ERROR"
    """
    vql = (
        f"SELECT state FROM flows(client_id='{client_id}', flow_id='{flow_id}') LIMIT 1"
    )

    try:
        results = run_vql_query(vql)
    except Exception as e:
        logger.error(f"Error checking flow status: {e}")
        return f"Error checking flow status: {e}"

    if results and isinstance(results, list) and len(results) > 0:
        raw_state = results[0].get("state")
        logger.info(f"Flow {flow_id} raw state: {raw_state} (type: {type(raw_state).__name__})")

        # Handle numeric enum values from Velociraptor protobuf
        state_map = {0: "UNSET", 1: "RUNNING", 2: "FINISHED", 3: "ERROR", 4: "ARCHIVED"}
        if isinstance(raw_state, (int, float)):
            return state_map.get(int(raw_state), "RUNNING")
        # Handle string values
        if isinstance(raw_state, str):
            return raw_state.upper()

    return "RUNNING"


def get_flow_results(client_id: str, flow_id: str, artifact: str, fields: str = "*", max_rows: int = 10000):
    limit_clause = f" LIMIT {max_rows}" if max_rows > 0 else ""
    vql = (
        f"SELECT {fields} FROM source(client_id='{client_id}', flow_id='{flow_id}',artifact='{artifact}'){limit_clause} "
    )

    try:
        results = run_vql_query(vql)
        return results
    except Exception as e:
        return f"Error getting flow results: {e}"


def poll_collection(client_id: str, artifact: str, parameters: str = "", fields: str = "*", result_scope: str = "", timeout: int = 600, poll_interval: int = 10) -> str:
    """
    Start a collection and poll for completion instead of using watch_monitoring.
    This avoids gRPC stream hanging issues with long-running artifacts like Yara scans.

    Args:
        client_id: Velociraptor client ID
        artifact: Artifact name to collect
        parameters: VQL parameters for the artifact
        fields: Fields to select from results (default: "*")
        result_scope: Optional source/scope within the artifact
        timeout: Maximum time to wait for completion in seconds (default: 600)
        poll_interval: Seconds between status checks (default: 10)

    Returns:
        Collection results as JSON string
    """
    import time

    # Step 1: Start the collection
    start_result = start_collection(client_id, artifact, parameters, timeout=timeout)
    if isinstance(start_result, str) and start_result.startswith("Error"):
        return start_result

    # Extract flow_id from start_collection result
    flow_id = None
    if isinstance(start_result, list) and len(start_result) > 0:
        flow_id = start_result[0].get("flow_id")
    elif isinstance(start_result, dict):
        flow_id = start_result.get("flow_id")

    if not flow_id:
        return f"Error: Could not extract flow_id from collection start result: {start_result}"

    logger.info(f"Collection started with flow_id: {flow_id}, polling for completion...")

    # Step 2: Poll for completion
    # Velociraptor flow states: RUNNING, FINISHED, ERROR
    elapsed = 0
    while elapsed < timeout:
        status = get_flow_status(client_id, flow_id, artifact)
        if status == "FINISHED":
            logger.info(f"Flow {flow_id} completed after {elapsed}s")
            break
        if status == "ERROR":
            logger.error(f"Flow {flow_id} ended with ERROR after {elapsed}s")
            return f"Error: Flow {flow_id} ended with error state"
        if status.startswith("Error"):
            logger.error(f"Error polling flow status: {status}")
            return status
        logger.info(f"Flow {flow_id} state={status}, still running... ({elapsed}s elapsed)")
        time.sleep(poll_interval)
        elapsed += poll_interval
    else:
        return f"Error: Collection timed out after {timeout}s (flow_id: {flow_id})"

    # Step 3: Get results
    full_artifact = f"{artifact}{result_scope}"
    results = get_flow_results(client_id, flow_id, full_artifact, fields)

    if isinstance(results, str) and results.startswith("Error"):
        return results

    if isinstance(results, (list, dict)):
        return json.dumps(results, default=str)
    return results


def list_available_clients() -> list:
    """
    Query all available clients from Velociraptor and return a list with client details including online status.
    Only returns clients that are online (last seen within 5 minutes).

    Returns:
        List of client dictionaries with client_id, hostname, os_type, last_seen_at, and ping time.
    """
    import time
    logger.debug("list_available_clients() called - ONLINE CLIENTS ONLY (5 minutes)")

    # Use VQL WHERE clause like Memory/Disk Collection
    # last_seen_at is in microseconds, now() returns seconds
    # Filter: clients seen within last 5 minutes (300 seconds)
    online_seconds = 300  # 5 minutes
    vql = f"""
    SELECT client_id, os_info, last_seen_at, ping
    FROM clients()
    WHERE last_seen_at > (now() - {online_seconds}) * 1000000
    """
    logger.debug(f"Running VQL with WHERE clause (online within {online_seconds} seconds)")
    results = run_vql_query(vql)
    logger.debug(f"Got {len(results)} online results from VQL")

    clients = []
    for r in results:
        hostname = r.get("os_info", {}).get("hostname", "")
        os_type = r.get("os_info", {}).get("system", "").lower()
        client_id = r.get("client_id", "")
        last_seen_at = r.get("last_seen_at", 0)  # Unix timestamp in nanoseconds, default to 0
        ping = r.get("ping", 0)  # Ping time in nanoseconds, default to 0

        if hostname and client_id:
            # Convert nanoseconds/microseconds to seconds/milliseconds, handle None/0 safely
            last_seen_seconds = 0
            if last_seen_at and isinstance(last_seen_at, (int, float)) and last_seen_at > 0:
                # last_seen_at is in microseconds (from VQL)
                last_seen_seconds = last_seen_at / 1000000

            ping_ms = 0
            if ping and isinstance(ping, (int, float)) and ping > 0:
                ping_ms = ping / 1000000

            # VQL already filtered online clients, so just add them all
            clients.append({
                "client_id": client_id,
                "hostname": hostname,
                "os_type": os_type,
                "last_seen_at": last_seen_seconds,
                "ping": ping_ms
            })
            logger.debug(f"Client {hostname} is online")

    logger.debug(f"Returning {len(clients)} online clients")
    return clients
