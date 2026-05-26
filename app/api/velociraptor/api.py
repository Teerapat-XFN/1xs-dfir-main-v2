# -*- coding: utf-8 -*-
# velociraptor_api.py
from fastapi import FastAPI, HTTPException, BackgroundTasks, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
import json
import os
import logging
from datetime import datetime
import asyncio
from app.api.velociraptor.agent import analyze
from app.api.velociraptor import memory_collection as memory_collection_api
from app.api.velociraptor import forensic_triage as forensic_triage_collection_api
from concurrent.futures import ThreadPoolExecutor, TimeoutError
import requests
import threading
import time

from app.auth import auth
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.utils.collection_ownership import (
    get_optional_local_user,
    record_collection_owner,
    register_pending_collection_owner,
)
from sqlalchemy.ext.asyncio import AsyncSession

# Ensure Python uses the system timezone (TZ env) for logging timestamps
import time as _time
if hasattr(_time, 'tzset'):
    _time.tzset()

# ตั้งค่า logging
_log_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'logs')
_log_handlers = [logging.StreamHandler()]
try:
    os.makedirs(_log_dir, exist_ok=True)
    from logging.handlers import RotatingFileHandler
    _log_handlers.append(
        RotatingFileHandler(
            os.path.join(_log_dir, 'velociraptor_api.log'),
            maxBytes=10 * 1024 * 1024,  # 10 MB
            backupCount=5,
            encoding='utf-8',
        )
    )
except (PermissionError, OSError):
    pass  # fallback to stdout only

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=_log_handlers,
)
logger = logging.getLogger(__name__)

app = FastAPI(title="Velociraptor Triage Analysis API", version="1.0.0")

# เพิ่ม CORS middleware
app.add_middleware(
    CORSMiddleware,
    # allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Memory Collection API Router
app.include_router(memory_collection_api.router)

# Include Forensic Triage Collection API Router
app.include_router(forensic_triage_collection_api.router)

# Include Dashboard API Router
from app.api.velociraptor import dashboard as dashboard_api
app.include_router(dashboard_api.router)

# Include Dashboard Analytics API Router
from app.api.velociraptor import dashboard_analytics as dashboard_analytics_api
app.include_router(dashboard_analytics_api.router)

# Include Artifact Management API Router
from app.api.velociraptor import artifact_management as artifact_management_api
app.include_router(artifact_management_api.router)

# Include Full Disk Image API Router
from app.api.velociraptor import disk_image as disk_image_api
app.include_router(disk_image_api.router)

# Include Import Collection API Router
from app.api.velociraptor import import_collection as import_collection_api
app.include_router(import_collection_api.router)

# Include Offline Analysis API Router
from app.api.velociraptor import offline_analysis as offline_analysis_api
app.include_router(offline_analysis_api.router)

# Include Linux Offline Analysis API Router
from app.api.velociraptor import offline_analysis_linux as offline_analysis_linux_api
app.include_router(offline_analysis_linux_api.router)

# Include Tool Analytics API Router
from app.api.velociraptor import tool_analytics as tool_analytics_api
app.include_router(tool_analytics_api.router)

# Include Organization Management API Router
from app.api.velociraptor import org_management as org_management_api
app.include_router(org_management_api.router)

# Include Security Integrations API Router
from app.api.velociraptor import integrations as integrations_api
app.include_router(integrations_api.router)

# Include Local Authentication API Router (login + user management)
from app.api import auth_router as local_auth_router
app.include_router(local_auth_router.router)

from app.api import organizations as organizations_api
app.include_router(organizations_api.router)


@app.on_event("startup")
async def create_db_tables():
    """Auto-create PostgreSQL tables on startup if they don't exist."""
    try:
        from app.database import engine, AsyncSessionLocal
        from onexsec_core_db.models.base import Base
        # Ensure DFIR models are imported so metadata knows about them
        import onexsec_core_db.models.dfir.triage_analysis  # noqa: F401
        import app.api.velociraptor.integrations  # noqa: F401
        # Local auth user model — registers dfir_local_users table
        import app.models.user  # noqa: F401
        import app.models.import_collection  # noqa: F401
        import app.models.shell_history  # noqa: F401
        import app.models.organization  # noqa: F401
        import app.models.collection_ownership  # noqa: F401
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

            # Auto-migrate: add missing columns to existing tables.
            # SQLAlchemy create_all only creates NEW tables, it won't ALTER
            # existing ones. This lightweight migration adds columns that were
            # introduced after the initial schema.
            await conn.execute(
                __import__('sqlalchemy').text(
                    "ALTER TABLE dfir_local_users ADD COLUMN IF NOT EXISTS department VARCHAR(128)"
                )
            )
            await conn.execute(
                __import__('sqlalchemy').text(
                    "ALTER TABLE dfir_local_users ADD COLUMN IF NOT EXISTS collection_scope VARCHAR(32) DEFAULT 'own_department' NOT NULL"
                )
            )
            await conn.execute(
                __import__('sqlalchemy').text(
                    "ALTER TABLE dfir_import_collections ADD COLUMN IF NOT EXISTS owner_username VARCHAR(64)"
                )
            )
            await conn.execute(
                __import__('sqlalchemy').text(
                    "ALTER TABLE dfir_import_collections ADD COLUMN IF NOT EXISTS owner_department VARCHAR(128)"
                )
            )
        logger.info("PostgreSQL dashboard tables ready")

        # Seed default admin user if no users exist
        try:
            from app.auth_local import seed_default_admin
            async with AsyncSessionLocal() as session:
                await seed_default_admin(session)
        except Exception as seed_err:
            logger.warning(f"Could not seed default admin user: {seed_err}")

        # Seed default organizations if table is empty
        try:
            from app.models.organization import Organization, DEFAULT_ORGANIZATIONS
            async with AsyncSessionLocal() as session:
                result = await session.execute(
                    __import__('sqlalchemy').select(Organization).limit(1)
                )
                if not result.scalar_one_or_none():
                    for name in DEFAULT_ORGANIZATIONS:
                        session.add(Organization(name=name))
                    await session.commit()
                    logger.info(f"Seeded {len(DEFAULT_ORGANIZATIONS)} default organizations")
        except Exception as org_err:
            logger.warning(f"Could not seed default organizations: {org_err}")
    except Exception as e:
        logger.warning(f"Could not create dashboard tables (DB may not be available): {e}")


# โฟลเดอร์สำหรับเก็บผลลัพธ์
RESULTS_DIR = "triage_results"


def _extract_flow_id_from_result(result: Any, result_key: str) -> Optional[str]:
    if not isinstance(result, dict):
        return None

    candidates = [
        result.get(result_key),
        result.get(f"{result_key}_download"),
    ]
    for candidate in candidates:
        if isinstance(candidate, dict):
            flow_id = candidate.get("flow_id") or candidate.get("FlowId")
            if flow_id:
                return flow_id
        if isinstance(candidate, list):
            for item in candidate:
                if isinstance(item, dict):
                    flow_id = item.get("flow_id") or item.get("FlowId")
                    if flow_id:
                        return flow_id
    return None

# Global tracking for Linux Network Config download preparation tasks
network_config_download_tasks = {}
network_config_download_tasks_lock = threading.Lock()

# Global tracking for Linux Command History download preparation tasks
command_history_download_tasks = {}
command_history_download_tasks_lock = threading.Lock()


# Helper function to convert JSON data to HTML table
def convert_to_html_table(data):
    """Convert list of dictionaries to HTML table"""
    if not data or not isinstance(data, list) or len(data) == 0:
        return "<p>No data</p>"

    try:
        # Get all unique keys from all rows
        keys = set()
        for row in data:
            if isinstance(row, dict):
                keys.update(row.keys())
        keys = sorted(keys)

        if not keys:
            return "<p>No data</p>"

        # Build HTML table
        html = ['<table class="vql-table">']

        # Header
        html.append('<thead><tr>')
        for key in keys:
            html.append(f'<th>{str(key)}</th>')
        html.append('</tr></thead>')

        # Body
        html.append('<tbody>')
        for row in data:
            if isinstance(row, dict):
                html.append('<tr>')
                for key in keys:
                    value = row.get(key, '')
                    # Convert value to string and escape HTML
                    if isinstance(value, (dict, list)):
                        value = json.dumps(value)
                    value_str = str(value).replace('<', '&lt;').replace('>', '&gt;')
                    html.append(f'<td>{value_str}</td>')
                html.append('</tr>')
        html.append('</tbody>')

        html.append('</table>')
        return ''.join(html)
    except Exception as e:
        logger.error(f"Error converting to HTML table: {e}")
        return f"<p>Error displaying data: {str(e)}</p>"
if not os.path.exists(RESULTS_DIR):
    os.makedirs(RESULTS_DIR)

# Global variable to store active analysis tasks
active_analysis_tasks = {}

executor = ThreadPoolExecutor(max_workers=3)

class TriageAnalysisRequest(BaseModel):
    client_id: str
    hostname: Optional[str] = None
    os_type: Optional[str] = None
    openrouter_api_key: Optional[str] = None
    tools: Optional[List[str]] = None
    date_filters: Optional[Dict[str, Dict[str, str]]] = None
    custom_params: Optional[Dict[str, Dict[str, str]]] = None

class TriageAnalysisResponse(BaseModel):
    status: str
    message: str
    data: Optional[Dict[str, Any]] = None

class FileListRequest(BaseModel):
    client_id: str
    glob_path: str

class FileListResponse(BaseModel):
    status: str
    message: str
    files: Optional[List[Dict[str, Any]]] = None

class FileCollectRequest(BaseModel):
    client_id: str
    file_paths: List[str]
    root: Optional[str] = ""
    accessor: Optional[str] = "auto"

class FileCollectResponse(BaseModel):
    status: str
    message: str
    flow_id: Optional[str] = None
    data: Optional[Dict[str, Any]] = None

@app.get("/")
async def root():
    return {"message": "Velociraptor Triage Analysis API", "version": "1.0.0"}

@app.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.now().isoformat()}

