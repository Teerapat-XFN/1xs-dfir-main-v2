"""
วิธีรัน API นี้:
  uvicorn volatility_agent.volatility_api:app --reload --port 8100
หรือรันผ่าน python โดยตรง:
  python volatility_api.py
"""
import sys
import os
import asyncio
import logging
import datetime
from concurrent.futures import ThreadPoolExecutor, TimeoutError

from app.auth import auth

# ตั้งค่า logging
_log_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'logs')
_log_handlers = [logging.StreamHandler(sys.stdout)]
try:
    os.makedirs(_log_dir, exist_ok=True)
    from logging.handlers import RotatingFileHandler
    _log_handlers.append(
        RotatingFileHandler(
            os.path.join(_log_dir, 'volatility_api.log'),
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

# ลด log level ของ library อื่นๆ
logging.getLogger("starlette").setLevel(logging.WARNING)
logging.getLogger("uvicorn").setLevel(logging.WARNING)
logging.getLogger("fastapi").setLevel(logging.WARNING)
logging.getLogger("multipart").setLevel(logging.WARNING)

from fastapi import FastAPI, File, UploadFile, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
import shutil
from app.api.volatility import agent as volatility_agent  # ต้องมีฟังก์ชัน analyze ในไฟล์นี้

app = FastAPI()

# Enable CORS for all origins (ปรับตามความเหมาะสม)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# สร้าง thread pool executor สำหรับรัน analyze function
executor = ThreadPoolExecutor(max_workers=1)

def run_analyze_with_print(file_location, openrouter_api_key):
    """
    Wrapper function เพื่อให้ print statements แสดงผลใน console
    """
    import sys
    print(f"=== Starting Analysis ===", flush=True)
    print(f"File: {file_location}", flush=True)
    print(f"API Key available: {'Yes' if openrouter_api_key else 'No'}", flush=True)
    print(f"API Key length: {len(openrouter_api_key) if openrouter_api_key else 0}", flush=True)
    sys.stdout.flush()
    
    # เรียกฟังก์ชัน analyze
    result = volatility_agent.analyze(file_location, openrouter_api_key)
    
    print(f"=== Analysis Completed ===", flush=True)
    print(f"Result type: {type(result)}", flush=True)
    if isinstance(result, dict):
        print(f"Result keys: {list(result.keys())}", flush=True)
    sys.stdout.flush()
    
    return result

@app.post("/analyze-memory/")
async def analyze_memory(
    file: UploadFile = File(...),
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/analyze-memory"))):
    logger.info(f"=== API Request Received ===")
    logger.info(f"Request time: {datetime.datetime.now()}")
    logger.info(f"File name: {file.filename}")
    logger.info(f"File content type: {file.content_type}")
    logger.info(f"File size: {file.size if hasattr(file, 'size') else 'Unknown'}")
    
    # Print to console
    print(f"\n=== API Request Received ===", flush=True)
    print(f"File: {file.filename}", flush=True)
    print(f"Size: {file.size if hasattr(file, 'size') else 'Unknown'}", flush=True)
    
    try:
        # ตรวจสอบไฟล์
        if not file.filename:
            logger.error("No file provided")
            print("ERROR: No file provided", flush=True)
            raise HTTPException(status_code=400, detail="No file provided")
        
        logger.info(f"Upload directory: {UPLOAD_DIR}")
        
        # บันทึกไฟล์
        file_location = os.path.join(UPLOAD_DIR, file.filename)
        logger.info(f"File will be saved to: {file_location}")
        print(f"Saving file to: {file_location}", flush=True)
        
        with open(file_location, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        file_size = os.path.getsize(file_location)
        logger.info(f"File saved successfully. File size on disk: {file_size} bytes")
        print(f"File saved successfully. Size: {file_size} bytes", flush=True)
        
        # รับ API key จาก settings
        from app.config import settings
        openrouter_api_key = settings.openrouter_api_key
        logger.info(f"OpenRouter API Key available: {'Yes' if openrouter_api_key else 'No'}")
        print(f"OpenRouter API Key: {'Available' if openrouter_api_key else 'Not available'}", flush=True)
        
        # รัน analyze function ใน thread pool พร้อม timeout 60 วินาที
        logger.info("Starting analysis in thread pool...")
        print("Starting analysis...", flush=True)
        loop = asyncio.get_event_loop()
        
        logger.info("Calling volatility_agent.analyze...")
        result = await loop.run_in_executor(
            executor, 
            run_analyze_with_print,  # ใช้ wrapper function แทน
            file_location, 
            openrouter_api_key
        )
        
        logger.info("Analysis completed in thread pool")
        print("Analysis completed in API", flush=True)
        
        # ตรวจสอบ timeout
        if result is None:
            logger.error("Analysis returned None (timeout)")
            print("ERROR: Analysis timeout", flush=True)
            raise HTTPException(status_code=408, detail="Analysis timeout")
        
        logger.info(f"Analysis result type: {type(result)}")
        if isinstance(result, dict):
            logger.info(f"Analysis result keys: {list(result.keys())}")
            if 'status' in result and result['status'] == 'error':
                logger.error(f"Analysis returned error: {result.get('message', 'Unknown error')}")
                print(f"ERROR: {result.get('message', 'Unknown error')}", flush=True)
            else:
                logger.info("Analysis completed successfully")
                print("Analysis completed successfully", flush=True)
        
        logger.info("=== API Request Completed Successfully ===")
        print("=== API Request Completed Successfully ===", flush=True)
        return {"result": result}
        
    except TimeoutError:
        logger.error("Analysis timeout - took too long")
        print("ERROR: Analysis timeout", flush=True)
        raise HTTPException(status_code=408, detail="Analysis timeout - took too long")
    except Exception as e:
        logger.error(f"Error in analyze_memory: {e}")
        logger.error(f"Error type: {type(e).__name__}")
        print(f"ERROR: {e}", flush=True)
        import traceback
        logger.error(f"Traceback: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=f"Analysis failed: {str(e)}")

@app.get("/health")
async def health_check():
    logger.info("Health check requested")
    print("Health check requested", flush=True)
    return {"status": "healthy", "timestamp": datetime.datetime.now().isoformat()}

if __name__ == "__main__":
    logger.info("Starting Volatility API server...")
    print("Starting Volatility API server...", flush=True)
    import uvicorn
    uvicorn.run("app.api.volatility.api:app", host="0.0.0.0", port=8100, reload=True) 