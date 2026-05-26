# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Organization Management

Provides endpoints to list Velociraptor organizations and download
client configuration files for each org.
"""
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import StreamingResponse
import logging
import json
import ssl
import tempfile
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import httpx

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings

router = APIRouter(prefix="/api/orgs", tags=["Organization Management"])


def get_velociraptor_stub():
    """Create and return Velociraptor gRPC stub"""
    config_path = settings.velociraptor_api_config_path
    config = pyvelociraptor.LoadConfigFile(config_path)

    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8")
    )

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 10 * 1024 * 1024),
    )

    channel = grpc.secure_channel(config["api_connection_string"], creds, options)
    stub = api_pb2_grpc.APIStub(channel)
    return stub, channel


@router.get("")
async def list_orgs(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/orgs"))
):
    """List all Velociraptor organizations"""
    stub = None
    channel = None
    try:
        stub, channel = get_velociraptor_stub()

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=100,
            Query=[api_pb2.VQLRequest(
                VQL="SELECT Name, OrgId FROM orgs()"
            )]
        )

        orgs = []
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                orgs.extend(rows)

        logger.info(f"Listed {len(orgs)} organizations")
        return {"success": True, "orgs": orgs}

    except Exception as e:
        logger.error(f"Failed to list organizations: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to list organizations: {str(e)}")
    finally:
        if channel:
            channel.close()


@router.get("/install-script/{os_type}")
async def download_install_script(
    os_type: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/orgs/install-script"))
):
    """Download the client install script for the given OS (windows or linux)"""
    os_type_lower = os_type.lower()
    if os_type_lower == "windows":
        script_path = "/etc/velociraptor/Windows/Windows_Client_Install_Script.ps1"
        filename = "Windows_Client_Install_Script.ps1"
        media_type = "application/octet-stream"
    elif os_type_lower == "linux":
        script_path = "/etc/velociraptor/Linux/Linux_Client_Install_Script.sh"
        filename = "Linux_Client_Install_Script.sh"
        media_type = "application/x-sh"
    else:
        raise HTTPException(status_code=400, detail="os_type must be 'windows' or 'linux'")

    stub = None
    channel = None
    try:
        stub, channel = get_velociraptor_stub()

        vql = f"SELECT read_file(filename='{script_path}', length=1000000) AS content FROM scope()"
        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        result = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    result = rows[0].get("content", "")

        if result:
            logger.info(f"Downloading install script: {filename}")
            # read_file returns base64 or raw bytes — handle both
            if isinstance(result, str):
                content_bytes = result.encode("utf-8")
            else:
                content_bytes = result
            return StreamingResponse(
                iter([content_bytes]),
                media_type=media_type,
                headers={"Content-Disposition": f'attachment; filename="{filename}"'}
            )

        raise HTTPException(status_code=404, detail=f"Install script not found at {script_path}")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to download install script ({os_type}): {e}")
        raise HTTPException(status_code=500, detail=f"Failed to download install script: {str(e)}")
    finally:
        if channel:
            channel.close()


def _build_velociraptor_ssl_context():
    """Build SSL context using certs from api.config.yaml for Velociraptor HTTPS API."""
    config_path = settings.velociraptor_api_config_path
    config = pyvelociraptor.LoadConfigFile(config_path)

    ssl_ctx = ssl.create_default_context()
    ssl_ctx.check_hostname = False
    ssl_ctx.verify_mode = ssl.CERT_NONE

    # Write certs to temp files for SSL context
    with tempfile.NamedTemporaryFile(mode='w', suffix='.pem', delete=False) as cert_f:
        cert_f.write(config["client_cert"])
        cert_path = cert_f.name
    with tempfile.NamedTemporaryFile(mode='w', suffix='.pem', delete=False) as key_f:
        key_f.write(config["client_private_key"])
        key_path = key_f.name
    with tempfile.NamedTemporaryFile(mode='w', suffix='.pem', delete=False) as ca_f:
        ca_f.write(config["ca_certificate"])
        ca_path = ca_f.name

    ssl_ctx.load_cert_chain(certfile=cert_path, keyfile=key_path)
    ssl_ctx.load_verify_locations(cafile=ca_path)

    import os
    os.unlink(cert_path)
    os.unlink(key_path)
    os.unlink(ca_path)

    return ssl_ctx


@router.get("/{org_id}/client-config")
async def download_client_config(
    org_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/orgs/client-config"))
):
    """Download client configuration YAML directly from Velociraptor server.

    Fetches the exact same config file that the Velociraptor GUI provides,
    using the server's HTTPS API with mutual TLS authentication.
    """
    try:
        gui_url = settings.velociraptor_gui_url
        if not gui_url:
            raise HTTPException(
                status_code=500,
                detail="VELOCIRAPTOR_GUI_URL not configured"
            )

        # Velociraptor GUI API endpoint for client config
        config_url = f"{gui_url.rstrip('/')}/api/v1/GetClientConfig"
        if org_id and org_id not in ("root", ""):
            config_url += f"?org_id={org_id}"

        ssl_ctx = _build_velociraptor_ssl_context()

        async with httpx.AsyncClient(verify=ssl_ctx, timeout=30.0) as client:
            resp = await client.get(config_url)

        if resp.status_code == 200:
            filename = f"client.{org_id}.config.yaml"
            logger.info(f"Downloaded client config for org {org_id} from Velociraptor server")
            return StreamingResponse(
                iter([resp.content]),
                media_type="application/x-yaml",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'}
            )

        logger.warning(
            f"Velociraptor API returned {resp.status_code}, falling back to VQL"
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"Direct download failed ({e}), falling back to VQL")

    # ── Fallback: reconstruct via gRPC/VQL ──
    stub = None
    channel = None
    try:
        stub, channel = get_velociraptor_stub()

        client_config_vql = (
            "LET C <= config "
            "SELECT serialize(item=dict(version=C.version, Client=C), "
            "format='yaml') AS ClientConfig FROM scope()"
        )

        if org_id and org_id not in ("root", ""):
            vql = f"LET _ <= org_switch(org='{org_id}') {client_config_vql}"
        else:
            vql = client_config_vql

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        result = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    result = rows[0].get("ClientConfig", "")

        if result and result.strip() and result.strip() != "{}":
            filename = f"client.{org_id}.config.yaml"
            logger.info(f"Downloading client config for org {org_id} (VQL fallback)")
            return StreamingResponse(
                iter([result.encode("utf-8")]),
                media_type="application/x-yaml",
                headers={"Content-Disposition": f'attachment; filename="{filename}"'}
            )

        raise HTTPException(status_code=404, detail=f"Client config not found for org '{org_id}'")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to download client config for org {org_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to download client config: {str(e)}")
    finally:
        if channel:
            channel.close()
