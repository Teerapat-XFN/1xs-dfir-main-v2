# -*- coding: utf-8 -*-
"""
DEPRECATED: This module is superseded by forensic_triage_progress.py
which provides the same endpoints plus progress tracking.

This router shares prefix /api/forensic-triage and POST /prepare-download
with forensic_triage_progress.py.  Do NOT mount both routers in the same app.

This file is kept for reference only and is NOT included in api.py.
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional
import logging

from app.auth import auth

# Import the workflow class
from app.api.velociraptor.forensic_triage_workflow import ForensicTriageWorkflow, forensic_triage_prepare, get_download_url_only

logger = logging.getLogger(__name__)

# Create router
router = APIRouter(prefix="/api/forensic-triage", tags=["Forensic Triage"])


class PrepareDownloadRequest(BaseModel):
    """Request model for prepare download"""
    client_id: str
    flow_id: str
    wait: bool = False  # Don't wait by default (assume flow is complete)


class DownloadURLResponse(BaseModel):
    """Response model with download URL"""
    success: bool
    download_url: Optional[str] = None
    client_id: str
    flow_id: str
    vfs_path: Optional[str] = None
    error: Optional[str] = None


@router.post("/prepare-download", response_model=DownloadURLResponse)
async def prepare_forensic_download(
    request: PrepareDownloadRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/forensic-triage/prepare-download"))):
    """
    Prepare forensic triage download and return download URL

    This endpoint:
    1. (Optionally) Waits for flow completion
    2. Prepares download pack on Velociraptor server
    3. Returns download URL for browser

    Args:
        request: PrepareDownloadRequest with client_id, flow_id, and wait flag

    Returns:
        DownloadURLResponse with download_url
    """
    try:
        logger.info(f"Preparing forensic triage download for flow {request.flow_id}")

        # Run workflow
        result = forensic_triage_prepare(
            client_id=request.client_id,
            flow_id=request.flow_id,
            wait=request.wait
        )

        if not result['success']:
            raise HTTPException(
                status_code=500,
                detail=result.get('error', 'Failed to prepare download')
            )

        logger.info(f"Download URL ready: {result['download_url']}")

        return DownloadURLResponse(
            success=True,
            download_url=result['download_url'],
            client_id=result['client_id'],
            flow_id=result['flow_id'],
            vfs_path=result.get('vfs_path')
        )

    except Exception as e:
        logger.error(f"Error preparing forensic download: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/download-url/{client_id}/{flow_id}", response_model=DownloadURLResponse)
async def get_download_url(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage/download-url/*"))):
    """
    Get download URL for already-prepared forensic triage collection

    This endpoint is useful if you want to get the download URL
    without re-preparing (e.g., user wants to download again)

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID

    Returns:
        DownloadURLResponse with download_url
    """
    try:
        logger.info(f"Getting download URL for flow {flow_id}")

        result = get_download_url_only(
            client_id=client_id,
            flow_id=flow_id
        )

        if not result['success']:
            raise HTTPException(
                status_code=500,
                detail=result.get('error', 'Failed to get download URL')
            )

        return DownloadURLResponse(
            success=True,
            download_url=result['download_url'],
            client_id=client_id,
            flow_id=flow_id
        )

    except Exception as e:
        logger.error(f"Error getting download URL: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# Example: How to add to your main FastAPI app
"""
# In your main app file (e.g., velociraptor_api.py):

from fastapi import FastAPI
from app.api.velociraptor.forensic_triage_endpoint import router as forensic_router

app = FastAPI()

# Include the forensic triage router
app.include_router(forensic_router)

# Now you have these endpoints:
# POST /api/forensic-triage/prepare-download
# GET /api/forensic-triage/download-url/{client_id}/{flow_id}
"""


# For testing
if __name__ == "__main__":
    import uvicorn

    from fastapi import FastAPI

    app = FastAPI(title="Forensic Triage API")
    app.include_router(router)

    print("Starting test server...")
    print("API docs available at: http://localhost:8000/docs")

    uvicorn.run(app, host="0.0.0.0", port=8000)
