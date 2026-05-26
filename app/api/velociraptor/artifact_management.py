# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Artifact Management

Provides endpoints to browse, create, update, delete, execute,
and monitor Velociraptor artifacts.
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import logging
import json
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings

# Create router
router = APIRouter(prefix="/api/artifact-management", tags=["Artifact Management"])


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


# ----- Request / Response models -----

class ArtifactCreateRequest(BaseModel):
    definition: str  # YAML definition


class ArtifactUpdateRequest(BaseModel):
    definition: str  # YAML definition
    artifact_name: Optional[str] = None  # Original artifact name being customized/updated


class ArtifactDeleteRequest(BaseModel):
    artifact_name: str


class ArtifactExecuteRequest(BaseModel):
    client_id: str
    artifact_name: str
    parameters: Optional[Dict[str, str]] = None
    timeout: Optional[int] = 3600  # Default 3600 seconds (1 hour)


class FlowStatusRequest(BaseModel):
    client_id: str
    flow_id: str


# ----- Endpoints -----

@router.get("/clients")
async def list_clients(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/artifact-management/clients"))
):
    """List all Velociraptor clients with client_id and hostname"""
    try:
        stub, channel = get_velociraptor_stub()

        vql = "SELECT client_id, os_info.hostname AS hostname, os_info.fqdn AS fqdn, last_seen_at FROM clients() ORDER BY hostname"

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=1000,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        clients = []
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                clients.extend(rows)

        channel.close()
        return {"success": True, "clients": clients, "count": len(clients)}

    except Exception as e:
        logger.error(f"Error listing clients: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/list")
async def list_artifacts(
    search: str = "",
    artifact_type: str = "",
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/artifact-management/list"))
):
    """List / search artifacts"""
    try:
        stub, channel = get_velociraptor_stub()

        where_clauses = []
        if search:
            where_clauses.append(f"name =~ '{search}'")
        if artifact_type:
            where_clauses.append(f"type = '{artifact_type}'")

        where_str = " AND ".join(where_clauses) if where_clauses else "TRUE"

        vql = f"SELECT name, description, type, author, built_in FROM artifact_definitions() WHERE {where_str}"

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        artifacts = []
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                artifacts.extend(rows)

        channel.close()
        return {"success": True, "artifacts": artifacts, "count": len(artifacts)}

    except Exception as e:
        logger.error(f"Error listing artifacts: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/detail/{artifact_name:path}")
async def get_artifact_detail(
    artifact_name: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/artifact-management/detail"))
):
    """Get detailed artifact definition including YAML"""
    try:
        stub, channel = get_velociraptor_stub()

        # First query: get all metadata + definition
        vql = f"SELECT *, definition FROM artifact_definitions(names=['{artifact_name}'])"

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        artifact = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    artifact = rows[0]

        # If definition is missing, try fetching it explicitly via
        # artifact_definitions(dump=TRUE) which returns raw YAML
        if artifact and not artifact.get("definition"):
            vql_dump = f"SELECT definition FROM artifact_definitions(names=['{artifact_name}'], dump=TRUE)"
            request_dump = api_pb2.VQLCollectorArgs(
                max_wait=10,
                Query=[api_pb2.VQLRequest(VQL=vql_dump)]
            )
            for response in stub.Query(request_dump):
                if response.Response:
                    rows = json.loads(response.Response)
                    if rows and rows[0].get("definition"):
                        artifact["definition"] = rows[0]["definition"]

        channel.close()

        if not artifact:
            raise HTTPException(status_code=404, detail=f"Artifact '{artifact_name}' not found")

        logger.info(f"Artifact detail for '{artifact_name}': keys={list(artifact.keys())}, has_definition={bool(artifact.get('definition'))}")

        return {"success": True, "artifact": artifact}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting artifact detail: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/create")
async def create_artifact(
    body: ArtifactCreateRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/artifact-management/create"))
):
    """Create a custom artifact from YAML definition.

    Uses gRPC env parameter to pass YAML safely — avoids escaping issues
    with multi-line YAML content embedded in VQL strings.
    """
    try:
        stub, channel = get_velociraptor_stub()

        # Pass YAML via env to avoid escaping issues with quotes/newlines
        vql = "SELECT artifact_set(definition=YAMLDefinition) AS Result FROM scope()"

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            env=[api_pb2.VQLEnv(key="YAMLDefinition", value=body.definition)],
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        result = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    result = rows[0]

        channel.close()
        return {"success": True, "result": result}

    except Exception as e:
        logger.error(f"Error creating artifact: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/update")
async def update_artifact(
    body: ArtifactUpdateRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "PUT", "/api/artifact-management/update"))
):
    """Update / customize an artifact — mirrors Velociraptor server behavior.

    Saves the artifact with whatever name is in the YAML definition.
    If the name already exists as a custom artifact, it overwrites.
    If not, it creates a new artifact with that name.
    Same behavior as editing directly on Velociraptor server.

    Uses gRPC env parameter to pass YAML safely.
    """
    try:
        stub, channel = get_velociraptor_stub()

        # Pass YAML via env to avoid escaping issues with quotes/newlines
        vql = "SELECT artifact_set(definition=YAMLDefinition) AS Result FROM scope()"

        logger.info(f"Saving artifact via artifact_set, YAML length={len(body.definition)}")

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            env=[api_pb2.VQLEnv(key="YAMLDefinition", value=body.definition)],
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        result = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    result = rows[0]

        channel.close()
        return {"success": True, "result": result}

    except Exception as e:
        logger.error(f"Error updating artifact: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/delete")
