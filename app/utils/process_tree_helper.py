#!/usr/bin/env python3
"""
Process Tree Helper Functions
ฟังก์ชันช่วยเหลือสำหรับการทำงานกับ Process Tree ใน Velociraptor Agent
"""

from app.utils.process_tree import create_process_tree_from_pslist, analyze_process_tree
from typing import Dict, Any
import json

def generate_process_tree_report(pslist_result: Dict[str, Any], output_format: str = 'text') -> Dict[str, Any]:
    """
    สร้างรายงาน Process Tree พร้อมการวิเคราะห์
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist
        output_format: รูปแบบ output ('text', 'json', 'html')
    
    Returns:
        Dict ที่ประกอบด้วย process tree และการวิเคราะห์
    """
    try:
        # สร้าง process tree
        tree_output = create_process_tree_from_pslist(pslist_result, output_format)
        
        # วิเคราะห์ process tree
        analysis = analyze_process_tree(pslist_result)
        
        return {
            "status": "success",
            "tree_output": tree_output,
            "analysis": analysis,
            "output_format": output_format
        }
    
    except Exception as e:
        return {
            "status": "error",
            "error": str(e),
            "tree_output": "",
            "analysis": {},
            "output_format": output_format
        }

def save_process_tree_to_file(pslist_result: Dict[str, Any], 
                             filename: str = "process_tree_report", 
                             output_format: str = 'html') -> Dict[str, str]:
    """
    บันทึก Process Tree ลงไฟล์
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist
        filename: ชื่อไฟล์ (ไม่รวม extension)
        output_format: รูปแบบ output ('text', 'json', 'html')
    
    Returns:
        Dict ที่ประกอบด้วย status และ file path
    """
    try:
        # กำหนด file extension
        extensions = {
            'text': '.txt',
            'json': '.json', 
            'html': '.html'
        }
        
        extension = extensions.get(output_format, '.txt')
        full_filename = f"{filename}{extension}"
        
        # สร้าง process tree
        tree_output = create_process_tree_from_pslist(pslist_result, output_format)
        
        # บันทึกไฟล์
        with open(full_filename, 'w', encoding='utf-8') as f:
            f.write(tree_output)
        
        return {
            "status": "success",
            "filename": full_filename,
            "message": f"Process tree saved to {full_filename}"
        }
    
    except Exception as e:
        return {
            "status": "error",
            "filename": "",
            "message": f"Failed to save process tree: {str(e)}"
        }

def get_suspicious_processes_summary(pslist_result: Dict[str, Any]) -> Dict[str, Any]:
    """
    ได้สรุปของ processes ที่น่าสงสัย
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist
    
    Returns:
        Dict ที่ประกอบด้วยข้อมูลสรุป suspicious processes
    """
    try:
        analysis = analyze_process_tree(pslist_result)
        
        suspicious_processes = analysis.get('suspicious_processes', [])
        
        summary = {
            "total_suspicious": len(suspicious_processes),
            "suspicious_processes": suspicious_processes,
            "recommendations": []
        }
        
        # เพิ่มคำแนะนำตามจำนวน suspicious processes
        if len(suspicious_processes) > 0:
            summary["recommendations"].append("ตรวจสอบ processes ที่มี Authenticode เป็น untrusted")
            summary["recommendations"].append("ตรวจสอบ processes ที่รันจาก user directories")
            
        if len(suspicious_processes) > 5:
            summary["recommendations"].append("พิจารณาทำการสแกน malware เพิ่มเติม")
            
        return {
            "status": "success",
            "summary": summary
        }
        
    except Exception as e:
        return {
            "status": "error",
            "summary": {},
            "error": str(e)
        }

def format_process_tree_for_display(pslist_result: Dict[str, Any], 
                                   include_analysis: bool = True,
                                   max_command_length: int = 100) -> str:
    """
    จัดรูปแบบ Process Tree สำหรับการแสดงผลในคอนโซลหรือ UI
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist
        include_analysis: รวมการวิเคราะห์หรือไม่
        max_command_length: ความยาวสูงสุดของ command line
    
    Returns:
        String ที่จัดรูปแบบแล้ว
    """
    try:
        result = []
        
        # หัวข้อ
        result.append("=" * 80)
        result.append("VELOCIRAPTOR PROCESS TREE ANALYSIS")
        result.append("=" * 80)
        result.append("")
        
        # Process Tree
        tree_output = create_process_tree_from_pslist(pslist_result, 'text')
        result.append(tree_output)
        result.append("")
        
        if include_analysis:
            # การวิเคราะห์
            analysis = analyze_process_tree(pslist_result)
            
            result.append("PROCESS STATISTICS")
            result.append("-" * 40)
            result.append(f"Total Processes: {analysis.get('total_processes', 0)}")
            result.append(f"Root Processes: {analysis.get('root_processes', 0)}")
            result.append(f"Elevated Processes: {analysis.get('elevated_processes', 0)}")
            result.append(f"Trusted Processes: {analysis.get('trusted_processes', 0)}")
            result.append(f"Untrusted Processes: {analysis.get('untrusted_processes', 0)}")
            result.append(f"Unique Users: {analysis.get('unique_users', 0)}")
            result.append("")
            
            # Suspicious Processes
            suspicious = analysis.get('suspicious_processes', [])
            if suspicious:
                result.append("SUSPICIOUS PROCESSES")
                result.append("-" * 40)
                for proc in suspicious:
                    result.append(f"⚠️  {proc['name']} (PID: {proc['pid']})")
                    result.append(f"   Path: {proc['exe']}")
                    result.append(f"   User: {proc['username']}")
                    result.append(f"   Reason: {proc['reason']}")
                    result.append("")
            else:
                result.append("✅ No suspicious processes detected")
                result.append("")
        
        return "\n".join(result)
        
    except Exception as e:
        return f"Error formatting process tree: {str(e)}"

if __name__ == "__main__":
    print("Process Tree Helper Module - No test data available")