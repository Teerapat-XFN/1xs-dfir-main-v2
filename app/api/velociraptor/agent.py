#!/usr/bin/env python3
# velociraptor_agent.py
import os
import asyncio
import json
import aiohttp
from mcp.client.sse import sse_client
from mcp.client.session import ClientSession
from typing import List, Optional, Dict, Any
import logging
import datetime
import sys
import traceback
from app.config import settings
from app.utils.process_tree import create_process_tree_from_pslist, analyze_process_tree
from app.utils.json_serializer import serialize_analysis_results, safe_json_dump
from app.utils.timeline_builder import TimelineBuilder, create_timeline
import hashlib
import time


async def get_virustotal_api_key_from_integrations() -> Optional[str]:
    """ดึง VirusTotal API key จาก security_integrations table (ที่ตั้งค่าผ่านหน้า UI)"""
    try:
        from sqlalchemy import select
        from app.database import AsyncSessionLocal
        from app.api.velociraptor.integrations import SecurityIntegration

        async with AsyncSessionLocal() as db:
            result = await db.execute(
                select(SecurityIntegration).where(
                    SecurityIntegration.provider == "virustotal",
                    SecurityIntegration.enabled == True,
                )
            )
            integration = result.scalar_one_or_none()
            if integration and integration.api_key_encrypted:
                return integration.api_key_encrypted
    except Exception as e:
        logging.getLogger(__name__).warning(f"Could not fetch VirusTotal key from integrations: {e}")
    return None

# Global configuration variables - Updated for SSE
SSE_ENDPOINT = settings.mcp_sse_endpoint
MESSAGE_ENDPOINT = settings.mcp_message_endpoint

async def check_virustotal(sha1_hash: str, api_key: str) -> Dict[str, Any]:
    """
    ตรวจสอบ SHA1 hash ที่ VirusTotal
    
    Args:
        sha1_hash: SHA1 hash ที่ต้องการตรวจสอบ
        api_key: VirusTotal API key
    
    Returns:
        ผลลัพธ์จาก VirusTotal API
    """
    if not api_key:
        return {"error": "No VirusTotal API key provided"}
        
    url = f"https://www.virustotal.com/vtapi/v2/file/report"
    params = {
        'apikey': api_key,
        'resource': sha1_hash
    }
    
    try:
        async with aiohttp.ClientSession() as session:
            async with session.get(url, params=params) as response:
                if response.status == 200:
                    result = await response.json()
                    return {
                        "sha1": sha1_hash,
                        "scan_date": result.get("scan_date"),
                        "positives": result.get("positives", 0),
                        "total": result.get("total", 0),
                        "permalink": result.get("permalink"),
                        "scans": result.get("scans", {}),
                        "response_code": result.get("response_code")
                    }
                else:
                    return {"error": f"VirusTotal API error: {response.status}"}
    except Exception as e:
        return {"error": f"Failed to check VirusTotal: {str(e)}"}

def analyze_high_risk_processes(pslist_result) -> List[Dict[str, Any]]:
    """
    วิเคราะห์หา High Risk processes จาก pslist result
    High Risk = ((TokenIsElevated AND (untrusted OR suspicious_path)) OR suspicious_path) AND has_hash

    IMPORTANT: Keep this logic in sync with isHighRisk() in ProcessTreeVisualization.jsx

    Supports multiple input formats:
        - list of process dicts (from json.loads)
        - dict with 'content' key (MCP raw format)
        - MCP CallToolResult object
        - JSON string

    Returns:
        รายการ High Risk processes พร้อม SHA1 hash
    """
    high_risk_processes = []
    
    # Debug logging
    import logging
    logger = logging.getLogger(__name__)
    logger.info(f"🔍 analyze_high_risk_processes called")
    logger.info(f"📊 pslist_result type: {type(pslist_result)}")

    # Normalize pslist_result to a list of process dicts
    process_list = []

    if isinstance(pslist_result, list):
        # Direct list of process dicts (most common after json.loads)
        process_list = pslist_result
        logger.info(f"📊 Using list format, {len(process_list)} items")
    elif isinstance(pslist_result, str):
        try:
            parsed = json.loads(pslist_result)
            if isinstance(parsed, list):
                process_list = parsed
            logger.info(f"📊 Parsed JSON string, {len(process_list)} items")
        except json.JSONDecodeError:
            logger.warning("❌ pslist_result is string but not valid JSON")
            return high_risk_processes
    elif isinstance(pslist_result, dict) and 'content' in pslist_result:
        # MCP raw format: {"content": [{"text": "..."}, ...]}
        for content_item in pslist_result['content']:
            try:
                if isinstance(content_item, dict) and 'text' in content_item:
                    parsed = json.loads(content_item['text'])
                elif hasattr(content_item, 'text'):
                    parsed = json.loads(content_item.text)
                else:
                    continue
                if isinstance(parsed, list):
                    process_list.extend(parsed)
                elif isinstance(parsed, dict):
                    process_list.append(parsed)
            except (json.JSONDecodeError, AttributeError):
                continue
        logger.info(f"📊 Using MCP dict format, {len(process_list)} items")
    elif hasattr(pslist_result, 'content') and pslist_result.content:
        for content_item in pslist_result.content:
            try:
                text = content_item.text if hasattr(content_item, 'text') else None
                if text:
                    parsed = json.loads(text)
                    if isinstance(parsed, list):
                        process_list.extend(parsed)
                    elif isinstance(parsed, dict):
                        process_list.append(parsed)
            except (json.JSONDecodeError, AttributeError):
                continue
        logger.info(f"📊 Using MCP Response format, {len(process_list)} items")
    else:
        logger.warning("❌ Early return: pslist_result has no recognizable format")
        return high_risk_processes

    if not process_list:
        logger.warning("❌ Early return: no process data found")
        return high_risk_processes

    logger.info(f"📊 Processing {len(process_list)} processes")

    for i, process_data in enumerate(process_list):
        try:
            if not isinstance(process_data, dict):
                continue
            process_name = process_data.get('Name', 'Unknown')
            
            # Extract process information
            if process_data:
                is_elevated = process_data.get('TokenIsElevated', False)
                is_trusted = process_data.get('Authenticode.Trusted', 'untrusted')
                sha1_hash = process_data.get('Hash.SHA1', '')
                process_name = process_data.get('Name', 'Unknown')
                exe_path = process_data.get('Exe', '')
                
                logger.info(f"🔍 Process: {process_name} (Elevated: {is_elevated}, Trusted: {is_trusted}, SHA1: {bool(sha1_hash)})")
                
                # High Risk criteria: ใช้เงื่อนไขเดียวกับ process tree
                # - Authenticode untrusted OR
                # - Running from user directories OR  
                # - Running from temp directories
                # PLUS must be elevated and have SHA1 hash
                process_name_lower = process_name.lower()
                
                # # Skip system core processes that normally don't have signatures
                # system_processes = ['system', 'smss.exe', 'csrss.exe', 'wininit.exe', 'winlogon.exe']
                # if process_name_lower in system_processes or not exe_path:
                #     logger.info(f"🚫 Skipping {process_name}: System process or no exe path")
                #     continue
                
                # Define suspicious paths
                suspicious_paths = [
                    "c:\\users",           # User directories
                    "c:\\temp",            # Temp directories
                    "c:\\tmp",             # Alternative temp
                    "c:\\windows\\temp",   # Windows temp directory
                ]
                
                # Check suspicious conditions
                exe_path_lower = exe_path.lower()
                is_suspicious_path = any(exe_path_lower.startswith(path) for path in suspicious_paths)
                
                is_suspicious = (
                    is_trusted == "untrusted" or 
                    is_suspicious_path
                )
                
                logger.info(f"🔍 {process_name}: Suspicious={is_suspicious}, SuspiciousPath={is_suspicious_path}, Elevated={is_elevated}, SHA1={bool(sha1_hash)}, Trusted={is_trusted}, Path={exe_path}")
                
                # High risk if: (elevated AND suspicious) OR (suspicious path) - and has hash
                is_high_risk = (
                    ((is_elevated and is_suspicious) or is_suspicious_path) and sha1_hash
                )
                
                if is_high_risk:
                    logger.info(f"✅ HIGH RISK FOUND: {process_name}")
                    
                    # Determine risk reason tags
                    risk_tags = []
                    if is_suspicious_path:
                        risk_tags.append("SUSPICIOUS_PATH")
                    if is_trusted == "untrusted":
                        risk_tags.append("UNTRUSTED_SIGNATURE")
                    if is_elevated:
                        risk_tags.append("ELEVATED_PRIVILEGES")
                    
                    high_risk_process = {
                        'pid': process_data.get('Pid'),
                        'name': process_data.get('Name'),
                        'exe': process_data.get('Exe'),
                        'command_line': process_data.get('CommandLine'),
                        'username': process_data.get('Username'),
                        'sha1': sha1_hash,
                        'md5': process_data.get('Hash.MD5', ''),
                        'sha256': process_data.get('Hash.SHA256', ''),
                        'authenticode_trusted': is_trusted,
                        'token_elevated': is_elevated,
                        'risk_tags': risk_tags,
                        'from_suspicious_path': is_suspicious_path
                    }
                    high_risk_processes.append(high_risk_process)
                else:
                    reasons = []
                    if not sha1_hash:
                        reasons.append("no SHA1 hash")
                    if not is_suspicious_path and not (is_elevated and is_suspicious):
                        reasons.append("not from suspicious path and not (elevated+suspicious)")
                    logger.info(f"❌ {process_name} excluded: {', '.join(reasons)}")
                    
        except (json.JSONDecodeError, KeyError, TypeError) as e:
            logger.warning(f"Failed to parse process data: {e}")
            continue
    
    logger.info(f"🎯 Final result: {len(high_risk_processes)} high risk processes found")
    if high_risk_processes:
        for i, proc in enumerate(high_risk_processes, 1):
            logger.info(f"  [{i}] {proc.get('name')} (PID: {proc.get('pid')})")
    
    return high_risk_processes

def display_high_risk_processes_terminal(high_risk_processes: List[Dict[str, Any]], print_details: bool = True):
    """
    แสดง High Risk processes ใน terminal พร้อมการจัดรูปแบบที่ชัดเจน
    
    Args:
        high_risk_processes: รายการ High Risk processes
        print_details: แสดงรายละเอียดเพิ่มเติมหรือไม่
    """
    if not high_risk_processes:
        print("✅ ไม่พบ High Risk processes")
        return
    
    print(f"\n🚨 พบ {len(high_risk_processes)} High Risk Processes (Elevated + Untrusted)")
    print("=" * 80)
    
    for i, process in enumerate(high_risk_processes, 1):
        print(f"\n[{i}] 🔴 HIGH RISK PROCESS")
        print(f"    📋 Process Name: {process.get('name', 'N/A')}")
        print(f"    🆔 PID: {process.get('pid', 'N/A')}")
        print(f"    👤 Username: {process.get('username', 'N/A')}")
        print(f"    📁 Executable: {process.get('exe', 'N/A')}")
        
        # Display risk tags
        risk_tags = process.get('risk_tags', [])
        if risk_tags:
            tags_display = " | ".join([f"🏷️ {tag}" for tag in risk_tags])
            print(f"    ⚠️  Risk Reasons: {tags_display}")
        
        if print_details:
            print(f"    💻 Command Line: {process.get('command_line', 'N/A')[:100]}{'...' if len(str(process.get('command_line', ''))) > 100 else ''}")
            print(f"    🔐 Token Elevated: {process.get('token_elevated', False)}")
            print(f"    ✅ Authenticode Trusted: {process.get('authenticode_trusted', 'N/A')}")
            print(f"    🔢 SHA1: {process.get('sha1', 'N/A')}")
            print(f"    🔢 MD5: {process.get('md5', 'N/A')}")
        else:
            print(f"    🔢 SHA1: {process.get('sha1', 'N/A')}")
        
        print("    " + "-" * 60)
    
    print(f"\n⚠️  ทั้งหมด {len(high_risk_processes)} processes ที่ต้องตรวจสอบเพิ่มเติม")
    print("💡 แนะนำ: ตรวจสอบ SHA1 hashes เหล่านี้กับ VirusTotal หรือ threat intelligence")
    print("=" * 80)

logger = logging.getLogger(__name__)

def extract_mcp_content(mcp_result):
    """
    แยกข้อมูลจาก MCP Response object — return raw text
    """
    if (mcp_result and
        hasattr(mcp_result, 'content') and
        mcp_result.content and
        len(mcp_result.content) > 0 and
        hasattr(mcp_result.content[0], 'text')):

        return mcp_result.content[0].text
    return None

def unwrap_mcp_result(mcp_result):
    """
    Unwrap MCP CallToolResult to a Python dict/list/str.
    If the content is JSON, parse it. Otherwise return raw text or the original object.
    """
    if isinstance(mcp_result, (dict, list, str, int, float, type(None))):
        return mcp_result
    text = extract_mcp_content(mcp_result)
    if text is None:
        return mcp_result
    try:
        return json.loads(text)
    except (json.JSONDecodeError, TypeError):
        return text

async def run_velociraptor_analysis():
    """
    ฟังก์ชันนี้เชื่อมต่อกับ Velociraptor MCP Server ผ่าน SSE
    """
    print("Velociraptor Agent: กำลังเชื่อมต่อกับ Velociraptor MCP Server via SSE...")

    # สร้าง MCP client และเชื่อมต่อกับ server ผ่าน SSE
    async with sse_client(SSE_ENDPOINT) as (read, write):
        # Create the client session with the streams
        async with ClientSession(read, write) as session:
            try:
                print("Velociraptor Agent: เชื่อมต่อสำเร็จ!")

                # Initialize the session
                await session.initialize()

                # ตัวอย่างการใช้งาน tools ต่างๆ
                print("\n--- Velociraptor Agent: กำลังทดสอบการเชื่อมต่อ ---")

                # 1. ทดสอบการดึงรายการ Windows Artifacts
                print("\n--- Velociraptor Agent: กำลังดึงรายการ Windows Artifacts ---")
                artifacts_response = await session.call_tool("list_windows_artifacts", {})
                print(f"Velociraptor Agent: ผลลัพธ์ Windows Artifacts:\n{artifacts_response}")

            except Exception as e:
                print(f"Velociraptor Agent: เกิดข้อผิดพลาดในการเชื่อมต่อหรือเรียกใช้ Tool/Resource: {e}")

def get_available_clients():
    """
    ดึงรายการ hostnames ของ clients ที่มีอยู่ใน Velociraptor server ผ่าน MCP tool get_available_clients
    """
    import nest_asyncio
    import logging
    
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler(),
        ]
    )
    logger = logging.getLogger(__name__)
    
    logging.getLogger("mcp").setLevel(logging.WARNING)
    logging.getLogger("asyncio").setLevel(logging.WARNING)
    
    nest_asyncio.apply()
    
    async def run_get_clients():
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession

        try:
            async with sse_client(SSE_ENDPOINT) as (read, write):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    logger.info("Calling MCP tool: get_available_clients ...")
                    result = await session.call_tool("get_available_clients", {})
                    logger.info(f"MCP get_available_clients result: {result}")
                    # ดึง hostnames จากทุก content
                    if result and hasattr(result, 'content') and result.content:
                        hostnames = [c.text for c in result.content if hasattr(c, 'text')]
                        return hostnames
                    return []
        except Exception as e:
            logger.error(f"Error calling MCP get_available_clients: {e}")
            return []
    try:
        return asyncio.run(run_get_clients())
    except Exception as e:
        logger.error(f"Error running get_available_clients: {e}")
        return []