async def delete_artifact(
    body: ArtifactDeleteRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "DELETE", "/api/artifact-management/delete"))
):
    """Delete a custom artifact"""
    try:
        stub, channel = get_velociraptor_stub()

        vql = "SELECT artifact_delete(name=ArtifactName) AS Result FROM scope()"

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            env=[api_pb2.VQLEnv(key="ArtifactName", value=body.artifact_name)],
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        result = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    result = rows[0]

        channel.close()
        return {"success": True, "result": result}

    except Exception as e:
        logger.error(f"Error deleting artifact: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/execute")
async def execute_artifact(
    body: ArtifactExecuteRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/artifact-management/execute"))
):
    """Execute an artifact on a client"""
    try:
        stub, channel = get_velociraptor_stub()

        env_vars = [
            api_pb2.VQLEnv(key="ClientId", value=body.client_id),
            api_pb2.VQLEnv(key="ArtifactName", value=body.artifact_name),
        ]

        # Build env=dict(...) for artifact parameters if provided
        if body.parameters:
            env_pairs = ", ".join([f"`{k}`='{v}'" for k, v in body.parameters.items()])
            env_str = f", env=dict({env_pairs})"
        else:
            env_str = ""

        # Get timeout from request (default 3600 seconds = 1 hour)
        timeout = body.timeout if body.timeout and body.timeout > 0 else 3600
        logger.info(f"Executing artifact {body.artifact_name} on client {body.client_id} with timeout {timeout}s")

        vql = f"SELECT collect_client(client_id=ClientId, artifacts=[ArtifactName]{env_str}, timeout={timeout}) AS Flow FROM scope()"

        request = api_pb2.VQLCollectorArgs(
            max_wait=timeout + 10,  # Add buffer to the max_wait
            env=env_vars,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        result = None
        for response in stub.Query(request):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    result = rows[0]

        channel.close()
        return {"success": True, "result": result}

    except Exception as e:
        logger.error(f"Error executing artifact: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/flow-status/{client_id}/{flow_id}")
async def get_flow_status(
    client_id: str,
    flow_id: str,
    source: str = "",
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/artifact-management/flow-status"))
):
    """Get flow status and results.

    Args:
        source: Optional artifact source name to filter results.
                If empty, auto-selects when only one source exists.
    """
    try:
        stub, channel = get_velociraptor_stub()

        # Step 1: Get flow info
        vql_flow = f"SELECT * FROM flows(client_id='{client_id}', flow_id='{flow_id}')"

        request_flow = api_pb2.VQLCollectorArgs(
            max_wait=10,
            Query=[api_pb2.VQLRequest(VQL=vql_flow)]
        )

        flow_info = None
        for response in stub.Query(request_flow):
            if response.Response:
                rows = json.loads(response.Response)
                if rows:
                    flow_info = rows[0]

        logger.info(f"Flow status for {client_id}/{flow_id}: state={flow_info.get('state') if flow_info else 'NOT_FOUND'}")

        # Step 2: Get available sources using enumerate_flow() VQL
        # This is the most reliable way — works regardless of flow_info structure
        available_sources = []
        if flow_info:
            vql_sources = f"SELECT artifact AS source FROM enumerate_flow(client_id='{client_id}', flow_id='{flow_id}') GROUP BY artifact"

            request_sources = api_pb2.VQLCollectorArgs(
                max_wait=10,
                Query=[api_pb2.VQLRequest(VQL=vql_sources)]
            )

            for response in stub.Query(request_sources):
                if response.Response:
                    rows = json.loads(response.Response)
                    for row in rows:
                        src_name = row.get("source", "")
                        if src_name and src_name not in available_sources:
                            available_sources.append(src_name)

            logger.info(f"Flow {flow_id}: enumerate_flow sources={available_sources}")

            # Fallback: try extracting from flow_info if enumerate_flow returned nothing
            if not available_sources:
                # Try request.artifacts
                req = flow_info.get("request")
                if isinstance(req, dict):
                    available_sources = req.get("artifacts", [])
                # Try artifacts_with_results
                if not available_sources:
                    awr = flow_info.get("artifacts_with_results")
                    if isinstance(awr, list):
                        available_sources = awr

                logger.info(f"Flow {flow_id}: fallback sources={available_sources}")

        # Step 3: Get results for selected source
        results = []
        selected_source = source

        if flow_info and available_sources:
            # Auto-select if source not specified or not valid for this flow
            if not selected_source or selected_source not in available_sources:
                selected_source = available_sources[0]

            if selected_source:
                vql_results = f"SELECT * FROM source(client_id='{client_id}', flow_id='{flow_id}', artifact='{selected_source}')"

                request_results = api_pb2.VQLCollectorArgs(
                    max_wait=10,
                    Query=[api_pb2.VQLRequest(VQL=vql_results)]
                )

                for response in stub.Query(request_results):
                    if response.Response:
                        rows = json.loads(response.Response)
                        results.extend(rows)

                logger.info(f"Flow results source='{selected_source}': {len(results)} rows")

        channel.close()

        if not flow_info:
            raise HTTPException(status_code=404, detail="Flow not found")

        return {
            "success": True,
            "flow": flow_info,
            "available_sources": available_sources,
            "selected_source": selected_source,
            "results": results,
            "results_count": len(results)
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting flow status: {e}")
        raise HTTPException(status_code=500, detail=str(e))
