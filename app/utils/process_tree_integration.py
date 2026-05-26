#!/usr/bin/env python3
"""
Process Tree Integration Module
สำหรับ integration กับ Velociraptor Agent
"""

from app.utils.process_tree import create_process_tree_from_pslist, analyze_process_tree
from app.utils.process_tree_helper import generate_process_tree_report, save_process_tree_to_file, format_process_tree_for_display
import logging
import datetime
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

def integrate_process_tree_with_pslist_result(pslist_result: Dict[str, Any], 
                                            client_id: str,
                                            save_html: bool = True,
                                            display_in_console: bool = True,
                                            max_console_length: int = 2000) -> Dict[str, Any]:
    """
    Integration function สำหรับ Velociraptor Agent
    รับ pslist result และสร้าง process tree พร้อมบันทึกผลลัพธ์
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist tool
        client_id: ID ของ client
        save_html: บันทึกเป็นไฟล์ HTML หรือไม่
        display_in_console: แสดงใน console หรือไม่
        max_console_length: ความยาวสูงสุดสำหรับแสดงใน console
        
    Returns:
        Dict ที่ประกอบด้วยผลลัพธ์ process tree
    """
    
    try:
        logger.info("Starting process tree integration")
        
        # Generate process tree report
        logger.info("Generating process tree report...")
        process_tree_report = generate_process_tree_report(pslist_result, 'text')
        
        if process_tree_report['status'] != 'success':
            logger.error(f"Process tree generation failed: {process_tree_report.get('error', 'Unknown error')}")
            return {
                'status': 'error',
                'error': process_tree_report.get('error', 'Unknown error'),
                'tree_text': '',
                'analysis': {},
                'html_file': None
            }
        
        result = {
            'status': 'success',
            'tree_text': process_tree_report['tree_output'],
            'analysis': process_tree_report['analysis'],
            'html_file': None,
            'console_output': None
        }
        
        # Save HTML version if requested
        if save_html:
            try:
                logger.info("Saving HTML version...")
                timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                filename = f"process_tree_{client_id}_{timestamp}"
                save_result = save_process_tree_to_file(pslist_result, filename, 'html')
                
                if save_result['status'] == 'success':
                    logger.info(f"Process tree HTML saved: {save_result['filename']}")
                    result['html_file'] = save_result['filename']
                else:
                    logger.warning(f"Failed to save HTML file: {save_result['message']}")
                    
            except Exception as e:
                logger.error(f"Error saving HTML file: {e}")
        
        # Format for console display if requested
        if display_in_console:
            try:
                logger.info("Formatting for console display...")
                formatted_tree = format_process_tree_for_display(
                    pslist_result, 
                    include_analysis=True,
                    max_command_length=100
                )
                
                # Truncate if too long
                if len(formatted_tree) > max_console_length:
                    console_output = formatted_tree[:max_console_length] + "\n\n[Output truncated - see HTML file for complete tree]"
                else:
                    console_output = formatted_tree
                
                result['console_output'] = console_output
                logger.info("Console formatting completed")
                
            except Exception as e:
                logger.error(f"Error formatting for console: {e}")
                result['console_output'] = "Error formatting console output"
        
        # Add summary statistics to result
        analysis = process_tree_report.get('analysis', {})
        result['summary'] = {
            'total_processes': analysis.get('total_processes', 0),
            'root_processes': analysis.get('root_processes', 0),
            'elevated_processes': analysis.get('elevated_processes', 0),
            'trusted_processes': analysis.get('trusted_processes', 0),
            'untrusted_processes': analysis.get('untrusted_processes', 0),
            'suspicious_count': len(analysis.get('suspicious_processes', [])),
            'unique_users': analysis.get('unique_users', 0)
        }
        
        logger.info("Process tree integration completed successfully")
        return result
        
    except Exception as e:
        logger.error(f"Process tree integration failed: {e}")
        return {
            'status': 'error',
            'error': str(e),
            'tree_text': '',
            'analysis': {},
            'html_file': None,
            'console_output': None,
            'summary': {}
        }

def print_process_tree_summary(integration_result: Dict[str, Any]) -> None:
    """
    แสดงสรุปผลลัพธ์ process tree ใน console
    
    Args:
        integration_result: ผลลัพธ์จาก integrate_process_tree_with_pslist_result
    """
    
    if integration_result['status'] != 'success':
        print(f"❌ Process Tree Generation Failed: {integration_result.get('error', 'Unknown error')}", flush=True)
        return
    
    summary = integration_result.get('summary', {})
    
    print("=" * 60, flush=True)
    print("🌳 PROCESS TREE ANALYSIS SUMMARY", flush=True)
    print("=" * 60, flush=True)
    print(f"📊 Total Processes: {summary.get('total_processes', 0)}", flush=True)
    print(f"🌿 Root Processes: {summary.get('root_processes', 0)}", flush=True)
    print(f"🔐 Elevated Processes: {summary.get('elevated_processes', 0)}", flush=True)
    print(f"✅ Trusted Processes: {summary.get('trusted_processes', 0)}", flush=True)
    print(f"❌ Untrusted Processes: {summary.get('untrusted_processes', 0)}", flush=True)
    print(f"⚠️  Suspicious Processes: {summary.get('suspicious_count', 0)}", flush=True)
    print(f"👥 Unique Users: {summary.get('unique_users', 0)}", flush=True)
    
    if integration_result.get('html_file'):
        print(f"📄 HTML Report: {integration_result['html_file']}", flush=True)
    
    print("=" * 60, flush=True)
    
    # Display console output if available
    if integration_result.get('console_output'):
        print(integration_result['console_output'], flush=True)

def get_process_tree_alerts(integration_result: Dict[str, Any]) -> list:
    """
    ได้รายการ alerts จาก process tree analysis
    
    Args:
        integration_result: ผลลัพธ์จาก integrate_process_tree_with_pslist_result
        
    Returns:
        List ของ alerts
    """
    
    alerts = []
    
    if integration_result['status'] != 'success':
        return [f"Process tree analysis failed: {integration_result.get('error', 'Unknown error')}"]
    
    analysis = integration_result.get('analysis', {})
    summary = integration_result.get('summary', {})
    
    # Check for untrusted processes
    if summary.get('untrusted_processes', 0) > 0:
        alerts.append(f"⚠️ Found {summary['untrusted_processes']} untrusted processes")
    
    # Check for suspicious processes
    suspicious_processes = analysis.get('suspicious_processes', [])
    if len(suspicious_processes) > 0:
        alerts.append(f"🚨 Found {len(suspicious_processes)} suspicious processes")
        for proc in suspicious_processes[:3]:  # Show first 3
            alerts.append(f"  - {proc['name']} (PID: {proc['pid']}) - {proc['reason']}")
    
    # Check for high number of elevated processes
    elevated_ratio = summary.get('elevated_processes', 0) / max(summary.get('total_processes', 1), 1)
    if elevated_ratio > 0.8:  # More than 80% elevated
        alerts.append(f"⚠️ High elevated processes ratio: {elevated_ratio:.1%}")
    
    return alerts

if __name__ == "__main__":
    print("Process Tree Integration Module - No test data available")