def search_client_info(hostname: str):
    """
    ค้นหา client information จาก hostname โดยใช้ Velociraptor MCP
    """
    import nest_asyncio
    import logging
    
    # ตั้งค่า logging
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler(),
        ]
    )
    logger = logging.getLogger(__name__)
    
    # ลด log level ของ library อื่นๆ
    logging.getLogger("mcp").setLevel(logging.WARNING)
    logging.getLogger("asyncio").setLevel(logging.WARNING)
    
    logger.info(f"=== Searching Client Info ===")
    logger.info(f"Hostname: {hostname}")
    
    nest_asyncio.apply()
    
    async def run_search(hostname):
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession

        logger.info(f"Starting client search for hostname: {hostname}")

        try:
            logger.info("Attempting to connect to Velociraptor MCP Server via SSE...")
            async with sse_client(SSE_ENDPOINT) as (read, write):
                logger.info("Connected to SSE client")
                async with ClientSession(read, write) as session:
                    logger.info("Created client session")
                    await session.initialize()
                    logger.info("Session initialized successfully")

                    # เรียกใช้ client_info tool
                    logger.info("Calling client_info tool...")
                    print(f"Searching for client with hostname: {hostname}", flush=True)

                    try:
                        client_info_result = await session.call_tool("client_info", {"hostname": hostname})
                        logger.info(f"Client info result: {client_info_result}")

                        # ใช้ helper function เพื่อแยกข้อมูลจาก MCP Response
                        content_text = extract_mcp_content(client_info_result)
                        if content_text:
                            # แปลง JSON string เป็น dict
                            try:
                                client_data = json.loads(content_text)
                                logger.info(f"Parsed client data: {client_data}")
                                return client_data
                            except json.JSONDecodeError as e:
                                logger.error(f"Error parsing JSON from client_info: {e}")
                                return None
                        else:
                            logger.warning(f"No client found for hostname: {hostname}")
                            return None

                    except Exception as e:
                        logger.error(f"Error calling client_info tool: {e}")
                        return None

        except Exception as e:
            logger.error(f"Error in client search: {e}")
            return None
    
    try:
        result = asyncio.run(run_search(hostname))
        return result
    except Exception as e:
        logger.error(f"Error running client search: {e}")
        return None

