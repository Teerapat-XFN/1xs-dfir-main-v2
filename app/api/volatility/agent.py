# ai_agent_example.py
import os
import asyncio
import json
import aiohttp
from mcp import StdioServerParameters, ClientSession
from mcp.client.stdio import stdio_client
from typing import List, Optional, Dict, Any
import logging
import datetime
import sys
from app.config import settings

logger = logging.getLogger(__name__)

async def run_volatility_analysis():
    """
    ฟังก์ชันนี้เชื่อมต่อกับ Volatility MCP Server ผ่าน stdio
    """
    print("AI Agent: กำลังเชื่อมต่อกับ Volatility MCP Server...")
    
    # สร้าง MCP client และเชื่อมต่อกับ server
    python_path = "/Users/arsene/code/memory_forensics/mem_env/bin/python"
    server_script = "/Users/arsene/code/memory_forensics/Volatility-MCP-Server/volatility_mcp_server.py"
    
    server_params = StdioServerParameters(
        command=python_path,
        args=[server_script],
        env={
            "PYTHONPATH": "/Users/arsene/code/memory_forensics/Volatility-MCP-Server/volatility3/volatility3-2.26.0"
        },
        cwd="/Users/arsene/code/memory_forensics/Volatility-MCP-Server"
    )
    
    async with stdio_client(server_params) as streams:
        # Create the client session with the streams
        async with ClientSession(*streams) as session:
            try:
                print("AI Agent: เชื่อมต่อสำเร็จ!")

                # ในการใช้งานจริง คุณอาจต้องให้ผู้ใช้ระบุ path ของ memory dump
                memory_dump_path = "/Users/arsene/Downloads/mem_dump_lab/memdump.mem"
                
                # ตรวจสอบว่าไฟล์ memory_dump_path มีอยู่จริงหรือไม่ก่อนรัน Volatility commands
                if not os.path.isfile(memory_dump_path):
                    print(f"\nAI Agent: คำเตือน: ไม่พบไฟล์ Memory Dump ที่ {memory_dump_path}")
                    print("AI Agent: โปรดระบุ path ของ Memory Dump ที่ถูกต้อง")
                    return

                print(f"\nAI Agent: กำลังวิเคราะห์ Memory Dump: {memory_dump_path}")

                # Initialize the session
                await session.initialize()

                # 2. เรียกใช้ get_image_info เพื่อรับข้อมูลเกี่ยวกับ Memory Dump
                print("\n--- AI Agent: กำลังดึงข้อมูล Image Info ---")
                image_info_response = await session.call_tool("get_image_info", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ Image Info:\n{image_info_response}")

                # 3. เรียกใช้ run_pslist เพื่อแสดงรายการ Process
                print("\n--- AI Agent: กำลังดึงข้อมูล Process List (PsList) ---")
                pslist_response = await session.call_tool("run_pslist", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ PsList:\n{pslist_response}")

                # 4. เรียกใช้ run_pstree เพื่อแสดง Process Tree
                print("\n--- AI Agent: กำลังดึงข้อมูล Process Tree (PsTree) ---")
                pstree_response = await session.call_tool("run_pstree", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ PsTree:\n{pstree_response}")

                # 5. เรียกใช้ run_netstat เพื่อแสดง Network Connections
                print("\n--- AI Agent: กำลังดึงข้อมูล Network Connections (NetStat) ---")
                netstat_response = await session.call_tool("run_netstat", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ NetStat:\n{netstat_response}")

                # 6. เรียกใช้ run_malfind เพื่อตรวจจับ Malware
                print("\n--- AI Agent: กำลังรัน MalFind ---")
                malfind_response = await session.call_tool("run_malfind", {
                    "memory_dump_path": memory_dump_path
                })
                print(f"AI Agent: ผลลัพธ์ MalFind:\n{malfind_response}")

                # 7. เรียกใช้ run_dlllist เพื่อดู DLLs ที่โหลด
                print("\n--- AI Agent: กำลังดึงข้อมูล DLL List ---")
                dlllist_response = await session.call_tool("run_dlllist", {"memory_dump_path": memory_dump_path})
                
                print(f"AI Agent: ผลลัพธ์ DLL List:\n{dlllist_response}")
                
                # บันทึกผลลัพธ์ dlllist_response เป็นไฟล์ JSON
                try:
                    import json
                    from datetime import datetime
                    
                    # สร้างโฟลเดอร์สำหรับเก็บผลลัพธ์
                    output_dir = "dlllist_results"
                    if not os.path.exists(output_dir):
                        os.makedirs(output_dir)
                    
                    # สร้างชื่อไฟล์ด้วย timestamp
                    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                    filename = f"dlllist_response_{timestamp}.json"
                    filepath = os.path.join(output_dir, filename)
                    
                    # แปลง dlllist_response เป็น string ถ้ายังไม่ใช่
                    dlllist_str = str(dlllist_response) if not isinstance(dlllist_response, str) else dlllist_response
                    
                    # สร้างข้อมูลที่จะบันทึก
                    json_data = {
                        "timestamp": timestamp,
                        "memory_dump_path": memory_dump_path,
                        "dlllist_response": dlllist_str
                    }
                    
                    # บันทึกผลลัพธ์เป็น JSON
                    with open(filepath, 'w', encoding='utf-8') as f:
                        json.dump(json_data, f, indent=2, ensure_ascii=False)
                    
                    print(f"AI Agent: บันทึกผลลัพธ์ DLL List ลงไฟล์: {filepath}")
                    
                    # บันทึกผลลัพธ์ dlllist_response เป็นไฟล์ TXT
                    txt_filename = f"dlllist_response_{timestamp}.txt"
                    txt_filepath = os.path.join(output_dir, txt_filename)
                    
                    with open(txt_filepath, 'w', encoding='utf-8') as f:
                        f.write(f"Timestamp: {timestamp}\n")
                        f.write(f"Memory Dump Path: {memory_dump_path}\n")
                        f.write("=" * 80 + "\n")
                        f.write("DLL List Response:\n")
                        f.write("=" * 80 + "\n")
                        f.write(dlllist_str)
                    
                    print(f"AI Agent: บันทึกผลลัพธ์ DLL List ลงไฟล์ TXT: {txt_filepath}")
                    
                except Exception as e:
                    print(f"AI Agent: เกิดข้อผิดพลาดในการบันทึกไฟล์ JSON: {e}")
                    import traceback
                    print(f"AI Agent: Traceback: {traceback.format_exc()}")

                # 8. เรียกใช้ run_envars เพื่อดู Environment Variables
                print("\n--- AI Agent: กำลังดึงข้อมูล Environment Variables ---")
                envars_response = await session.call_tool("run_envars", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ Environment Variables:\n{envars_response}")

                # 9. เรียกใช้ run_cmdline เพื่อดู Command Line Arguments
                print("\n--- AI Agent: กำลังดึงข้อมูล Command Line Arguments ---")
                cmdline_response = await session.call_tool("run_cmdline", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ Command Line:\n{cmdline_response}")

                # 10. เรียกใช้ run_filescan เพื่อสแกนไฟล์ใน memory
                print("\n--- AI Agent: กำลังสแกนไฟล์ใน Memory ---")
                filescan_response = await session.call_tool("run_filescan", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ File Scan:\n{filescan_response}")

                # 11. เรียกใช้ run_svcscan เพื่อดู Services
                print("\n--- AI Agent: กำลังดึงข้อมูล Services ---")
                svcscan_response = await session.call_tool("run_svcscan", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ Services:\n{svcscan_response}")

                # 12. เรียกใช้ run_registry เพื่อดู Registry Keys
                print("\n--- AI Agent: กำลังดึงข้อมูล Registry ---")
                registry_response = await session.call_tool("run_registry", {"memory_dump_path": memory_dump_path})
                print(f"AI Agent: ผลลัพธ์ Registry:\n{registry_response}")

                # --- ตัวอย่างการเรียกใช้ Resources ---

                # 13. เรียกใช้ Resource เพื่อดึงรายการ Volatility Plugins ทั้งหมด
                print("\n--- AI Agent: กำลังดึงรายการ Volatility Plugins ทั้งหมด ---")
                plugins_resource = await session.read_resource("volatility://plugins")
                print(f"AI Agent: รายการ Plugins:\n{plugins_resource}")

                # 14. เรียกใช้ Resource เพื่อดึง Help สำหรับ Plugin 'windows.pslist.PsList'
                print("\n--- AI Agent: กำลังดึง Help สำหรับ windows.pslist.PsList ---")
                pslist_help_resource = await session.read_resource("volatility://help/windows.pslist.PsList")
                print(f"AI Agent: Help สำหรับ windows.pslist.PsList:\n{pslist_help_resource}")

                # 15. เรียกใช้ Resource เพื่อดึง Help สำหรับ Plugin 'windows.malfind.Malfind'
                print("\n--- AI Agent: กำลังดึง Help สำหรับ windows.malfind.Malfind ---")
                malfind_help_resource = await session.read_resource("volatility://help/windows.malfind.Malfind")
                print(f"AI Agent: Help สำหรับ windows.malfind.Malfind:\n{malfind_help_resource}")

                # วิเคราะห์ผลลัพธ์ด้วย Claude
                if anthropic_api_key:
                    logger.info("Analyzing image_info with Claude...")
                    print("Analyzing image_info with Claude...", flush=True)
                    print(f"API Key available: {'Yes' if anthropic_api_key else 'No'}", flush=True)
                    print(f"API Key length: {len(anthropic_api_key) if anthropic_api_key else 0}", flush=True)
                    image_analysis = await analyze_tool_result_with_claude("Image Info", str(image_info_response), anthropic_api_key)
                    tool_analysis_results.append(image_analysis)
                    logger.info(f"Image info analysis completed: {image_analysis.get('risk_level', 'UNKNOWN')}")
                else:
                    print("Skipping Claude analysis for image_info - no API key", flush=True)

            except Exception as e:
                print(f"AI Agent: เกิดข้อผิดพลาดในการเชื่อมต่อหรือเรียกใช้ Tool/Resource: {e}")

def analyze(file_path, openrouter_api_key=None):
    """
    ประมวลผลไฟล์ memory dump โดยใช้ run_volatility_analysis และวิเคราะห์ผลลัพธ์ด้วย OpenRouter
    """
    import nest_asyncio
    import logging
    import datetime
    
    # ถ้าไม่มี API key ที่ส่งมา ให้ดึงจาก settings
    if not openrouter_api_key:
        openrouter_api_key = settings.openrouter_api_key
    
    # ตั้งค่า logging
    logging.basicConfig(
        level=logging.INFO,  # เปลี่ยนจาก DEBUG เป็น INFO
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler(),
        ]
    )
    logger = logging.getLogger(__name__)
    
    # ลด log level ของ library อื่นๆ
    logging.getLogger("mcp").setLevel(logging.WARNING)
    logging.getLogger("asyncio").setLevel(logging.WARNING)
    
    logger.info(f"=== Starting Memory Analysis ===")
    logger.info(f"File path: {file_path}")
    logger.info(f"OpenRouter API Key provided: {'Yes' if openrouter_api_key else 'No'}")
    logger.info(f"Analysis started at: {datetime.datetime.now()}")
    
    nest_asyncio.apply()
    
    async def run_all(memory_dump_path):
        python_path = "/Users/arsene/code/memory_forensics/mem_env/bin/python"
        server_script = "/Users/arsene/code/memory_forensics/Volatility-MCP-Server/volatility_mcp_server.py"
        from mcp import StdioServerParameters, ClientSession
        from mcp.client.stdio import stdio_client
        import os
        
        logger.info(f"Checking if file exists: {memory_dump_path}")
        # ตรวจสอบว่าไฟล์มีอยู่จริงหรือไม่
        if not os.path.isfile(memory_dump_path):
            logger.error(f"File not found: {memory_dump_path}")
            return {"status": "error", "message": f"File not found: {memory_dump_path}"}
        
        logger.info(f"File exists, size: {os.path.getsize(memory_dump_path)} bytes")
        
        server_params = StdioServerParameters(
            command=python_path,
            args=[server_script],
            env={
                "PYTHONPATH": "/Users/arsene/code/memory_forensics/Volatility-MCP-Server/volatility3/volatility3-2.11.0"
            },
            cwd="/Users/arsene/code/memory_forensics/Volatility-MCP-Server"
        )
        
        logger.info(f"Server params configured:")
        logger.info(f"  Python path: {python_path}")
        logger.info(f"  Server script: {server_script}")
        logger.info(f"  PYTHONPATH: {server_params.env['PYTHONPATH']}")
        logger.info(f"  CWD: {server_params.cwd}")
        
        results = {}
        tool_analysis_results = []
        
        try:
            logger.info("Attempting to connect to Volatility MCP Server...")
            async with stdio_client(server_params) as streams:
                logger.info("Connected to stdio client")
                async with ClientSession(*streams) as session:
                    logger.info("Created client session")
                    await session.initialize()
                    logger.info("Session initialized successfully")
                    
                    # 1. Basic System Information
                    logger.info("=== Running Image Info Analysis ===")
                    print("Running image_info...", flush=True)
                    image_info_result = await session.call_tool("get_image_info", {"memory_dump_path": memory_dump_path})
                    logger.info(f"Image info result length: {len(str(image_info_result))}")
                    results['image_info'] = image_info_result
                    
                    # วิเคราะห์ผลลัพธ์ด้วย OpenRouter
                    if openrouter_api_key:
                        logger.info("Analyzing image_info with OpenRouter...")
                        print("Analyzing image_info with OpenRouter...", flush=True)
                        print(f"API Key available: {'Yes' if openrouter_api_key else 'No'}", flush=True)
                        print(f"API Key length: {len(openrouter_api_key) if openrouter_api_key else 0}", flush=True)
                        image_analysis = await analyze_tool_result_with_claude("Image Info", str(image_info_result), openrouter_api_key)
                        tool_analysis_results.append(image_analysis)
                        logger.info(f"Image info analysis completed: {image_analysis.get('risk_level', 'UNKNOWN')}")
                    else:
                        print("Skipping OpenRouter analysis for image_info - no API key", flush=True)
                    
                    # 2. Process Analysis (Malware Detection)
                    logger.info("=== Running Process List Analysis ===")
                    print("Running pslist...", flush=True)
                    pslist_result = await session.call_tool("run_pslist", {"memory_dump_path": memory_dump_path})
                    logger.info(f"PsList result length: {len(str(pslist_result))}")
                    results['pslist'] = pslist_result
                    
                    if openrouter_api_key:
                        logger.info("Analyzing pslist with OpenRouter...")
                        print("Analyzing pslist with OpenRouter...", flush=True)
                        pslist_analysis = await analyze_tool_result_with_claude("Process List (PsList)", str(pslist_result), openrouter_api_key)
                        tool_analysis_results.append(pslist_analysis)
                        logger.info(f"PsList analysis completed: {pslist_analysis.get('risk_level', 'UNKNOWN')}")
                    
                    logger.info("=== Running Process Scan Analysis ===")
                    print("Running psscan...", flush=True)
                    psscan_result = await session.call_tool("run_psscan", {"memory_dump_path": memory_dump_path})
                    logger.info(f"PsScan result length: {len(str(psscan_result))}")
                    results['psscan'] = psscan_result
                    
                    if openrouter_api_key:
                        logger.info("Analyzing psscan with OpenRouter...")
                        print("Analyzing psscan with OpenRouter...", flush=True)
                        psscan_analysis = await analyze_tool_result_with_claude("Process Scan (PsScan)", str(psscan_result), openrouter_api_key)
                        tool_analysis_results.append(psscan_analysis)
                        logger.info(f"PsScan analysis completed: {psscan_analysis.get('risk_level', 'UNKNOWN')}")
                    
                    logger.info("=== Running Process Tree Analysis ===")
                    print("Running pstree...", flush=True)
                    pstree_result = await session.call_tool("run_pstree", {"memory_dump_path": memory_dump_path})
                    logger.info(f"PsTree result length: {len(str(pstree_result))}")
                    results['pstree'] = pstree_result
                    
                    if openrouter_api_key:
                        logger.info("Analyzing pstree with OpenRouter...")
                        print("Analyzing pstree with OpenRouter...", flush=True)
                        pstree_analysis = await analyze_tool_result_with_claude("Process Tree (PsTree)", str(pstree_result), openrouter_api_key)
                        tool_analysis_results.append(pstree_analysis)
                        logger.info(f"PsTree analysis completed: {pstree_analysis.get('risk_level', 'UNKNOWN')}")
                    
                    # 3. Network Analysis
                    logger.info("=== Running Network Analysis ===")
                    print("Running netstat...", flush=True)
                    netstat_result = await session.call_tool("run_netscan", {"memory_dump_path": memory_dump_path})
                    logger.info(f"NetStat result length: {len(str(netstat_result))}")
                    results['netstat'] = netstat_result
                    
                    if openrouter_api_key:
                        logger.info("Analyzing netstat with OpenRouter...")
                        print("Analyzing netstat with OpenRouter...", flush=True)
                        netstat_analysis = await analyze_tool_result_with_claude("Network Statistics (NetStat)", str(netstat_result), openrouter_api_key)
                        tool_analysis_results.append(netstat_analysis)
                        logger.info(f"NetStat analysis completed: {netstat_analysis.get('risk_level', 'UNKNOWN')}")
                    
                    # 4. Malware Detection Tools
                    logger.info("=== Running Malware Detection ===")
                    print("Running malfind...", flush=True)
                    malfind_result = await session.call_tool("run_malfind", {"memory_dump_path": memory_dump_path})
                    logger.info(f"Malfind result length: {len(str(malfind_result))}")
                    results['malfind'] = malfind_result
                    
                    if openrouter_api_key:
                        logger.info("Analyzing malfind with OpenRouter...")
                        print("Analyzing malfind with OpenRouter...", flush=True)
                        malfind_analysis = await analyze_tool_result_with_claude("Malware Detection (Malfind)", str(malfind_result), openrouter_api_key)
                        tool_analysis_results.append(malfind_analysis)
                        logger.info(f"Malfind analysis completed: {malfind_analysis.get('risk_level', 'UNKNOWN')}")
                    
                    # 5. DLL Analysis (Malware Detection)
                    logger.info("=== Running DLL Analysis ===")
                    print("Running dlllist...", flush=True)
                    dlllist_result = await session.call_tool("run_dlllist", {"memory_dump_path": memory_dump_path})
                    logger.info(f"DllList result length: {len(str(dlllist_result))}")
                    results['dlllist'] = dlllist_result
                    
                    # บันทึกผลลัพธ์ dlllist_result เป็นไฟล์ JSON
                    try:
                        import json
                        from datetime import datetime
                        
                        # สร้างโฟลเดอร์สำหรับเก็บผลลัพธ์
                        output_dir = "dlllist_results"
                        if not os.path.exists(output_dir):
                            os.makedirs(output_dir)
                        
                        # สร้างชื่อไฟล์ด้วย timestamp
                        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                        filename = f"dlllist_result_{timestamp}.json"
                        filepath = os.path.join(output_dir, filename)
                        
                        # แปลง dlllist_result เป็น string ถ้ายังไม่ใช่
                        dlllist_str = str(dlllist_result) if not isinstance(dlllist_result, str) else dlllist_result
                        
                        # สร้างข้อมูลที่จะบันทึก
                        json_data = {
                            "timestamp": timestamp,
                            "memory_dump_path": memory_dump_path,
                            "dlllist_result": dlllist_str,
                            "result_length": len(dlllist_str)
                        }
                        
                        # บันทึกผลลัพธ์เป็น JSON
                        with open(filepath, 'w', encoding='utf-8') as f:
                            json.dump(json_data, f, indent=2, ensure_ascii=False)
                        
                        print(f"Saved DLL List result to: {filepath}", flush=True)
                        logger.info(f"DLL List result saved to: {filepath}")
                        
                        # บันทึกผลลัพธ์ dlllist_result เป็นไฟล์ TXT
                        txt_filename = f"dlllist_result_{timestamp}.txt"
                        txt_filepath = os.path.join(output_dir, txt_filename)
                        
                        with open(txt_filepath, 'w', encoding='utf-8') as f:
                            f.write(f"Timestamp: {timestamp}\n")
                            f.write(f"Memory Dump Path: {memory_dump_path}\n")
                            f.write(f"Result Length: {len(dlllist_str)}\n")
                            f.write("=" * 80 + "\n")
                            f.write("DLL List Result:\n")
                            f.write("=" * 80 + "\n")
                            f.write(dlllist_str)
                        
                        print(f"Saved DLL List result to TXT: {txt_filepath}", flush=True)
                        logger.info(f"DLL List result saved to TXT: {txt_filepath}")
                        
                    except Exception as e:
                        print(f"Error saving DLL List result to JSON: {e}", flush=True)
                        logger.error(f"Error saving DLL List result to JSON: {e}")
                        import traceback
                        logger.error(f"Traceback: {traceback.format_exc()}")
                    
                    if openrouter_api_key:
                        logger.info("Analyzing dlllist with OpenRouter...")
                        print("Analyzing dlllist with OpenRouter...", flush=True)
                        dlllist_analysis = await analyze_tool_result_with_claude("DLL List (DllList)", str(dlllist_result), openrouter_api_key)
                        tool_analysis_results.append(dlllist_analysis)
                        logger.info(f"DllList analysis completed: {dlllist_analysis.get('risk_level', 'UNKNOWN')}")
                    
                    # 6. Command Line Analysis
                    logger.info("=== Running Command Line Analysis ===")
                    print("Running cmdline...", flush=True)
                    cmdline_result = await session.call_tool("run_cmdline", {"memory_dump_path": memory_dump_path})
                    logger.info(f"CmdLine result length: {len(str(cmdline_result))}")
                    results['cmdline'] = cmdline_result
                    
                    if openrouter_api_key:
                        logger.info("Analyzing cmdline with OpenRouter...")
                        print("Analyzing cmdline with OpenRouter...", flush=True)
                        cmdline_analysis = await analyze_tool_result_with_claude("Command Line (CmdLine)", str(cmdline_result), openrouter_api_key)
                        tool_analysis_results.append(cmdline_analysis)
                        logger.info(f"CmdLine analysis completed: {cmdline_analysis.get('risk_level', 'UNKNOWN')}")
                    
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
                    results['file_info'] = {
                        "filename": os.path.basename(memory_dump_path),
                        "size": os.path.getsize(memory_dump_path),
                        "analysis_time": "completed",
                        "analysis_type": "comprehensive_malware_forensics_with_ai"
                    }
                    
                    logger.info("=== Analysis Completed Successfully ===")
                    logger.info(f"Total tools analyzed: {len(results) - 2}")  # -2 for file_info and ai_analysis
                    logger.info(f"AI analysis tools: {len(tool_analysis_results)}")
                    
        except Exception as e:
            logger.error(f"Analysis failed with error: {str(e)}")
            logger.error(f"Error type: {type(e).__name__}")
            import traceback
            logger.error(f"Traceback: {traceback.format_exc()}")
            return {"status": "error", "message": f"Analysis failed: {str(e)}"}
            
        return results
    
    try:
        import asyncio
        import concurrent.futures
        
        # ตรวจสอบว่า event loop กำลังทำงานอยู่หรือไม่
        try:
            loop = asyncio.get_running_loop()
            # ถ้า event loop กำลังทำงานอยู่ ให้ใช้ asyncio.create_task
            task = asyncio.create_task(run_all(file_path))
            return asyncio.run_coroutine_threadsafe(run_all(file_path), loop).result(timeout=25)
        except RuntimeError:
            # ถ้าไม่มี event loop กำลังทำงาน ให้สร้างใหม่
            return asyncio.run(run_all(file_path))
                
    except asyncio.TimeoutError:
        return {"status": "error", "message": "Analysis timeout - took too long"}
    except Exception as e:
        return {"status": "error", "message": f"Failed to start analysis: {str(e)}"}

async def analyze_tool_result_with_claude(tool_name: str, tool_result: str, api_key: str) -> Dict[str, Any]:
    """
    วิเคราะห์ผลลัพธ์ของแต่ละ tool ด้วย OpenRouter
    """
    import sys
    print(f"=== Analyzing {tool_name} with OpenRouter ===", flush=True)
    print(f"Tool: {tool_name}", flush=True)
    print(f"Result length: {len(tool_result)} characters", flush=True)
    sys.stdout.flush()
    
    try:
        prompt = f"""คุณเป็นผู้เชี่ยวชาญด้าน Digital Forensics และ Cybersecurity
โปรดวิเคราะห์ผลลัพธ์จาก Volatility Tool: {tool_name}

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
        print(prompt, flush=True)  # ------------->>>>>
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
                    'X-Title': 'Memory Analysis Tool'
                },
                json={
                    'model': 'anthropic/claude-3.5-sonnet',
                    'max_tokens': 1000,
                    'messages': [{'role': 'user', 'content': prompt}]
                }
            ) as response:
                print(f"OpenRouter API response status: {response.status}", flush=True)
                sys.stdout.flush()
                if response.status == 200:
                    data = await response.json()
                    result_text = data['choices'][0]['message']['content']
                    print("------------RESULT--------------------", flush=True)
                    print(result_text, flush=True)  #----------->>>>>>>>>>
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
        print(f"Exception in analyze_tool_result_with_claude for {tool_name}: {e}", flush=True)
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
        summary_text = "สรุปผลการวิเคราะห์ Memory Dump:\n\n"
        for result in analysis_results:
            summary_text += f"Tool: {result['tool_name']}\n"
            summary_text += f"Risk Level: {result['risk_level']}\n"
            summary_text += f"Anomalies: {', '.join(result['anomalies'])}\n"
            summary_text += f"Malware Indicators: {', '.join(result['malware_indicators'])}\n"
            summary_text += f"Explanation: {result['explanation']}\n\n"

        prompt = f"""คุณเป็นผู้เชี่ยวชาญด้าน Digital Forensics และ Cybersecurity
โปรดวิเคราะห์และสรุปผลการตรวจสอบ Memory Dump ต่อไปนี้:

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
                    'X-Title': 'Memory Analysis Tool'
                },
                json={
                    'model': 'anthropic/claude-3.5-sonnet',
                    'max_tokens': 1500,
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
    asyncio.run(run_volatility_analysis())