@app.get("/api/triage/available-clients")
async def get_available_clients_with_ids(
    online_only: bool = False,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/available-clients"))):
    """
    ดึงรายการ clients พร้อม client_id และ hostname จาก Velociraptor server
    """
    try:
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc
        import grpc

        # Load config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup gRPC channel
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"))

        options = (
            ('grpc.ssl_target_name_override', "VelociraptorServer",),
            ('grpc.max_receive_message_length', 10 * 1024 * 1024),
        )

        with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Query all clients with OS information and last_seen
            # NOTE: last_seen_at is in microseconds, now() is in seconds
            where_clause = "WHERE last_seen_at > (now() - 120) * 1000000" if online_only else ""
            vql = f"""
            SELECT client_id,
                   os_info.hostname AS hostname,
                   os_info.system AS os_type,
                   last_seen_at
            FROM clients()
            {where_clause}
            ORDER BY hostname
            LIMIT 1000
            """

            request = api_pb2.VQLCollectorArgs(
                max_wait=10,
                max_row=1000,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            clients = []
            logger.info(f"Executing VQL query to get clients (online_only={online_only})...")

            # Iterate through all VQL responses
            for response in stub.Query(request):
                # Check all fields in response to find the Response field
                for field, value in response.ListFields():
                    if field.name == "Response":
                        try:
                            results = json.loads(value)
                            logger.info(f"VQL returned {len(results)} clients")
                            for client_data in results:
                                client_id = client_data.get('client_id', '')
                                hostname = client_data.get('hostname', '')
                                os_type = client_data.get('os_type', '')
                                last_seen_at = client_data.get('last_seen_at')
                                
                                if client_id and hostname:
                                    clients.append({
                                        "client_id": client_id,
                                        "os_type": os_type,
                                        "hostname": hostname,
                                        "last_seen_at": last_seen_at,
                                        "online": True if online_only else None # If filtered by VQL, they are online
                                    })
                        except json.JSONDecodeError as e:
                            logger.error(f"Failed to parse response JSON: {e}")
                        break

            logger.info(f"Found {len(clients)} valid clients")
            return {"clients": clients}

    except Exception as e:
        logger.error(f"Error getting available clients: {e}", exc_info=True)
        return {"clients": [], "error": str(e)}

# @app.get("/api/triage/available-clients")
# async def get_available_clients():
#     """
#     ดึงรายการ clients ที่มีอยู่ใน Velociraptor server
#     """
#     try:
#         # เรียกใช้ velociraptor_agent เพื่อดึงรายการ clients
#         logger.info("Getting available clients from Velociraptor...")
        
#         # สร้าง mock data สำหรับตอนนี้ (ในอนาคตจะเชื่อมต่อกับ Velociraptor API จริง)
#         # mock_clients = [
#         #     {"client_id": "C.1234567890abcdef", "hostname": "DESKTOP-ABC123"},
#         #     {"client_id": "C.abcdef1234567890", "hostname": "LAPTOP-XYZ789"},
#         #     {"client_id": "C.9876543210fedcba", "hostname": "SERVER-DEF456"}
#         # ]
        
#         return {"clients": mock_clients}
#     except Exception as e:
#         logger.error(f"Error getting available clients: {e}")
#         return {"clients": []}

@app.get("/api/triage/available-hostnames")
async def get_available_hostnames(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/available-hostnames"))):
    """
    ดึงรายการ hostnames ที่มีอยู่ใน Velociraptor server (ผ่าน MCP tool get_available_clients)
    """
    # ตั้งค่า retry logic
    max_retries = 3
    retry_delay = 1  # seconds

    for attempt in range(max_retries):
        try:
            # ใช้ SSE connection แทน stdio
            from mcp.client.sse import sse_client
            from mcp.client.session import ClientSession

            SSE_ENDPOINT = settings.mcp_sse_endpoint
            MESSAGE_ENDPOINT = settings.mcp_message_endpoint

            logger.info(f"Getting available clients via SSE (attempt {attempt + 1}/{max_retries})...")

            logger.info(f"Attempting SSE connection to {SSE_ENDPOINT}")

            # เพิ่ม timeout สำหรับ SSE connection
            try:
                async with asyncio.timeout(10):  # 10 second timeout
                    async with sse_client(SSE_ENDPOINT) as (read, write):
                        logger.info("SSE client connected successfully")
                        async with ClientSession(read, write) as session:
                            logger.info("ClientSession created, initializing...")
                            await session.initialize()
                            logger.info("Session initialized successfully")

                            logger.info("Calling MCP tool: get_available_clients via SSE...")
                            result = await session.call_tool("get_available_clients", {})
                            logger.info(f"MCP get_available_clients result: {result}")

                            # เช็คว่าเป็น error หรือไม่
                            if result and hasattr(result, 'isError') and result.isError:
                                logger.error(f"MCP tool returned error: {result}")
                                if hasattr(result, 'content') and result.content:
                                    error_msg = result.content[0].text if hasattr(result.content[0], 'text') else str(result.content)
                                    logger.error(f"Error message: {error_msg}")

                                    # Check if it's a gRPC connection error - retry if it is
                                    if "UNAVAILABLE" in error_msg or "Connection reset" in error_msg:
                                        logger.warning(f"gRPC connection error detected, retrying...")
                                        if attempt < max_retries - 1:
                                            await asyncio.sleep(retry_delay)
                                            continue
                                        else:
                                            return {
                                                "hostnames": [],
                                                "error": "Velociraptor server is unavailable. Please check if the server is running."
                                            }

                                return {"hostnames": [], "error": "Failed to connect to Velociraptor server"}

                            # ดึง hostnames จากทุก content (เฉพาะที่ไม่ใช่ error)
                            if result and hasattr(result, 'content') and result.content:
                                hostnames = []
                                for c in result.content:
                                    if hasattr(c, 'text'):
                                        text = c.text
                                        # เช็คว่า text ไม่ใช่ error message
                                        if text.startswith("Error") or "StatusCode" in text or "grpc" in text.lower():
                                            logger.warning(f"Skipping error message in content: {text[:100]}")
                                            continue

                                        # MCP tool returns each client as a separate JSON string
                                        # Try to parse as JSON first
                                        try:
                                            import json
                                            client_obj = json.loads(text)
                                            # Each text is a single client object (dict), not a list
                                            if isinstance(client_obj, dict) and 'hostname' in client_obj:
                                                hostname = client_obj['hostname']
                                                if hostname and hostname not in hostnames:
                                                    hostnames.append(hostname)
                                            elif isinstance(client_obj, list):
                                                # If it's a list, extract hostnames from all clients
                                                for client in client_obj:
                                                    if isinstance(client, dict) and 'hostname' in client:
                                                        hostname = client['hostname']
                                                        if hostname and hostname not in hostnames:
                                                            hostnames.append(hostname)
                                            else:
                                                # If not a dict or list, treat as plain text hostname
                                                if text and text not in hostnames:
                                                    hostnames.append(text)
                                        except json.JSONDecodeError:
                                            # If not JSON, treat as plain text hostname
                                            if text and text not in hostnames:
                                                hostnames.append(text)

                                if hostnames:
                                    logger.info(f"Found {len(hostnames)} valid hostnames: {hostnames}")
                                    return {"hostnames": sorted(hostnames)}
                                else:
                                    logger.warning("No valid hostnames found (all were error messages)")
                                    if attempt < max_retries - 1:
                                        logger.info(f"Retrying in {retry_delay} seconds...")
                                        await asyncio.sleep(retry_delay)
                                        continue
                                    return {"hostnames": [], "error": "No clients available or Velociraptor server error"}

                            logger.warning("No hostnames found in result")
                            if attempt < max_retries - 1:
                                await asyncio.sleep(retry_delay)
                                continue
                            return {"hostnames": []}

            except asyncio.TimeoutError:
                logger.error(f"SSE connection timeout (attempt {attempt + 1})")
                if attempt < max_retries - 1:
                    logger.info(f"Retrying in {retry_delay} seconds...")
                    await asyncio.sleep(retry_delay)
                    continue
                return {
                    "hostnames": [],
                    "error": "Connection to MCP server timed out. Please check if the MCP server is running on port 8800."
                }

        except Exception as e:
            logger.error(f"Error getting available hostnames via SSE (attempt {attempt + 1}): {e}")
            logger.error(f"Error type: {type(e).__name__}")
            import traceback
            logger.error(f"Full traceback: {traceback.format_exc()}")

            if attempt < max_retries - 1:
                logger.info(f"Retrying in {retry_delay} seconds...")
                await asyncio.sleep(retry_delay)
                continue

            return {"hostnames": [], "error": f"Connection error: {str(e)}"}

@app.get("/api/triage/client-info/{hostname}")
async def get_client_info_by_hostname(
    hostname: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/client-info/*"))):
    """
    ดึงข้อมูล client จาก hostname โดยใช้ client_info จาก Velociraptor MCP
    """
    try:
        if not hostname:
            raise HTTPException(status_code=400, detail="Hostname is required")

        logger.info(f"Getting detailed client info for hostname: {hostname}")

        # เรียกใช้ SSE connection เพื่อดึงข้อมูล client แบบละเอียด
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                logger.info("Calling client_info tool via SSE...")

                # เรียกใช้ client_info tool (ไม่ใช่ find_client_info)
                result = await session.call_tool("client_info", {"hostname": hostname})
                logger.info(f"client_info result: {result}")

                # แยกข้อมูลจาก MCP Response
                if (result and
                    hasattr(result, 'content') and
                    result.content and
                    len(result.content) > 0 and
                    hasattr(result.content[0], 'text')):

                    content_text = result.content[0].text
                    if content_text:
                        try:
                            client_data = json_module.loads(content_text)
                            logger.info(f"Parsed client data: {client_data}")
                            return {
                                "success": True,
                                "data": client_data
                            }
                        except json_module.JSONDecodeError as e:
                            logger.error(f"Error parsing JSON from client_info: {e}")
                            return {
                                "success": False,
                                "message": f"Failed to parse client info: {str(e)}"
                            }
                    else:
                        return {
                            "success": False,
                            "message": f"No client found with hostname: {hostname}"
                        }
                else:
                    return {
                        "success": False,
                        "message": "Invalid response from Velociraptor"
                    }

    except Exception as e:
        logger.error(f"Error getting client info: {e}")
        raise HTTPException(status_code=500, detail=f"Error: {str(e)}")

@app.post("/api/triage/search-client")
async def search_client_by_hostname(
    request: dict,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/search-client"))):
    """
    ค้นหา client จาก hostname โดยใช้ Velociraptor MCP
    """
    try:
        hostname = request.get("hostname", "").strip()
        if not hostname:
            raise HTTPException(status_code=400, detail="Hostname is required")

        logger.info(f"Searching for client with hostname: {hostname}")
        print(f"Searching for client with hostname: {hostname}", flush=True)

        # เรียกใช้ SSE connection เพื่อค้นหา client
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint
        MESSAGE_ENDPOINT = settings.mcp_message_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                logger.info("Calling client_info tool via SSE...")

                client_info_result = await session.call_tool("client_info", {"hostname": hostname})
                logger.info(f"Client info result: {client_info_result}")
                logger.info(f"Client info content length: {len(client_info_result.content) if hasattr(client_info_result, 'content') else 'N/A'}")
                logger.info(f"Client info isError: {client_info_result.isError if hasattr(client_info_result, 'isError') else 'N/A'}")

                # ใช้ helper function เพื่อแยกข้อมูลจาก MCP Response
                if (client_info_result and
                    hasattr(client_info_result, 'content') and
                    client_info_result.content and
                    len(client_info_result.content) > 0 and
                    hasattr(client_info_result.content[0], 'text')):

                    content_text = client_info_result.content[0].text
                    if content_text:
                        try:
                            result = json_module.loads(content_text)
                            logger.info(f"Parsed client data: {result}")
                        except json_module.JSONDecodeError as e:
                            logger.error(f"Error parsing JSON from client_info: {e}")
                            result = None
                    else:
                        logger.warning(f"No client found for hostname: {hostname}")
                        result = None
                else:
                    logger.warning(f"Invalid client_info result structure")
                    result = None
        
        # เพิ่ม debug logging
        logger.info(f"Search result type: {type(result)}")
        logger.info(f"Search result: {result}")
        
        if result and isinstance(result, dict) and result.get("client_id"):
            logger.info(f"Found client: {result}")

            # Get timezone information from client_info result or try to get it separately
            timezone_info = result.get("TimeZone") or result.get("timezone") or "Unknown"

            # If timezone is still unknown, try to get it using the new timezone tool
            if timezone_info == "Unknown" and result.get("client_id"):
                try:
                    logger.info("Attempting to get timezone using get_client_timezone tool...")
                    timezone_result = await session.call_tool("get_client_timezone", {"client_id": result.get("client_id")})
                    if timezone_result and hasattr(timezone_result, 'content') and timezone_result.content:
                        timezone_content = timezone_result.content[0].text
                        if timezone_content and not timezone_content.startswith("Error") and not timezone_content.startswith("Unknown"):
                            # Parse JSON response if it's valid
                            try:
                                import json
                                timezone_data = json.loads(timezone_content)
                                if isinstance(timezone_data, dict):
                                    timezone_info = timezone_data.get("Id") or timezone_data.get("DisplayName") or timezone_content
                                else:
                                    timezone_info = timezone_content
                            except json.JSONDecodeError:
                                timezone_info = timezone_content
                            logger.info(f"Retrieved timezone: {timezone_info}")
                except Exception as e:
                    logger.warning(f"Failed to get timezone: {e}")
                    timezone_info = "Unknown"

            # Normalize field names to match frontend expectations
            normalized_client = {
                "client_id": result.get("client_id"),
                "hostname": result.get("Hostname") or result.get("hostname"),
                "OSType": result.get("OS") or result.get("OSType") or "Unknown",
                "machine_type": result.get("Machine") or result.get("machine_type") or "Unknown",
                "last_seen": result.get("LastSeen") or result.get("last_seen"),
                "timezone": timezone_info
            }

            logger.info(f"Normalized client data: {normalized_client}")
            return {
                "success": True,
                "client": normalized_client,
                "client_info_full": result  # ส่งข้อมูลเต็มจาก client_info ด้วย
            }
        else:
            logger.info(f"No client found for hostname: {hostname}")
            logger.info(f"Result is None: {result is None}")
            logger.info(f"Result is dict: {isinstance(result, dict) if result else False}")
            logger.info(f"Result has client_id: {result.get('client_id') if result and isinstance(result, dict) else 'N/A'}")

            return {
                "success": False,
                "message": f"No client found with hostname: {hostname}"
            }
            
    except Exception as e:
        logger.error(f"Error searching client: {e}")
        return {
            "success": False,
            "message": f"Error connecting to Velociraptor server: {str(e)}"
        }

@app.post("/api/triage/generic-client-info")
async def get_generic_client_info(
    request: dict,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/generic-client-info"))):
    """
    ดึงข้อมูล client โดยละเอียดโดยใช้ Generic.Client.Info artifact
    และบันทึกผลลัพธ์เป็นไฟล์ JSON
    """
    try:
        client_id = request.get("client_id", "").strip()
        if not client_id:
            raise HTTPException(status_code=400, detail="client_id is required")

        logger.info(f"Getting Generic.Client.Info for client: {client_id}")
        print(f"Getting Generic.Client.Info for client: {client_id}", flush=True)

        # เรียกใช้ SSE connection
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module
        from datetime import datetime

        SSE_ENDPOINT = settings.mcp_sse_endpoint
        MESSAGE_ENDPOINT = settings.mcp_message_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                logger.info("Calling generic_client_info tool via SSE...")

                # เรียกใช้ tool
                print("\n" + "="*60, flush=True)
                print(f"🔍 Calling generic_client_info for client: {client_id}", flush=True)
                print("="*60, flush=True)

                result = await session.call_tool("generic_client_info", {
                    "client_id": client_id,
                    "Fields": "*"
                })

                print(f"\n📦 MCP Response received:", flush=True)
                print(f"   Type: {type(result)}", flush=True)
                print(f"   Has content: {hasattr(result, 'content')}", flush=True)
                if hasattr(result, 'content'):
                    print(f"   Content length: {len(result.content) if result.content else 0}", flush=True)
                    print(f"   Content type: {type(result.content)}", flush=True)
                print(f"   isError: {result.isError if hasattr(result, 'isError') else 'N/A'}", flush=True)

                logger.info(f"Generic client info result: {result}")

                # แยกข้อมูลจาก MCP Response
                client_info_data = None
                if (result and hasattr(result, 'content') and result.content):
                    # MCP response มีหลาย content items
                    all_data = []
                    print(f"\n📋 Processing {len(result.content)} content items:", flush=True)

                    for idx, content_item in enumerate(result.content):
                        print(f"\n   Item {idx + 1}:", flush=True)
                        print(f"      Type: {type(content_item)}", flush=True)
                        print(f"      Has text: {hasattr(content_item, 'text')}", flush=True)

                        if hasattr(content_item, 'text'):
                            text_preview = content_item.text[:200] if len(content_item.text) > 200 else content_item.text
                            print(f"      Text preview: {text_preview}...", flush=True)

                            try:
                                parsed = json_module.loads(content_item.text)
                                all_data.append(parsed)
                                print(f"      ✅ Parsed successfully", flush=True)
                                print(f"      Data keys: {list(parsed.keys()) if isinstance(parsed, dict) else 'array'}", flush=True)
                            except json_module.JSONDecodeError as e:
                                print(f"      ❌ JSON parse error: {e}", flush=True)
                                logger.warning(f"Could not parse content item as JSON: {e}")

                    client_info_data = all_data if all_data else None
                    print(f"\n📊 Total parsed items: {len(all_data) if all_data else 0}", flush=True)
                else:
                    print(f"\n⚠️  No content in MCP response", flush=True)

                # Check if the data contains only error messages (collection failed)
                if client_info_data and isinstance(client_info_data, list):
                    has_real_data = any(
                        isinstance(item, dict) and not (len(item) == 1 and 'error' in item)
                        for item in client_info_data
                    )
                    if not has_real_data:
                        error_msgs = [item.get('error', 'Unknown error') for item in client_info_data if isinstance(item, dict) and 'error' in item]
                        error_msg = '; '.join(error_msgs) if error_msgs else 'Collection returned error data'
                        print(f"\n❌ Collection failed: {error_msg}", flush=True)
                        logger.warning(f"Generic.Client.Info collection failed: {error_msg}")
                        return {
                            "success": False,
                            "message": f"Failed to collect Generic.Client.Info: {error_msg}"
                        }

                if client_info_data:
                    print(f"\n💾 Saving client info to file...", flush=True)
                    print(f"   Data items count: {len(client_info_data)}", flush=True)

                    # บันทึกผลลัพธ์เป็นไฟล์ JSON
                    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                    filename = f"client_info_{client_id}_{timestamp}.json"
                    filepath = os.path.join(RESULTS_DIR, filename)

                    try:
                        with open(filepath, 'w', encoding='utf-8') as f:
                            json_module.dump({
                                "client_id": client_id,
                                "timestamp": timestamp,
                                "data": client_info_data
                            }, f, indent=2, ensure_ascii=False)

                        file_size = os.path.getsize(filepath)
                        logger.info(f"Client info saved to: {filepath}")
                        print(f"\n✅ Client info saved successfully!", flush=True)
                        print(f"   File: {filepath}", flush=True)
                        print(f"   Size: {file_size} bytes", flush=True)
                        print("="*60 + "\n", flush=True)

                        # Check if client is Linux and call appropriate package manager tool
                        linux_packages_data = None
                        if client_info_data and isinstance(client_info_data, list) and len(client_info_data) > 0:
                            first_item = client_info_data[0]

                            # Check OS and PlatformFamily from DetailedInfo
                            detailed_info = {}
                            if first_item.get('DetailedInfo') and isinstance(first_item['DetailedInfo'], list):
                                for item in first_item['DetailedInfo']:
                                    if item.get('Param') and item.get('Value') is not None:
                                        detailed_info[item['Param']] = item['Value']

                            os_type = detailed_info.get('OS', '').lower()
                            platform_family = detailed_info.get('PlatformFamily', '').lower()

                            print(f"\n🐧 Detected OS: {os_type}, Platform Family: {platform_family}", flush=True)

                            if os_type == 'linux':
                                if not platform_family:
                                    print(f"   ⚠️ Linux detected but no Platform Family found", flush=True)
                                    logger.warning("Linux OS detected but PlatformFamily is empty")

                                # Determine which Linux package tool to call
                                package_tool = None
                                if platform_family and 'debian' in platform_family:
                                    package_tool = 'linux_debian_packages'
                                    print(f"📦 Calling Debian packages tool...", flush=True)
                                elif platform_family and (platform_family in ['rhel', 'redhat'] or 'red hat' in platform_family):
                                    package_tool = 'linux_rhel_packages'
                                    print(f"📦 Calling RHEL packages tool...", flush=True)
                                elif platform_family and 'suse' in platform_family:
                                    package_tool = 'linux_suse_packages'
                                    print(f"📦 Calling SuSE packages tool...", flush=True)
                                elif platform_family:
                                    print(f"   ⚠️ Unknown Linux distribution: {platform_family}", flush=True)
                                    logger.warning(f"Unknown Linux platform family: {platform_family}")

                                if package_tool:
                                    try:
                                        print(f"   Fetching installed packages from {platform_family}...", flush=True)
                                        logger.info(f"Calling {package_tool} for client {client_id}")

                                        packages_result = await session.call_tool(package_tool, {
                                            "client_id": client_id,
                                            "Fields": "*"
                                        })

                                        print(f"   📦 Package result type: {type(packages_result)}", flush=True)
                                        print(f"   📦 Has content attribute: {hasattr(packages_result, 'content')}", flush=True)

                                        if hasattr(packages_result, 'content'):
                                            print(f"   📦 Content value: {packages_result.content}", flush=True)
                                            print(f"   📦 Content type: {type(packages_result.content)}", flush=True)
                                            print(f"   📦 Content is None: {packages_result.content is None}", flush=True)
                                            print(f"   📦 Content truthiness: {bool(packages_result.content)}", flush=True)
                                            if packages_result.content is not None:
                                                try:
                                                    print(f"   📦 Content length: {len(packages_result.content)}", flush=True)
                                                except:
                                                    print(f"   📦 Content has no length", flush=True)

                                        # Parse packages data
                                        if packages_result and hasattr(packages_result, 'content') and packages_result.content:
                                            packages_list = []
                                            print(f"   📦 Processing {len(packages_result.content)} content items", flush=True)

                                            for idx, content_item in enumerate(packages_result.content):
                                                if hasattr(content_item, 'text'):
                                                    try:
                                                        parsed = json_module.loads(content_item.text)
                                                        if isinstance(parsed, list):
                                                            packages_list.extend(parsed)
                                                            print(f"   ✅ Item {idx}: Added {len(parsed)} packages", flush=True)
                                                        else:
                                                            packages_list.append(parsed)
                                                            print(f"   ✅ Item {idx}: Added 1 package", flush=True)
                                                    except json_module.JSONDecodeError as e:
                                                        print(f"   ❌ Item {idx}: JSON parse error: {e}", flush=True)
                                                else:
                                                    print(f"   ⚠️ Item {idx}: No text attribute", flush=True)

                                            linux_packages_data = packages_list
                                            print(f"   ✅ Retrieved {len(packages_list)} packages total", flush=True)
                                            logger.info(f"Retrieved {len(packages_list)} Linux packages")

                                            # Show sample package
                                            if packages_list and len(packages_list) > 0:
                                                print(f"   📦 Sample package: {packages_list[0]}", flush=True)
                                        else:
                                            print(f"   ⚠️ No content in package result", flush=True)
                                            logger.warning("No content in package result")
                                    except Exception as e:
                                        logger.error(f"Error getting Linux packages: {e}")
                                        print(f"   ⚠️ Error getting packages: {e}", flush=True)
                                        import traceback
                                        traceback.print_exc()
                                else:
                                    print(f"   ⚠️ No package tool selected for platform: {platform_family}", flush=True)
                                    logger.warning(f"No package tool for platform: {platform_family}")

                        return {
                            "success": True,
                            "client_id": client_id,
                            "data": client_info_data,
                            "linux_packages": linux_packages_data,
                            "saved_to": filepath
                        }
                    except Exception as e:
                        logger.error(f"Error saving client info to file: {e}")
                        # ถึงแม้บันทึกไม่ได้ก็ยังคืนข้อมูลให้
                        return {
                            "success": True,
                            "client_id": client_id,
                            "data": client_info_data,
                            "warning": f"Could not save to file: {str(e)}"
                        }
                else:
                    print(f"\n❌ No data to save", flush=True)
                    print("="*60 + "\n", flush=True)
                    logger.warning(f"No data returned from generic_client_info")
                    return {
                        "success": False,
                        "message": "No data returned from Velociraptor"
                    }

    except Exception as e:
        logger.error(f"Error getting generic client info: {e}")
        return {
            "success": False,
            "message": f"Error: {str(e)}"
        }

@app.post("/api/triage/analyze", response_model=TriageAnalysisResponse)
async def analyze_triage(
    request: TriageAnalysisRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/analyze"))):
    """
    วิเคราะห์ triage สำหรับ client_id ที่ระบุ (รันใน ThreadPoolExecutor)
    """
    logger.info(f"=== Starting Triage Analysis ===")
    logger.info(f"Client ID: {request.client_id}")
    logger.info(f"Tools: {request.tools}")
    logger.info(f"Date Filters: {request.date_filters}")
    logger.info(f"Custom Params: {request.custom_params}")
    logger.info(f"OpenRouter API Key provided: {'Yes' if request.openrouter_api_key else 'No'}")

    if "memory_acquisition" in request.tools or "linux_memory_avml" in request.tools:
        register_pending_collection_owner(
            collection_type="memory",
            client_id=request.client_id,
            user=local_user,
        )
    if "forensic_triage" in request.tools:
        register_pending_collection_owner(
            collection_type="forensic_triage",
            client_id=request.client_id,
            user=local_user,
        )

    # ตรวจสอบว่ามีการวิเคราะห์อยู่แล้วหรือไม่
    if request.client_id in active_analysis_tasks:
        task = active_analysis_tasks[request.client_id]
        if not task.done():
            return TriageAnalysisResponse(
                status="error",
                message=f"Analysis already in progress for client: {request.client_id}",
                data=None
            )
        else:
            del active_analysis_tasks[request.client_id]

    def run_analyze_with_print(client_id, openrouter_api_key, tools, date_filters, custom_params, enable_ai_analysis):
        logger.info("[ThreadPool] เรียกใช้ velociraptor_agent.analyze...")
        print(f"[ThreadPool] Starting Velociraptor analysis for client: {client_id}", flush=True)
        print(f"[ThreadPool] Selected tools: {tools}", flush=True)
        print(f"[ThreadPool] Date filters: {date_filters}", flush=True)
        print(f"[ThreadPool] Custom params: {custom_params}", flush=True)
        print(f"[ThreadPool] AI Analysis enabled: {enable_ai_analysis}", flush=True)
        result = analyze(client_id, openrouter_api_key, tools, date_filters, custom_params, enable_ai_analysis)
        logger.info(f"[ThreadPool] Analysis completed. Result type: {type(result)}")
        return result

    try:
        loop = asyncio.get_event_loop()
        logger.info("Submitting analyze task to ThreadPoolExecutor...")
        future = loop.run_in_executor(
            executor,
            run_analyze_with_print,
            request.client_id,
            request.openrouter_api_key,
            request.tools,
            request.date_filters,
            request.custom_params,
            settings.enable_ai_analysis
        )

        # Register for tracking/cancellation
        active_analysis_tasks[request.client_id] = future

        try:
            result = await future
        finally:
            # Always clean up
            active_analysis_tasks.pop(request.client_id, None)

        logger.info("Analysis completed in ThreadPoolExecutor")

        # ตรวจสอบผลลัพธ์และบันทึกไฟล์ (เหมือนเดิม)
        logger.info(f"Checking result: {type(result)}")
        if isinstance(result, dict):
            logger.info(f"Result keys: {list(result.keys())}")
            if result.get("status") == "error":
                logger.error(f"Analysis failed: {result.get('message')}")
                raise Exception(result.get("message", "Analysis failed"))
        else:
            logger.info(f"Result is not a dict: {result}")

        # บันทึกผลลัพธ์ลงไฟล์ (แก้ไข JSON serialization issue)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"triage_{request.client_id}_{timestamp}.json"
        filepath = os.path.join(RESULTS_DIR, filename)
        try:
            # Import JSON serializer
            from app.utils.json_serializer import serialize_analysis_results, safe_json_dump
            
            # Serialize results to make them JSON-compatible
            serialized_result = serialize_analysis_results(result)
            
            # Save using safe JSON dump
            success = safe_json_dump(serialized_result, filepath)
            
            if success:
                logger.info(f"Results saved to: {filepath}")
                logger.info(f"File size: {os.path.getsize(filepath)} bytes")

                # Print Installed Programs statistics to terminal
                if isinstance(serialized_result, dict) and 'windows_sys_programs' in serialized_result:
                    programs_data = serialized_result['windows_sys_programs']
                    extracted_programs = []

                    # Extract from MCP response format
                    if isinstance(programs_data, dict) and 'content' in programs_data:
                        # Each item in content is a separate program object
                        for item in programs_data.get('content', []):
                            if isinstance(item, dict) and item.get('type') == 'text':
                                try:
                                    import json
                                    parsed = json.loads(item.get('text', '{}'))
                                    if isinstance(parsed, dict):
                                        # Each text item is one program
                                        extracted_programs.append(parsed)
                                except:
                                    pass
                    elif isinstance(programs_data, list):
                        extracted_programs = programs_data

                    if extracted_programs:
                        total_items = len(extracted_programs)
                        items_with_display_name = sum(1 for prog in extracted_programs if isinstance(prog, dict) and prog.get('DisplayName'))
                        items_without_display_name = total_items - items_with_display_name

                        print("\n" + "="*60, flush=True)
                        print("📦 INSTALLED PROGRAMS STATISTICS", flush=True)
                        print("="*60, flush=True)
                        print(f"   Total items collected: {total_items}", flush=True)
                        print(f"   ✅ Items with DisplayName: {items_with_display_name}", flush=True)
                        print(f"   ❌ Items without DisplayName (filtered): {items_without_display_name}", flush=True)
                        print("="*60 + "\n", flush=True)

                        logger.info(f"Installed Programs Stats - Total: {total_items}, With DisplayName: {items_with_display_name}, Without: {items_without_display_name}")

            else:
                logger.error(f"Failed to save results to: {filepath}")
                
        except Exception as e:
            logger.error(f"Error saving results to file: {e}")
            logger.error(f"Error type: {type(e).__name__}")
            
            # Try fallback - save as string representation
            try:
                fallback_filename = f"triage_{request.client_id}_{timestamp}_fallback.txt"
                fallback_filepath = os.path.join(RESULTS_DIR, fallback_filename)
                with open(fallback_filepath, 'w', encoding='utf-8') as f:
                    # Convert complex objects to string representation
                    f.write("=== ANALYSIS RESULTS (FALLBACK) ===\n")
                    f.write(f"Timestamp: {timestamp}\n")
                    f.write(f"Client ID: {request.client_id}\n")
                    f.write(f"Result Type: {type(result).__name__}\n\n")
                    
                    if isinstance(result, dict):
                        for key, value in result.items():
                            f.write(f"\n--- {key.upper()} ---\n")
                            try:
                                # Try to extract meaningful content
                                if hasattr(value, 'content') and hasattr(value.content, '__iter__'):
                                    f.write(f"Content items: {len(value.content)}\n")
                                    for i, item in enumerate(value.content[:5]):  # Show first 5 items
                                        if hasattr(item, 'text'):
                                            f.write(f"Item {i+1}: {item.text[:200]}...\n")
                                        else:
                                            f.write(f"Item {i+1}: {str(item)[:200]}...\n")
                                    if len(value.content) > 5:
                                        f.write(f"... and {len(value.content) - 5} more items\n")
                                else:
                                    f.write(f"{str(value)[:1000]}\n")
                            except Exception as item_e:
                                f.write(f"Error processing {key}: {item_e}\n")
                    else:
                        f.write(str(result))
                        
                logger.info(f"Fallback results saved to: {fallback_filepath}")
                
            except Exception as fallback_e:
                logger.error(f"Even fallback save failed: {fallback_e}")
                # Final attempt - minimal text save
                try:
                    minimal_filename = f"triage_{request.client_id}_{timestamp}_minimal.txt"
                    minimal_filepath = os.path.join(RESULTS_DIR, minimal_filename)
                    with open(minimal_filepath, 'w', encoding='utf-8') as f:
                        f.write(f"Analysis completed at {timestamp}\n")
                        f.write(f"Client ID: {request.client_id}\n")
                        f.write(f"Error: Could not serialize results\n")
                        f.write(f"Result keys: {list(result.keys()) if isinstance(result, dict) else 'Not a dict'}\n")
                    logger.info(f"Minimal results saved to: {minimal_filepath}")
                except Exception as minimal_e:
                    logger.error(f"Complete failure to save any results: {minimal_e}")

        # Save to PostgreSQL in background (non-blocking)
        try:
            from app.utils.db_saver import save_triage_to_db
            db_results = serialized_result if 'serialized_result' in locals() else result

            # Use hostname/os_type from request (sent by frontend)
            _hostname = request.hostname or ""
            _os_type = request.os_type or ""

            background_tasks.add_task(
                save_triage_to_db,
                client_id=request.client_id,
                hostname=_hostname,
                os_type=_os_type,
                tools=request.tools,
                results=db_results if isinstance(db_results, dict) else {},
                results_file=filepath,
                date_filters=request.date_filters,
                custom_params=request.custom_params,
            )
        except Exception as db_err:
            logger.warning(f"Could not schedule DB save: {db_err}")

        # Persist local ownership metadata for organization-scoped collection history.
        try:
            ownership_map = {
                "memory_acquisition": "memory",
                "linux_memory_avml": "memory",
                "forensic_triage": "forensic_triage",
            }
            for result_key, collection_type in ownership_map.items():
                flow_id = _extract_flow_id_from_result(result, result_key)
                if flow_id:
                    await record_collection_owner(
                        db=db,
                        collection_type=collection_type,
                        client_id=request.client_id,
                        flow_id=flow_id,
                        user=local_user,
                    )
        except Exception as owner_err:
            logger.warning(f"Could not save collection ownership metadata: {owner_err}")

        return TriageAnalysisResponse(
            status="success",
            message="Analysis completed",
            data=result
        )
    except TimeoutError:
        logger.error("Analysis timeout - took too long")
        return TriageAnalysisResponse(
            status="error",
            message="Analysis timeout - took too long",
            data=None
        )
    except Exception as e:
        logger.error(f"Analysis failed: {e}")
        return TriageAnalysisResponse(
            status="error",
            message=f"Analysis failed: {str(e)}",
            data=None
        )

@app.get("/api/triage/clients")
async def get_analyzed_clients(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/clients"))):
    """
    ดึงรายการ client IDs ที่วิเคราะห์แล้ว (จาก PostgreSQL, ข้าม auto-run)
    Auto-run = analysis ที่มีแค่ tools ใน AUTO_RUN_TOOLS เท่านั้น
    คืน analyses ล่าสุดไม่เกิน 3 รายการต่อ client_id
    """
    AUTO_RUN_TOOLS = {"windows_sys_programs", "analysis_info", "timeline"}
    MAX_PER_CLIENT = 3

    try:
        from sqlalchemy import select
        from sqlalchemy.orm import selectinload
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.triage_analysis import TriageAnalysis

        async with AsyncSessionLocal() as db:
            result = await db.execute(
                select(TriageAnalysis)
                .options(selectinload(TriageAnalysis.tool_results))
            )
            analyses = result.scalars().all()

        # Keep up to MAX_PER_CLIENT latest real triages per client_id
        from collections import defaultdict
        client_analyses = defaultdict(list)  # client_id -> [analyses]
        for analysis in analyses:
            tool_names = {tr.tool_name for tr in analysis.tool_results}
            # Skip auto-run: if removing AUTO_RUN_TOOLS leaves nothing → auto-run
            if not (tool_names - AUTO_RUN_TOOLS):
                continue
            client_analyses[analysis.client_id].append(analysis)

        # Sort each client's analyses by created_at desc, keep top N
        clients = []
        for cid in client_analyses:
            sorted_analyses = sorted(client_analyses[cid], key=lambda x: x.created_at, reverse=True)[:MAX_PER_CLIENT]
            for a in sorted_analyses:
                clients.append({
                    "client_id": a.client_id,
                    "analysis_id": str(a.id),
                    "hostname": a.hostname or "",
                    "os_type": a.os_type or "",
                    "analyzed_at": a.created_at.isoformat() if a.created_at else None,
                    "tools_count": len([tr for tr in a.tool_results if tr.tool_name not in AUTO_RUN_TOOLS]),
                })

        # Sort all entries by analyzed_at desc
        clients.sort(key=lambda x: x["analyzed_at"] or "", reverse=True)

        return {"clients": clients}
    except Exception as e:
        logger.error(f"Error getting analyzed clients: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/feature-flags")
async def get_feature_flags(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/feature-flags"))):
    """
    ดึงค่า feature flags สำหรับการแสดง/ซ่อน tools ต่างๆ ในระบบ
    """
    try:
        return {
            "enable_yara_glob_scan": settings.enable_yara_glob_scan,
            "enable_ai_analysis": settings.enable_ai_analysis
        }
    except Exception as e:
        logger.error(f"Error getting feature flags: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/triage/results/{client_id}")
async def get_triage_results(
    client_id: str,
    analysis_id: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/results/*"))):
    """
    ดึงผลลัพธ์การวิเคราะห์สำหรับ client_id ที่ระบุ (จาก PostgreSQL, ข้าม auto-run)
    ถ้าระบุ analysis_id จะโหลด analysis ตาม ID นั้น มิฉะนั้นจะโหลดรายการล่าสุด
    """
    AUTO_RUN_TOOLS = {"windows_sys_programs", "analysis_info", "timeline"}

    try:
        from sqlalchemy import select
        from sqlalchemy.orm import selectinload
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.triage_analysis import TriageAnalysis
        import uuid as _uuid

        logger.info(f"Loading triage results for client: {client_id} (analysis_id={analysis_id}) from database")

        async with AsyncSessionLocal() as db:
            query = (
                select(TriageAnalysis)
                .where(TriageAnalysis.client_id == client_id)
                .options(selectinload(TriageAnalysis.tool_results))
                .order_by(TriageAnalysis.created_at.desc())
            )
            # If analysis_id specified, filter directly
            if analysis_id:
                try:
                    aid = _uuid.UUID(analysis_id)
                except ValueError:
                    raise HTTPException(status_code=400, detail="Invalid analysis_id format")
                query = (
                    select(TriageAnalysis)
                    .where(TriageAnalysis.id == aid, TriageAnalysis.client_id == client_id)
                    .options(selectinload(TriageAnalysis.tool_results))
                )
            result = await db.execute(query)
            analyses = result.scalars().all()

        # Find matching analysis (skip auto-run unless specific ID was requested)
        # Strategy: prefer the latest analysis that has pslist, fallback to latest non-auto-run
        fallback_results = None
        for analysis in analyses:
            tool_names = {tr.tool_name for tr in analysis.tool_results}
            if not analysis_id and not (tool_names - AUTO_RUN_TOOLS):
                continue  # skip auto-run when no specific ID

            results = {}
            for tr in analysis.tool_results:
                results[tr.tool_name] = tr.results_json

            # If this analysis has pslist, return it immediately
            if "pslist" in tool_names:
                logger.info(f"Loaded {len(results)} tool results (with pslist) for client {client_id} from database")
                return {"data": results}

            # Otherwise keep as fallback (first non-auto-run = latest)
            if fallback_results is None:
                fallback_results = results

        if fallback_results is not None:
            logger.info(f"Loaded {len(fallback_results)} tool results (fallback, no pslist) for client {client_id} from database")
            return {"data": fallback_results}

        raise HTTPException(status_code=404, detail=f"No triage results found for client ID: {client_id}")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting triage results for {client_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/triage/results/{client_id}")
async def delete_triage_results(
    client_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "DELETE", "/api/triage/results/*"))):
    """
    ลบผลลัพธ์การวิเคราะห์สำหรับ client_id ที่ระบุ (จาก PostgreSQL + cleanup JSON files)
    """
    try:
        from sqlalchemy import select, delete as sa_delete
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.triage_analysis import TriageAnalysis

        deleted_db_count = 0

        # Delete from PostgreSQL (cascade deletes tool_results + timeline_events)
        async with AsyncSessionLocal() as db:
            result = await db.execute(
                select(TriageAnalysis).where(TriageAnalysis.client_id == client_id)
            )
            analyses = result.scalars().all()
            deleted_db_count = len(analyses)

            if analyses:
                for analysis in analyses:
                    await db.delete(analysis)
                await db.commit()

        # Also cleanup any leftover JSON files
        deleted_file_count = 0
        if os.path.exists(RESULTS_DIR):
            for filename in os.listdir(RESULTS_DIR):
                if filename.startswith(f"triage_{client_id}_") and filename.endswith(".json"):
                    filepath = os.path.join(RESULTS_DIR, filename)
                    os.remove(filepath)
                    deleted_file_count += 1

        if deleted_db_count == 0:
            raise HTTPException(status_code=404, detail=f"No results found for client ID: {client_id}")

        return {"message": f"Deleted {deleted_db_count} analysis record(s) for client ID: {client_id}"}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting triage results for {client_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/triage/stop/{client_id}")
async def stop_analysis(
    client_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/stop/*"))):
    """
    หยุดการวิเคราะห์สำหรับ client_id ที่ระบุ
    """
    try:
        if client_id in active_analysis_tasks:
            # หยุดการทำงานของ task
            task = active_analysis_tasks[client_id]
            if not task.done():
                task.cancel()
                logger.info(f"Analysis stopped for client: {client_id}")
            
            # ลบ task ออกจาก active tasks
            del active_analysis_tasks[client_id]
            
            return {
                "success": True,
                "message": f"Analysis stopped for client: {client_id}"
            }
        else:
            return {
                "success": False,
                "message": f"No active analysis found for client: {client_id}"
            }
    except Exception as e:
        logger.error(f"Error stopping analysis for {client_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/triage/status")
async def get_api_status(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/status"))):
    """
    ดึงสถานะของ API
    """
    return {
        "status": "running",
        "timestamp": datetime.now().isoformat(),
        "results_directory": RESULTS_DIR,
        "total_results": len(os.listdir(RESULTS_DIR)) if os.path.exists(RESULTS_DIR) else 0,
        "active_analyses": len(active_analysis_tasks)
    }

# ================================
# CASE MANAGEMENT API ENDPOINTS
# ================================

from app.api.velociraptor.case_manager import CaseManager, create_case_from_triage

# Initialize Case Manager
case_manager = CaseManager()

# Pydantic models for Case Management
class CreateCaseRequest(BaseModel):
    case_name: str
    description: Optional[str] = ""
    priority: Optional[str] = "medium"
    tags: Optional[List[str]] = None
    client_id: Optional[str] = None
    client_name: Optional[str] = None
    tools_selected: Optional[List[str]] = None

class UpdateCaseRequest(BaseModel):
    case_name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    tags: Optional[List[str]] = None

class AddClientToCaseRequest(BaseModel):
    client_id: str
    client_name: Optional[str] = ""
    client_info: Optional[Dict[str, Any]] = None
    tools_selected: Optional[List[str]] = None

class AddResultsToCaseRequest(BaseModel):
    case_id: str
    client_id: str
    triage_results: Dict[str, Any]

class AddNoteRequest(BaseModel):
    note_text: str
    author: Optional[str] = ""
    note_type: Optional[str] = "general"

@app.post("/api/cases")
async def create_case(
    request: CreateCaseRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/cases"))):
    """
    สร้าง case ใหม่
    """
    try:
        case_id = case_manager.create_case(
            case_name=request.case_name,
            description=request.description,
            priority=request.priority,
            tags=request.tags
        )

        # ถ้ามี client_id เพิ่ม client เข้า case
        if request.client_id:
            case_manager.add_client_to_case(
                case_id=case_id,
                client_id=request.client_id,
                client_name=request.client_name or "",
                tools_selected=request.tools_selected
            )

        case = case_manager.get_case(case_id)
        return {"success": True, "case": case}

    except Exception as e:
        logger.error(f"Error creating case: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cases")
async def get_all_cases(
    status: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/cases"))):
    """
    ดึงรายการ cases ทั้งหมด
    """
    try:
        cases = case_manager.get_all_cases(status=status)
        return {"cases": cases}
    except Exception as e:
        logger.error(f"Error getting cases: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cases/{case_id}")
async def get_case(
    case_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/cases/*"))):
    """
    ดึงรายละเอียด case
    """
    try:
        case = case_manager.get_case(case_id)
        if not case:
            raise HTTPException(status_code=404, detail=f"Case not found: {case_id}")
        return {"case": case}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.put("/api/cases/{case_id}")
async def update_case(
    case_id: str,
    request: UpdateCaseRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "PUT", "/api/cases/*"))):
    """
    อัปเดตข้อมูล case
    """
    try:
        success = case_manager.update_case(
            case_id=case_id,
            case_name=request.case_name,
            description=request.description,
            status=request.status,
            priority=request.priority,
            tags=request.tags
        )

        if not success:
            raise HTTPException(status_code=404, detail=f"Case not found: {case_id}")

        case = case_manager.get_case(case_id)
        return {"success": True, "case": case}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/cases/{case_id}")
async def delete_case(
    case_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "DELETE", "/api/cases/*"))):
    """
    ลบ case
    """
    try:
        success = case_manager.delete_case(case_id)
        return {"success": success, "message": f"Case {case_id} deleted"}
    except Exception as e:
        logger.error(f"Error deleting case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/cases/{case_id}/clients")
async def add_client_to_case(
    case_id: str,
    request: AddClientToCaseRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/cases/*/clients"))):
    """
    เพิ่ม client เข้า case
    """
    try:
        client_row_id = case_manager.add_client_to_case(
            case_id=case_id,
            client_id=request.client_id,
            client_name=request.client_name,
            client_info=request.client_info,
            tools_selected=request.tools_selected
        )

        case = case_manager.get_case(case_id)
        return {"success": True, "case": case}

    except Exception as e:
        logger.error(f"Error adding client to case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cases/{case_id}/timeline")
async def get_case_timeline(
    case_id: str,
    client_id: Optional[str] = None,
    event_type: Optional[str] = None,
    limit: Optional[int] = 1000,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/cases/*/timeline"))):
    """
    ดึง timeline ของ case
    """
    try:
        timeline = case_manager.get_timeline(
            case_id=case_id,
            client_id=client_id,
            event_type=event_type,
            limit=limit
        )
        return {"timeline": timeline}
    except Exception as e:
        logger.error(f"Error getting timeline for case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cases/{case_id}/tool-results")
async def get_case_tool_results(
    case_id: str,
    client_id: Optional[str] = None,
    tool_name: Optional[str] = None,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/cases/*/tool-results"))):
    """
    ดึง tool results ของ case
    """
    try:
        results = case_manager.get_tool_results(
            case_id=case_id,
            client_id=client_id,
            tool_name=tool_name
        )
        return {"results": results}
    except Exception as e:
        logger.error(f"Error getting tool results for case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/cases/{case_id}/notes")
async def add_case_note(
    case_id: str,
    request: AddNoteRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/cases/*/notes"))):
    """
    เพิ่ม note เข้า case
    """
    try:
        note_id = case_manager.add_note(
            case_id=case_id,
            note_text=request.note_text,
            author=request.author,
            note_type=request.note_type
        )
        return {"success": True, "note_id": note_id}
    except Exception as e:
        logger.error(f"Error adding note to case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cases/{case_id}/notes")
async def get_case_notes(
    case_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/cases/*/notes"))):
    """
    ดึง notes ของ case
    """
    try:
        notes = case_manager.get_notes(case_id)
        return {"notes": notes}
    except Exception as e:
        logger.error(f"Error getting notes for case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/cases/from-triage")
async def create_case_from_triage_results(
    request: AddResultsToCaseRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/cases/from-triage"))):
    """
    สร้าง case จาก triage results
    """
    try:
        # Import serializer
        from app.utils.json_serializer import serialize_analysis_results

        # Serialize results first
        serialized_results = serialize_analysis_results(request.triage_results)

        case_id = request.case_id
        client_id = request.client_id

        # Get client info
        client_info = serialized_results.get('client_info', {})
        client_name = client_info.get('hostname', client_id)

        # ถ้า case_id มีอยู่แล้ว เพิ่ม client + results เข้า case
        if case_id:
            # Add client if not exists
            case_manager.add_client_to_case(
                case_id=case_id,
                client_id=client_id,
                client_name=client_name,
                client_info=client_info
            )

        # Add tool results
        tools_used = [tool for tool in serialized_results.keys()
                      if tool not in ['client_info', 'timeline', 'ai_analysis', 'analysis_info']]

        for tool_name in tools_used:
            tool_data = serialized_results.get(tool_name)
            if tool_data:
                case_manager.add_tool_result(
                    case_id=case_id,
                    client_id=client_id,
                    tool_name=tool_name,
                    results=tool_data
                )

        # Add timeline events
        if 'timeline' in serialized_results:
            timeline_data = serialized_results['timeline']
            if isinstance(timeline_data, dict) and 'events' in timeline_data:
                events = timeline_data['events']
            elif isinstance(timeline_data, list):
                events = timeline_data
            else:
                events = []

            # Add client_id to each event
            for event in events:
                event['client_id'] = client_id

            case_manager.add_timeline_events(case_id, events)

        case = case_manager.get_case(case_id)
        return {"success": True, "case": case}

    except Exception as e:
        logger.error(f"Error creating case from triage: {e}")
        import traceback
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/cases/{case_id}/statistics")
async def get_case_statistics(
    case_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/cases/*/statistics"))):
    """
    ดึงสถิติของ case
    """
    try:
        stats = case_manager.get_case_statistics(case_id)
        return {"statistics": stats}
    except Exception as e:
        logger.error(f"Error getting statistics for case {case_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ================================
# Import malware download functionality
from app.api.velociraptor.malware_download import router as malware_router
from app.api.velociraptor.forensic_triage_progress import router as progress_router

# Include malware download routes
app.include_router(malware_router)

# Include forensic triage progress tracking routes
app.include_router(progress_router)

# Include endpoint actions routes (Client Management, Quarantine, Live Shell)
from app.api.velociraptor.endpoint_actions import router as endpoint_actions_router
app.include_router(endpoint_actions_router)

# ============================================
# File Browser & Collection Endpoints
# ============================================

@app.post("/api/files/list", response_model=FileListResponse)
async def list_files(
    request: FileListRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/files/list"))):
    """
    List files on a client matching a glob pattern using VQL.
    """
    logger.info(f"=== Listing Files ===")
    logger.info(f"Client ID: {request.client_id}")
    logger.info(f"Glob Path: {request.glob_path}")

    try:
        # Initialize MCP session via SSE
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Call vql_glob_files tool
                result = await session.call_tool("vql_glob_files", {
                    "client_id": request.client_id,
                    "glob_path": request.glob_path
                })

                # Parse result
                files = []
                if hasattr(result, 'content') and result.content:
                    for content_item in result.content:
                        if hasattr(content_item, 'text'):
                            try:
                                parsed = json_module.loads(content_item.text)
                                if isinstance(parsed, list):
                                    files.extend(parsed)
                                elif isinstance(parsed, dict):
                                    files.append(parsed)
                            except json_module.JSONDecodeError as e:
                                logger.error(f"JSON parse error: {e}")

                logger.info(f"Found {len(files)} files")
                return FileListResponse(
                    status="success",
                    message=f"Found {len(files)} files",
                    files=files
                )

    except Exception as e:
        logger.error(f"Error listing files: {e}")
        import traceback
        traceback.print_exc()
        return FileListResponse(
            status="error",
            message=str(e),
            files=[]
        )

@app.post("/api/files/collect", response_model=FileCollectResponse)
async def collect_files_endpoint(
    request: FileCollectRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/files/collect"))):
    """
    Collect and upload files from a client using Generic.Collectors.File artifact.
    """
    logger.info(f"=== Collecting Files ===")
    logger.info(f"Client ID: {request.client_id}")
    logger.info(f"File Paths: {request.file_paths}")
    logger.info(f"Root: {request.root}")
    logger.info(f"Accessor: {request.accessor}")

    try:
        # Initialize MCP session via SSE
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Call collect_files tool
                file_paths_str = ",".join(request.file_paths)

                # Determine accessor: Linux/macOS need "file", Windows uses "auto"
                accessor = request.accessor if request.accessor else "auto"
                root = request.root if request.root else "C:"
                if root == "/" and accessor == "auto":
                    accessor = "file"

                result = await session.call_tool("collect_files", {
                    "client_id": request.client_id,
                    "file_paths": file_paths_str,
                    "Root": root,
                    "Accessor": accessor
                })

                # Parse result to get flow ID
                flow_id = None
                data = {}

                logger.info(f"Result type: {type(result)}")
                logger.info(f"Result has content: {hasattr(result, 'content')}")

                if hasattr(result, 'content') and result.content:
                    logger.info(f"Content length: {len(result.content)}")
                    for content_item in result.content:
                        logger.info(f"Content item type: {type(content_item)}")
                        logger.info(f"Content item has text: {hasattr(content_item, 'text')}")
                        if hasattr(content_item, 'text'):
                            logger.info(f"Content item text: {content_item.text[:500] if content_item.text else 'None'}")
                            try:
                                parsed = json_module.loads(content_item.text)
                                logger.info(f"Parsed data type: {type(parsed)}")
                                logger.info(f"Parsed data keys: {parsed.keys() if isinstance(parsed, dict) else 'N/A'}")

                                # MCP tool returns dict with flow_id, status, results, message
                                if isinstance(parsed, dict):
                                    data = parsed
                                    # Extract flow_id from response
                                    if 'flow_id' in parsed:
                                        flow_id = parsed['flow_id']
                                        logger.info(f"Found flow_id in dict: {flow_id}")
                                    elif 'FlowId' in parsed:
                                        flow_id = parsed['FlowId']
                                        logger.info(f"Found FlowId in dict: {flow_id}")
                                elif isinstance(parsed, list) and len(parsed) > 0:
                                    # If it's a list, take the first item
                                    data = parsed[0] if isinstance(parsed[0], dict) else {"results": parsed}
                                    # Try to extract flow ID from first result
                                    if 'flow_id' in data:
                                        flow_id = data['flow_id']
                                    elif 'FlowId' in data:
                                        flow_id = data['FlowId']
                            except json_module.JSONDecodeError as e:
                                logger.error(f"JSON parse error: {e}")
                else:
                    logger.warning("Result has no content attribute or content is empty")

                logger.info(f"File collection initiated. Flow ID: {flow_id}")

                # Get message from data if available
                message = "Files collected successfully"
                if isinstance(data, dict) and 'message' in data:
                    message = data['message']

                return FileCollectResponse(
                    status="success",
                    message=message,
                    flow_id=flow_id,
                    data=data
                )

    except Exception as e:
        logger.error(f"Error collecting files: {e}")
        import traceback
        traceback.print_exc()
        return FileCollectResponse(
            status="error",
            message=str(e),
            flow_id=None,
            data={}
        )


# ==================== File Download Endpoint ====================

@app.get("/api/download/{client_id}/{flow_id}/{file_path:path}")
async def download_file(
    client_id: str,
    flow_id: str,
    file_path: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/download/*"))):
    """
    Download a collected file from Velociraptor server.

    Reads the file from Velociraptor's VFS using read_file() with fs accessor,
    then base64-decodes the result. Velociraptor auto-decompresses stored files.
    """
    try:
        logger.info(f"Download request - Client: {client_id}, Flow: {flow_id}, File: {file_path}")

        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc
        import grpc
        import base64

        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"),
        )
        options = (
            ("grpc.ssl_target_name_override", "VelociraptorServer"),
            ("grpc.max_receive_message_length", 128 * 1024 * 1024),
        )
        channel = grpc.secure_channel(config["api_connection_string"], creds, options)
        stub = api_pb2_grpc.APIStub(channel)

        # Build VFS path — Velociraptor stores uploads under:
        # /clients/{client_id}/collections/{flow_id}/uploads/{accessor}/{file_path}
        # Try common accessors: file, auto, ntfs
        clean_path = file_path.replace("\\", "/").strip("/")
        accessors_to_try = ["file", "auto", "ntfs"]

        file_data = None
        for accessor in accessors_to_try:
            vfs_path = f"/clients/{client_id}/collections/{flow_id}/uploads/{accessor}/{clean_path}"
            logger.info(f"Trying VFS path: {vfs_path}")

            vql = (
                f"SELECT base64encode(string=read_file(filename='{vfs_path}', "
                f"accessor='fs', length=104857600)) AS Data FROM scope()"
            )

            request = api_pb2.VQLCollectorArgs(
                max_wait=30,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=vql)],
            )

            for response in stub.Query(request):
                if response.Response:
                    rows = json.loads(response.Response)
                    if rows and rows[0].get("Data"):
                        file_data = base64.b64decode(rows[0]["Data"])
                        logger.info(f"Found file via accessor '{accessor}': {len(file_data)} bytes")
                        break
            if file_data:
                break

        channel.close()

        if not file_data:
            raise HTTPException(status_code=404, detail="File not found in VFS")

        filename = clean_path.split("/")[-1]
        logger.info(f"Serving {filename} ({len(file_data)} bytes)")

        return StreamingResponse(
            iter([file_data]),
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error downloading file: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ==================== Memory Dump Download Endpoints ====================

@app.get("/api/triage/velociraptor-download-url/{client_id}/{flow_id}")
async def get_velociraptor_download_url(
    client_id: str,
    flow_id: str,
    filename: str = "PhysicalMemory.dd",
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/velociraptor-download-url/*"))):
    """
    Get the direct download URL from Velociraptor Web UI for a memory dump file.

    This returns the URL that users can use to download directly from Velociraptor,
    bypassing the need to go through MCP/SSE.

    Format matches actual Velociraptor download links:
    /api/v1/DownloadVFSFile?client_id=C.xxx&fs_components=clients&fs_components=C.xxx&...

    Args:
        client_id: Velociraptor client ID (e.g., C.1dacb68f8d6a6c22)
        flow_id: Flow ID from the collection (e.g., F.D4R6UE2LTI802)
        filename: Name of the memory dump file (default: PhysicalMemory.dd)

    Returns:
        Direct download URL to Velociraptor Web UI with proper fs_components
    """
    try:
        logger.info(f"=== Getting Velociraptor Download URL ===")
        logger.info(f"Client ID: {client_id}")
        logger.info(f"Flow ID: {flow_id}")
        logger.info(f"Filename: {filename}")

        # Get Velociraptor server URL from environment or config
        velociraptor_url = settings.velociraptor_gui_url or "https://localhost:8889"

        # Construct VFS path components for memory dump file
        # Path: clients/{client_id}/collections/{flow_id}/uploads/auto/{filename}
        fs_components = [
            "clients",
            client_id,
            "collections",
            flow_id,
            "uploads",
            "auto",
            filename
        ]

        # Build query string with multiple fs_components parameters
        fs_params = "&".join([f"fs_components={comp}" for comp in fs_components])

        # Construct the download URL using DownloadVFSFile endpoint
        # Format matches actual Velociraptor links
        download_url = (
            f"{velociraptor_url}/api/v1/DownloadVFSFile?"
            f"client_id={client_id}&"
            f"{fs_params}&"
            f"padding=false&"
            f"zip=false&"
            f"vfs_path={filename}&"
            f"org_id=root"
        )

        # Also provide VFS browser URL
        vfs_url = f"{velociraptor_url}/vfs/{client_id}/collections/{flow_id}/uploads"

        # Alternative: Download entire flow as ZIP
        flow_zip_url = f"{velociraptor_url}/api/v1/DownloadFlowResults?client_id={client_id}&flow_id={flow_id}"

        logger.info(f"Download URL: {download_url}")
        logger.info(f"VFS URL: {vfs_url}")

        return {
            "status": "success",
            "download_url": download_url,
            "flow_zip_url": flow_zip_url,
            "vfs_url": vfs_url,
            "velociraptor_gui_url": velociraptor_url,
            "client_id": client_id,
            "flow_id": flow_id,
            "filename": filename,
            "instructions": {
                "method_1": "Click download_url to download the memory dump file directly",
                "method_2": "Click flow_zip_url to download the entire flow as ZIP",
                "method_3": "Open vfs_url in browser to browse and download individual files",
                "note": "You may need to login to Velociraptor Web UI first"
            }
        }

    except Exception as e:
        logger.error(f"Error getting Velociraptor download URL: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/triage/create-memory-download/{client_id}/{flow_id}")
async def create_memory_download_pack(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/create-memory-download/*"))):
    """
    Create a download pack (ZIP) for memory dump using Velociraptor's create_flow_download.

    Returns download information including VFS path to the created ZIP file.
    """
    try:
        logger.info(f"=== Creating Memory Download Pack ===")
        logger.info(f"Client ID: {client_id}")
        logger.info(f"Flow ID: {flow_id}")

        # Initialize MCP session via SSE
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Call create_flow_download_pack tool
                result = await session.call_tool("create_flow_download_pack", {
                    "client_id": client_id,
                    "flow_id": flow_id,
                    "wait": True,
                    "format": "zip"
                })

                logger.info(f"Result type: {type(result)}")
                logger.info(f"Result: {result}")

                # Parse result
                if hasattr(result, 'content') and result.content:
                    for content_item in result.content:
                        if hasattr(content_item, 'text'):
                            try:
                                parsed = json_module.loads(content_item.text)
                                logger.info(f"Parsed download pack info: {parsed}")

                                if isinstance(parsed, list):
                                    if len(parsed) > 0:
                                        pack_info = parsed[0]
                                    else:
                                        # Handle empty list response - this might mean the download pack is still being created
                                        logger.warning("Received empty list from create_flow_download_pack - download pack might still be processing")
                                        return {
                                            "status": "processing",
                                            "message": "Download pack is still being created. Please wait a moment and try again."
                                        }
                                elif isinstance(parsed, dict):
                                    pack_info = parsed
                                else:
                                    raise HTTPException(status_code=500, detail="Unexpected response format")

                                # Extract VFS path for the ZIP file
                                # create_flow_download returns: {VFSPath: "...", Size: ..., ...}
                                vfs_path = pack_info.get('VFSPath') or pack_info.get('vfs_path')

                                if not vfs_path:
                                    logger.error(f"No VFS path in pack_info: {pack_info}")
                                    raise HTTPException(status_code=500, detail="No VFS path in response")

                                # Create download URL for the ZIP file
                                # VFS path format: /clients/{client_id}/downloads/{flow_id}/...
                                download_url = f"/api/vfs/download?path={vfs_path}"

                                return {
                                    "status": "success",
                                    "vfs_path": vfs_path,
                                    "download_url": download_url,
                                    "pack_info": pack_info
                                }

                            except json_module.JSONDecodeError as e:
                                logger.error(f"JSON parse error: {e}")
                                raise HTTPException(status_code=500, detail="Failed to parse response")

        raise HTTPException(status_code=500, detail="No valid response from MCP tool")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating memory download pack: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# NOTE: Direct backend download of large memory dumps (5GB+) is not practical
# because Velociraptor's VQL/gRPC API requires loading the entire file into memory.
# Users should use the direct Velociraptor download URL instead (requires browser login once).
#
# Kept the velociraptor-download-url endpoint above which generates the correct URL.


@app.get("/api/triage/check-flow-status/{client_id}/{flow_id}")
async def check_flow_status(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/check-flow-status/*"))):
    """
    Check if a Velociraptor flow has completed.

    This endpoint allows frontend to poll for flow completion without blocking.

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID to check

    Returns:
        Flow status and download info if completed
    """
    try:
        logger.info(f"=== Checking Flow Status ===")
        logger.info(f"Client ID: {client_id}, Flow ID: {flow_id}")

        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Check flow status using MCP tool
                result = await session.call_tool("check_flow_completion", {
                    "client_id": client_id,
                    "flow_id": flow_id
                })

                logger.info(f"Flow status result: {result}")

                # Parse result
                status_data = None
                if hasattr(result, 'content') and isinstance(result.content, list):
                    for item in result.content:
                        if hasattr(item, 'text'):
                            status_data = json_module.loads(item.text)
                            break

                if not status_data:
                    return {"status": "unknown", "error": "Failed to get flow status"}

                # If completed, generate download links
                status = status_data.get("status")
                if status == "completed" or status == "FINISHED":
                    velociraptor_url = settings.velociraptor_gui_url or "https://veloc-dfir.xyz"
                    download_url = f"{velociraptor_url}/api/v1/DownloadFlowResults?client_id={client_id}&flow_id={flow_id}"
                    vfs_url = f"{velociraptor_url}/vfs/{client_id}/collections/{flow_id}/uploads"

                    return {
                        "status": "completed",
                        "flow_id": flow_id,
                        "client_id": client_id,
                        "download_url": download_url,
                        "vfs_url": vfs_url,
                        "velociraptor_gui_url": velociraptor_url,
                        "completion_info": status_data
                    }
                else:
                    return status_data

    except Exception as e:
        logger.error(f"Error checking flow status: {e}")
        import traceback
        traceback.print_exc()
        return {"status": "error", "error": str(e)}


@app.get("/api/vfs/download")
async def download_vfs_file(
    path: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/vfs/download"))):
    """
    Stream download a file from Velociraptor VFS using gRPC VQL.

    Supports large files by streaming chunks.

    Query params:
        path: VFS path to the file (e.g., fs:/downloads/C.xxx/F.xxx/file.zip)
    """
    try:
        logger.info(f"=== VFS File Download ===")
        logger.info(f"VFS Path: {path}")

        import grpc
        import io
        import base64
        import yaml
        from pyvelociraptor import api_pb2
        from pyvelociraptor import api_pb2_grpc

        # Load config from environment variable or default path
        config_path = settings.velociraptor_api_config_path

        with open(config_path, 'r') as f:
            config = yaml.safe_load(f)

        # Get credentials from inline config (not file paths)
        ca_certificate = config.get('ca_certificate', '').encode('utf-8')
        client_cert = config.get('client_cert', '').encode('utf-8')
        client_private_key = config.get('client_private_key', '').encode('utf-8')
        server_address = config.get('api_connection_string', 'localhost:8001')

        # Create gRPC credentials
        creds = grpc.ssl_channel_credentials(
            root_certificates=ca_certificate,
            private_key=client_private_key,
            certificate_chain=client_cert
        )

        # Create channel and stub with ssl_target_name_override
        # The certificate CN is 'api', so we need to override the target name
        options = [('grpc.ssl_target_name_override', 'api')]
        channel = grpc.secure_channel(server_address, creds, options=options)
        stub = api_pb2_grpc.APIStub(channel)

        # Extract filename from path
        filename = path.split('/')[-1]

        # Use VQL to read file from VFS - read_file with fs accessor
        vql = f'SELECT read_file(filename="{path}", accessor="fs") AS Data FROM scope()'

        logger.info(f"VQL Query: {vql}")

        request = api_pb2.VQLCollectorArgs(
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        file_data = io.BytesIO()
        total_size = 0

        try:
            for response in stub.Query(request):
                if response.Response:
                    import json
                    results = json.loads(response.Response)
                    if results and len(results) > 0:
                        data = results[0].get('Data')
                        if data:
                            # Data is base64 encoded
                            decoded = base64.b64decode(data)
                            file_data.write(decoded)
                            total_size += len(decoded)
                            logger.info(f"Received data: {len(decoded)} bytes")
        except grpc.RpcError as e:
            logger.error(f"gRPC error: {e.code()} - {e.details()}")
            channel.close()
            raise HTTPException(status_code=500, detail=f"gRPC error: {e.details()}")

        channel.close()

        if total_size == 0:
            raise HTTPException(status_code=404, detail="File not found or empty")

        logger.info(f"Downloaded {total_size} bytes for file: {filename}")

        # Reset buffer position
        file_data.seek(0)

        # Stream the file
        return StreamingResponse(
            file_data,
            media_type="application/zip",
            headers={
                "Content-Disposition": f"attachment; filename=\"{filename}\"",
                "Content-Length": str(total_size)
            }
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error downloading VFS file: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ==================== Startup Items Endpoint ====================

class StartupItemsRequest(BaseModel):
    client_id: str
    also_upload: Optional[bool] = False

@app.post("/api/triage/startup-items")
async def get_startup_items_endpoint(
    request: StartupItemsRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/startup-items"))):
    """
    Get Windows startup items (registry run keys and startup folders).
    """
    try:
        logger.info(f"=== Get Startup Items ===")
        logger.info(f"Client ID: {request.client_id}")
        logger.info(f"Also Upload: {request.also_upload}")

        # Initialize MCP session via SSE
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Call get_startup_items tool
                result = await session.call_tool("get_startup_items", {
                    "client_id": request.client_id,
                    "also_upload": request.also_upload
                })

                # Parse result
                startup_items = []
                if hasattr(result, 'content') and result.content:
                    for content_item in result.content:
                        if hasattr(content_item, 'text'):
                            try:
                                parsed = json_module.loads(content_item.text)
                                if isinstance(parsed, list):
                                    startup_items = parsed
                                elif isinstance(parsed, dict) and 'error' in parsed:
                                    raise HTTPException(status_code=500, detail=parsed['error'])
                            except json_module.JSONDecodeError as e:
                                logger.error(f"JSON parse error: {e}")
                                raise HTTPException(status_code=500, detail="Failed to parse response")

                logger.info(f"Found {len(startup_items)} startup items")
                return {
                    "status": "success",
                    "data": startup_items,
                    "count": len(startup_items)
                }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting startup items: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ==================== Notebook Management Endpoints ====================

@app.get("/api/notebooks")
async def list_notebooks_endpoint(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/notebooks"))):
    """
    List all Velociraptor notebooks from local database.

    Returns:
        {
            "status": "success",
            "data": [...notebooks...],
            "count": <number>
        }
    """
    try:
        logger.info("=== List Notebooks from Database ===")

        # Read from local database
        import sys
        sys.path.insert(0, os.path.dirname(__file__))
        from notebook_manager import NotebookManager

        db_path = os.path.join("/code/database", "notebooks.db")
        notebook_manager = NotebookManager(db_path=db_path)

        logger.info(f"Using database: {db_path}")

        notebooks = notebook_manager.list_notebooks(limit=1000)

        # Convert to API response format
        notebooks_data = []
        for nb in notebooks:
            notebooks_data.append({
                "notebook_id": nb['notebook_id'],
                "name": nb['name'],
                "description": nb['description'],
                "creator": nb['creator'],
                "created_time": nb['created_time'],
                "modified_time": nb['modified_time'],
                "collaborators": nb['collaborators'],
                "notebook_type": nb.get('notebook_type', 'global'),
                "public": nb.get('public', True)
            })

        logger.info(f"Found {len(notebooks_data)} notebooks in database")

        return {
            "status": "success",
            "data": notebooks_data,
            "count": len(notebooks_data)
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error listing notebooks: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class GetNotebookRequest(BaseModel):
    notebook_id: str


@app.post("/api/notebooks/get")
async def get_notebook_endpoint(
    request: GetNotebookRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/get"))):
    """
    Get complete notebook with all cells using gRPC.

    Args:
        notebook_id: Notebook identifier

    Returns:
        {
            "status": "success",
            "data": {
                "metadata": {...},
                "cells": [...]
            }
        }
    """
    try:
        logger.info(f"=== Get Notebook: {request.notebook_id} ===")

        import grpc
        import json as json_module
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc

        # First, get notebook info from database
        import sys
        sys.path.insert(0, os.path.dirname(__file__))
        from notebook_manager import NotebookManager

        db_path = os.path.join("/code/database", "notebooks.db")
        notebook_manager = NotebookManager(db_path=db_path)
        db_notebook = notebook_manager.get_notebook(request.notebook_id)

        if not db_notebook:
            raise HTTPException(status_code=404, detail="Notebook not found in database")

        # Load Velociraptor config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup SSL credentials
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"))

        options = (('grpc.ssl_target_name_override', "VelociraptorServer",),)

        # Get notebook details from Velociraptor
        with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Use notebook_get() VQL function
            vql = f"""
            SELECT notebook_get(notebook_id="{request.notebook_id}") AS Notebook
            FROM scope()
            """

            vql_request = api_pb2.VQLCollectorArgs(
                max_wait=5,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    Name="GetNotebook",
                    VQL=vql,
                )],
            )

            notebook_raw = None
            for response in stub.Query(vql_request):
                if response.Response:
                    package = json_module.loads(response.Response)
                    for row in package:
                        if 'Notebook' in row:
                            notebook_raw = row['Notebook']
                            break

        if not notebook_raw:
            # Return basic info from database if Velociraptor query fails
            logger.warning(f"Could not get notebook from Velociraptor, using database info")
            notebook_data = {
                "metadata": {
                    "notebook_id": db_notebook['notebook_id'],
                    "name": db_notebook['name'],
                    "description": db_notebook['description'],
                    "creator": db_notebook['creator'],
                    "created_time": db_notebook['created_time'],
                    "modified_time": db_notebook['modified_time'],
                },
                "cells": []
            }
        else:
            # Transform Velociraptor response to expected format
            cells = []
            if 'cell_metadata' in notebook_raw:
                for cell in notebook_raw['cell_metadata']:
                    output = cell.get('output', '')
                    cell_type = cell.get('type', 'markdown')

                    # For VQL cells with data, convert to HTML table
                    if cell_type == 'vql':
                        logger.info(f"=== VQL Cell: {cell.get('cell_id')} ===")
                        logger.info(f"Input: {cell.get('input', '')[:100]}...")
                        logger.info(f"Has 'data' field: {'data' in cell}")

                        if 'data' in cell:
                            data_raw = cell.get('data', '{}')
                            logger.info(f"Data field (raw): {data_raw[:500]}...")

                            try:
                                cell_data = json_module.loads(data_raw)
                                logger.info(f"Data type: {type(cell_data)}")
                                logger.info(f"Data is list: {isinstance(cell_data, list)}")

                                if isinstance(cell_data, list):
                                    logger.info(f"Number of rows: {len(cell_data)}")
                                    if len(cell_data) > 0:
                                        logger.info(f"First row: {cell_data[0]}")
                                        logger.info(f"First row keys: {list(cell_data[0].keys()) if isinstance(cell_data[0], dict) else 'Not a dict'}")
                                        # Convert JSON data to HTML table
                                        output = convert_to_html_table(cell_data)
                                        logger.info(f"Converted to HTML table ({len(output)} chars)")
                                    else:
                                        logger.info("Data is empty list")
                                        output = "<p class='vql-info'>✓ VQL query executed successfully. No data returned or results stored separately.</p>"
                                elif isinstance(cell_data, dict) and len(cell_data) == 0:
                                    logger.warning(f"Data is empty dict - will execute VQL to get results")
                                    # Don't set output here, let the VQL execution below handle it
                                else:
                                    logger.warning(f"Data is not a list: {type(cell_data)}")
                            except Exception as e:
                                logger.error(f"Error converting VQL data to table: {e}")
                                import traceback
                                logger.error(traceback.format_exc())

                        # For ALL VQL cells, try to execute query and get fresh results
                        # Check if we need to execute VQL (either no data or has velo-csv-viewer)
                        should_execute = (
                            (not cell.get('data') or cell.get('data') == '{}') or
                            '<velo-csv-viewer' in output
                        )

                        if should_execute and cell.get('input'):
                            logger.info(f"VQL cell needs execution")
                            logger.info(f"Output preview: {output[:200]}...")
                            logger.info(f"Attempting to execute VQL cell: {cell.get('input')[:100]}...")

                            try:
                                # Execute the VQL query from the cell input
                                vql_query = cell.get('input', '')

                                # Open a new connection for this query
                                with grpc.secure_channel(config["api_connection_string"], creds, options) as exec_channel:
                                    exec_stub = api_pb2_grpc.APIStub(exec_channel)

                                    vql_req = api_pb2.VQLCollectorArgs(
                                        max_wait=10,
                                        max_row=1000,
                                        Query=[api_pb2.VQLRequest(
                                            Name="ExecuteCellVQL",
                                            VQL=vql_query,
                                        )],
                                    )

                                    results = []
                                    for resp in exec_stub.Query(vql_req):
                                        if resp.Response:
                                            pkg = json_module.loads(resp.Response)
                                            results.extend(pkg)
                                            logger.info(f"Fetched {len(pkg)} rows")
                                        if resp.log and 'ERROR' in resp.log:
                                            logger.error(f"VQL Error: {resp.log}")

                                    if results:
                                        logger.info(f"Total: {len(results)} rows from VQL execution")
                                        output = convert_to_html_table(results)
                                    else:
                                        logger.warning("No results from VQL execution")
                                        output = "<p class='vql-info'>✓ VQL query executed. No results returned.</p>"

                            except Exception as e:
                                logger.error(f"Error executing VQL cell: {e}")
                                import traceback
                                logger.error(traceback.format_exc())
                                output = f"<p class='vql-error'>❌ Error executing VQL: {str(e)}</p>"

                    cells.append({
                        'cell_id': cell.get('cell_id'),
                        'type': cell_type,
                        'input': cell.get('input', ''),
                        'output': output,
                        'timestamp': cell.get('timestamp'),
                        'messages': cell.get('messages', []),
                        'current_version': cell.get('current_version'),
                        'data': cell.get('data', '{}'),
                    })

            notebook_data = {
                "metadata": {
                    "notebook_id": notebook_raw.get('notebook_id'),
                    "name": notebook_raw.get('name'),
                    "description": notebook_raw.get('description', ''),
                    "creator": notebook_raw.get('creator'),
                    "created_time": notebook_raw.get('created_time'),
                    "modified_time": notebook_raw.get('modified_time'),
                    "public": notebook_raw.get('public', False),
                },
                "cells": cells
            }

        return {
            "status": "success",
            "data": notebook_data
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting notebook: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class GetNotebookCellRequest(BaseModel):
    notebook_id: str
    cell_id: str


@app.post("/api/notebooks/cell")
async def get_notebook_cell_endpoint(
    request: GetNotebookCellRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/cell"))):
    """
    Get a specific cell from a notebook.

    Args:
        notebook_id: Notebook identifier
        cell_id: Cell identifier

    Returns:
        {
            "status": "success",
            "data": {...cell data...}
        }
    """
    try:
        logger.info(f"=== Get Notebook Cell: {request.notebook_id}/{request.cell_id} ===")

        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Call get_notebook_cell tool
                result = await session.call_tool("get_notebook_cell", {
                    "notebook_id": request.notebook_id,
                    "cell_id": request.cell_id
                })

                # Parse result
                cell_data = None
                if hasattr(result, 'content') and result.content:
                    for content_item in result.content:
                        if hasattr(content_item, 'text'):
                            try:
                                parsed = json_module.loads(content_item.text)
                                if isinstance(parsed, dict):
                                    if 'error' in parsed:
                                        raise HTTPException(status_code=404, detail=parsed['error'])
                                    cell_data = parsed
                            except json_module.JSONDecodeError as e:
                                logger.error(f"JSON parse error: {e}")
                                raise HTTPException(status_code=500, detail="Failed to parse response")

                if not cell_data:
                    raise HTTPException(status_code=404, detail="Cell not found")

                logger.info(f"Cell retrieved: {cell_data.get('type')}")

                return {
                    "status": "success",
                    "data": cell_data
                }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting notebook cell: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class SearchNotebooksRequest(BaseModel):
    query: str
    search_cells: Optional[bool] = False


@app.post("/api/notebooks/search")
async def search_notebooks_endpoint(
    request: SearchNotebooksRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/search"))):
    """
    Search for notebooks by name, description, or cell content.

    Args:
        query: Search term (regex pattern)
        search_cells: If True, also search within cell content

    Returns:
        {
            "status": "success",
            "data": [...matching notebooks...],
            "count": <number>
        }
    """
    try:
        logger.info(f"=== Search Notebooks: '{request.query}' ===")
        logger.info(f"Search cells: {request.search_cells}")

        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                # Call search_notebooks tool
                result = await session.call_tool("search_notebooks", {
                    "query": request.query,
                    "search_cells": request.search_cells
                })

                # Parse result
                notebooks = []
                if hasattr(result, 'content') and result.content:
                    for content_item in result.content:
                        if hasattr(content_item, 'text'):
                            try:
                                parsed = json_module.loads(content_item.text)
                                if isinstance(parsed, list):
                                    notebooks = parsed
                                elif isinstance(parsed, dict) and 'error' in parsed:
                                    raise HTTPException(status_code=500, detail=parsed['error'])
                            except json_module.JSONDecodeError as e:
                                logger.error(f"JSON parse error: {e}")
                                raise HTTPException(status_code=500, detail="Failed to parse response")

                logger.info(f"Found {len(notebooks)} matching notebooks")

                return {
                    "status": "success",
                    "data": notebooks,
                    "count": len(notebooks)
                }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error searching notebooks: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class ExportNotebookRequest(BaseModel):
    notebook_id: str


@app.post("/api/notebooks/export")
async def export_notebook_endpoint(
    request: ExportNotebookRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/export"))):
    """
    Export notebook as Markdown.

    Args:
        notebook_id: Notebook identifier

    Returns:
        {
            "status": "success",
            "data": {
                "notebook_id": "...",
                "markdown": "...",
                "length": <chars>
            }
        }
    """
    try:
        logger.info(f"=== Export Notebook: {request.notebook_id} ===")

        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import json as json_module

        SSE_ENDPOINT = settings.mcp_sse_endpoint

        # Collect result inside SSE context, process outside
        raw_text = None
        async with sse_client(SSE_ENDPOINT) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()

                result = await session.call_tool("export_notebook_markdown", {
                    "notebook_id": request.notebook_id
                })

                if hasattr(result, 'content') and result.content:
                    for content_item in result.content:
                        if hasattr(content_item, 'text'):
                            raw_text = content_item.text
                            break

        # Process result outside SSE context to avoid ExceptionGroup crash
        if not raw_text:
            raise HTTPException(status_code=404, detail="Export failed — no response from MCP")

        try:
            parsed = json_module.loads(raw_text)
        except json_module.JSONDecodeError as e:
            logger.error(f"JSON parse error: {e}")
            raise HTTPException(status_code=500, detail="Failed to parse response")

        if isinstance(parsed, dict) and 'error' in parsed:
            raise HTTPException(status_code=404, detail=parsed['error'])

        logger.info(f"Markdown exported: {parsed.get('length')} characters")

        return {
            "status": "success",
            "data": parsed
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error exporting notebook: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class CreateNotebookRequest(BaseModel):
    name: str
    description: Optional[str] = ""
    notebook_type: Optional[str] = "global"  # global, collection, hunt
    collaborators: Optional[list] = []


@app.post("/api/notebooks/create")
async def create_notebook_endpoint(
    request: CreateNotebookRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/create"))):
    """
    Create a new Velociraptor notebook using gRPC API.

    Args:
        name: Notebook name
        description: Notebook description
        notebook_type: Type of notebook (global, collection, hunt, triage)
        collaborators: List of collaborator emails

    Returns:
        {
            "status": "success",
            "data": {
                "notebook_id": "...",
                "name": "...",
                ...
            },
            "message": "..."
        }
    """
    try:
        logger.info(f"=== Create Notebook: {request.name} ===")
        logger.info(f"Type: {request.notebook_type}, Collaborators: {request.collaborators}")

        import grpc
        import json as json_module
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc

        # Load Velociraptor config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup SSL credentials
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"))

        options = (('grpc.ssl_target_name_override', "VelociraptorServer",),)

        # Connect to Velociraptor server
        with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Build VQL query to create notebook
            collaborators_json = json_module.dumps(request.collaborators) if request.collaborators else "[]"
            vql = f"""
            SELECT notebook_create(
                name={json_module.dumps(request.name)},
                description={json_module.dumps(request.description)},
                collaborators={collaborators_json},
                public="Y"
            ) AS NotebookId FROM scope()
            """

            logger.info(f"Executing VQL: {vql}")

            # Execute VQL query
            vql_request = api_pb2.VQLCollectorArgs(
                max_wait=1,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    Name="CreateNotebook",
                    VQL=vql,
                )],
            )

            notebook_id = None
            for response in stub.Query(vql_request):
                if response.Response:
                    package = json_module.loads(response.Response)
                    for row in package:
                        logger.info(f"Response row: {row}")
                        if 'NotebookId' in row and row['NotebookId']:
                            notebook_id = row['NotebookId']
                            logger.info(f"Notebook created: {notebook_id}")
                if response.log:
                    logger.info(f"VQL Log: {response.log}")

        if notebook_id:
            import time
            current_time = int(time.time())

            # Extract notebook_id from response (might be dict or string)
            if isinstance(notebook_id, dict) and 'notebook_id' in notebook_id:
                actual_notebook_id = notebook_id['notebook_id']
                notebook_metadata = notebook_id
            elif isinstance(notebook_id, str):
                actual_notebook_id = notebook_id
                notebook_metadata = {}
            else:
                actual_notebook_id = notebook_id.get('notebook_id') if isinstance(notebook_id, dict) else notebook_id
                notebook_metadata = notebook_id if isinstance(notebook_id, dict) else {}

            response_data = {
                "notebook_id": actual_notebook_id,
                "name": request.name,
                "description": request.description,
                "notebook_type": request.notebook_type,
                "creator": "api_user",
                "created_time": current_time,
                "modified_time": current_time,
                "collaborators": request.collaborators or []
            }

            # Save to database
            import sys
            sys.path.insert(0, os.path.dirname(__file__))
            from notebook_manager import NotebookManager

            db_path = os.path.join("/code/database", "notebooks.db")
            notebook_manager = NotebookManager(db_path=db_path)
            saved = notebook_manager.add_notebook(
                notebook_id=actual_notebook_id,
                name=request.name,
                description=request.description,
                notebook_type=request.notebook_type,
                creator="api_user",
                public=True,
                created_time=current_time,
                modified_time=current_time,
                collaborators=request.collaborators or [],
                metadata=notebook_metadata
            )

            if saved:
                logger.info(f"Notebook saved to database: {actual_notebook_id}")
            else:
                logger.warning(f"Failed to save notebook to database: {actual_notebook_id}")

            logger.info(f"Notebook created successfully: {actual_notebook_id}")

            return {
                "status": "success",
                "data": response_data,
                "message": f"Notebook created: {actual_notebook_id}"
            }
        else:
            raise HTTPException(status_code=500, detail="Failed to create notebook - no notebook ID returned")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating notebook: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class AddCellRequest(BaseModel):
    notebook_id: str
    cell_type: str  # markdown or vql
    content: str


@app.post("/api/notebooks/add-cell")
async def add_cell_endpoint(
    request: AddCellRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/add-cell"))):
    """
    Add a cell to an existing notebook using gRPC.

    Args:
        notebook_id: Notebook identifier
        cell_type: Type of cell (markdown or vql)
        content: Cell content

    Returns:
        {
            "status": "success",
            "data": {
                "cell_id": "...",
                ...
            },
            "message": "..."
        }
    """
    try:
        logger.info(f"=== Add Cell to Notebook: {request.notebook_id} ===")
        logger.info(f"Cell type: {request.cell_type}")
        logger.info(f"Content length: {len(request.content)} characters")

        import grpc
        import json as json_module
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc

        # Load Velociraptor config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup SSL credentials
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"))

        options = (('grpc.ssl_target_name_override', "VelociraptorServer",),)

        # Connect to Velociraptor server
        with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Step 1: Add cell using notebook_update_cell()
            vql_add_cell = f"""
            SELECT notebook_update_cell(
                notebook_id="{request.notebook_id}",
                type="{request.cell_type}",
                input={json_module.dumps(request.content)}
            ) AS Result FROM scope()
            """

            logger.info(f"Step 1: Adding {request.cell_type} cell to notebook")

            vql_request = api_pb2.VQLCollectorArgs(
                max_wait=5,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    Name="AddCell",
                    VQL=vql_add_cell,
                )],
            )

            cell_result = None
            cell_id = None
            for response in stub.Query(vql_request):
                if response.Response:
                    package = json_module.loads(response.Response)
                    for row in package:
                        logger.info(f"Add cell response: {row}")
                        if 'Result' in row:
                            cell_result = row['Result']
                            if isinstance(cell_result, dict):
                                cell_id = cell_result.get('cell_id')
                if response.log:
                    logger.info(f"VQL Log: {response.log}")

            # Step 2: If VQL cell, execute the query and get results
            vql_results = None
            if request.cell_type == 'vql' and request.content.strip():
                logger.info(f"Step 2: Executing VQL query: {request.content[:100]}...")

                try:
                    # Execute the VQL query
                    vql_exec_request = api_pb2.VQLCollectorArgs(
                        max_wait=10,
                        max_row=1000,
                        Query=[api_pb2.VQLRequest(
                            Name="ExecuteVQL",
                            VQL=request.content,
                        )],
                    )

                    results = []
                    for response in stub.Query(vql_exec_request):
                        if response.Response:
                            package = json_module.loads(response.Response)
                            results.extend(package)
                            logger.info(f"Got {len(package)} rows from VQL query")
                        if response.log:
                            logger.info(f"VQL Execution Log: {response.log}")

                    vql_results = results
                    logger.info(f"Total VQL results: {len(results)} rows")

                except Exception as e:
                    logger.error(f"Error executing VQL query: {e}")
                    vql_results = None

        if cell_result or vql_results is not None:
            # Extract cell_id from result
            if isinstance(cell_result, dict):
                cell_id = cell_result.get('cell_id', cell_id or 'unknown')
            elif not cell_id:
                cell_id = str(cell_result) if cell_result else 'unknown'

            import time
            response_data = {
                "cell_id": cell_id,
                "notebook_id": request.notebook_id,
                "type": request.cell_type,
                "input": request.content,
                "timestamp": int(time.time())
            }

            # Add VQL results if available
            if vql_results is not None:
                response_data["vql_results"] = vql_results
                response_data["results_count"] = len(vql_results)
                logger.info(f"Cell added with {len(vql_results)} VQL results")
            else:
                logger.info(f"Cell added: {cell_id}")

            return {
                "status": "success",
                "data": response_data,
                "message": f"Cell added: {cell_id}" + (f" with {len(vql_results)} results" if vql_results else "")
            }
        else:
            raise HTTPException(status_code=500, detail="Failed to add cell - no result returned")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error adding cell: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


class DeleteNotebookRequest(BaseModel):
    notebook_id: str

class DeleteCellRequest(BaseModel):
    notebook_id: str
    cell_id: str

@app.post("/api/notebooks/delete")
async def delete_notebook_endpoint(
    request: DeleteNotebookRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/delete"))):
    """Delete a notebook from Velociraptor server and database"""
    logger.info(f"Delete notebook request: {request.notebook_id}")

    try:
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc
        import grpc
        import json as json_module

        # Load Velociraptor config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup gRPC connection
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8")
        )

        options = (('grpc.ssl_target_name_override', "VelociraptorServer",),)

        with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Use notebook_delete VQL function
            vql_delete_notebook = f"""
            SELECT notebook_delete(
                notebook_id="{request.notebook_id}"
            ) AS Result FROM scope()
            """

            logger.info(f"Executing VQL: {vql_delete_notebook}")

            vql_request = api_pb2.VQLCollectorArgs(
                max_wait=2,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    Name="DeleteNotebook",
                    VQL=vql_delete_notebook,
                )],
            )

            delete_result = None
            for response in stub.Query(vql_request):
                if response.Response:
                    package = json_module.loads(response.Response)
                    logger.info(f"Delete notebook response: {package}")
                    if package and len(package) > 0:
                        delete_result = package[0].get('Result', True)
                if response.log:
                    logger.info(f"VQL Log: {response.log}")

        # Also delete from local database
        import sys
        sys.path.insert(0, os.path.dirname(__file__))
        from notebook_manager import NotebookManager

        db_path = os.path.join("/code/database", "notebooks.db")
        notebook_manager = NotebookManager(db_path=db_path)
        db_deleted = notebook_manager.delete_notebook(request.notebook_id)

        logger.info(f"Deleted from database: {db_deleted}")

        if delete_result is not None or db_deleted:
            return {
                "status": "success",
                "data": {
                    "notebook_id": request.notebook_id,
                    "deleted": True,
                    "deleted_from_server": delete_result is not None,
                    "deleted_from_db": db_deleted
                },
                "message": f"Notebook {request.notebook_id} deleted successfully"
            }
        else:
            raise HTTPException(status_code=500, detail="Failed to delete notebook")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting notebook: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/notebooks/delete-cell")
async def delete_cell_endpoint(
    request: DeleteCellRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/notebooks/delete-cell"))):
    """Delete a cell from a notebook"""
    logger.info(f"Delete cell request for notebook: {request.notebook_id}, cell: {request.cell_id}")

    try:
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc
        import grpc
        import json as json_module

        # Load Velociraptor config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup gRPC connection
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8")
        )

        options = (('grpc.ssl_target_name_override', "VelociraptorServer",),)

        with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Use notebook_update_cell to delete the cell
            # Try setting input to empty string which might effectively "clear" the cell
            vql_delete_cell = f"""
            SELECT notebook_update_cell(
                notebook_id="{request.notebook_id}",
                cell_id="{request.cell_id}",
                input=""
            ) AS Result FROM scope()
            """

            logger.info(f"Executing VQL to clear cell: {vql_delete_cell}")

            vql_request = api_pb2.VQLCollectorArgs(
                max_wait=1,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    Name="DeleteCell",
                    VQL=vql_delete_cell,
                )],
            )

            delete_result = None
            for response in stub.Query(vql_request):
                if response.Response:
                    package = json_module.loads(response.Response)
                    logger.info(f"Delete cell response: {package}")
                    if package and len(package) > 0:
                        delete_result = package[0].get('Result', True)
                if response.log:
                    logger.info(f"VQL Log: {response.log}")

        if delete_result is not None:
            return {
                "status": "success",
                "data": {
                    "notebook_id": request.notebook_id,
                    "cell_id": request.cell_id,
                    "deleted": True
                },
                "message": f"Cell {request.cell_id} cleared successfully"
            }
        else:
            raise HTTPException(status_code=500, detail="Failed to delete cell - no result returned")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting cell: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ==================== DIRECT gRPC AVAILABLE CLIENTS ENDPOINT ====================

@app.get("/api/triage/available-clients-direct")
async def get_available_clients_direct(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/available-clients-direct"))):
    """
    Get list of ONLINE clients using direct gRPC (bypasses MCP)
    Returns only hostnames of clients that are currently online
    """
    try:
        logger.info("[DIRECT] Getting available online clients...")

        config = get_velociraptor_config_direct()
        channel = setup_grpc_channel_direct(config)
        stub = api_pb2_grpc.APIStub(channel)

        # VQL to get all clients
        # Show all clients (don't filter by ping since it may not be populated)
        vql = """
        SELECT client_id, os_info, last_seen_at, ping
        FROM clients()
        ORDER BY client_id
        """

        request_proto = api_pb2.VQLCollectorArgs(
            max_wait=3,
            max_row=1000,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        results = []
        for response in stub.Query(request_proto):
            if response.Response:
                response_data = json.loads(response.Response)
                if isinstance(response_data, list):
                    results.extend(response_data)
                else:
                    results.append(response_data)

        channel.close()

        logger.info(f"[DIRECT] VQL returned {len(results)} clients")
        logger.debug(f"[DIRECT] Raw results: {results[:2] if len(results) > 0 else 'empty'}")

        # Extract hostnames only
        hostnames = []
        for client in results:
            if isinstance(client, dict):
                os_info = client.get("os_info", {})
                hostname = os_info.get("hostname") or os_info.get("fqdn")
                logger.debug(f"[DIRECT] Client os_info: {os_info}, hostname: {hostname}")
                if hostname and hostname not in hostnames:
                    hostnames.append(hostname)

        logger.info(f"[DIRECT] Found {len(hostnames)} clients with hostnames: {hostnames}")
        return {
            "success": True,
            "hostnames": sorted(hostnames)
        }

    except Exception as e:
        logger.error(f"[DIRECT] Error getting available clients: {e}", exc_info=True)
        return {
            "success": False,
            "hostnames": [],
            "error": str(e)
        }

# ==================== DIRECT gRPC CLIENT INFO ENDPOINTS ====================
# These endpoints bypass MCP and call Velociraptor gRPC directly
# Use these to avoid blocking when long-running operations are in progress

import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc

def get_velociraptor_config_direct(config_path=None):
    """Load Velociraptor configuration for direct gRPC"""
    config_path = config_path or settings.velociraptor_api_config_path
    return pyvelociraptor.LoadConfigFile(config_path)

def setup_grpc_channel_direct(config):
    """Setup gRPC channel for direct Velociraptor access"""
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 10 * 1024 * 1024),
    )

    return grpc.secure_channel(config["api_connection_string"], creds, options)

@app.post("/api/triage/search-client-direct")
async def search_client_direct(
    request: dict,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/search-client-direct"))):
    """
    Search for client by hostname using direct gRPC (bypasses MCP)
    This endpoint won't block even if long-running operations are in progress
    """
    try:
        hostname = request.get("hostname", "").strip()
        if not hostname:
            raise HTTPException(status_code=400, detail="Hostname is required")

        logger.info(f"[DIRECT] Searching for client with hostname: {hostname}")

        config = get_velociraptor_config_direct()
        channel = setup_grpc_channel_direct(config)
        stub = api_pb2_grpc.APIStub(channel)

        # VQL to search client by hostname
        vql = f"""
        SELECT client_id, os_info, last_seen_at
        FROM clients()
        WHERE os_info.fqdn =~ '{hostname}' OR os_info.hostname =~ '{hostname}'
        LIMIT 1
        """

        request_proto = api_pb2.VQLCollectorArgs(
            max_wait=1,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        results = []
        for response in stub.Query(request_proto):
            if response.Response:
                response_data = json.loads(response.Response)
                # VQL returns a list of rows, we need to flatten it
                if isinstance(response_data, list):
                    results.extend(response_data)
                else:
                    results.append(response_data)

        channel.close()

        if results and len(results) > 0:
            client_data = results[0]
            # Handle both dict and list responses
            if isinstance(client_data, dict):
                os_info = client_data.get("os_info", {})
            else:
                logger.error(f"[DIRECT] Unexpected data type: {type(client_data)}, data: {client_data}")
                return {
                    "success": False,
                    "error": f"Unexpected response format: {type(client_data)}"
                }

            return {
                "success": True,
                "client": {
                    "client_id": client_data.get("client_id"),
                    "hostname": os_info.get("hostname") or os_info.get("fqdn"),
                    "OSType": os_info.get("system") or os_info.get("platform") or "Unknown",
                    "last_seen": client_data.get("last_seen_at")
                }
            }
        else:
            return {
                "success": False,
                "error": f"Client not found: {hostname}"
            }

    except Exception as e:
        logger.error(f"[DIRECT] Error searching client: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/triage/client-info-direct/{hostname}")
async def get_client_info_direct(
    hostname: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/client-info-direct/*"))):
    """
    Get detailed client info using direct gRPC (bypasses MCP)
    This endpoint won't block even if long-running operations are in progress
    """
    try:
        logger.info(f"[DIRECT] Getting client info for hostname: {hostname}")

        config = get_velociraptor_config_direct()
        channel = setup_grpc_channel_direct(config)
        stub = api_pb2_grpc.APIStub(channel)

        # VQL to get detailed client info
        vql = f"""
        SELECT client_id, os_info, last_seen_at, last_ip
        FROM clients()
        WHERE os_info.fqdn =~ '{hostname}' OR os_info.hostname =~ '{hostname}'
        LIMIT 1
        """

        request_proto = api_pb2.VQLCollectorArgs(
            max_wait=1,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        results = []
        for response in stub.Query(request_proto):
            if response.Response:
                response_data = json.loads(response.Response)
                # VQL returns a list of rows, we need to flatten it
                if isinstance(response_data, list):
                    results.extend(response_data)
                else:
                    results.append(response_data)

        channel.close()

        if results and len(results) > 0:
            client_data = results[0]
            # Handle both dict and list responses
            if isinstance(client_data, dict):
                os_info = client_data.get("os_info", {})
            else:
                logger.error(f"[DIRECT] Unexpected data type: {type(client_data)}, data: {client_data}")
                return {
                    "success": False,
                    "error": f"Unexpected response format: {type(client_data)}"
                }

            response_data = {
                "success": True,
                "data": {
                    "client_id": client_data.get("client_id"),
                    "OSType": os_info.get("system") or os_info.get("platform") or "Unknown",
                    "Hostname": os_info.get("hostname") or os_info.get("fqdn"),
                    "last_seen": client_data.get("last_seen_at"),
                    "last_ip": client_data.get("last_ip")
                }
            }

            # Fire-and-forget: persist client basic info to DB
            asyncio.create_task(_safe_upsert_basic(
                client_id=client_data.get("client_id"),
                hostname=os_info.get("hostname") or os_info.get("fqdn"),
                os_type=os_info.get("system") or os_info.get("platform"),
                last_ip=client_data.get("last_ip"),
                last_seen_at=client_data.get("last_seen_at"),
            ))

            return response_data
        else:
            return {
                "success": False,
                "error": f"Client not found: {hostname}"
            }

    except Exception as e:
        logger.error(f"[DIRECT] Error getting client info: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

async def _safe_upsert_basic(client_id, hostname, os_type, last_ip, last_seen_at):
    """Fire-and-forget wrapper: upsert basic client info, swallow errors."""
    try:
        from app.utils.client_saver import upsert_client_basic
        await upsert_client_basic(
            client_id=client_id,
            hostname=hostname,
            os_type=os_type,
            last_ip=last_ip,
            last_seen_at=last_seen_at,
        )
    except Exception as e:
        logger.error(f"[CLIENT_SAVER] Background upsert_basic failed: {e}", exc_info=True)


async def _safe_upsert_detailed(client_id, result_data):
    """Fire-and-forget wrapper: upsert detailed client info, swallow errors."""
    try:
        from app.utils.client_saver import upsert_client_detailed
        await upsert_client_detailed(client_id=client_id, result_data=result_data)
    except Exception as e:
        logger.error(f"[CLIENT_SAVER] Background upsert_detailed failed: {e}", exc_info=True)


def _collect_and_read_generic_client_info(client_id: str) -> dict:
    """
    Blocking function that runs in a thread pool via asyncio.to_thread().
    Always triggers a fresh Generic.Client.Info collection, waits for completion,
    then reads and returns the results.
    """
    config = get_velociraptor_config_direct()
    channel = setup_grpc_channel_direct(config)
    stub = api_pb2_grpc.APIStub(channel)

    try:
        # Step 1: Trigger a fresh Generic.Client.Info collection
        logger.info(f"[DIRECT] Triggering fresh Generic.Client.Info for {client_id}")
        collect_vql = f"""
        LET collection <= collect_client(
            urgent='TRUE',
            client_id='{client_id}',
            artifacts='Generic.Client.Info',
            timeout=60
        )
        SELECT collection.flow_id AS flow_id
        FROM scope()
        """
        collect_req = api_pb2.VQLCollectorArgs(
            max_wait=10, max_row=1,
            Query=[api_pb2.VQLRequest(VQL=collect_vql)]
        )

        flow_id = None
        try:
            for response in stub.Query(collect_req):
                if response.Response:
                    collect_data = json.loads(response.Response)
                    if collect_data and len(collect_data) > 0:
                        flow_id = collect_data[0].get('flow_id')
                        logger.info(f"[DIRECT] Collection started: {flow_id}")
        except Exception as e:
            logger.warning(f"[DIRECT] Error triggering collection: {e}")

        # Step 2: Wait for completion (~3-5s for Generic.Client.Info)
        if flow_id:
            collection_done = False
            for attempt in range(15):  # max 15s
                time.sleep(1)
                status_vql = f"""
                SELECT state FROM flows(client_id='{client_id}', flow_id='{flow_id}')
                """
                status_req = api_pb2.VQLCollectorArgs(
                    max_wait=2, max_row=1,
                    Query=[api_pb2.VQLRequest(VQL=status_vql)]
                )
                try:
                    for response in stub.Query(status_req):
                        if response.Response:
                            status_data = json.loads(response.Response)
                            if status_data and len(status_data) > 0:
                                state = status_data[0].get('state', '')
                                if state == 'FINISHED':
                                    logger.info(f"[DIRECT] Collection finished in ~{attempt + 1}s: {flow_id}")
                                    collection_done = True
                                elif state == 'ERROR':
                                    logger.warning(f"[DIRECT] Collection failed: {flow_id}")
                                    collection_done = True
                except Exception:
                    pass
                if collection_done:
                    break
        else:
            # Fallback: use last interrogation flow if collect failed
            flow_vql = f"""
            SELECT last_interrogate_flow_id
            FROM clients(client_id='{client_id}')
            LIMIT 1
            """
            flow_req = api_pb2.VQLCollectorArgs(
                max_wait=2, max_row=1,
                Query=[api_pb2.VQLRequest(VQL=flow_vql)]
            )
            try:
                for response in stub.Query(flow_req):
                    if response.Response:
                        flow_data = json.loads(response.Response)
                        if flow_data and len(flow_data) > 0:
                            flow_id = flow_data[0].get('last_interrogate_flow_id')
                            logger.info(f"[DIRECT] Fallback to stored interrogation: {flow_id}")
            except Exception as e:
                logger.warning(f"[DIRECT] Error getting fallback flow_id: {e}")

        # Step 3: Read artifact data from the flow
        sources = ["BasicInformation", "DetailedInfo", "LinuxInfo", "WindowsInfo", "Users"]
        combined_data = {}

        for source in sources:
            artifact_source = f"Generic.Client.Info/{source}"
            if flow_id:
                vql = f"""
                SELECT *
                FROM source(client_id='{client_id}', flow_id='{flow_id}', artifact='{artifact_source}')
                LIMIT 10
                """
            else:
                vql = f"""
                SELECT *
                FROM source(client_id='{client_id}', artifact='{artifact_source}')
                LIMIT 10
                """

            request_proto = api_pb2.VQLCollectorArgs(
                max_wait=2, max_row=10,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            source_results = []
            try:
                for response in stub.Query(request_proto):
                    if response.Response:
                        response_data = json.loads(response.Response)
                        if isinstance(response_data, list):
                            source_results.extend(response_data)
                        else:
                            source_results.append(response_data)

                if source_results:
                    if len(source_results) == 1:
                        combined_data[source] = source_results[0]
                    else:
                        combined_data[source] = source_results
                    logger.info(f"[DIRECT] Got {len(source_results)} results from {source}")
            except Exception as e:
                logger.warning(f"[DIRECT] Error querying {source}: {e}")

        if combined_data:
            logger.info(f"[DIRECT] Returning sources: {list(combined_data.keys())}")
            result_data = {k: v for k, v in combined_data.items() if v}
            return {
                "success": True,
                "data": [result_data] if result_data else []
            }
        else:
            return {
                "success": False,
                "error": "No Generic.Client.Info artifact data found. The client may be offline."
            }

    finally:
        channel.close()


@app.post("/api/triage/generic-client-info-direct")
async def get_generic_client_info_direct(
    request: dict,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/generic-client-info-direct"))):
    """
    Get Generic.Client.Info using direct gRPC (bypasses MCP).
    Always triggers a fresh collection to ensure up-to-date data.
    Runs blocking gRPC work in a thread pool so the event loop stays free.
    """
    try:
        client_id = request.get("client_id", "").strip()
        if not client_id:
            raise HTTPException(status_code=400, detail="client_id is required")

        logger.info(f"[DIRECT] Getting generic client info for: {client_id}")

        # Run all blocking gRPC + polling in a thread pool (non-blocking for event loop)
        result = await asyncio.to_thread(_collect_and_read_generic_client_info, client_id)

        # Fire-and-forget: persist detailed client info to DB
        if result.get("success") and result.get("data"):
            data_list = result["data"]
            result_data = data_list[0] if isinstance(data_list, list) and data_list else data_list
            if isinstance(result_data, dict):
                asyncio.create_task(_safe_upsert_detailed(client_id, result_data))

        return result

    except Exception as e:
        logger.error(f"[DIRECT] Error getting generic client info: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

# ==================== END DIRECT gRPC ENDPOINTS ====================


# ==================== Persisted Client Endpoints ====================

@app.get("/api/clients")
async def list_clients(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/clients"))):
    """List all persisted Velociraptor clients from PostgreSQL."""
    try:
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.velociraptor_client import VelociraptorClient
        from sqlalchemy import select

        async with AsyncSessionLocal() as session:
            stmt = select(VelociraptorClient).order_by(VelociraptorClient.updated_at.desc())
            result = await session.execute(stmt)
            clients = result.scalars().all()

            return {
                "success": True,
                "clients": [
                    {
                        "id": str(c.id),
                        "client_id": c.client_id,
                        "hostname": c.hostname,
                        "fqdn": c.fqdn,
                        "os_type": c.os_type,
                        "os_version": c.os_version,
                        "architecture": c.architecture,
                        "platform": c.platform,
                        "platform_family": c.platform_family,
                        "kernel_version": c.kernel_version,
                        "last_ip": c.last_ip,
                        "last_seen_at": c.last_seen_at.isoformat() if c.last_seen_at else None,
                        "mac_addresses": c.mac_addresses,
                        "created_at": c.created_at.isoformat() if c.created_at else None,
                        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
                    }
                    for c in clients
                ],
            }

    except ImportError as e:
        logger.warning(f"DB models not available: {e}")
        return {"success": False, "error": "Database models not available"}
    except Exception as e:
        logger.error(f"Error listing clients: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/clients/{client_id}")
async def get_client(
    client_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/clients/*"))):
    """Get a single persisted Velociraptor client by client_id."""
    try:
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.velociraptor_client import VelociraptorClient
        from sqlalchemy import select

        async with AsyncSessionLocal() as session:
            stmt = select(VelociraptorClient).where(VelociraptorClient.client_id == client_id)
            result = await session.execute(stmt)
            c = result.scalar_one_or_none()

            if not c:
                return {"success": False, "error": f"Client not found: {client_id}"}

            return {
                "success": True,
                "client": {
                    "id": str(c.id),
                    "client_id": c.client_id,
                    "hostname": c.hostname,
                    "fqdn": c.fqdn,
                    "os_type": c.os_type,
                    "os_version": c.os_version,
                    "architecture": c.architecture,
                    "platform": c.platform,
                    "platform_family": c.platform_family,
                    "kernel_version": c.kernel_version,
                    "last_ip": c.last_ip,
                    "last_seen_at": c.last_seen_at.isoformat() if c.last_seen_at else None,
                    "mac_addresses": c.mac_addresses,
                    "client_info": c.client_info,
                    "created_at": c.created_at.isoformat() if c.created_at else None,
                    "updated_at": c.updated_at.isoformat() if c.updated_at else None,
                },
            }

    except ImportError as e:
        logger.warning(f"DB models not available: {e}")
        return {"success": False, "error": "Database models not available"}
    except Exception as e:
        logger.error(f"Error getting client: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# ==================== Linux Network Config Download Endpoints ====================

class NetworkConfigPrepareDownloadRequest(BaseModel):
    """Request to prepare Linux Network Config download"""
    client_id: str
    flow_id: str


class NetworkConfigPrepareDownloadResponse(BaseModel):
    """Response from prepare download - returns task_id for async tracking"""
    success: bool
    message: str
    task_id: Optional[str] = None
    error: Optional[str] = None


class NetworkConfigDownloadStatusResponse(BaseModel):
    """Response model for checking prepare download status"""
    success: bool
    status: str  # "pending", "completed", "failed"
    message: str
    download_info: Optional[dict] = None
    error: Optional[str] = None


def _prepare_network_config_download_background(task_id: str, client_id: str, flow_id: str):
    """
    Background function to prepare network config download package.
    This runs in a separate thread to avoid blocking the API.
    """
    try:
        logger.info(f"[Task {task_id}] Starting background download preparation for flow {flow_id}")

        # Update status to pending
        with network_config_download_tasks_lock:
            network_config_download_tasks[task_id] = {
                "status": "pending",
                "result": None,
                "error": None,
                "client_id": client_id,
                "flow_id": flow_id
            }

        # Import necessary modules
        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc
        import grpc

        # Load config
        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        # Setup gRPC channel
        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"))

        options = (
            ('grpc.ssl_target_name_override', "VelociraptorServer",),
            ('grpc.max_receive_message_length', 500 * 1024 * 1024),
            ('grpc.max_send_message_length', 500 * 1024 * 1024),
        )

        channel = grpc.secure_channel(config["api_connection_string"], creds, options)
        stub = api_pb2_grpc.APIStub(channel)

        # VQL query to create flow download
        vql = f"""
        SELECT create_flow_download(
            client_id='{client_id}',
            flow_id='{flow_id}',
            wait=TRUE
        ) AS DownloadInfo
        FROM scope()
        """

        logger.info(f"[Task {task_id}] Executing VQL: {vql}")

        # Create VQL request
        vql_request = api_pb2.VQLCollectorArgs(
            max_wait=300,  # Allow up to 5 minutes for large downloads
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        download_info = None
        error_logs = []

        # Execute VQL query (this is the blocking part that now runs in background)
        for response in stub.Query(vql_request):
            if response.Response:
                result = json.loads(response.Response)
                logger.info(f"[Task {task_id}] Download prepared successfully: {result}")
                download_info = result
                break

            # Check individual fields
            for descriptor, value in response.ListFields():
                if descriptor.name == "Response":
                    result = json.loads(value)
                    logger.info(f"[Task {task_id}] Download prepared successfully: {result}")
                    download_info = result
                    break
                elif descriptor.name == "log":
                    logger.info(f"[Task {task_id}] VQL Log: {value}")
                    if "ERROR" in value or "error" in value.lower():
                        error_logs.append(value)

            if download_info:
                break

        channel.close()

        if download_info:
            # VQL returns a list, extract the first item if it's a list
            if isinstance(download_info, list) and len(download_info) > 0:
                download_info = download_info[0]

            # Update status to completed
            with network_config_download_tasks_lock:
                network_config_download_tasks[task_id] = {
                    "status": "completed",
                    "result": download_info,
                    "error": None,
                    "client_id": client_id,
                    "flow_id": flow_id
                }
            logger.info(f"[Task {task_id}] Download preparation completed successfully")
        else:
            error_message = "No download info returned from VQL query"
            if error_logs:
                error_message = f"{error_message}. Logs: {'; '.join(error_logs)}"

            # Update status to failed
            with network_config_download_tasks_lock:
                network_config_download_tasks[task_id] = {
                    "status": "failed",
                    "result": None,
                    "error": error_message,
                    "client_id": client_id,
                    "flow_id": flow_id
                }
            logger.error(f"[Task {task_id}] {error_message}")

    except Exception as e:
        logger.error(f"[Task {task_id}] Error preparing download: {e}", exc_info=True)
        with network_config_download_tasks_lock:
            network_config_download_tasks[task_id] = {
                "status": "failed",
                "result": None,
                "error": str(e),
                "client_id": client_id,
                "flow_id": flow_id
            }


@app.post("/api/triage/linux-network-config/prepare-download", response_model=NetworkConfigPrepareDownloadResponse)
async def prepare_network_config_download(
    request: NetworkConfigPrepareDownloadRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/linux-network-config/prepare-download"))):
    """
    Start background task to prepare Linux Network Config download package.
    Returns immediately with a task_id that can be used to check status.

    This endpoint starts a background thread to call create_flow_download() VQL function.
    The actual preparation happens asynchronously to avoid blocking other API calls.

    Args:
        request: Contains client_id and flow_id

    Returns:
        NetworkConfigPrepareDownloadResponse with task_id for status checking
    """
    try:
        # Generate unique task ID
        task_id = f"{request.client_id}_{request.flow_id}_{int(time.time())}"

        logger.info(f"Starting background download preparation task {task_id} for flow {request.flow_id}")

        # Start background thread
        thread = threading.Thread(
            target=_prepare_network_config_download_background,
            args=(task_id, request.client_id, request.flow_id),
            daemon=True
        )
        thread.start()

        return NetworkConfigPrepareDownloadResponse(
            success=True,
            message="Download preparation started",
            task_id=task_id
        )

    except Exception as e:
        logger.error(f"Error starting download preparation: {e}", exc_info=True)
        return NetworkConfigPrepareDownloadResponse(
            success=False,
            message="Error starting download preparation",
            error=str(e)
        )


@app.get("/api/triage/linux-network-config/prepare-download/status/{task_id}", response_model=NetworkConfigDownloadStatusResponse)
async def get_network_config_download_status(
    task_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/linux-network-config/prepare-download/status/*"))):
    """
    Check the status of a background download preparation task.

    Args:
        task_id: The task ID returned from /prepare-download endpoint

    Returns:
        NetworkConfigDownloadStatusResponse with current status and result (if completed)
    """
    try:
        with network_config_download_tasks_lock:
            task_info = network_config_download_tasks.get(task_id)

        if not task_info:
            return NetworkConfigDownloadStatusResponse(
                success=False,
                status="not_found",
                message="Task not found",
                error="Task ID not found"
            )

        status = task_info.get("status", "pending")

        if status == "pending":
            return NetworkConfigDownloadStatusResponse(
                success=True,
                status="pending",
                message="Download preparation in progress"
            )
        elif status == "completed":
            return NetworkConfigDownloadStatusResponse(
                success=True,
                status="completed",
                message="Download preparation completed successfully",
                download_info=task_info["result"]
            )
        elif status == "failed":
            return NetworkConfigDownloadStatusResponse(
                success=False,
                status="failed",
                message="Download preparation failed",
                error=task_info.get("error", "Unknown error")
            )
        else:
            return NetworkConfigDownloadStatusResponse(
                success=False,
                status="unknown",
                message="Unknown task status",
                error=f"Unexpected status: {status}"
            )

    except Exception as e:
        logger.error(f"Error checking download status: {e}", exc_info=True)
        return NetworkConfigDownloadStatusResponse(
            success=False,
            status="error",
            message="Error checking status",
            error=str(e)
        )


@app.get("/api/triage/linux-network-config/prepare-download/check-flow/{flow_id}", response_model=NetworkConfigDownloadStatusResponse)
async def get_network_config_download_status_by_flow(
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/linux-network-config/prepare-download/check-flow/*"))):
    """
    Check if there is an existing prepare download task for a specific flow_id.
    This allows the frontend to check if a download is already prepared or in progress
    without needing to know the task_id (e.g. after page refresh).

    Args:
        flow_id: The flow ID to check

    Returns:
        NetworkConfigDownloadStatusResponse with status of the most recent task for this flow
    """
    try:
        with network_config_download_tasks_lock:
            # Find the most recent task for this flow_id
            matching_tasks = [
                (tid, info) for tid, info in network_config_download_tasks.items()
                if info.get("flow_id") == flow_id
            ]

        if not matching_tasks:
            return NetworkConfigDownloadStatusResponse(
                success=False,
                status="not_found",
                message="No download preparation found for this flow"
            )

        # Get the most recent task (tasks are sorted by timestamp in task_id)
        task_id, task_info = max(matching_tasks, key=lambda x: x[0])
        status = task_info.get("status", "pending")

        if status == "pending":
            return NetworkConfigDownloadStatusResponse(
                success=True,
                status="pending",
                message="Download preparation in progress"
            )
        elif status == "completed":
            return NetworkConfigDownloadStatusResponse(
                success=True,
                status="completed",
                message="Download preparation completed successfully",
                download_info=task_info["result"]
            )
        elif status == "failed":
            return NetworkConfigDownloadStatusResponse(
                success=False,
                status="failed",
                message="Download preparation failed",
                error=task_info.get("error", "Unknown error")
            )

    except Exception as e:
        logger.error(f"Error checking download status by flow: {e}", exc_info=True)
        return NetworkConfigDownloadStatusResponse(
            success=False,
            status="error",
            message="Error checking status",
            error=str(e)
        )


# ==================== END Linux Network Config Download Endpoints ====================


# ==================== Linux Command History Download Endpoints ====================

class CommandHistoryPrepareDownloadRequest(BaseModel):
    """Request to prepare Linux Command History download"""
    client_id: str
    flow_id: str


class CommandHistoryPrepareDownloadResponse(BaseModel):
    """Response from prepare download - returns task_id for async tracking"""
    success: bool
    message: str
    task_id: Optional[str] = None
    error: Optional[str] = None


class CommandHistoryDownloadStatusResponse(BaseModel):
    """Response model for checking prepare download status"""
    success: bool
    status: str  # "pending", "completed", "failed"
    message: str
    download_info: Optional[dict] = None
    error: Optional[str] = None


def _prepare_command_history_download_background(task_id: str, client_id: str, flow_id: str):
    """
    Background function to prepare command history download package.
    This runs in a separate thread to avoid blocking the API.
    """
    try:
        logger.info(f"[Task {task_id}] Starting background command history download preparation for flow {flow_id}")

        with command_history_download_tasks_lock:
            command_history_download_tasks[task_id] = {
                "status": "pending",
                "result": None,
                "error": None,
                "client_id": client_id,
                "flow_id": flow_id
            }

        import pyvelociraptor
        from pyvelociraptor import api_pb2, api_pb2_grpc
        import grpc

        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8"))

        options = (
            ('grpc.ssl_target_name_override', "VelociraptorServer",),
            ('grpc.max_receive_message_length', 500 * 1024 * 1024),
            ('grpc.max_send_message_length', 500 * 1024 * 1024),
        )

        channel = grpc.secure_channel(config["api_connection_string"], creds, options)
        stub = api_pb2_grpc.APIStub(channel)

        vql = f"""
        SELECT create_flow_download(
            client_id='{client_id}',
            flow_id='{flow_id}',
            wait=TRUE
        ) AS DownloadInfo
        FROM scope()
        """

        logger.info(f"[Task {task_id}] Executing VQL: {vql}")

        vql_request = api_pb2.VQLCollectorArgs(
            max_wait=300,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        download_info = None
        error_logs = []

        for response in stub.Query(vql_request):
            if response.Response:
                result = json.loads(response.Response)
                logger.info(f"[Task {task_id}] Command history download prepared: {result}")
                download_info = result
                break

            for descriptor, value in response.ListFields():
                if descriptor.name == "Response":
                    result = json.loads(value)
                    logger.info(f"[Task {task_id}] Command history download prepared: {result}")
                    download_info = result
                    break
                elif descriptor.name == "log":
                    logger.info(f"[Task {task_id}] VQL Log: {value}")
                    if "ERROR" in value or "error" in value.lower():
                        error_logs.append(value)

            if download_info:
                break

        channel.close()

        if download_info:
            if isinstance(download_info, list) and len(download_info) > 0:
                download_info = download_info[0]

            with command_history_download_tasks_lock:
                command_history_download_tasks[task_id] = {
                    "status": "completed",
                    "result": download_info,
                    "error": None,
                    "client_id": client_id,
                    "flow_id": flow_id
                }
            logger.info(f"[Task {task_id}] Command history download preparation completed")
        else:
            error_message = "No download info returned from VQL query"
            if error_logs:
                error_message = f"{error_message}. Logs: {'; '.join(error_logs)}"

            with command_history_download_tasks_lock:
                command_history_download_tasks[task_id] = {
                    "status": "failed",
                    "result": None,
                    "error": error_message,
                    "client_id": client_id,
                    "flow_id": flow_id
                }
            logger.error(f"[Task {task_id}] {error_message}")

    except Exception as e:
        logger.error(f"[Task {task_id}] Error preparing command history download: {e}", exc_info=True)
        with command_history_download_tasks_lock:
            command_history_download_tasks[task_id] = {
                "status": "failed",
                "result": None,
                "error": str(e),
                "client_id": client_id,
                "flow_id": flow_id
            }


@app.post("/api/triage/linux-command-history/prepare-download", response_model=CommandHistoryPrepareDownloadResponse)
async def prepare_command_history_download(
    request: CommandHistoryPrepareDownloadRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/triage/linux-command-history/prepare-download"))):
    """
    Start background task to prepare Linux Command History download package.
    Returns immediately with a task_id that can be used to check status.
    """
    try:
        task_id = f"{request.client_id}_{request.flow_id}_{int(time.time())}"

        logger.info(f"Starting command history download preparation task {task_id} for flow {request.flow_id}")

        thread = threading.Thread(
            target=_prepare_command_history_download_background,
            args=(task_id, request.client_id, request.flow_id),
            daemon=True
        )
        thread.start()

        return CommandHistoryPrepareDownloadResponse(
            success=True,
            message="Download preparation started",
            task_id=task_id
        )

    except Exception as e:
        logger.error(f"Error starting command history download preparation: {e}", exc_info=True)
        return CommandHistoryPrepareDownloadResponse(
            success=False,
            message="Error starting download preparation",
            error=str(e)
        )


@app.get("/api/triage/linux-command-history/prepare-download/status/{task_id}", response_model=CommandHistoryDownloadStatusResponse)
async def get_command_history_download_status(
    task_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/triage/linux-command-history/prepare-download/status/*"))):
    """
    Check the status of a background command history download preparation task.
    """
    try:
        with command_history_download_tasks_lock:
            task_info = command_history_download_tasks.get(task_id)

        if not task_info:
            return CommandHistoryDownloadStatusResponse(
                success=False,
                status="not_found",
                message="Task not found",
                error="Task ID not found"
            )

        status = task_info.get("status", "pending")

        if status == "pending":
            return CommandHistoryDownloadStatusResponse(
                success=True,
                status="pending",
                message="Download preparation in progress"
            )
        elif status == "completed":
            return CommandHistoryDownloadStatusResponse(
                success=True,
                status="completed",
                message="Download preparation completed successfully",
                download_info=task_info["result"]
            )
        elif status == "failed":
            return CommandHistoryDownloadStatusResponse(
                success=False,
                status="failed",
                message="Download preparation failed",
                error=task_info.get("error", "Unknown error")
            )
        else:
            return CommandHistoryDownloadStatusResponse(
                success=False,
                status="unknown",
                message="Unknown task status",
                error=f"Unexpected status: {status}"
            )

    except Exception as e:
        logger.error(f"Error checking command history download status: {e}", exc_info=True)
        return CommandHistoryDownloadStatusResponse(
            success=False,
            status="error",
            message="Error checking status",
            error=str(e)
        )


# ==================== END Linux Command History Download Endpoints ====================


if __name__ == "__main__":
    import uvicorn

    # Get port from environment variable, default to 8001
    api_port = settings.velociraptor_api_port
    api_host = settings.velociraptor_api_host

    print("Starting Velociraptor Triage Analysis API...", flush=True)
    print(f"API will be available at: http://localhost:{api_port}", flush=True)
    print("Press Ctrl+C to stop the server", flush=True)

    uvicorn.run(
        "app.api.velociraptor.api:app",
        host=api_host,
        port=api_port,
        reload=False,
        log_level="info"
    )