def analyze(client_id, openrouter_api_key=None, selected_tools=None, date_filters=None, custom_params=None, enable_ai_analysis=True):
    """
    ประมวลผล triage analysis โดยใช้ Velociraptor MCP และวิเคราะห์ผลลัพธ์ด้วย OpenRouter

    Args:
        client_id: ID ของ client ที่ต้องการวิเคราะห์
        openrouter_api_key: API key สำหรับ OpenRouter
        selected_tools: รายการ tools ที่ต้องการใช้
        date_filters: dict ของ date filters สำหรับแต่ละ tool (format: {tool_id: {param_name: iso_date_string}})
        custom_params: dict ของ custom parameters สำหรับแต่ละ tool (format: {tool_id: {param_name: value}})
    """
    import nest_asyncio
    import logging
    import datetime
    
    # ถ้า AI analysis ถูกปิด ให้ force key เป็น None เพื่อข้าม OpenRouter calls ทั้งหมด
    if not enable_ai_analysis:
        openrouter_api_key = None
    elif not openrouter_api_key:
        openrouter_api_key = settings.openrouter_api_key
    
    # ถ้าไม่ระบุ tools ให้ใช้ tools ทั้งหมด
    if not selected_tools or len(selected_tools) == 0:  #---- ยังไม่ได้เพิ่ม yara_glob ลงไปใน selected_tools
        selected_tools = [
            # Windows tools
            'pslist', 'netstat', 'scheduled_tasks', 'windows_sys_programs', 'startup_items',
            'windows_services', 'windows_recentdocs', 'windows_shellbags',
            'amcache', 'bam', 'userassist', 'shimcache', 'prefetch', 'forensic_triage'
            # Note: Linux tools will be in a separate group and not included in default selection
        ]
    
    # ตั้งค่า logging
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler(),
        ]
    )
    logger = logging.getLogger(__name__)
    
    # ลด log level ของ library อื่นๆ
    logging.getLogger("mcp").setLevel(logging.WARNING)
    logging.getLogger("asyncio").setLevel(logging.WARNING)
    
    logger.info(f"=== Starting Velociraptor Triage Analysis ===")
    logger.info(f"Client ID: {client_id}")
    logger.info(f"Selected Tools: {selected_tools}")
    logger.info(f"Date Filters: {date_filters}")
    logger.info(f"OpenRouter API Key provided: {'Yes' if openrouter_api_key else 'No'}")
    logger.info(f"Analysis started at: {datetime.datetime.now()}")
    
    nest_asyncio.apply()
    
    async def run_all(client_id, date_filters):
        from mcp.client.sse import sse_client
        from mcp.client.session import ClientSession
        import os

        logger.info(f"Starting Velociraptor analysis for client: {client_id}")
        logger.info(f"Selected tools: {selected_tools}")

        logger.info(f"SSE connection config:")
        logger.info(f"  SSE endpoint: {SSE_ENDPOINT}")
        logger.info(f"  Message endpoint: {MESSAGE_ENDPOINT}")

        results = {}
        tool_analysis_results = []

        try:
            logger.info("Attempting to connect to Velociraptor MCP Server via SSE...")
            async with sse_client(SSE_ENDPOINT, sse_read_timeout=900) as (read, write):
                logger.info("Connected to SSE client")
                async with ClientSession(read, write) as session:
                    logger.info("Created client session")
                    await session.initialize()
                    logger.info("Session initialized successfully")

                    # 1. ตรวจสอบข้อมูล Client เพื่อระบุ OS
                    logger.info("=== Identifying Client OS ===")
                    print(f"Detecting OS for client: {client_id}...", flush=True)
                    backend_detected_os = "windows"  # Default
                    try:
                        client_info_result = await session.call_tool("client_info", {"hostname": client_id})
                        content_text = extract_mcp_content(client_info_result)
                        if content_text:
                            client_data = json.loads(content_text)
                            os_type = client_data.get('OSType', '').lower()
                            if any(distro in os_type for distro in ['linux', 'ubuntu', 'debian', 'centos', 'red hat']):
                                backend_detected_os = "linux"
                            logger.info(f"Backend detected OS: {backend_detected_os} (from {os_type})")
                            print(f"✓ Detected {backend_detected_os.capitalize()} system.", flush=True)
                    except Exception as e:
                        logger.warning(f"Could not get client info for OS detection: {e}")
                    
                    # 2. Process Analysis
                    if 'pslist' in selected_tools:
                        logger.info("=== Running Process List Analysis ===")
                        print("Running windows_pslist...", flush=True)
                        try:
                            pslist_raw = await session.call_tool("windows_pslist", {
                                "client_id": client_id,
                                "Fields": "Pid, Ppid, TokenIsElevated, Name, Exe, CommandLine, Username, Authenticode.Trusted, Hash.MD5, Hash.SHA1, Hash.SHA256"
                            })
                            # Unwrap MCP CallToolResult to dict/str
                            pslist_text = extract_mcp_content(pslist_raw)
                            if pslist_text:
                                try:
                                    pslist_result = json.loads(pslist_text) if isinstance(pslist_text, str) else pslist_text
                                except (json.JSONDecodeError, TypeError):
                                    pslist_result = pslist_text
                            else:
                                pslist_result = pslist_raw
                            logger.info(f"PsList result length: {len(str(pslist_result))}")
                            results['pslist'] = pslist_result
                            
                            # File saving to triage_results/ disabled to prevent disk exhaustion
                            # Data is persisted in PostgreSQL instead
                            timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                            
                            # Analyze High Risk Processes and check VirusTotal
                            logger.info("=== Analyzing High Risk Processes ===")
                            print("Analyzing high risk processes...", flush=True)
                            
                            high_risk_processes = analyze_high_risk_processes(pslist_result)
                            
                            # Display High Risk Processes in Terminal
                            display_high_risk_processes_terminal(high_risk_processes, print_details=True)
                            
                            if high_risk_processes:
                                logger.info(f"Found {len(high_risk_processes)} high risk processes")
                                
                                # Get VirusTotal API key from environment or integrations DB
                                virustotal_api_key = settings.virustotal_api_key
                                if not virustotal_api_key:
                                    virustotal_api_key = await get_virustotal_api_key_from_integrations()
                                    if virustotal_api_key:
                                        logger.info("Using VirusTotal API key from Security Integrations")
                                if virustotal_api_key:
                                    logger.info("Checking high risk processes with VirusTotal...")
                                    print("🔍 Checking with VirusTotal...", flush=True)
                                    
                                    virustotal_results = []
                                    for i, process in enumerate(high_risk_processes):
                                        sha1_hash = process.get('sha1')
                                        if sha1_hash:
                                            print(f"  🔍 Checking {process.get('name')} ({sha1_hash[:8]}...) with VirusTotal", flush=True)
                                            vt_result = await check_virustotal(sha1_hash, virustotal_api_key)
                                            
                                            # แสดงผลลัพธ์ใน Terminal
                                            if vt_result and not vt_result.get('error'):
                                                print(f"    ✅ VirusTotal Result for {process.get('name')}:")
                                                print(f"       SHA1: {sha1_hash}")
                                                print(f"       Positives: {vt_result.get('positives', 0)}")
                                                print(f"       Total: {vt_result.get('total', 0)}")
                                                if vt_result.get('permalink'):
                                                    print(f"       Report: {vt_result.get('permalink')}")
                                            else:
                                                print(f"    ❌ No VirusTotal data found for {process.get('name')}")
                                            
                                            # เก็บผลลัพธ์สำหรับ virustotal_analysis
                                            vt_result['process_info'] = {
                                                'pid': process.get('pid'),
                                                'name': process.get('name'),
                                                'exe': process.get('exe')
                                            }
                                            virustotal_results.append(vt_result)
                                            
                                            # **เพิ่ม VirusTotal data เข้าไปใน individual process record**
                                            high_risk_processes[i]['virustotal'] = {
                                                'checked': True,
                                                'positives': vt_result.get('positives', 0),
                                                'total': vt_result.get('total', 0),
                                                'scan_date': vt_result.get('scan_date'),
                                                'permalink': vt_result.get('permalink'),
                                                'response_code': vt_result.get('response_code'),
                                                'error': vt_result.get('error'),
                                                'is_malicious': vt_result.get('positives', 0) > 0 if not vt_result.get('error') else False
                                            }
                                            
                                            # Rate limiting - VirusTotal allows 4 requests per minute for free tier
                                            time.sleep(15)
                                        else:
                                            # กรณีไม่มี SHA1 hash
                                            high_risk_processes[i]['virustotal'] = {
                                                'checked': False,
                                                'error': 'No SHA1 hash available'
                                            }
                                    
                                    results['virustotal_analysis'] = virustotal_results
                                    
                                    # File saving to triage_results/ disabled to prevent disk exhaustion
                                    # Display summary
                                    malicious_count = sum(1 for result in virustotal_results
                                                        if result.get('positives', 0) > 0 and result.get('total', 0) > 0)
                                    if malicious_count > 0:
                                        print(f"⚠️  {malicious_count} processes detected as malicious by VirusTotal")
                                    else:
                                        print("✅ No malicious processes detected by VirusTotal")
                                else:
                                    logger.warning("No VirusTotal API key found. Set VIRUSTOTAL_API_KEY environment variable.")
                                    print("⚠️  No VirusTotal API key found. Skipping VirusTotal analysis.")
                                    
                                    # เพิ่ม default VirusTotal data สำหรับแต่ละ process
                                    for i, process in enumerate(high_risk_processes):
                                        high_risk_processes[i]['virustotal'] = {
                                            'checked': False,
                                            'error': 'No VirusTotal API key configured'
                                        }
                                        
                                # **เพิ่ม high_risk_processes ไปใน results หลังจาก VirusTotal processing เสร็จ**
                                results['high_risk_processes'] = high_risk_processes
                                logger.info(f"Added {len(high_risk_processes)} high_risk_processes to results")
                            else:
                                logger.info("No high risk processes found")
                                print("✅ No high risk processes found")
                                # กรณีไม่มี high risk processes ก็ยังต้องเพิ่มเข้าไปใน results
                                results['high_risk_processes'] = high_risk_processes
                            
                            # Generate Process Tree from pslist data
                            logger.info("=== Generating Process Tree ===")
                            print("Generating process tree from pslist data...", flush=True)
                            try:
                                from app.utils.process_tree_integration import integrate_process_tree_with_pslist_result, print_process_tree_summary, get_process_tree_alerts
                                
                                # Use integrated process tree function
                                process_tree_integration = integrate_process_tree_with_pslist_result(
                                    pslist_result, 
                                    client_id,
                                    save_html=True,
                                    display_in_console=True,
                                    max_console_length=3000
                                )
                                
                                # Add to results
                                results['process_tree'] = process_tree_integration
                                
                                # Print summary and alerts
                                print_process_tree_summary(process_tree_integration)
                                
                                # Get and display alerts
                                alerts = get_process_tree_alerts(process_tree_integration)
                                if alerts:
                                    print("🚨 PROCESS TREE ALERTS:", flush=True)
                                    for alert in alerts:
                                        print(f"  {alert}", flush=True)
                                    print("", flush=True)
                                else:
                                    print("✅ No process tree alerts detected", flush=True)
                                    print("", flush=True)
                                
                                if process_tree_integration['status'] == 'success':
                                    logger.info("Process tree generated successfully")
                                    print("✅ Process tree generation completed!", flush=True)
                                else:
                                    logger.error(f"Process tree generation failed: {process_tree_integration.get('error', 'Unknown error')}")
                                    print(f"❌ Process tree generation failed: {process_tree_integration.get('error', 'Unknown error')}", flush=True)
                            
                            except Exception as tree_error:
                                logger.error(f"Error generating process tree: {tree_error}")
                                results['process_tree'] = {
                                    'status': 'error',
                                    'error': str(tree_error)
                                }
                                print(f"❌ Process tree error: {tree_error}", flush=True)
                            
                            if openrouter_api_key:
                                logger.info("Analyzing pslist with OpenRouter...")
                                print("Analyzing pslist with OpenRouter...", flush=True)
                                pslist_analysis = await analyze_tool_result_with_openrouter("Process List (PsList)", str(pslist_result), openrouter_api_key)
                                tool_analysis_results.append(pslist_analysis)
                                logger.info(f"PsList analysis completed: {pslist_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in pslist analysis: {e}")
                            results['pslist'] = {"error": str(e)}
                    
                    # 3. Network Analysis
                    if 'netstat' in selected_tools:
                        logger.info("=== Running Network Analysis ===")
                        print("Running windows_netstat_enriched...", flush=True)
                        try:
                            netstat_result = await session.call_tool("windows_netstat_enriched", {"client_id": client_id})
                            netstat_result = unwrap_mcp_result(netstat_result)
                            logger.info(f"NetStat result length: {len(str(netstat_result))}")
                            results['netstat'] = netstat_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing netstat with OpenRouter...")
                                print("Analyzing netstat with OpenRouter...", flush=True)
                                netstat_analysis = await analyze_tool_result_with_openrouter("Network Statistics (NetStat)", str(netstat_result), openrouter_api_key)
                                tool_analysis_results.append(netstat_analysis)
                                logger.info(f"NetStat analysis completed: {netstat_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in netstat analysis: {e}")
                            results['netstat'] = {"error": str(e)}
                    
                    # 4. Scheduled Tasks Analysis
                    if 'scheduled_tasks' in selected_tools:
                        logger.info("=== Running Scheduled Tasks Analysis ===")
                        print("Running windows_scheduled_tasks...", flush=True)
                        try:
                            scheduled_tasks_result = await session.call_tool("windows_scheduled_tasks", {"client_id": client_id})
                            scheduled_tasks_result = unwrap_mcp_result(scheduled_tasks_result)
                            logger.info(f"Scheduled Tasks result length: {len(str(scheduled_tasks_result))}")
                            results['scheduled_tasks'] = scheduled_tasks_result

                            if openrouter_api_key:
                                logger.info("Analyzing scheduled tasks with OpenRouter...")
                                print("Analyzing scheduled tasks with OpenRouter...", flush=True)
                                scheduled_tasks_analysis = await analyze_tool_result_with_openrouter("Scheduled Tasks", str(scheduled_tasks_result), openrouter_api_key)
                                tool_analysis_results.append(scheduled_tasks_analysis)
                                logger.info(f"Scheduled Tasks analysis completed: {scheduled_tasks_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in scheduled tasks analysis: {e}")
                            results['scheduled_tasks'] = {"error": str(e)}

                    # 4.5. Installed Programs Analysis
                    if 'windows_sys_programs' in selected_tools:
                        logger.info("=== Running Installed Programs Analysis ===")
                        print("Running windows_sys_programs...", flush=True)
                        try:
                            programs_result = await session.call_tool("windows_sys_programs", {"client_id": client_id})
                            programs_result = unwrap_mcp_result(programs_result)
                            logger.info(f"Installed Programs result length: {len(str(programs_result))}")
                            results['windows_sys_programs'] = programs_result

                            # Skip OpenRouter analysis for Installed Programs - just display the raw data
                            logger.info("Installed Programs collected - skipping OpenRouter analysis (data will be displayed directly)")
                            print("✅ Installed Programs collected - displaying raw data (no AI analysis needed)", flush=True)

                            # Don't send to OpenRouter
                            # if openrouter_api_key:
                            #     logger.info("Analyzing installed programs with OpenRouter...")
                            #     print("Analyzing installed programs with OpenRouter...", flush=True)
                            #     programs_analysis = await analyze_tool_result_with_openrouter("Installed Programs", str(programs_result), openrouter_api_key)
                            #     tool_analysis_results.append(programs_analysis)
                            #     logger.info(f"Installed Programs analysis completed: {programs_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in installed programs analysis: {e}")
                            results['windows_sys_programs'] = {"error": str(e)}

                    # 4.6. Startup Items Analysis
                    if 'startup_items' in selected_tools:
                        logger.info("=== Running Startup Items Analysis ===")
                        print("Running startup_items...", flush=True)
                        try:
                            startup_items_result = await session.call_tool("get_startup_items", {
                                "client_id": client_id,
                                "also_upload": False
                            })
                            startup_items_result = unwrap_mcp_result(startup_items_result)
                            logger.info(f"Startup Items result length: {len(str(startup_items_result))}")
                            results['startup_items'] = startup_items_result

                            if openrouter_api_key:
                                logger.info("Analyzing startup items with OpenRouter...")
                                print("Analyzing startup items with OpenRouter...", flush=True)
                                startup_items_analysis = await analyze_tool_result_with_openrouter("Startup Items", str(startup_items_result), openrouter_api_key)
                                tool_analysis_results.append(startup_items_analysis)
                                logger.info(f"Startup Items analysis completed: {startup_items_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in startup items analysis: {e}")
                            results['startup_items'] = {"error": str(e)}

                    # 4.7. Windows Services
                    if 'windows_services' in selected_tools:
                        logger.info("=== Running Windows Services Analysis ===")
                        print("Running windows_services...", flush=True)
                        try:
                            result = await session.call_tool("windows_services", {"client_id": client_id})
                            result = unwrap_mcp_result(result)
                            logger.info(f"Windows Services result length: {len(str(result))}")
                            results['windows_services'] = result

                            if openrouter_api_key:
                                logger.info("Analyzing Windows Services with OpenRouter...")
                                print("Analyzing Windows Services with OpenRouter...", flush=True)
                                analysis = await analyze_tool_result_with_openrouter("Windows Services", str(result), openrouter_api_key)
                                tool_analysis_results.append(analysis)
                        except Exception as e:
                            logger.error(f"Error in windows_services analysis: {e}")
                            results['windows_services'] = {"error": str(e)}

                    # 4.8. Windows Recent Documents
                    if 'windows_recentdocs' in selected_tools:
                        logger.info("=== Running Windows Recent Documents Analysis ===")
                        print("Running windows_recentdocs...", flush=True)
                        try:
                            result = await session.call_tool("windows_recentdocs", {"client_id": client_id})
                            result = unwrap_mcp_result(result)
                            logger.info(f"Windows RecentDocs result length: {len(str(result))}")
                            results['windows_recentdocs'] = result

                            if openrouter_api_key:
                                logger.info("Analyzing Windows RecentDocs with OpenRouter...")
                                print("Analyzing Windows RecentDocs with OpenRouter...", flush=True)
                                analysis = await analyze_tool_result_with_openrouter("Windows Recent Documents", str(result), openrouter_api_key)
                                tool_analysis_results.append(analysis)
                        except Exception as e:
                            logger.error(f"Error in windows_recentdocs analysis: {e}")
                            results['windows_recentdocs'] = {"error": str(e)}

                    # 4.9. Windows Shellbags
                    if 'windows_shellbags' in selected_tools:
                        logger.info("=== Running Windows Shellbags Analysis ===")
                        print("Running windows_shellbags...", flush=True)
                        try:
                            result = await session.call_tool("windows_shellbags", {"client_id": client_id})
                            result = unwrap_mcp_result(result)
                            logger.info(f"Windows Shellbags result length: {len(str(result))}")
                            results['windows_shellbags'] = result

                            if openrouter_api_key:
                                logger.info("Analyzing Windows Shellbags with OpenRouter...")
                                print("Analyzing Windows Shellbags with OpenRouter...", flush=True)
                                analysis = await analyze_tool_result_with_openrouter("Windows Shellbags", str(result), openrouter_api_key)
                                tool_analysis_results.append(analysis)
                        except Exception as e:
                            logger.error(f"Error in windows_shellbags analysis: {e}")
                            results['windows_shellbags'] = {"error": str(e)}

                    # 5. Execution Evidence Analysis
                    logger.info("=== Running Execution Evidence Analysis ===")
                    
                    # 5.1 Amcache
                    if 'amcache' in selected_tools:
                        print("Running windows_execution_amcache...", flush=True)
                        try:
                            amcache_result = await session.call_tool("windows_execution_amcache", {"client_id": client_id})
                            amcache_result = unwrap_mcp_result(amcache_result)
                            logger.info(f"Amcache result length: {len(str(amcache_result))}")
                            results['amcache'] = amcache_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing amcache with OpenRouter...")
                                print("Analyzing amcache with OpenRouter...", flush=True)
                                amcache_analysis = await analyze_tool_result_with_openrouter("Execution Evidence (Amcache)", str(amcache_result), openrouter_api_key)
                                tool_analysis_results.append(amcache_analysis)
                                logger.info(f"Amcache analysis completed: {amcache_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in amcache analysis: {e}")
                            results['amcache'] = {"error": str(e)}
                    
                    # 5.2 BAM
                    if 'bam' in selected_tools:
                        print("Running windows_execution_bam...", flush=True)
                        try:
                            bam_result = await session.call_tool("windows_execution_bam", {"client_id": client_id})
                            bam_result = unwrap_mcp_result(bam_result)
                            logger.info(f"BAM result length: {len(str(bam_result))}")
                            results['bam'] = bam_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing BAM with OpenRouter...")
                                print("Analyzing BAM with OpenRouter...", flush=True)
                                bam_analysis = await analyze_tool_result_with_openrouter("Execution Evidence (BAM)", str(bam_result), openrouter_api_key)
                                tool_analysis_results.append(bam_analysis)
                                logger.info(f"BAM analysis completed: {bam_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in BAM analysis: {e}")
                            results['bam'] = {"error": str(e)}
                    
                    # 5.3 UserAssist
                    if 'userassist' in selected_tools:
                        print("Running windows_execution_userassist...", flush=True)
                        try:
                            userassist_result = await session.call_tool("windows_execution_userassist", {"client_id": client_id})
                            userassist_result = unwrap_mcp_result(userassist_result)
                            logger.info(f"UserAssist result length: {len(str(userassist_result))}")
                            results['userassist'] = userassist_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing UserAssist with OpenRouter...")
                                print("Analyzing UserAssist with OpenRouter...", flush=True)
                                userassist_analysis = await analyze_tool_result_with_openrouter("Execution Evidence (UserAssist)", str(userassist_result), openrouter_api_key)
                                tool_analysis_results.append(userassist_analysis)
                                logger.info(f"UserAssist analysis completed: {userassist_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in UserAssist analysis: {e}")
                            results['userassist'] = {"error": str(e)}
                    
                    # 5.4 ShimCache
                    if 'shimcache' in selected_tools:
                        print("Running windows_execution_shimcache...", flush=True)
                        try:
                            shimcache_result = await session.call_tool("windows_execution_shimcache", {"client_id": client_id})
                            shimcache_result = unwrap_mcp_result(shimcache_result)
                            logger.info(f"ShimCache result length: {len(str(shimcache_result))}")
                            results['shimcache'] = shimcache_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing ShimCache with OpenRouter...")
                                print("Analyzing ShimCache with OpenRouter...", flush=True)
                                shimcache_analysis = await analyze_tool_result_with_openrouter("Execution Evidence (ShimCache)", str(shimcache_result), openrouter_api_key)
                                tool_analysis_results.append(shimcache_analysis)
                                logger.info(f"ShimCache analysis completed: {shimcache_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in ShimCache analysis: {e}")
                            results['shimcache'] = {"error": str(e)}
                    
                    # 5.5 Prefetch
                    if 'prefetch' in selected_tools:
                        print("Running windows_execution_prefetch...", flush=True)
                        try:
                            prefetch_result = await session.call_tool("windows_execution_prefetch", {"client_id": client_id})
                            prefetch_result = unwrap_mcp_result(prefetch_result)
                            logger.info(f"Prefetch result length: {len(str(prefetch_result))}")
                            results['prefetch'] = prefetch_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing Prefetch with OpenRouter...")
                                print("Analyzing Prefetch with OpenRouter...", flush=True)
                                prefetch_analysis = await analyze_tool_result_with_openrouter("Execution Evidence (Prefetch)", str(prefetch_result), openrouter_api_key)
                                tool_analysis_results.append(prefetch_analysis)
                                logger.info(f"Prefetch analysis completed: {prefetch_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Prefetch analysis: {e}")
                            results['prefetch'] = {"error": str(e)}
                    
                    # 6. Forensic Triage Collection
                    if 'forensic_triage' in selected_tools:
                        logger.info("=== Running Forensic Triage Collection ===")
                        
                        # Default artifact based on detected OS
                        artifact_name = "Windows.KapeFiles.Targets"
                        if backend_detected_os == "linux":
                            artifact_name = "Exchange.Linux.Forensics.Targets"
                            
                        # Override if frontend provided a specific one
                        if custom_params and 'forensic_triage' in custom_params:
                            artifact_name = custom_params['forensic_triage'].get('artifact', artifact_name)
                        
                        logger.info(f"Selected artifact for collection: {artifact_name}")
                        print(f"Starting Forensic Triage Collection ({artifact_name})...", flush=True)
                        try:
                            # Start the collection and get flow_id
                            triage_params = {"client_id": client_id}
                            if artifact_name != "Windows.KapeFiles.Targets":
                                triage_params["artifact"] = artifact_name
                                
                            triage_result = await session.call_tool("collect_forensic_triage", triage_params)
                            triage_result = unwrap_mcp_result(triage_result)
                            logger.info(f"Forensic Triage started: {triage_result}")

                            # Extract flow_id from result. MCP transports may return
                            # either typed content, a list of dicts, or a plain dict.
                            flow_id = None
                            if hasattr(triage_result, 'content') and isinstance(triage_result.content, list):
                                for item in triage_result.content:
                                    if hasattr(item, 'text'):
                                        flow_data = json.loads(item.text)
                                        flow_id = flow_data.get('flow_id')
                                        if flow_id:
                                            logger.info(f"Flow started: {flow_id}")
                                            print(f"⏳ Waiting for collection to complete (Flow: {flow_id})...", flush=True)
                                            break
                            elif isinstance(triage_result, list):
                                for item in triage_result:
                                    if isinstance(item, dict):
                                        flow_id = item.get('flow_id') or item.get('FlowId')
                                        if flow_id:
                                            logger.info(f"Flow started: {flow_id}")
                                            print(f"⏳ Waiting for collection to complete (Flow: {flow_id})...", flush=True)
                                            break
                            elif isinstance(triage_result, dict):
                                flow_id = triage_result.get('flow_id') or triage_result.get('FlowId')

                            if flow_id:
                                # Return flow info immediately - frontend will poll for completion
                                logger.info(f"Forensic Triage Collection started with flow_id: {flow_id}")
                                print(f"✅ Collection started successfully (Flow: {flow_id})", flush=True)
                                print(f"⏳ Collection is running on Velociraptor server...", flush=True)

                                # Get Velociraptor GUI URL
                                velociraptor_url = settings.velociraptor_gui_url or "https://veloc-dfir.xyz"

                                # Generate download URLs (will work once flow completes)
                                download_url = f"{velociraptor_url}/api/v1/DownloadFlowResults?client_id={client_id}&flow_id={flow_id}"
                                vfs_url = f"{velociraptor_url}/vfs/{client_id}/collections/{flow_id}/uploads"

                                results['forensic_triage'] = {
                                    "status": "running",
                                    "flow_id": flow_id,
                                    "message": "Collection is running on Velociraptor server. This may take 10-20 minutes."
                                }

                                results['forensic_triage_download'] = {
                                    "status": "running",
                                    "client_id": client_id,
                                    "flow_id": flow_id,
                                    "download_url": download_url,
                                    "vfs_url": vfs_url,
                                    "velociraptor_gui_url": velociraptor_url,
                                    "message": "Flow is still running. You can check status on Velociraptor Web UI or wait for completion.",
                                    "instructions": {
                                        "method_1": "Wait for flow to complete, then click download_url",
                                        "method_2": "Open vfs_url to check progress and browse files",
                                        "method_3": "Check Velociraptor Web UI for real-time progress",
                                        "note": "Download links will work once the flow completes (10-20 minutes)"
                                    }
                                }

                                logger.info(f"Forensic Triage info returned: {results['forensic_triage']}")
                            else:
                                results['forensic_triage'] = {"error": "Failed to extract flow_id from collection result"}

                            # Skip LLM analysis for forensic_triage as it's a file collection tool
                        except Exception as e:
                            logger.error(f"Error in forensic triage analysis: {e}")
                            import traceback
                            traceback.print_exc()
                            results['forensic_triage'] = {"error": str(e)}
                    
                    # 10. Yara Glob Analysis
                    if 'yara_glob' in selected_tools:
                        print("Running generic_detection_yara_glob...", flush=True)
                        logger.info("=== Running Yara Glob Analysis ===")
                        try:
                            # โหลด Yara rule จากไฟล์ - ใช้ absolute path
                            import os
                            current_dir = os.path.dirname(os.path.abspath(__file__))
                            yara_rule_path = os.path.join(current_dir, "yara_rules", "detect_eicar_2.yar")
                            logger.info(f"Loading YARA rule from: {yara_rule_path}")

                            if not os.path.exists(yara_rule_path):
                                logger.error(f"YARA rule file not found: {yara_rule_path}")
                                raise FileNotFoundError(f"YARA rule file not found: {yara_rule_path}")

                            with open(yara_rule_path, "r") as f:
                                yara_rule = f.read()
                            yara_params = {
                                "client_id": client_id,
                                "PathGlob": "C:/Users/**/*",
                                "YaraRule": yara_rule,
                                "NumberOfHits": 2,
                                "ContextBytes": 0,
                                "UploadHits": False
                            }
                            yara_result = await session.call_tool("generic_detection_yara_glob", yara_params)
                            yara_result = unwrap_mcp_result(yara_result)
                            logger.info(f"Yara Glob result length: {len(str(yara_result))}")
                            results['yara_glob'] = yara_result
                            if openrouter_api_key:
                                logger.info("Analyzing Yara Glob with OpenRouter...")
                                print("Analyzing Yara Glob with OpenRouter...", flush=True)
                                yara_analysis = await analyze_tool_result_with_openrouter("Yara Glob Scan", str(yara_result), openrouter_api_key)
                                tool_analysis_results.append(yara_analysis)
                                logger.info(f"Yara Glob analysis completed: {yara_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Yara Glob analysis: {e}")
                            results['yara_glob'] = {"error": str(e)}

                    # 11. Windows Process Tracker
                    if 'process_tracker' in selected_tools:
                        logger.info("=== Running Windows Process Tracker ===")
                        print("Running windows_process_tracker...", flush=True)
                        try:
                            process_tracker_result = await session.call_tool("windows_process_tracker", {
                                "client_id": client_id,
                                "ProcessRegex": ".",
                                "PidRegex": "."
                            })
                            process_tracker_result = unwrap_mcp_result(process_tracker_result)
                            logger.info(f"Process Tracker result: {len(str(process_tracker_result))} chars")

                            # Check if result is empty
                            is_empty = False
                            if hasattr(process_tracker_result, 'content'):
                                if isinstance(process_tracker_result.content, list) and len(process_tracker_result.content) == 0:
                                    is_empty = True
                                    logger.warning("Process Tracker returned empty results - Custom.Windows.ProcessTracker.PSList artifact may not exist on server")
                                    print("⚠️  Process Tracker returned empty results. The Custom.Windows.ProcessTracker.PSList artifact may not be installed on your Velociraptor server.", flush=True)

                            if is_empty:
                                results['process_tracker'] = {
                                    "error": "No data returned",
                                    "message": "The Custom.Windows.ProcessTracker.PSList artifact may not be installed on your Velociraptor server. Please install the artifact or use the standard 'Process List (PsList)' tool instead.",
                                    "artifact": "Custom.Windows.ProcessTracker.PSList",
                                    "suggestion": "Use 'Process List (PsList)' tool for standard process enumeration"
                                }
                            else:
                                results['process_tracker'] = process_tracker_result
                                # Skip LLM analysis for process_tracker as it's a raw data collection tool
                        except Exception as e:
                            logger.error(f"Error in Process Tracker analysis: {e}")
                            results['process_tracker'] = {"error": str(e)}

                    # 11. Memory Acquisition
                    if 'memory_acquisition' in selected_tools:
                        logger.info("=== Running Windows Memory Acquisition ===")
                        print("Running windows_memory_acquisition...", flush=True)
                        try:
                            memory_result = await session.call_tool("windows_memory_acquisition", {
                                "client_id": client_id
                            })
                            memory_result = unwrap_mcp_result(memory_result)
                            logger.info(f"Memory Acquisition result: {len(str(memory_result))} chars")

                            # Check if result is empty
                            is_empty = False
                            if hasattr(memory_result, 'content'):
                                if isinstance(memory_result.content, list) and len(memory_result.content) == 0:
                                    is_empty = True
                                    logger.warning("Memory Acquisition returned empty results")
                                    print("⚠️  Memory Acquisition returned empty results.", flush=True)

                            if is_empty:
                                results['memory_acquisition'] = {
                                    "error": "No data returned",
                                    "message": "Memory acquisition may have failed or is still in progress",
                                    "artifact": "Windows.Memory.Acquisition"
                                }
                            else:
                                results['memory_acquisition'] = memory_result

                                # Extract upload info (vfs_path) from result
                                try:
                                    flow_id = None
                                    upload_info = None

                                    # Try to extract flow_id and Upload info from MCP result
                                    logger.info(f"Extracting download info from memory_result")
                                    print(f"DEBUG: Extracting download info...", flush=True)

                                    if hasattr(memory_result, 'content') and isinstance(memory_result.content, list):
                                        logger.info(f"memory_result.content has {len(memory_result.content)} items")
                                        for idx, item in enumerate(memory_result.content):
                                            if hasattr(item, 'text'):
                                                try:
                                                    # Try parsing as JSON first
                                                    flow_data = json.loads(item.text)
                                                    logger.info(f"Item {idx}: Parsed flow_data type: {type(flow_data)}")

                                                    if isinstance(flow_data, list) and len(flow_data) > 0:
                                                        first_item = flow_data[0]
                                                        logger.info(f"First item keys: {list(first_item.keys())}")
                                                        flow_id = first_item.get('flow_id')
                                                        # Extract Upload field which contains vfs_path
                                                        upload_info = first_item.get('Upload')
                                                        logger.info(f"Extracted - flow_id: {flow_id}, Upload type: {type(upload_info)}")
                                                        if upload_info and isinstance(upload_info, dict):
                                                            logger.info(f"Upload keys: {list(upload_info.keys())}")
                                                    elif isinstance(flow_data, dict):
                                                        flow_id = flow_data.get('flow_id')
                                                        upload_info = flow_data.get('Upload')
                                                        logger.info(f"Dict - flow_id: {flow_id}, Upload: {type(upload_info)}")
                                                except Exception as e:
                                                    logger.error(f"Error parsing memory result item {idx}: {e}", exc_info=True)
                                                    print(f"ERROR: {e}", flush=True)

                                            if flow_id and upload_info:
                                                logger.info(f"Found flow_id and upload_info, breaking")
                                                break

                                    # Prepare download information
                                    download_info = {
                                        "client_id": client_id,
                                        "flow_id": flow_id
                                    }

                                    if upload_info:
                                        logger.info(f"Processing upload_info (type: {type(upload_info)})")
                                        # Extract vfs_path, file size, etc. from Upload field
                                        if isinstance(upload_info, dict):
                                            vfs_path = upload_info.get('Path')
                                            file_size = upload_info.get('Size', upload_info.get('StoredSize'))
                                            stored_name = upload_info.get('StoredName')
                                            sha256 = upload_info.get('sha256')
                                            md5 = upload_info.get('md5')

                                            logger.info(f"Upload info - Path: {vfs_path}, Size: {file_size}, StoredName: {stored_name}")

                                            if vfs_path:
                                                # Build full VFS path for Velociraptor
                                                full_vfs_path = f"clients/{client_id}/collections/{flow_id}/uploads/{vfs_path}"
                                                download_info['vfs_path'] = full_vfs_path
                                                download_info['file_path'] = vfs_path
                                                download_info['stored_name'] = stored_name or 'PhysicalMemory.dd'
                                                download_info['file_size'] = file_size
                                                download_info['sha256'] = sha256
                                                download_info['md5'] = md5

                                                logger.info(f"Memory file VFS path: {full_vfs_path}")
                                                print(f"✓ Memory dump available at: {full_vfs_path}", flush=True)
                                                print(f"  File: {stored_name}, Size: {file_size} bytes", flush=True)
                                            else:
                                                logger.warning("No Path found in upload_info")
                                        elif isinstance(upload_info, str):
                                            logger.info(f"Upload info is string, attempting parse")
                                            # Parse string format if needed
                                            try:
                                                upload_data = json.loads(upload_info)
                                                vfs_path = upload_data.get('Path')
                                                if vfs_path:
                                                    full_vfs_path = f"clients/{client_id}/collections/{flow_id}/uploads/{vfs_path}"
                                                    download_info['vfs_path'] = full_vfs_path
                                            except Exception as e:
                                                logger.error(f"Failed to parse upload_info string: {e}")
                                    else:
                                        logger.warning("No upload_info found")
                                        print("⚠️  No upload info in result", flush=True)

                                    results['memory_acquisition_download'] = download_info
                                    logger.info(f"Memory download info final: {json.dumps(download_info, indent=2)}")
                                    print(f"DEBUG: Download info has {len(download_info)} keys", flush=True)

                                except Exception as download_error:
                                    logger.error(f"Error preparing memory download info: {download_error}")
                                    results['memory_acquisition_download'] = {"error": str(download_error)}

                                # Skip LLM analysis for memory_acquisition as it's a memory dump collection tool
                        except Exception as e:
                            logger.error(f"Error in Memory Acquisition: {e}")
                            results['memory_acquisition'] = {"error": str(e)}

                    # 12. Linux Memory Acquisition (AVML)
                    if 'linux_memory_avml' in selected_tools:
                        logger.info("=== Running Linux Memory Acquisition (AVML) ===")
                        print("Running linux_memory_avml...", flush=True)
                        try:
                            memory_result = await session.call_tool("linux_memory_avml", {
                                "client_id": client_id
                            })
                            memory_result = unwrap_mcp_result(memory_result)
                            logger.info(f"Linux Memory Acquisition result: {len(str(memory_result))} chars")

                            # Check if result is empty
                            is_empty = False
                            if isinstance(memory_result, list) and len(memory_result) == 0:
                                is_empty = True
                            elif hasattr(memory_result, 'content') and isinstance(memory_result.content, list) and len(memory_result.content) == 0:
                                is_empty = True

                            if is_empty:
                                logger.warning("Linux Memory Acquisition returned empty results")
                                print("⚠️  Linux Memory Acquisition returned empty results.", flush=True)
                                results['linux_memory_avml'] = {
                                    "error": "No data returned",
                                    "message": "Linux memory acquisition may have failed or is still in progress",
                                    "artifact": "Exchange.Linux.Memory.AVML"
                                }
                            else:
                                results['linux_memory_avml'] = memory_result

                                # Extract upload/download info from result
                                try:
                                    flow_id = None
                                    upload_info = None
                                    result_items = memory_result if isinstance(memory_result, list) else []

                                    for item in result_items:
                                        if isinstance(item, dict):
                                            flow_id = flow_id or item.get('flow_id')
                                            upload_info = upload_info or item.get('Upload')
                                            if flow_id:
                                                break

                                    download_info = {"client_id": client_id, "flow_id": flow_id}

                                    if isinstance(upload_info, dict):
                                        vfs_path = upload_info.get('Path')
                                        if vfs_path:
                                            full_vfs_path = f"clients/{client_id}/collections/{flow_id}/uploads/{vfs_path}"
                                            download_info['vfs_path'] = full_vfs_path
                                            download_info['file_path'] = vfs_path
                                            download_info['stored_name'] = upload_info.get('StoredName', 'memory.lime')
                                            download_info['file_size'] = upload_info.get('Size', upload_info.get('StoredSize'))
                                            logger.info(f"Linux memory file VFS path: {full_vfs_path}")
                                            print(f"✓ Linux memory dump available at: {full_vfs_path}", flush=True)

                                    results['linux_memory_avml_download'] = download_info
                                    logger.info(f"Linux memory download info prepared: {download_info}")

                                except Exception as download_error:
                                    logger.error(f"Error preparing Linux memory download info: {download_error}")
                                    results['linux_memory_avml_download'] = {"error": str(download_error)}

                        except Exception as e:
                            logger.error(f"Error in Linux Memory Acquisition: {e}")
                            results['linux_memory_avml'] = {"error": str(e)}

                    # ==============================================
                    # Windows Event Log Analysis Tools Section
                    # ==============================================

                    # 13. Event Logs Cleared
                    if 'windows_eventlogs_cleared' in selected_tools:
                        logger.info("=== Running Windows Event Logs Cleared Analysis ===")
                        print("Running windows_eventlogs_cleared...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_cleared
                            cleared_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_cleared' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_cleared']
                                if 'DateAfter' in tool_filters:
                                    cleared_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    cleared_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_cleared: {tool_filters}")

                            eventlogs_cleared_result = await session.call_tool("windows_eventlogs_cleared", cleared_params)
                            eventlogs_cleared_result = unwrap_mcp_result(eventlogs_cleared_result)
                            logger.info(f"Event Logs Cleared result length: {len(str(eventlogs_cleared_result))}")
                            print(f"=== Windows Event Logs Cleared Response ===", flush=True)
                            print(f"Result: {eventlogs_cleared_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_cleared'] = eventlogs_cleared_result
                            if openrouter_api_key:
                                logger.info("Analyzing Event Logs Cleared with OpenRouter...")
                                print("Analyzing Event Logs Cleared with OpenRouter...", flush=True)
                                cleared_analysis = await analyze_tool_result_with_openrouter("Event Logs Cleared", str(eventlogs_cleared_result), openrouter_api_key)
                                tool_analysis_results.append(cleared_analysis)
                                logger.info(f"Event Logs Cleared analysis completed: {cleared_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Event Logs Cleared analysis: {e}")
                            results['windows_eventlogs_cleared'] = {"error": str(e)}

                    # 13. DHCP Events
                    if 'windows_eventlogs_dhcp' in selected_tools:
                        logger.info("=== Running Windows DHCP Events Analysis ===")
                        print("Running windows_eventlogs_dhcp...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_dhcp
                            dhcp_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_dhcp' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_dhcp']
                                if 'DateAfter' in tool_filters:
                                    dhcp_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    dhcp_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_dhcp: {tool_filters}")

                            dhcp_result = await session.call_tool("windows_eventlogs_dhcp", dhcp_params)
                            dhcp_result = unwrap_mcp_result(dhcp_result)
                            logger.info(f"DHCP Events result length: {len(str(dhcp_result))}")
                            print(f"=== Windows DHCP Events Response ===", flush=True)
                            print(f"Result: {dhcp_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_dhcp'] = dhcp_result
                            if openrouter_api_key:
                                logger.info("Analyzing DHCP Events with OpenRouter...")
                                print("Analyzing DHCP Events with OpenRouter...", flush=True)
                                dhcp_analysis = await analyze_tool_result_with_openrouter("DHCP Events", str(dhcp_result), openrouter_api_key)
                                tool_analysis_results.append(dhcp_analysis)
                                logger.info(f"DHCP Events analysis completed: {dhcp_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in DHCP Events analysis: {e}")
                            results['windows_eventlogs_dhcp'] = {"error": str(e)}

                    # 13. Event Log Files
                    if 'windows_eventlogs_evtx' in selected_tools:
                        logger.info("=== Running Windows Event Log Files Analysis ===")
                        print("Running windows_eventlogs_evtx...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_evtx
                            evtx_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_evtx' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_evtx']
                                if 'StartDate' in tool_filters:
                                    evtx_params['StartDate'] = tool_filters['StartDate']
                                if 'EndDate' in tool_filters:
                                    evtx_params['EndDate'] = tool_filters['EndDate']
                                logger.info(f"Using date filters for windows_eventlogs_evtx: {tool_filters}")

                            # เพิ่ม custom parameters (ChannelRegex, IDRegex)
                            if custom_params and 'windows_eventlogs_evtx' in custom_params:
                                tool_custom_params = custom_params['windows_eventlogs_evtx']
                                if 'ChannelRegex' in tool_custom_params and tool_custom_params['ChannelRegex']:
                                    evtx_params['ChannelRegex'] = tool_custom_params['ChannelRegex']
                                if 'IDRegex' in tool_custom_params and tool_custom_params['IDRegex']:
                                    evtx_params['IDRegex'] = tool_custom_params['IDRegex']
                                logger.info(f"Using custom parameters for windows_eventlogs_evtx: {tool_custom_params}")

                            evtx_result = await session.call_tool("windows_eventlogs_evtx", evtx_params)
                            evtx_result = unwrap_mcp_result(evtx_result)
                            logger.info(f"Event Log Files result length: {len(str(evtx_result))}")
                            print(f"=== Windows Event Log Files (EVTX) Response ===", flush=True)
                            print(f"Parameters used: {evtx_params}", flush=True)
                            print(f"Result: {evtx_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_evtx'] = evtx_result
                            if openrouter_api_key:
                                logger.info("Analyzing Event Log Files with OpenRouter...")
                                print("Analyzing Event Log Files with OpenRouter...", flush=True)
                                evtx_analysis = await analyze_tool_result_with_openrouter("Event Log Files", str(evtx_result), openrouter_api_key)
                                tool_analysis_results.append(evtx_analysis)
                                logger.info(f"Event Log Files analysis completed: {evtx_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Event Log Files analysis: {e}")
                            results['windows_eventlogs_evtx'] = {"error": str(e)}

                    # 14. Event Log Hunter
                    if 'windows_eventlogs_evtxhunter' in selected_tools:
                        logger.info("=== Running Windows Event Log Hunter Analysis ===")
                        print("Running windows_eventlogs_evtxhunter...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_evtxhunter
                            evtxhunter_params = {"client_id": client_id}

                            # เพิ่ม date filters
                            if date_filters and 'windows_eventlogs_evtxhunter' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_evtxhunter']
                                if 'DateAfter' in tool_filters:
                                    evtxhunter_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    evtxhunter_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_evtxhunter: {tool_filters}")

                            # เพิ่ม custom parameters
                            if custom_params and 'windows_eventlogs_evtxhunter' in custom_params:
                                tool_custom_params = custom_params['windows_eventlogs_evtxhunter']
                                if 'IocRegex' in tool_custom_params and tool_custom_params['IocRegex']:
                                    evtxhunter_params['IocRegex'] = tool_custom_params['IocRegex']
                                if 'IdRegex' in tool_custom_params and tool_custom_params['IdRegex']:
                                    evtxhunter_params['IdRegex'] = tool_custom_params['IdRegex']
                                if 'EvtxGlob' in tool_custom_params and tool_custom_params['EvtxGlob']:
                                    evtxhunter_params['EvtxGlob'] = tool_custom_params['EvtxGlob']
                                if 'WhitelistRegex' in tool_custom_params and tool_custom_params['WhitelistRegex']:
                                    evtxhunter_params['WhitelistRegex'] = tool_custom_params['WhitelistRegex']
                                if 'PathRegex' in tool_custom_params and tool_custom_params['PathRegex']:
                                    evtxhunter_params['PathRegex'] = tool_custom_params['PathRegex']
                                if 'ChannelRegex' in tool_custom_params and tool_custom_params['ChannelRegex']:
                                    evtxhunter_params['ChannelRegex'] = tool_custom_params['ChannelRegex']
                                if 'ProviderRegex' in tool_custom_params and tool_custom_params['ProviderRegex']:
                                    evtxhunter_params['ProviderRegex'] = tool_custom_params['ProviderRegex']
                                logger.info(f"Using custom parameters for windows_eventlogs_evtxhunter: {tool_custom_params}")
                                print(f"🔧 Custom parameters: {tool_custom_params}", flush=True)

                            evtxhunter_result = await session.call_tool("windows_eventlogs_evtxhunter", evtxhunter_params)
                            evtxhunter_result = unwrap_mcp_result(evtxhunter_result)
                            logger.info(f"Event Log Hunter result length: {len(str(evtxhunter_result))}")
                            print(f"=== Windows Event Log Hunter Response ===", flush=True)
                            print(f"Parameters used: {evtxhunter_params}", flush=True)
                            print(f"Result: {evtxhunter_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_evtxhunter'] = evtxhunter_result
                            if openrouter_api_key:
                                logger.info("Analyzing Event Log Hunter with OpenRouter...")
                                print("Analyzing Event Log Hunter with OpenRouter...", flush=True)
                                evtxhunter_analysis = await analyze_tool_result_with_openrouter("Event Log Hunter", str(evtxhunter_result), openrouter_api_key)
                                tool_analysis_results.append(evtxhunter_analysis)
                                logger.info(f"Event Log Hunter analysis completed: {evtxhunter_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Event Log Hunter analysis: {e}")
                            results['windows_eventlogs_evtxhunter'] = {"error": str(e)}

                    # 15. Explicit Logon
                    if 'windows_eventlogs_explicit_logon' in selected_tools:
                        logger.info("=== Running Windows Explicit Logon Analysis ===")
                        print("Running windows_eventlogs_explicit_logon...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_explicit_logon
                            explicit_logon_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_explicit_logon' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_explicit_logon']
                                if 'DateAfter' in tool_filters:
                                    explicit_logon_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    explicit_logon_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_explicit_logon: {tool_filters}")

                            explicit_logon_result = await session.call_tool("windows_eventlogs_explicit_logon", explicit_logon_params)
                            explicit_logon_result = unwrap_mcp_result(explicit_logon_result)
                            logger.info(f"Explicit Logon result length: {len(str(explicit_logon_result))}")
                            print(f"=== Windows Explicit Logon Response ===", flush=True)
                            print(f"Parameters used: {explicit_logon_params}", flush=True)
                            print(f"Result: {explicit_logon_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_explicit_logon'] = explicit_logon_result
                            if openrouter_api_key:
                                logger.info("Analyzing Explicit Logon with OpenRouter...")
                                print("Analyzing Explicit Logon with OpenRouter...", flush=True)
                                explicit_logon_analysis = await analyze_tool_result_with_openrouter("Explicit Logon", str(explicit_logon_result), openrouter_api_key)
                                tool_analysis_results.append(explicit_logon_analysis)
                                logger.info(f"Explicit Logon analysis completed: {explicit_logon_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Explicit Logon analysis: {e}")
                            results['windows_eventlogs_explicit_logon'] = {"error": str(e)}

                    # 16. Kerberoasting Detection
                    if 'windows_eventlogs_kerberoasting' in selected_tools:
                        logger.info("=== Running Windows Kerberoasting Detection ===")
                        print("Running windows_eventlogs_kerberoasting...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_kerberoasting
                            kerberoasting_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_kerberoasting' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_kerberoasting']
                                if 'DateAfter' in tool_filters:
                                    kerberoasting_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    kerberoasting_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_kerberoasting: {tool_filters}")

                            kerberoasting_result = await session.call_tool("windows_eventlogs_kerberoasting", kerberoasting_params)
                            kerberoasting_result = unwrap_mcp_result(kerberoasting_result)
                            logger.info(f"Kerberoasting Detection result length: {len(str(kerberoasting_result))}")
                            print(f"=== Windows Kerberoasting Detection Response ===", flush=True)
                            print(f"Result: {kerberoasting_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_kerberoasting'] = kerberoasting_result
                            if openrouter_api_key:
                                logger.info("Analyzing Kerberoasting Detection with OpenRouter...")
                                print("Analyzing Kerberoasting Detection with OpenRouter...", flush=True)
                                kerberoasting_analysis = await analyze_tool_result_with_openrouter("Kerberoasting Detection", str(kerberoasting_result), openrouter_api_key)
                                tool_analysis_results.append(kerberoasting_analysis)
                                logger.info(f"Kerberoasting Detection analysis completed: {kerberoasting_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Kerberoasting Detection analysis: {e}")
                            results['windows_eventlogs_kerberoasting'] = {"error": str(e)}

                    # 17. Event Log Modifications
                    if 'windows_eventlogs_modifications' in selected_tools:
                        logger.info("=== Running Windows Event Log Modifications Analysis ===")
                        print("Running windows_eventlogs_modifications...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_modifications
                            modifications_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_modifications' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_modifications']
                                if 'DateAfter' in tool_filters:
                                    modifications_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    modifications_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_modifications: {tool_filters}")

                            modifications_result = await session.call_tool("windows_eventlogs_modifications", modifications_params)
                            modifications_result = unwrap_mcp_result(modifications_result)
                            logger.info(f"Event Log Modifications result length: {len(str(modifications_result))}")
                            print(f"=== Windows Event Log Modifications Response ===", flush=True)
                            print(f"Parameters used: {modifications_params}", flush=True)
                            print(f"Result: {modifications_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_modifications'] = modifications_result
                            if openrouter_api_key:
                                logger.info("Analyzing Event Log Modifications with OpenRouter...")
                                print("Analyzing Event Log Modifications with OpenRouter...", flush=True)
                                modifications_analysis = await analyze_tool_result_with_openrouter("Event Log Modifications", str(modifications_result), openrouter_api_key)
                                tool_analysis_results.append(modifications_analysis)
                                logger.info(f"Event Log Modifications analysis completed: {modifications_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Event Log Modifications analysis: {e}")
                            results['windows_eventlogs_modifications'] = {"error": str(e)}

                    # 18. PowerShell Module Loading
                    if 'windows_eventlogs_powershell_module' in selected_tools:
                        logger.info("=== Running Windows PowerShell Module Loading Analysis ===")
                        print("Running windows_eventlogs_powershell_module...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_powershell_module
                            ps_module_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_powershell_module' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_powershell_module']
                                if 'DateAfter' in tool_filters:
                                    ps_module_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    ps_module_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_powershell_module: {tool_filters}")

                            ps_module_result = await session.call_tool("windows_eventlogs_powershell_module", ps_module_params)
                            ps_module_result = unwrap_mcp_result(ps_module_result)
                            logger.info(f"PowerShell Module Loading result length: {len(str(ps_module_result))}")
                            print(f"=== Windows PowerShell Module Loading Response ===", flush=True)
                            print(f"Parameters used: {ps_module_params}", flush=True)
                            print(f"Result: {ps_module_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_powershell_module'] = ps_module_result
                            if openrouter_api_key:
                                logger.info("Analyzing PowerShell Module Loading with OpenRouter...")
                                print("Analyzing PowerShell Module Loading with OpenRouter...", flush=True)
                                ps_module_analysis = await analyze_tool_result_with_openrouter("PowerShell Module Loading", str(ps_module_result), openrouter_api_key)
                                tool_analysis_results.append(ps_module_analysis)
                                logger.info(f"PowerShell Module Loading analysis completed: {ps_module_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in PowerShell Module Loading analysis: {e}")
                            results['windows_eventlogs_powershell_module'] = {"error": str(e)}

                    # 19. PowerShell Script Execution
                    if 'windows_eventlogs_powershell_scriptblock' in selected_tools:
                        logger.info("=== Running Windows PowerShell Script Execution Analysis ===")
                        print("Running windows_eventlogs_powershell_scriptblock...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_powershell_scriptblock
                            ps_scriptblock_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_powershell_scriptblock' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_powershell_scriptblock']
                                if 'DateAfter' in tool_filters:
                                    ps_scriptblock_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    ps_scriptblock_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_powershell_scriptblock: {tool_filters}")

                            ps_scriptblock_result = await session.call_tool("windows_eventlogs_powershell_scriptblock", ps_scriptblock_params)
                            ps_scriptblock_result = unwrap_mcp_result(ps_scriptblock_result)
                            logger.info(f"PowerShell Script Execution result length: {len(str(ps_scriptblock_result))}")
                            print(f"=== Windows PowerShell Script Execution Response ===", flush=True)
                            print(f"Parameters used: {ps_scriptblock_params}", flush=True)
                            print(f"Result: {ps_scriptblock_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_powershell_scriptblock'] = ps_scriptblock_result
                            if openrouter_api_key:
                                logger.info("Analyzing PowerShell Script Execution with OpenRouter...")
                                print("Analyzing PowerShell Script Execution with OpenRouter...", flush=True)
                                ps_scriptblock_analysis = await analyze_tool_result_with_openrouter("PowerShell Script Execution", str(ps_scriptblock_result), openrouter_api_key)
                                tool_analysis_results.append(ps_scriptblock_analysis)
                                logger.info(f"PowerShell Script Execution analysis completed: {ps_scriptblock_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in PowerShell Script Execution analysis: {e}")
                            results['windows_eventlogs_powershell_scriptblock'] = {"error": str(e)}

                    # 20. RDP Authentication
                    if 'windows_eventlogs_rdp_auth' in selected_tools:
                        logger.info("=== Running Windows RDP Authentication Analysis ===")
                        print("Running windows_eventlogs_rdp_auth...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_rdp_auth
                            rdp_auth_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_rdp_auth' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_rdp_auth']
                                if 'DateAfter' in tool_filters:
                                    rdp_auth_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    rdp_auth_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_rdp_auth: {tool_filters}")

                            rdp_auth_result = await session.call_tool("windows_eventlogs_rdp_auth", rdp_auth_params)
                            rdp_auth_result = unwrap_mcp_result(rdp_auth_result)
                            logger.info(f"RDP Authentication result length: {len(str(rdp_auth_result))}")
                            print(f"=== Windows RDP Authentication Response ===", flush=True)
                            print(f"Parameters used: {rdp_auth_params}", flush=True)
                            print(f"Result: {rdp_auth_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_rdp_auth'] = rdp_auth_result
                            if openrouter_api_key:
                                logger.info("Analyzing RDP Authentication with OpenRouter...")
                                print("Analyzing RDP Authentication with OpenRouter...", flush=True)
                                rdp_auth_analysis = await analyze_tool_result_with_openrouter("RDP Authentication", str(rdp_auth_result), openrouter_api_key)
                                tool_analysis_results.append(rdp_auth_analysis)
                                logger.info(f"RDP Authentication analysis completed: {rdp_auth_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in RDP Authentication analysis: {e}")
                            results['windows_eventlogs_rdp_auth'] = {"error": str(e)}

                    # 21. Scheduled Task Events
                    if 'windows_eventlogs_scheduled_tasks' in selected_tools:
                        logger.info("=== Running Windows Scheduled Task Events Analysis ===")
                        print("Running windows_eventlogs_scheduled_tasks...", flush=True)
                        try:
                            # เตรียม parameters สำหรับ windows_eventlogs_scheduled_tasks
                            scheduled_task_events_params = {"client_id": client_id}
                            if date_filters and 'windows_eventlogs_scheduled_tasks' in date_filters:
                                tool_filters = date_filters['windows_eventlogs_scheduled_tasks']
                                if 'DateAfter' in tool_filters:
                                    scheduled_task_events_params['DateAfter'] = tool_filters['DateAfter']
                                if 'DateBefore' in tool_filters:
                                    scheduled_task_events_params['DateBefore'] = tool_filters['DateBefore']
                                logger.info(f"Using date filters for windows_eventlogs_scheduled_tasks: {tool_filters}")

                            scheduled_task_events_result = await session.call_tool("windows_eventlogs_scheduled_tasks", scheduled_task_events_params)
                            scheduled_task_events_result = unwrap_mcp_result(scheduled_task_events_result)
                            logger.info(f"Scheduled Task Events result length: {len(str(scheduled_task_events_result))}")
                            print(f"=== Windows Scheduled Task Events Response ===", flush=True)
                            print(f"Parameters used: {scheduled_task_events_params}", flush=True)
                            print(f"Result: {scheduled_task_events_result}", flush=True)
                            print("=" * 50, flush=True)
                            results['windows_eventlogs_scheduled_tasks'] = scheduled_task_events_result
                            if openrouter_api_key:
                                logger.info("Analyzing Scheduled Task Events with OpenRouter...")
                                print("Analyzing Scheduled Task Events with OpenRouter...", flush=True)
                                scheduled_task_events_analysis = await analyze_tool_result_with_openrouter("Scheduled Task Events", str(scheduled_task_events_result), openrouter_api_key)
                                tool_analysis_results.append(scheduled_task_events_analysis)
                                logger.info(f"Scheduled Task Events analysis completed: {scheduled_task_events_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Scheduled Task Events analysis: {e}")
                            results['windows_eventlogs_scheduled_tasks'] = {"error": str(e)}

                    # ==============================================
                    # Linux Analysis Tools Section
                    # ==============================================
                    
                    # 11. Linux Process Analysis
                    if 'linux_pslist' in selected_tools:
                        logger.info("=== Running Linux Process List Analysis ===")
                        print("Running linux_pslist...", flush=True)
                        try:
                            linux_pslist_result = await session.call_tool("linux_pslist", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_pslist_result = unwrap_mcp_result(linux_pslist_result)
                            logger.info(f"Linux PsList result length: {len(str(linux_pslist_result))}")
                            results['linux_pslist'] = linux_pslist_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing Linux processes with OpenRouter...")
                                print("Analyzing Linux processes with OpenRouter...", flush=True)
                                linux_pslist_analysis = await analyze_tool_result_with_openrouter("Linux Process List", str(linux_pslist_result), openrouter_api_key)
                                tool_analysis_results.append(linux_pslist_analysis)
                                logger.info(f"Linux Process analysis completed: {linux_pslist_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux pslist analysis: {e}")
                            results['linux_pslist'] = {"error": str(e)}
                    
                    # 12. Linux Network Analysis
                    if 'linux_netstat_enriched' in selected_tools:
                        logger.info("=== Running Linux Network Analysis ===")
                        print("Running linux_netstat_enriched...", flush=True)
                        try:
                            linux_netstat_result = await session.call_tool("linux_netstat_enriched", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_netstat_result = unwrap_mcp_result(linux_netstat_result)
                            logger.info(f"Linux NetStat result length: {len(str(linux_netstat_result))}")
                            results['linux_netstat_enriched'] = linux_netstat_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux network connections with OpenRouter...")
                                print("Analyzing Linux network connections with OpenRouter...", flush=True)
                                linux_netstat_analysis = await analyze_tool_result_with_openrouter("Linux Network Connections", str(linux_netstat_result), openrouter_api_key)
                                tool_analysis_results.append(linux_netstat_analysis)
                                logger.info(f"Linux Network analysis completed: {linux_netstat_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux netstat analysis: {e}")
                            results['linux_netstat_enriched'] = {"error": str(e)}

                    # 12b. Linux Services Analysis
                    if 'linux_services' in selected_tools:
                        logger.info("=== Running Linux Services Analysis ===")
                        print("Running linux_services...", flush=True)
                        try:
                            linux_services_result = await session.call_tool("linux_services", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_services_result = unwrap_mcp_result(linux_services_result)
                            logger.info(f"Linux Services result length: {len(str(linux_services_result))}")
                            results['linux_services'] = linux_services_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux Services with OpenRouter...")
                                print("Analyzing Linux Services with OpenRouter...", flush=True)
                                linux_services_analysis = await analyze_tool_result_with_openrouter("Linux Services", str(linux_services_result), openrouter_api_key)
                                tool_analysis_results.append(linux_services_analysis)
                                logger.info(f"Linux Services analysis completed: {linux_services_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux Services analysis: {e}")
                            results['linux_services'] = {"error": str(e)}

                    # 12c. Linux Network Config Analysis
                    if 'linux_network_config' in selected_tools:
                        logger.info("=== Running Linux Network Config Analysis ===")
                        print("Running linux_network_config...", flush=True)
                        try:
                            # Call the artifact and get all results
                            logger.info("Collecting Linux Network Config files...")
                            print("Collecting Linux Network Config files...", flush=True)

                            network_config_result = await session.call_tool("linux_collection_networkconfig", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            network_config_result = unwrap_mcp_result(network_config_result)

                            logger.info(f"Linux Network Config raw result length: {len(str(network_config_result))}")

                            # Extract flow_id from the result (if available)
                            flow_id = None
                            if isinstance(network_config_result, list) and len(network_config_result) > 0:
                                first_item = network_config_result[0]
                                if isinstance(first_item, dict):
                                    flow_id = first_item.get('flow_id')
                                    logger.info(f"Extracted flow_id: {flow_id}")

                            # Organize results by resource type
                            network_config_data = {
                                'uploadDNSResolvConfFile': [],
                                'uploadLinuxNetworkIpForwardingState': [],
                                'uploadLinuxProcArp': [],
                                'uploadUFWConfigFiles': [],
                                'uploadUnixHostsFile': [],
                                'flow_id': flow_id  # Add flow_id to results
                            }

                            # Parse the results and group by file patterns
                            if isinstance(network_config_result, list):
                                for item in network_config_result:
                                    if isinstance(item, dict):
                                        os_path = item.get('OSPath', '')
                                        source_file = item.get('SourceFile', '')

                                        # Categorize by file path (skip flow_id item)
                                        if 'flow_id' in item and len(item) == 1:
                                            continue

                                        if '/etc/resolv.conf' in os_path or 'resolv.conf' in source_file:
                                            network_config_data['uploadDNSResolvConfFile'].append(item)
                                        elif 'forwarding' in os_path or 'ip_forward' in os_path:
                                            network_config_data['uploadLinuxNetworkIpForwardingState'].append(item)
                                        elif '/proc/net/arp' in os_path or 'arp' in source_file:
                                            network_config_data['uploadLinuxProcArp'].append(item)
                                        elif 'ufw' in os_path.lower() or 'ufw' in source_file.lower():
                                            network_config_data['uploadUFWConfigFiles'].append(item)
                                        elif '/etc/hosts' in os_path or source_file.endswith('hosts'):
                                            network_config_data['uploadUnixHostsFile'].append(item)

                            results['linux_network_config'] = network_config_data
                            logger.info(f"Linux Network Config collection completed")
                            logger.info(f"DNS files: {len(network_config_data['uploadDNSResolvConfFile'])}")
                            logger.info(f"IP Forwarding files: {len(network_config_data['uploadLinuxNetworkIpForwardingState'])}")
                            logger.info(f"ARP files: {len(network_config_data['uploadLinuxProcArp'])}")
                            logger.info(f"UFW files: {len(network_config_data['uploadUFWConfigFiles'])}")
                            logger.info(f"Hosts files: {len(network_config_data['uploadUnixHostsFile'])}")

                            if openrouter_api_key:
                                logger.info("Analyzing Linux Network Config with OpenRouter...")
                                print("Analyzing Linux Network Config with OpenRouter...", flush=True)
                                network_config_analysis = await analyze_tool_result_with_openrouter("Linux Network Config", str(network_config_data), openrouter_api_key)
                                tool_analysis_results.append(network_config_analysis)
                                logger.info(f"Linux Network Config analysis completed: {network_config_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux Network Config analysis: {e}")
                            results['linux_network_config'] = {"error": str(e)}

                    # 13. Linux Users Analysis
                    if 'linux_users' in selected_tools:
                        logger.info("=== Running Linux Users Analysis ===")
                        print("Running linux_users...", flush=True)
                        try:
                            linux_users_result = await session.call_tool("linux_users", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_users_result = unwrap_mcp_result(linux_users_result)
                            logger.info(f"Linux Users result length: {len(str(linux_users_result))}")
                            results['linux_users'] = linux_users_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing Linux users with OpenRouter...")
                                print("Analyzing Linux users with OpenRouter...", flush=True)
                                linux_users_analysis = await analyze_tool_result_with_openrouter("Linux Users", str(linux_users_result), openrouter_api_key)
                                tool_analysis_results.append(linux_users_analysis)
                                logger.info(f"Linux Users analysis completed: {linux_users_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux users analysis: {e}")
                            results['linux_users'] = {"error": str(e)}
                    
                    # 13b. Linux Interactive Users Analysis
                    if 'linux_users_interactive' in selected_tools:
                        logger.info("=== Running Linux Interactive Users Analysis ===")
                        print("Running linux_users_interactive...", flush=True)
                        try:
                            linux_users_interactive_result = await session.call_tool("linux_users_interactive", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_users_interactive_result = unwrap_mcp_result(linux_users_interactive_result)
                            logger.info(f"Linux Interactive Users result length: {len(str(linux_users_interactive_result))}")
                            results['linux_users_interactive'] = linux_users_interactive_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux Interactive Users with OpenRouter...")
                                print("Analyzing Linux Interactive Users with OpenRouter...", flush=True)
                                linux_users_interactive_analysis = await analyze_tool_result_with_openrouter("Linux Interactive Users", str(linux_users_interactive_result), openrouter_api_key)
                                tool_analysis_results.append(linux_users_interactive_analysis)
                                logger.info(f"Linux Interactive Users analysis completed: {linux_users_interactive_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux Interactive Users analysis: {e}")
                            results['linux_users_interactive'] = {"error": str(e)}

                    # 13c. Linux Root Users Analysis
                    if 'linux_users_root' in selected_tools:
                        logger.info("=== Running Linux Root Users Analysis ===")
                        print("Running linux_users_root...", flush=True)
                        try:
                            linux_users_root_result = await session.call_tool("linux_users_root", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_users_root_result = unwrap_mcp_result(linux_users_root_result)
                            logger.info(f"Linux Root Users result length: {len(str(linux_users_root_result))}")
                            results['linux_users_root'] = linux_users_root_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux Root Users with OpenRouter...")
                                print("Analyzing Linux Root Users with OpenRouter...", flush=True)
                                linux_users_root_analysis = await analyze_tool_result_with_openrouter("Linux Root Users", str(linux_users_root_result), openrouter_api_key)
                                tool_analysis_results.append(linux_users_root_analysis)
                                logger.info(f"Linux Root Users analysis completed: {linux_users_root_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux Root Users analysis: {e}")
                            results['linux_users_root'] = {"error": str(e)}

                    # 13d. Linux Last User Login Analysis
                    if 'linux_last_user_login' in selected_tools:
                        logger.info("=== Running Linux Last User Login Analysis ===")
                        print("Running linux_last_user_login...", flush=True)
                        try:
                            linux_last_user_login_result = await session.call_tool("linux_last_user_login", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_last_user_login_result = unwrap_mcp_result(linux_last_user_login_result)
                            logger.info(f"Linux Last User Login result length: {len(str(linux_last_user_login_result))}")
                            results['linux_last_user_login'] = linux_last_user_login_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux Last User Login with OpenRouter...")
                                print("Analyzing Linux Last User Login with OpenRouter...", flush=True)
                                linux_last_user_login_analysis = await analyze_tool_result_with_openrouter("Linux Last User Login", str(linux_last_user_login_result), openrouter_api_key)
                                tool_analysis_results.append(linux_last_user_login_analysis)
                                logger.info(f"Linux Last User Login analysis completed: {linux_last_user_login_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux Last User Login analysis: {e}")
                            results['linux_last_user_login'] = {"error": str(e)}

                    # 13e. Linux Command History Analysis (download-based - artifact uploads files)
                    if 'linux_command_history' in selected_tools:
                        logger.info("=== Running Linux Command History Collection ===")
                        print("Running linux_command_history...", flush=True)
                        try:
                            linux_command_history_result = await session.call_tool("linux_collection_history", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_command_history_result = unwrap_mcp_result(linux_command_history_result)
                            logger.info(f"Linux Command History result: {linux_command_history_result}")

                            # Parse the result - MCP returns flow_id for download
                            result_data = linux_command_history_result
                            if isinstance(result_data, str):
                                try:
                                    result_data = json.loads(result_data)
                                except (json.JSONDecodeError, TypeError):
                                    pass

                            if isinstance(result_data, dict) and result_data.get("flow_id"):
                                results['linux_command_history'] = {
                                    "flow_id": result_data["flow_id"],
                                    "type": "download",
                                    "artifact": result_data.get("artifact", "Exchange.Linux.Collection.History")
                                }
                                logger.info(f"Linux Command History collection completed, flow_id: {result_data['flow_id']}")
                                # Skip OpenRouter analysis - artifact uploads files, not text data
                            elif isinstance(result_data, dict) and result_data.get("error"):
                                results['linux_command_history'] = {"error": result_data["error"]}
                            else:
                                results['linux_command_history'] = result_data
                        except Exception as e:
                            logger.error(f"Error in Linux Command History collection: {e}")
                            results['linux_command_history'] = {"error": str(e)}

                    # 13f. Linux System Config Collection (download-based - artifact uploads files)
                    if 'linux_collection_sysconfig' in selected_tools:
                        logger.info("=== Running Linux System Config Collection ===")
                        print("Running linux_collection_sysconfig...", flush=True)
                        try:
                            linux_sysconfig_result = await session.call_tool("linux_collection_sysconfig", {
                                "client_id": client_id
                            })
                            linux_sysconfig_result = unwrap_mcp_result(linux_sysconfig_result)
                            logger.info(f"Linux System Config result: {linux_sysconfig_result}")

                            # Parse the result - MCP returns flow_id for download
                            result_data = linux_sysconfig_result
                            if isinstance(result_data, str):
                                try:
                                    result_data = json.loads(result_data)
                                except (json.JSONDecodeError, TypeError):
                                    pass

                            if isinstance(result_data, dict) and result_data.get("flow_id"):
                                results['linux_collection_sysconfig'] = {
                                    "flow_id": result_data["flow_id"],
                                    "type": "download",
                                    "artifact": result_data.get("artifact", "Exchange.Linux.Collection.SysConfig")
                                }
                                logger.info(f"Linux System Config collection completed, flow_id: {result_data['flow_id']}")
                                # Skip OpenRouter analysis - artifact uploads files, not text data
                            elif isinstance(result_data, dict) and result_data.get("error"):
                                results['linux_collection_sysconfig'] = {"error": result_data["error"]}
                            else:
                                results['linux_collection_sysconfig'] = result_data
                        except Exception as e:
                            logger.error(f"Error in Linux System Config collection: {e}")
                            results['linux_collection_sysconfig'] = {"error": str(e)}

                    # 13g. Linux User Config Collection (download-based - artifact uploads files)
                    if 'linux_collection_userconfig' in selected_tools:
                        logger.info("=== Running Linux User Config Collection ===")
                        print("Running linux_collection_userconfig...", flush=True)
                        try:
                            linux_userconfig_result = await session.call_tool("linux_collection_userconfig", {
                                "client_id": client_id
                            })
                            linux_userconfig_result = unwrap_mcp_result(linux_userconfig_result)
                            logger.info(f"Linux User Config result: {linux_userconfig_result}")

                            result_data = linux_userconfig_result
                            if isinstance(result_data, str):
                                try:
                                    result_data = json.loads(result_data)
                                except (json.JSONDecodeError, TypeError):
                                    pass

                            if isinstance(result_data, dict) and result_data.get("flow_id"):
                                results['linux_collection_userconfig'] = {
                                    "flow_id": result_data["flow_id"],
                                    "type": "download",
                                    "artifact": result_data.get("artifact", "Exchange.Linux.Collection.UserConfig")
                                }
                                logger.info(f"Linux User Config collection completed, flow_id: {result_data['flow_id']}")
                            elif isinstance(result_data, dict) and result_data.get("error"):
                                results['linux_collection_userconfig'] = {"error": result_data["error"]}
                            else:
                                results['linux_collection_userconfig'] = result_data
                        except Exception as e:
                            logger.error(f"Error in Linux User Config collection: {e}")
                            results['linux_collection_userconfig'] = {"error": str(e)}

                    # 13h. Linux Autoruns Collection (download-based - artifact uploads files)
                    if 'linux_collection_autoruns' in selected_tools:
                        logger.info("=== Running Linux Autoruns Collection ===")
                        print("Running linux_collection_autoruns...", flush=True)
                        try:
                            linux_autoruns_result = await session.call_tool("linux_collection_autoruns", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_autoruns_result = unwrap_mcp_result(linux_autoruns_result)
                            logger.info(f"Linux Autoruns result: {linux_autoruns_result}")

                            result_data = linux_autoruns_result
                            if isinstance(result_data, str):
                                try:
                                    result_data = json.loads(result_data)
                                except (json.JSONDecodeError, TypeError):
                                    pass

                            if isinstance(result_data, dict) and result_data.get("flow_id"):
                                results['linux_collection_autoruns'] = {
                                    "flow_id": result_data["flow_id"],
                                    "type": "download",
                                    "artifact": result_data.get("artifact", "Exchange.Linux.Collection.Autoruns")
                                }
                                # Skip OpenRouter analysis - artifact uploads files, not text data
                            elif isinstance(result_data, dict) and result_data.get("error"):
                                results['linux_collection_autoruns'] = {"error": result_data["error"]}
                            else:
                                results['linux_collection_autoruns'] = result_data
                        except Exception as e:
                            logger.error(f"Error in Linux Autoruns collection: {e}")
                            results['linux_collection_autoruns'] = {"error": str(e)}

                    # 13i. Linux PAM Configuration Analysis
                    if 'linux_system_pam' in selected_tools:
                        logger.info("=== Running Linux PAM Configuration Analysis ===")
                        print("Running linux_system_pam...", flush=True)
                        try:
                            linux_pam_result = await session.call_tool("linux_system_pam", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_pam_result = unwrap_mcp_result(linux_pam_result)
                            logger.info(f"Linux PAM result length: {len(str(linux_pam_result))}")
                            results['linux_system_pam'] = linux_pam_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux PAM with OpenRouter...")
                                print("Analyzing Linux PAM with OpenRouter...", flush=True)
                                linux_pam_analysis = await analyze_tool_result_with_openrouter("Linux PAM Configuration", str(linux_pam_result), openrouter_api_key)
                                tool_analysis_results.append(linux_pam_analysis)
                                logger.info(f"Linux PAM analysis completed: {linux_pam_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux PAM analysis: {e}")
                            results['linux_system_pam'] = {"error": str(e)}

                    # 14. Linux Groups Analysis
                    if 'linux_groups' in selected_tools:
                        logger.info("=== Running Linux Groups Analysis ===")
                        print("Running linux_groups...", flush=True)
                        try:
                            linux_groups_result = await session.call_tool("linux_groups", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_groups_result = unwrap_mcp_result(linux_groups_result)
                            logger.info(f"Linux Groups result length: {len(str(linux_groups_result))}")
                            results['linux_groups'] = linux_groups_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux groups with OpenRouter...")
                                print("Analyzing Linux groups with OpenRouter...", flush=True)
                                linux_groups_analysis = await analyze_tool_result_with_openrouter("Linux Groups", str(linux_groups_result), openrouter_api_key)
                                tool_analysis_results.append(linux_groups_analysis)
                                logger.info(f"Linux Groups analysis completed: {linux_groups_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux groups analysis: {e}")
                            results['linux_groups'] = {"error": str(e)}
                    
                    # 15. Linux Mounts Analysis
                    if 'linux_mounts' in selected_tools:
                        logger.info("=== Running Linux Mounts Analysis ===")
                        print("Running linux_mounts...", flush=True)
                        try:
                            linux_mounts_result = await session.call_tool("linux_mounts", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_mounts_result = unwrap_mcp_result(linux_mounts_result)
                            logger.info(f"Linux Mounts result length: {len(str(linux_mounts_result))}")
                            results['linux_mounts'] = linux_mounts_result
                            
                            if openrouter_api_key:
                                logger.info("Analyzing Linux mounts with OpenRouter...")
                                print("Analyzing Linux mounts with OpenRouter...", flush=True)
                                linux_mounts_analysis = await analyze_tool_result_with_openrouter("Linux Mounts", str(linux_mounts_result), openrouter_api_key)
                                tool_analysis_results.append(linux_mounts_analysis)
                                logger.info(f"Linux Mounts analysis completed: {linux_mounts_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux mounts analysis: {e}")
                            results['linux_mounts'] = {"error": str(e)}

                    # 16. Linux Crontab Analysis
                    if 'linux_crontab' in selected_tools:
                        logger.info("=== Running Linux Crontab Analysis ===")
                        print("Running linux_crontab...", flush=True)
                        try:
                            linux_crontab_result = await session.call_tool("linux_crontab", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_crontab_result = unwrap_mcp_result(linux_crontab_result)
                            logger.info(f"Linux Crontab result length: {len(str(linux_crontab_result))}")
                            results['linux_crontab'] = linux_crontab_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux crontab with OpenRouter...")
                                print("Analyzing Linux crontab with OpenRouter...", flush=True)
                                linux_crontab_analysis = await analyze_tool_result_with_openrouter("Linux Crontab", str(linux_crontab_result), openrouter_api_key)
                                tool_analysis_results.append(linux_crontab_analysis)
                                logger.info(f"Linux Crontab analysis completed: {linux_crontab_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux crontab analysis: {e}")
                            results['linux_crontab'] = {"error": str(e)}

                    # 17. Linux System Logs Collection (download-based - artifact uploads files)
                    if 'linux_collection_syslogs' in selected_tools:
                        logger.info("=== Running Linux System Logs Collection ===")
                        print("Running linux_collection_syslogs...", flush=True)
                        try:
                            linux_syslogs_result = await session.call_tool("linux_collection_syslogs", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_syslogs_result = unwrap_mcp_result(linux_syslogs_result)
                            logger.info(f"Linux SysLogs result: {linux_syslogs_result}")

                            result_data = linux_syslogs_result
                            if isinstance(result_data, str):
                                try:
                                    result_data = json.loads(result_data)
                                except (json.JSONDecodeError, TypeError):
                                    pass

                            if isinstance(result_data, dict) and result_data.get("flow_id"):
                                results['linux_collection_syslogs'] = {
                                    "flow_id": result_data["flow_id"],
                                    "type": "download",
                                    "artifact": result_data.get("artifact", "Exchange.Linux.Collection.SysLogs")
                                }
                                # Skip OpenRouter analysis - artifact uploads files, not text data
                            elif isinstance(result_data, dict) and result_data.get("error"):
                                results['linux_collection_syslogs'] = {"error": result_data["error"]}
                            else:
                                results['linux_collection_syslogs'] = result_data
                        except Exception as e:
                            logger.error(f"Error in Linux system logs collection: {e}")
                            results['linux_collection_syslogs'] = {"error": str(e)}

                    # 18. Linux Debian Packages Analysis
                    if 'linux_debian_packages' in selected_tools:
                        logger.info("=== Running Linux Debian Packages Analysis ===")
                        print("Running linux_debian_packages...", flush=True)
                        try:
                            linux_deb_result = await session.call_tool("linux_debian_packages", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_deb_result = unwrap_mcp_result(linux_deb_result)
                            logger.info(f"Linux Debian Packages result length: {len(str(linux_deb_result))}")
                            results['linux_debian_packages'] = linux_deb_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux Debian packages with OpenRouter...")
                                print("Analyzing Linux Debian packages with OpenRouter...", flush=True)
                                linux_deb_analysis = await analyze_tool_result_with_openrouter("Linux Debian Packages", str(linux_deb_result), openrouter_api_key)
                                tool_analysis_results.append(linux_deb_analysis)
                                logger.info(f"Linux Debian Packages analysis completed: {linux_deb_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux Debian packages analysis: {e}")
                            results['linux_debian_packages'] = {"error": str(e)}

                    # 19. Linux RHEL Packages Analysis
                    if 'linux_rhel_packages' in selected_tools:
                        logger.info("=== Running Linux RHEL Packages Analysis ===")
                        print("Running linux_rhel_packages...", flush=True)
                        try:
                            linux_rhel_result = await session.call_tool("linux_rhel_packages", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_rhel_result = unwrap_mcp_result(linux_rhel_result)
                            logger.info(f"Linux RHEL Packages result length: {len(str(linux_rhel_result))}")
                            results['linux_rhel_packages'] = linux_rhel_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux RHEL packages with OpenRouter...")
                                print("Analyzing Linux RHEL packages with OpenRouter...", flush=True)
                                linux_rhel_analysis = await analyze_tool_result_with_openrouter("Linux RHEL Packages", str(linux_rhel_result), openrouter_api_key)
                                tool_analysis_results.append(linux_rhel_analysis)
                                logger.info(f"Linux RHEL Packages analysis completed: {linux_rhel_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux RHEL packages analysis: {e}")
                            results['linux_rhel_packages'] = {"error": str(e)}

                    # 20. Linux SuSE Packages Analysis
                    if 'linux_suse_packages' in selected_tools:
                        logger.info("=== Running Linux SuSE Packages Analysis ===")
                        print("Running linux_suse_packages...", flush=True)
                        try:
                            linux_suse_result = await session.call_tool("linux_suse_packages", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_suse_result = unwrap_mcp_result(linux_suse_result)
                            logger.info(f"Linux SuSE Packages result length: {len(str(linux_suse_result))}")
                            results['linux_suse_packages'] = linux_suse_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux SuSE packages with OpenRouter...")
                                print("Analyzing Linux SuSE packages with OpenRouter...", flush=True)
                                linux_suse_analysis = await analyze_tool_result_with_openrouter("Linux SuSE Packages", str(linux_suse_result), openrouter_api_key)
                                tool_analysis_results.append(linux_suse_analysis)
                                logger.info(f"Linux SuSE Packages analysis completed: {linux_suse_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux SuSE packages analysis: {e}")
                            results['linux_suse_packages'] = {"error": str(e)}

                    # 21. Linux APT History Analysis
                    if 'linux_apt_history' in selected_tools:
                        logger.info("=== Running Linux APT History Analysis ===")
                        print("Running linux_apt_history...", flush=True)
                        try:
                            linux_apt_result = await session.call_tool("linux_apt_history", {
                                "client_id": client_id,
                                "Fields": "*"
                            })
                            linux_apt_result = unwrap_mcp_result(linux_apt_result)
                            logger.info(f"Linux APT History result length: {len(str(linux_apt_result))}")
                            results['linux_apt_history'] = linux_apt_result

                            if openrouter_api_key:
                                logger.info("Analyzing Linux APT history with OpenRouter...")
                                print("Analyzing Linux APT history with OpenRouter...", flush=True)
                                linux_apt_analysis = await analyze_tool_result_with_openrouter("Linux APT History", str(linux_apt_result), openrouter_api_key)
                                tool_analysis_results.append(linux_apt_analysis)
                                logger.info(f"Linux APT History analysis completed: {linux_apt_analysis.get('risk_level', 'UNKNOWN')}")
                        except Exception as e:
                            logger.error(f"Error in Linux APT history analysis: {e}")
                            results['linux_apt_history'] = {"error": str(e)}

                    # สรุปผลการวิเคราะห์ทั้งหมด
                    if openrouter_api_key and tool_analysis_results:
                        logger.info("=== Generating Final Summary ===")
                        print("Generating final summary with OpenRouter...", flush=True)
                        final_summary = await generate_final_summary(tool_analysis_results, openrouter_api_key)
                        results['ai_analysis'] = {
                            'tool_analysis': tool_analysis_results,
                            'final_summary': final_summary
                        }
                        logger.info(f"Final summary completed: {final_summary.get('overall_risk', 'UNKNOWN')}")
                    
                    # เพิ่ม basic info
                    results['analysis_info'] = {
                        "client_id": client_id,
                        "selected_tools": selected_tools,
                        "analysis_time": "completed",
                        "analysis_type": "velociraptor_triage_forensics_with_ai"
                    }

                    # สร้าง Timeline จากข้อมูลที่รวบรวมได้
                    logger.info("=== Creating Timeline ===")
                    try:
                        timeline_builder = TimelineBuilder(client_id, output_dir="triage_results")
                        timeline_events = timeline_builder.build_timeline(results)

                        if timeline_events:
                            # File saving to triage_results/ disabled to prevent disk exhaustion
                            logger.info(f"Timeline created with {len(timeline_events)} events")

                            # เพิ่ม timeline ลงใน results
                            results['timeline'] = {
                                'events': timeline_events,
                                'total_events': len(timeline_events),
                                'summary': {
                                    'earliest_event': timeline_events[-1]['timestamp'] if timeline_events else None,
                                    'latest_event': timeline_events[0]['timestamp'] if timeline_events else None,
                                    'event_types': list(set(e['event_type'] for e in timeline_events)),
                                    'tools_used': list(set(e['tool_name'] for e in timeline_events)),
                                }
                            }
                            print(f"✅ Timeline created with {len(timeline_events)} events", flush=True)
                        else:
                            logger.warning("No timeline events generated")
                            results['timeline'] = {
                                'events': [],
                                'total_events': 0,
                                'message': 'No timeline events could be generated from the analysis results'
                            }
                    except Exception as timeline_error:
                        logger.error(f"Error creating timeline: {timeline_error}")
                        logger.error(f"Timeline error traceback: {traceback.format_exc()}")
                        results['timeline'] = {
                            'events': [],
                            'total_events': 0,
                            'error': str(timeline_error)
                        }

                    logger.info("=== Velociraptor Analysis Completed Successfully ===")
                    logger.info(f"Total tools analyzed: {len(results) - 3}")  # -3 for analysis_info, ai_analysis, and timeline
                    logger.info(f"AI analysis tools: {len(tool_analysis_results)}")

        except Exception as e:
            logger.error(f"Analysis failed with error: {str(e)}")
            logger.error(f"Error type: {type(e).__name__}")
            import traceback
            logger.error(f"Traceback: {traceback.format_exc()}")

            # Provide more specific error messages
            error_message = str(e)
            error_type = type(e).__name__

            # Check for SSE-specific errors
            if "sse" in error_message.lower() or "connection" in error_message.lower():
                error_message = f"SSE Connection Error: {error_message}. Please check if MCP server is running on {SSE_ENDPOINT}"
            elif "timeout" in error_message.lower():
                error_message = f"Timeout Error: {error_message}. The analysis took too long to complete."
            elif error_type in ["ConnectionError", "TimeoutError", "aiohttp.ClientError"]:
                error_message = f"Network Error ({error_type}): {error_message}. Cannot connect to MCP server at {SSE_ENDPOINT}"
            else:
                error_message = f"Analysis failed ({error_type}): {error_message}"

            return {"status": "error", "message": error_message}
            
        return results
    
    try:
        import asyncio
        import concurrent.futures
        
        # ตรวจสอบว่า event loop กำลังทำงานอยู่หรือไม่
        try:
            loop = asyncio.get_running_loop()
            # ถ้า event loop กำลังทำงานอยู่ ให้ใช้ run_coroutine_threadsafe
            return asyncio.run_coroutine_threadsafe(run_all(client_id, date_filters), loop).result(timeout=1200)  # 20 minutes timeout
        except RuntimeError:
            # ถ้าไม่มี event loop กำลังทำงาน ให้สร้างใหม่
            return asyncio.run(run_all(client_id, date_filters))
                
    except asyncio.TimeoutError:
        return {"status": "error", "message": "Analysis timeout - took too long"}
    except Exception as e:
        return {"status": "error", "message": f"Failed to start analysis: {str(e)}"}

async def analyze_tool_result_with_openrouter(tool_name: str, tool_result: str, api_key: str) -> Dict[str, Any]:
    """
    วิเคราะห์ผลลัพธ์ของแต่ละ tool ด้วย OpenRouter
    """
    import sys
    print(f"=== Analyzing {tool_name} with OpenRouter ===", flush=True)
    print(f"Tool: {tool_name}", flush=True)
    print(f"Result length: {len(tool_result)} characters", flush=True)
    sys.stdout.flush()
    
    try:
        # Get current date for context
        from datetime import datetime
        current_date = datetime.now().strftime("%Y-%m-%d")

        prompt = f"""คุณเป็นผู้เชี่ยวชาญด้าน Digital Forensics และ Cybersecurity
วันที่วิเคราะห์: {current_date}

โปรดวิเคราะห์ผลลัพธ์จาก Velociraptor Tool: {tool_name}

ผลลัพธ์ของ {tool_name}:
{tool_result}

โปรดวิเคราะห์และระบุ:
1. สิ่งผิดปกติที่พบ (Anomalies)
2. สัญญาณของมัลแวร์ (Malware Indicators)
3. ระดับความเสี่ยง (Risk Level: LOW/MEDIUM/HIGH)
4. คำอธิบายสั้นๆ (Brief Explanation)

ตอบในรูปแบบ JSON:
{{
    "tool_name": "{tool_name}",
    "anomalies": ["รายการสิ่งผิดปกติ"],
    "malware_indicators": ["รายการสัญญาณมัลแวร์"],
    "risk_level": "LOW/MEDIUM/HIGH",
    "explanation": "คำอธิบายสั้นๆ",
    "confidence": 0.85
}}"""
        print("------------PROMPT--------------------", flush=True)
        print(prompt, flush=True)
        print("------------/PROMPT/--------------------", flush=True)
        sys.stdout.flush()
        
        print(f"Sending request to OpenRouter API for {tool_name}...", flush=True)
        sys.stdout.flush()
        async with aiohttp.ClientSession() as session:
            async with session.post(
                'https://openrouter.ai/api/v1/chat/completions',
                headers={
                    'Content-Type': 'application/json',
                    'Authorization': f'Bearer {api_key}',
                    'HTTP-Referer': 'https://consolidate-web.com',
                    'X-Title': 'Velociraptor Triage Analysis Tool'
                },
                json={
                    # 'model': 'anthropic/claude-3.5-sonnet',
                    'model': 'qwen/qwen3-vl-30b-a3b-thinking',
                    # 'model': 'deepseek/deepseek-v3.2-exp',
                    # 'model': 'meta-llama/llama-3.3-70b-instruct:free',
                    # 'max_tokens': 1000,
                    'messages': [{'role': 'user', 'content': prompt}]
                }
            ) as response:
                print(f"OpenRouter API response status: {response.status}", flush=True)
                sys.stdout.flush()
                if response.status == 200:
                    data = await response.json()
                    result_text = data['choices'][0]['message']['content']
                    print("------------RESULT--------------------", flush=True)
                    print(result_text, flush=True)
                    print("------------/RESULT/--------------------", flush=True)
                    sys.stdout.flush()
                    
                    print(f"OpenRouter analysis completed for {tool_name}", flush=True)
                    print(f"Result length: {len(result_text)} characters", flush=True)
                    sys.stdout.flush()
                    
                    # พยายามแปลง JSON จากข้อความ
                    try:
                        # หา JSON ในข้อความ
                        start_idx = result_text.find('{')
                        end_idx = result_text.rfind('}') + 1
                        if start_idx != -1 and end_idx != -1:
                            json_str = result_text[start_idx:end_idx]
                            parsed_result = json.loads(json_str)
                            print(f"Successfully parsed JSON for {tool_name}", flush=True)
                            print(f"Risk level: {parsed_result.get('risk_level', 'UNKNOWN')}", flush=True)
                            sys.stdout.flush()
                            return parsed_result
                        else:
                            print(f"Could not find JSON in result for {tool_name}", flush=True)
                            sys.stdout.flush()
                            return {
                                "tool_name": tool_name,
                                "anomalies": ["ไม่สามารถวิเคราะห์ได้"],
                                "malware_indicators": [],
                                "risk_level": "UNKNOWN",
                                "explanation": result_text,
                                "confidence": 0.0
                            }
                    except json.JSONDecodeError as e:
                        print(f"JSON decode error for {tool_name}: {e}", flush=True)
                        sys.stdout.flush()
                        return {
                            "tool_name": tool_name,
                            "anomalies": ["ไม่สามารถแปลงผลลัพธ์ได้"],
                            "malware_indicators": [],
                            "risk_level": "UNKNOWN",
                            "explanation": result_text,
                            "confidence": 0.0
                        }
                else:
                    print(f"OpenRouter API error for {tool_name}: {response.status}", flush=True)
                    sys.stdout.flush()
                    return {
                        "tool_name": tool_name,
                        "anomalies": ["API Error"],
                        "malware_indicators": [],
                        "risk_level": "UNKNOWN",
                        "explanation": f"API Error: {response.status}",
                        "confidence": 0.0
                    }
    except Exception as e:
        print(f"Exception in analyze_tool_result_with_openrouter for {tool_name}: {e}", flush=True)
        sys.stdout.flush()
        return {
            "tool_name": tool_name,
            "anomalies": ["Error"],
            "malware_indicators": [],
            "risk_level": "UNKNOWN",
            "explanation": f"Error: {str(e)}",
            "confidence": 0.0
        }

async def generate_final_summary(analysis_results: List[Dict[str, Any]], api_key: str) -> Dict[str, Any]:
    """
    สรุปผลการวิเคราะห์ทั้งหมดด้วย OpenRouter
    """
    print(f"=== Generating Final Summary ===", flush=True)
    print(f"Number of analysis results: {len(analysis_results)}", flush=True)
    
    try:
        # สร้างสรุปของผลการวิเคราะห์แต่ละ tool
        summary_text = "สรุปผลการวิเคราะห์ Velociraptor Triage:\n\n"
        for result in analysis_results:
            summary_text += f"Tool: {result['tool_name']}\n"
            summary_text += f"Risk Level: {result['risk_level']}\n"
            summary_text += f"Anomalies: {', '.join(result['anomalies'])}\n"
            summary_text += f"Malware Indicators: {', '.join(result['malware_indicators'])}\n"
            summary_text += f"Explanation: {result['explanation']}\n\n"

        prompt = f"""คุณเป็นผู้เชี่ยวชาญด้าน Digital Forensics และ Cybersecurity
โปรดวิเคราะห์และสรุปผลการตรวจสอบข้อมูล Triage ต่อไปนี้ โดยไม่ต้องมีการระบุว่ามาจากเครื่องมือ velociraptor:

{summary_text}

โปรดสร้าง Executive Summary ที่ประกอบด้วย:
1. Overall Risk Assessment (การประเมินความเสี่ยงโดยรวม)
2. Key Findings (สิ่งที่พบสำคัญ)
3. Security Threats (ภัยคุกคามที่พบ)
4. Recommendations (คำแนะนำ)
5. Technical Details (รายละเอียดทางเทคนิค)

ตอบในรูปแบบ JSON:
{{
    "overall_risk": "LOW/MEDIUM/HIGH/CRITICAL",
    "key_findings": ["รายการสิ่งที่พบ"],
    "security_threats": ["รายการภัยคุกคาม"],
    "recommendations": ["รายการคำแนะนำ"],
    "technical_details": "รายละเอียดทางเทคนิค",
    "confidence": 0.85,
    "summary": "สรุปสั้นๆ"
}}"""

        print("Sending final summary request to OpenRouter API...", flush=True)
        async with aiohttp.ClientSession() as session:
            async with session.post(
                'https://openrouter.ai/api/v1/chat/completions',
                headers={
                    'Content-Type': 'application/json',
                    'Authorization': f'Bearer {api_key}',
                    'HTTP-Referer': 'https://consolidate-web.com',
                    'X-Title': 'Velociraptor Triage Analysis Tool'
                },
                json={
                    'model': 'anthropic/claude-3.5-sonnet',
                    # 'model': 'qwen/qwen3-vl-30b-a3b-thinking',
                    # 'model': 'deepseek/deepseek-v3.2-exp',
                    # 'model': 'meta-llama/llama-3.3-70b-instruct:free',
                    # 'max_tokens': 1500,
                    'messages': [{'role': 'user', 'content': prompt}]
                }
            ) as response:
                print(f"Final summary API response status: {response.status}", flush=True)
                if response.status == 200:
                    data = await response.json()
                    result_text = data['choices'][0]['message']['content']
                    print(f"Final summary received, length: {len(result_text)} characters", flush=True)
                    
                    try:
                        start_idx = result_text.find('{')
                        end_idx = result_text.rfind('}') + 1
                        if start_idx != -1 and end_idx != -1:
                            json_str = result_text[start_idx:end_idx]
                            parsed_result = json.loads(json_str)
                            print(f"Successfully parsed final summary JSON", flush=True)
                            print(f"Overall risk: {parsed_result.get('overall_risk', 'UNKNOWN')}", flush=True)
                            return parsed_result
                        else:
                            print("Could not find JSON in final summary result", flush=True)
                            return {
                                "overall_risk": "UNKNOWN",
                                "key_findings": ["ไม่สามารถสรุปได้"],
                                "security_threats": [],
                                "recommendations": [],
                                "technical_details": result_text,
                                "confidence": 0.0,
                                "summary": "ไม่สามารถสรุปได้"
                            }
                    except json.JSONDecodeError as e:
                        print(f"JSON decode error in final summary: {e}", flush=True)
                        return {
                            "overall_risk": "UNKNOWN",
                            "key_findings": ["ไม่สามารถแปลงผลลัพธ์ได้"],
                            "security_threats": [],
                            "recommendations": [],
                            "technical_details": result_text,
                            "confidence": 0.0,
                            "summary": "ไม่สามารถแปลงผลลัพธ์ได้"
                        }
                else:
                    print(f"Final summary API error: {response.status}", flush=True)
                    return {
                        "overall_risk": "UNKNOWN",
                        "key_findings": ["API Error"],
                        "security_threats": [],
                        "recommendations": [],
                        "technical_details": f"API Error: {response.status}",
                        "confidence": 0.0,
                        "summary": "เกิดข้อผิดพลาดในการเรียก API"
                    }
    except Exception as e:
        print(f"Exception in generate_final_summary: {e}", flush=True)
        return {
            "overall_risk": "UNKNOWN",
            "key_findings": ["Error"],
            "security_threats": [],
            "recommendations": [],
            "technical_details": f"Error: {str(e)}",
            "confidence": 0.0,
            "summary": "เกิดข้อผิดพลาดในการสรุปผล"
        }

if __name__ == "__main__":
    # รันฟังก์ชัน asynchronous
    asyncio.run(run_velociraptor_analysis())
