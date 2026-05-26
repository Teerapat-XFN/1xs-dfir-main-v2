#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Timeline Builder Module
สร้าง timeline จากข้อมูลที่รวบรวมได้จาก Velociraptor tools
"""

import json
import os
from datetime import datetime
from typing import Dict, List, Any, Optional
from pathlib import Path
import logging

# Configure logger
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class TimelineBuilder:
    """
    สร้าง timeline จากข้อมูลที่รวบรวมได้จากเครื่องมือต่างๆ
    """

    # กำหนด field ที่ใช้เก็บ datetime สำหรับแต่ละ tool
    DATETIME_FIELDS = {
        'netstat': 'Timestamp',
        'scheduled_tasks': 'Mtime',
        'amcache': 'KeyMTime',
        'userassist': 'LastExecution',
        'shimcache': 'ModificationTime',
        'prefetch': 'LastRunTimes',
        'bam': 'ExecutionTime',

        # Windows Event Logs
        'windows_eventlogs_cleared': 'EventTime',
        'windows_eventlogs_rdp_auth': 'EventTime',
        'windows_eventlogs_powershell_scriptblock': 'EventTime',
        'windows_eventlogs_powershell_module': 'EventTime',
        'windows_eventlogs_explicit_logon': 'EventTime',
        'windows_eventlogs_kerberoasting': 'EventTime',
        'windows_eventlogs_modifications': 'EventTime',
        'windows_eventlogs_scheduled_tasks': 'EventTime',
        'windows_eventlogs_dhcp': 'EventTime',
        'windows_eventlogs_evtx': 'EventTime',
        'windows_eventlogs_evtxhunter': 'EventTime',

        # Linux tools
        'linux_pslist': 'CreateTime',
        'linux_netstat_enriched': 'Timestamp',
    }

    # Alternative datetime fields (fallback)
    ALTERNATIVE_DATETIME_FIELDS = {
        'netstat': ['TimeStamp', 'Timestamp', 'timestamp'],
        'scheduled_tasks': ['ModificationTime', 'ModTime', 'LastModified', 'CreationTime'],
        'amcache': ['LastModified', 'ModTime', 'CreationTime', 'CompileTime'],
        'userassist': ['LastExecuted', 'LastRun', 'Timestamp'],
        'shimcache': ['ModTime', 'LastModified', 'LastWriteTime'],
        'prefetch': ['LastExecuted', 'LastRun', 'CreationTime'],
        'bam': ['ExecutionTime', 'LastExecuted', 'Timestamp'],
        'windows_eventlogs_cleared': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_rdp_auth': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_powershell_scriptblock': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_powershell_module': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_explicit_logon': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_kerberoasting': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_modifications': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_scheduled_tasks': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_dhcp': ['TimeCreated', 'LeaseExpires', 'Timestamp'],
        'windows_eventlogs_evtx': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'windows_eventlogs_evtxhunter': ['TimeCreated', 'SystemTime', 'Timestamp'],
        'linux_pslist': ['StartTime', 'Timestamp'],
        'linux_netstat_enriched': ['TimeStamp', 'timestamp'],
    }

    # Icon สำหรับแต่ละ tool type
    TOOL_ICONS = {
        'netstat': '🌐',
        'scheduled_tasks': '⏰',
        'amcache': '📦',
        'userassist': '👤',
        'shimcache': '🔄',
        'prefetch': '⚡',
        'bam': '🎯',
        'windows_eventlogs_cleared': '🗑️',
        'windows_eventlogs_rdp_auth': '🖥️',
        'windows_eventlogs_powershell_scriptblock': '⚡',
        'windows_eventlogs_powershell_module': '📦',
        'windows_eventlogs_explicit_logon': '🔐',
        'windows_eventlogs_kerberoasting': '🎫',
        'windows_eventlogs_modifications': '⚠️',
        'windows_eventlogs_scheduled_tasks': '⏰',
        'windows_eventlogs_dhcp': '🌐',
        'windows_eventlogs_evtx': '📄',
        'windows_eventlogs_evtxhunter': '🔍',
        'linux_pslist': '📋',
        'linux_netstat_enriched': '🌐',
    }

    # Priority levels
    TOOL_PRIORITIES = {
        'netstat': 'medium',
        'scheduled_tasks': 'high',
        'amcache': 'medium',
        'userassist': 'high',
        'shimcache': 'medium',
        'prefetch': 'high',
        'bam': 'medium',
        'windows_eventlogs_cleared': 'high',
        'windows_eventlogs_rdp_auth': 'medium',
        'windows_eventlogs_powershell_scriptblock': 'high',
        'windows_eventlogs_powershell_module': 'medium',
        'windows_eventlogs_explicit_logon': 'high',
        'windows_eventlogs_kerberoasting': 'critical',
        'windows_eventlogs_modifications': 'high',
        'windows_eventlogs_scheduled_tasks': 'high',
        'windows_eventlogs_dhcp': 'low',
        'windows_eventlogs_evtx': 'medium',
        'windows_eventlogs_evtxhunter': 'high',
        'linux_pslist': 'medium',
        'linux_netstat_enriched': 'medium',
    }

    def __init__(self, client_id: str, output_dir: str = "triage_results"):
        """
        Initialize TimelineBuilder

        Args:
            client_id: Velociraptor client ID
            output_dir: Directory to save timeline JSON files
        """
        self.client_id = client_id
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.timeline_events = []

    def parse_datetime(self, datetime_str: Any) -> Optional[datetime]:
        """
        Parse datetime string to datetime object

        Args:
            datetime_str: Datetime string or timestamp

        Returns:
            datetime object or None if parsing failed
        """
        if not datetime_str:
            return None

        # ถ้าเป็น datetime object อยู่แล้ว
        if isinstance(datetime_str, datetime):
            return datetime_str

        try:
            # ถ้าเป็น unix timestamp (integer หรือ float)
            if isinstance(datetime_str, (int, float)):
                # ถ้า timestamp มากกว่า 1e10 แสดงว่าเป็น milliseconds
                if datetime_str > 1e10:
                    return datetime.fromtimestamp(datetime_str / 1000)
                else:
                    return datetime.fromtimestamp(datetime_str)

            # ถ้าเป็น string ให้ parse
            if isinstance(datetime_str, str):
                # ลองหลายๆ format
                formats = [
                    '%Y-%m-%dT%H:%M:%SZ',
                    '%Y-%m-%dT%H:%M:%S.%fZ',
                    '%Y-%m-%d %H:%M:%S',
                    '%Y-%m-%dT%H:%M:%S',
                    '%Y-%m-%d',
                ]

                for fmt in formats:
                    try:
                        return datetime.strptime(datetime_str, fmt)
                    except ValueError:
                        continue

                # ลอง ISO format
                try:
                    return datetime.fromisoformat(datetime_str.replace('Z', '+00:00'))
                except:
                    pass

        except Exception as e:
            logger.debug(f"Failed to parse datetime: {datetime_str}, error: {e}")

        return None

    def extract_datetime_from_item(self, item: Dict[str, Any], tool_name: str) -> Optional[datetime]:
        """
        Extract datetime from item based on tool type

        Args:
            item: Data item
            tool_name: Tool name

        Returns:
            datetime object or None
        """
        # ลองใช้ field หลักก่อน
        primary_field = self.DATETIME_FIELDS.get(tool_name)
        if primary_field and primary_field in item:
            dt = self.parse_datetime(item[primary_field])
            if dt:
                return dt

        # ลองใช้ alternative fields
        alternative_fields = self.ALTERNATIVE_DATETIME_FIELDS.get(tool_name, [])
        for field in alternative_fields:
            if field in item:
                dt = self.parse_datetime(item[field])
                if dt:
                    return dt

        # ลองหา field ทั่วไปที่อาจมี datetime
        common_datetime_fields = ['Timestamp', 'timestamp', 'EventTime', 'TimeCreated', 'CreateTime',
                                 'ModificationTime', 'LastModified', 'LastExecuted']
        for field in common_datetime_fields:
            if field in item:
                dt = self.parse_datetime(item[field])
                if dt:
                    return dt

        return None

    def add_events_from_tool(self, tool_name: str, tool_data: Any):
        """
        Add timeline events from tool data

        Args:
            tool_name: Tool name
            tool_data: Tool data (list or dict)
        """
        if not tool_data:
            return

        # Handle MCP response format with 'content' wrapper
        actual_data = tool_data

        # Check if it's a CallToolResult object (has .content attribute)
        if hasattr(tool_data, 'content'):
            logger.info(f"Unwrapping MCP CallToolResult for {tool_name}")
            content = tool_data.content

            # Parse JSON from text field in content items
            parsed_items = []
            if isinstance(content, list):
                for content_item in content:
                    # Handle TextContent objects with .text attribute
                    if hasattr(content_item, 'text'):
                        try:
                            text_data = content_item.text
                            if isinstance(text_data, str):
                                parsed_data = json.loads(text_data)
                                # If parsed data is a list, extend; if dict, append
                                if isinstance(parsed_data, list):
                                    parsed_items.extend(parsed_data)
                                else:
                                    parsed_items.append(parsed_data)
                            else:
                                parsed_items.append(text_data)
                        except json.JSONDecodeError as e:
                            logger.debug(f"Failed to parse JSON from text: {e}")
                            continue
                        except Exception as e:
                            logger.debug(f"Error processing content item: {e}")
                            continue
                    # Fallback for dict-based content
                    elif isinstance(content_item, dict) and 'text' in content_item:
                        try:
                            text_data = content_item['text']
                            if isinstance(text_data, str):
                                parsed_data = json.loads(text_data)
                                if isinstance(parsed_data, list):
                                    parsed_items.extend(parsed_data)
                                else:
                                    parsed_items.append(parsed_data)
                            else:
                                parsed_items.append(text_data)
                        except json.JSONDecodeError as e:
                            logger.debug(f"Failed to parse JSON from text: {e}")
                            continue
                        except Exception as e:
                            logger.debug(f"Error processing content item: {e}")
                            continue

            actual_data = parsed_items if parsed_items else content

        # Fallback: Check if it's a dict with 'content' key (legacy format)
        elif isinstance(tool_data, dict) and 'content' in tool_data:
            logger.info(f"Unwrapping dict-based MCP content for {tool_name}")
            content = tool_data['content']

            # Parse JSON from text field in content items
            parsed_items = []
            if isinstance(content, list):
                for content_item in content:
                    if isinstance(content_item, dict) and 'text' in content_item:
                        try:
                            text_data = content_item['text']
                            if isinstance(text_data, str):
                                parsed_data = json.loads(text_data)
                                if isinstance(parsed_data, list):
                                    parsed_items.extend(parsed_data)
                                else:
                                    parsed_items.append(parsed_data)
                            else:
                                parsed_items.append(text_data)
                        except json.JSONDecodeError as e:
                            logger.debug(f"Failed to parse JSON from text: {e}")
                            continue
                        except Exception as e:
                            logger.debug(f"Error processing content item: {e}")
                            continue

            actual_data = parsed_items if parsed_items else content

        # Convert to list if it's not
        items = actual_data if isinstance(actual_data, list) else [actual_data]

        if not items:
            logger.debug(f"No items to process for {tool_name}")
            return

        logger.info(f"Processing {len(items)} items for {tool_name}")

        icon = self.TOOL_ICONS.get(tool_name, '📄')
        priority = self.TOOL_PRIORITIES.get(tool_name, 'medium')

        for item in items:
            if not isinstance(item, dict):
                continue

            # Extract datetime
            dt = self.extract_datetime_from_item(item, tool_name)
            if not dt:
                continue

            # Create timeline event
            event = {
                'timestamp': dt.isoformat(),
                'timestamp_unix': int(dt.timestamp()),
                'tool_name': tool_name,
                'icon': icon,
                'priority': priority,
                'event_type': self._determine_event_type(tool_name),
                'title': self._generate_event_title(tool_name, item),
                'description': self._generate_event_description(tool_name, item),
                'details': self._extract_relevant_details(tool_name, item)
            }

            self.timeline_events.append(event)

    def _determine_event_type(self, tool_name: str) -> str:
        """Determine event type from tool name"""
        event_type_map = {
            'netstat': 'network_connection',
            'scheduled_tasks': 'scheduled_task',
            'amcache': 'execution',
            'userassist': 'user_activity',
            'shimcache': 'file_access',
            'prefetch': 'execution',
            'bam': 'execution',
            'windows_eventlogs_cleared': 'log_clearing',
            'windows_eventlogs_rdp_auth': 'rdp_authentication',
            'windows_eventlogs_powershell_scriptblock': 'powershell_execution',
            'windows_eventlogs_powershell_module': 'powershell_module',
            'windows_eventlogs_explicit_logon': 'explicit_logon',
            'windows_eventlogs_kerberoasting': 'kerberoasting',
            'windows_eventlogs_modifications': 'log_modification',
            'windows_eventlogs_scheduled_tasks': 'scheduled_task_event',
            'windows_eventlogs_dhcp': 'dhcp_activity',
            'windows_eventlogs_evtx': 'evtx_event',
            'windows_eventlogs_evtxhunter': 'evtx_hunt',
            'linux_pslist': 'process_start',
            'linux_netstat_enriched': 'network_connection',
        }
        return event_type_map.get(tool_name, 'unknown')

    def _generate_event_title(self, tool_name: str, item: Dict[str, Any]) -> str:
        """Generate event title from item data"""

        # Netstat
        if tool_name == 'netstat':
            return f"Network Connection: {item.get('Laddr', 'Unknown')}:{item.get('Lport', '')} -> {item.get('Raddr', '')}:{item.get('Rport', '')}"

        # Scheduled Tasks
        if tool_name == 'scheduled_tasks':
            task_name = item.get('ospath', '')
            if task_name:
                return f"Scheduled Task: {task_name}"
            return "Scheduled Task"

        # Amcache
        if tool_name == 'amcache':
            return f"Program Execution: {item.get('Name', item.get('ExecutableName', 'Unknown'))}"

        # UserAssist
        if tool_name == 'userassist':
            return f"User Activity: {item.get('Name', item.get('ApplicationName', 'Unknown'))}"

        # ShimCache
        if tool_name == 'shimcache':
            return f"File Access: {item.get('Name', item.get('Path', 'Unknown'))}"

        # Prefetch
        if tool_name == 'prefetch':
            return f"Prefetch: {item.get('ExecutableName', item.get('Name', 'Unknown'))}"

        # BAM
        if tool_name == 'bam':
            return f"BAM Execution: {item.get('ApplicationName', item.get('Name', 'Unknown'))}"

        # Windows Event Logs
        if tool_name.startswith('windows_eventlogs_'):
            event_id = item.get('EventID', item.get('Id', 'N/A'))
            channel = item.get('Channel', 'Unknown')
            return f"Event ID {event_id}: {channel}"

        # Linux Process List
        if tool_name == 'linux_pslist':
            return f"Process Start: {item.get('Name', item.get('Comm', 'Unknown'))} (PID: {item.get('Pid', 'N/A')})"

        # Linux Netstat
        if tool_name == 'linux_netstat':
            return f"Network Connection: {item.get('LocalAddress', 'Unknown')} -> {item.get('RemoteAddress', '')}"

        return f"{tool_name}: Event"

    def _generate_event_description(self, tool_name: str, item: Dict[str, Any]) -> str:
        """Generate event description from item data"""

        # Netstat
        if tool_name == 'netstat':
            process = item.get('Name', item.get('ProcessName', 'Unknown'))
            status = item.get('Status', 'Unknown')
            return f"{process} - Status: {status}"

        # Scheduled Tasks
        if tool_name == 'scheduled_tasks':
            parts = []

            if 'ospath' in item and item['ospath']:
                parts.append(f"Path: {item['ospath']}")

            if 'ExpandedCommand' in item and item['ExpandedCommand']:
                parts.append(f"Command: {item['ExpandedCommand']}")

            if 'Arguments' in item and item['Arguments']:
                parts.append(f"Args: {item['Arguments']}")

            user_id = item.get('UserID') or item.get('UserId')
            if user_id:
                parts.append(f"User: {user_id}")

            return " | ".join(parts) if parts else "Scheduled Task Event"

        # Amcache
        if tool_name == 'amcache':
            return item.get('FullPath', item.get('Path', 'Program executed'))

        # UserAssist
        if tool_name == 'userassist':
            path = item.get('FullPath', item.get('Path', 'Unknown'))
            count = item.get('RunCount', item.get('Count', 'N/A'))
            return f"{path} (Run count: {count})"

        # ShimCache
        if tool_name == 'shimcache':
            return item.get('FullPath', item.get('Path', 'File system access'))

        # Prefetch
        if tool_name == 'prefetch':
            path = item.get('FullPath', item.get('Path', 'Unknown'))
            count = item.get('RunCount', item.get('TimesExecuted', 'N/A'))
            return f"{path} (Run count: {count})"

        # BAM
        if tool_name == 'bam':
            return item.get('FullPath', item.get('Path', 'Background application execution'))

        # RDP Authentication - Special formatting
        if tool_name == 'windows_eventlogs_rdp_auth':
            description = item.get('Description', item.get('Message', 'RDP Authentication Event'))
            computer = item.get('Computer', item.get('ComputerName', 'Unknown'))
            username = item.get('UserName', item.get('TargetUserName', item.get('SubjectUserName', 'Unknown')))
            logon_type = item.get('LogonType', 'N/A')
            source_ip = item.get('SourceIP', item.get('IpAddress', item.get('WorkstationName', 'N/A')))

            return f"{description} | Computer: {computer} | User: {username} | Logon Type: {logon_type} | Source IP: {source_ip}"

        # Windows Event Logs (generic)
        if tool_name.startswith('windows_eventlogs_'):
            return item.get('Message', item.get('EventData', 'Windows Event Log entry'))[:200]

        # Linux
        if tool_name == 'linux_pslist':
            return item.get('Exe', item.get('Cmdline', 'Process started'))

        if tool_name == 'linux_netstat':
            return f"Connection from {item.get('LocalAddress', 'Unknown')}"

        return "Event recorded"

    def _extract_relevant_details(self, tool_name: str, item: Dict[str, Any]) -> Dict[str, Any]:
        """Extract relevant details from item based on tool type"""
        details = {}

        # Common fields
        common_fields = ['Computer', 'User', 'UserName', 'TargetUserName', 'SubjectUserName',
                        'IpAddress', 'ProcessName', 'Path', 'FullPath', 'Hash', 'SHA1', 'MD5']

        for field in common_fields:
            if field in item:
                details[field.lower()] = item[field]

        # Tool-specific fields
        if tool_name == 'netstat':
            for field in ['Laddr', 'Lport', 'Raddr', 'Rport', 'Status', 'Pid', 'Name']:
                if field in item:
                    details[field.lower()] = item[field]

        elif tool_name == 'scheduled_tasks':
            for field in ['ospath', 'ExpandedCommand', 'Arguments', 'UserID', 'UserId',
                         'Command', 'TaskName', 'RunLevel', 'LogonType', 'StateChange',
                         'RegistrationTime', 'StartBoundary']:
                if field in item:
                    details[field.lower()] = item[field]

        elif tool_name in ['amcache', 'userassist', 'shimcache', 'prefetch', 'bam']:
            for field in ['RunCount', 'TimesExecuted', 'Count', 'Executed', 'Size', 'FileSize']:
                if field in item:
                    details[field.lower()] = item[field]

        elif tool_name == 'windows_eventlogs_rdp_auth':
            # RDP Auth specific fields
            for field in ['EventID', 'Id', 'Description', 'Message', 'Computer', 'ComputerName',
                         'UserName', 'TargetUserName', 'SubjectUserName', 'LogonType',
                         'SourceIP', 'IpAddress', 'WorkstationName', 'Channel', 'Level']:
                if field in item:
                    details[field.lower()] = item[field]

        elif tool_name.startswith('windows_eventlogs_'):
            for field in ['EventID', 'Id', 'Channel', 'Level', 'Provider', 'Keywords']:
                if field in item:
                    details[field.lower()] = item[field]

        elif tool_name == 'linux_pslist':
            for field in ['Pid', 'PPid', 'Cmdline', 'Exe']:
                if field in item:
                    details[field.lower()] = item[field]

        return details

    def build_timeline(self, analysis_results: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Build timeline from analysis results

        Args:
            analysis_results: Analysis results containing data from various tools

        Returns:
            List of timeline events sorted by timestamp
        """
        # Clear previous events
        self.timeline_events = []

        # Extract events from each tool
        for tool_name, tool_data in analysis_results.items():
            # Skip non-data fields
            if tool_name in ['ai_analysis', 'client_info', 'high_risk_processes',
                            'process_tree', 'analysis_info', 'timeline']:
                continue

            logger.info(f"Processing timeline events from: {tool_name}")
            self.add_events_from_tool(tool_name, tool_data)

        # Sort events by timestamp (newest first)
        self.timeline_events.sort(key=lambda x: x['timestamp_unix'], reverse=True)

        logger.info(f"Total timeline events created: {len(self.timeline_events)}")

        return self.timeline_events

    def save_timeline(self, timeline_events: Optional[List[Dict[str, Any]]] = None) -> str:
        """
        Save timeline to JSON file

        Args:
            timeline_events: Timeline events to save (uses self.timeline_events if not provided)

        Returns:
            Path to saved timeline file
        """
        events = timeline_events or self.timeline_events

        timeline_data = {
            'client_id': self.client_id,
            'generated_at': datetime.now().isoformat(),
            'total_events': len(events),
            'events': events,
            'summary': {
                'earliest_event': events[-1]['timestamp'] if events else None,
                'latest_event': events[0]['timestamp'] if events else None,
                'event_types': list(set(e['event_type'] for e in events)),
                'tools_used': list(set(e['tool_name'] for e in events)),
            }
        }

        # Save timeline file
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        filename = f"timeline_{self.client_id}_{timestamp}.json"
        filepath = self.output_dir / filename

        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(timeline_data, f, indent=2, ensure_ascii=False)

        logger.info(f"Timeline saved to: {filepath}")
        return str(filepath)


def create_timeline(client_id: str, analysis_results: Dict[str, Any],
                   output_dir: str = "triage_results") -> Dict[str, Any]:
    """
    Convenience function to create and save timeline

    Args:
        client_id: Velociraptor client ID
        analysis_results: Analysis results
        output_dir: Output directory for timeline file

    Returns:
        Dictionary containing timeline data and file path
    """
    builder = TimelineBuilder(client_id, output_dir)
    timeline_events = builder.build_timeline(analysis_results)
    timeline_file = builder.save_timeline(timeline_events)

    return {
        'timeline_events': timeline_events,
        'timeline_file': timeline_file,
        'total_events': len(timeline_events)
    }
