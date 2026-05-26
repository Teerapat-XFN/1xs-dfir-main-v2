# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Forensic Triage Progress Tracking
With persistent state across page refreshes
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional, List
import logging

from app.auth import auth
from app.models.user import User
from app.utils.collection_ownership import (
    get_optional_local_user,
    user_department,
    user_can_view_all_collections,
)

from app.api.velociraptor.forensic_triage_progress_core import (
    start_forensic_triage_tracking,
    get_forensic_triage_progress,
    prepare_download_endpoint,
    get_flow_state,
    get_all_active_flows,
    delete_flow_state,
    FlowStatus
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/forensic-triage", tags=["Forensic Triage Progress"])


class StartTrackingRequest(BaseModel):
    """Request to start tracking a flow"""
    client_id: str
    flow_id: str
    collection_type: Optional[str] = "forensic_triage"


class ProgressResponse(BaseModel):
    """Progress response"""
    success: bool
    client_id: str
    flow_id: str
    status: str
    progress_percent: Optional[int] = 0
    total_rows: Optional[int] = 0
    uploaded_bytes: Optional[int] = 0
    expected_bytes: Optional[int] = 0
    duration_seconds: Optional[int] = 0
    is_complete: Optional[bool] = False
    has_error: Optional[bool] = False
    download_url: Optional[str] = None
    vfs_path: Optional[str] = None
    error: Optional[str] = None


class PrepareDownloadRequest(BaseModel):
    """Request to prepare download"""
    client_id: str
    flow_id: str


@router.post("/start-tracking", response_model=ProgressResponse)
async def start_tracking(
    request: StartTrackingRequest,
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/forensic-triage/start-tracking"))):
    """
    Start tracking a forensic triage collection flow

    Call this when user initiates Forensic Triage Collection

    Returns initial status and begins tracking progress
    """
    try:
        logger.info(f"Starting tracking for flow {request.flow_id}")

        result = start_forensic_triage_tracking(
            client_id=request.client_id,
            flow_id=request.flow_id,
            owner_username=getattr(local_user, "username", None),
            owner_department=user_department(local_user),
            collection_type=request.collection_type,
        )

        if not result.get('success'):
            raise HTTPException(
                status_code=404,
                detail=result.get('error', 'Flow not found')
            )

        return ProgressResponse(**result)

    except Exception as e:
        logger.error(f"Error starting tracking: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/progress/{client_id}/{flow_id}", response_model=ProgressResponse)
async def get_progress(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage/progress/*"))):
    """
    Get current progress for a flow

    Frontend should poll this endpoint every 2-5 seconds while flow is running

    Returns updated progress including:
    - status (PENDING, RUNNING, PREPARING, READY, FINISHED, ERROR)
    - progress_percent (0-100)
    - total_rows collected
    - uploaded_bytes / expected_bytes
    - download_url (when ready)
    """
    try:
        result = get_forensic_triage_progress(
            client_id=client_id,
            flow_id=flow_id
        )

        if not result.get('success'):
            # Try to get cached state first
            cached = get_flow_state(client_id, flow_id)
            if cached:
                return ProgressResponse(**cached)

            raise HTTPException(
                status_code=404,
                detail=result.get('error', 'Flow not found')
            )

        return ProgressResponse(**result)

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting progress: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/state/{client_id}/{flow_id}")
async def get_saved_state(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage/state/*"))):
    """
    Get saved state for a flow

    Used when page refreshes to restore progress display
    Returns None if flow is not being tracked
    """
    try:
        state = get_flow_state(client_id, flow_id)

        if not state:
            return {
                'success': False,
                'error': 'No saved state found'
            }

        return {
            'success': True,
            **state
        }

    except Exception as e:
        logger.error(f"Error getting saved state: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/active-flows")
async def get_active_flows(
    collection_type: Optional[str] = None,
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage/active-flows"))):
    """
    Get all active flows being tracked, filtered by user's organization and collection type.

    Used to restore all progress bars when page loads
    """
    try:
        active_flows = get_all_active_flows(
            user_department=user_department(local_user),
            can_view_all=user_can_view_all_collections(local_user),
            collection_type=collection_type,
        )

        return {
            'success': True,
            'flows': [
                {
                    'client_id': key.split(':')[0],
                    'flow_id': key.split(':')[1],
                    **value
                }
                for key, value in active_flows.items()
            ]
        }

    except Exception as e:
        logger.error(f"Error getting active flows: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/prepare-download")
async def prepare_download(
    request: PrepareDownloadRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/forensic-triage/prepare-download"))):
    """
    Manually prepare download for completed flow

    Usually called automatically when flow completes,
    but can be called manually if needed
    """
    try:
        logger.info(f"Preparing download for flow {request.flow_id}")

        result = prepare_download_endpoint(
            client_id=request.client_id,
            flow_id=request.flow_id
        )

        if not result.get('success'):
            raise HTTPException(
                status_code=500,
                detail=result.get('error', 'Failed to prepare download')
            )

        return result

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error preparing download: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/state/{client_id}/{flow_id}")
async def delete_state(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "DELETE", "/api/forensic-triage/state/*"))):
    """
    Delete saved state for a flow

    Call this when user dismisses the progress or after successful download
    """
    try:
        delete_flow_state(client_id, flow_id)
        return {
            'success': True,
            'message': 'State deleted'
        }
    except Exception as e:
        logger.error(f"Error deleting state: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# Example: How to add to your main FastAPI app
"""
from fastapi import FastAPI
from app.api.velociraptor.forensic_triage_progress import router as progress_router

app = FastAPI()

# Include the progress router
app.include_router(progress_router)

# Now you have these endpoints:
# POST   /api/forensic-triage/start-tracking
# GET    /api/forensic-triage/progress/{client_id}/{flow_id}
# GET    /api/forensic-triage/state/{client_id}/{flow_id}
# GET    /api/forensic-triage/active-flows
# POST   /api/forensic-triage/prepare-download
# DELETE /api/forensic-triage/state/{client_id}/{flow_id}
"""


if __name__ == "__main__":
    import uvicorn
    from fastapi import FastAPI

    app = FastAPI(title="Forensic Triage Progress API")
    app.include_router(router)

    print("Starting test server...")
    print("API docs available at: http://localhost:8000/docs")
    print("\nEndpoints:")
    print("  POST   /api/forensic-triage/start-tracking")
    print("  GET    /api/forensic-triage/progress/{client_id}/{flow_id}")
    print("  GET    /api/forensic-triage/state/{client_id}/{flow_id}")
    print("  GET    /api/forensic-triage/active-flows")
    print("  POST   /api/forensic-triage/prepare-download")
    print("  DELETE /api/forensic-triage/state/{client_id}/{flow_id}")

    uvicorn.run(app, host="0.0.0.0", port=8000)
