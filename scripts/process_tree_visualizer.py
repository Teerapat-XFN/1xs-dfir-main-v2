#!/usr/bin/env python3
"""
Process Tree Visualizer
Parses raw pslist data and displays it as a hierarchical process tree.
"""

import argparse
import json
import re
from typing import Dict, List, Set, Optional, Tuple
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class Process:
    """Represents a process with its metadata"""
    pid: int
    ppid: int
    name: str
    offset: Optional[str] = None
    threads: Optional[int] = None
    handles: Optional[int] = None
    session: Optional[int] = None
    wow64: Optional[bool] = None
    create_time: Optional[str] = None
    exit_time: Optional[str] = None
    children: List['Process'] = field(default_factory=list)
    
    def __str__(self):
        return f"{self.name} (PID: {self.pid}, PPID: {self.ppid})"


class ProcessTreeBuilder:
    """Builds a process tree from pslist data"""
    
    def __init__(self):
        self.processes: Dict[int, Process] = {}
        self.orphans: List[Process] = []
        
    def parse_volatility_text(self, content: str) -> List[Process]:
        """Parse Volatility text output format"""
        processes = []
        lines = content.strip().split('\n')
        
        # Skip header lines
        data_lines = []
        for i, line in enumerate(lines):
            if 'PID' in line and 'PPID' in line and 'ImageFileName' in line:
                # Found header, data starts from next line
                data_lines = lines[i+1:]
                break
        
        if not data_lines:
            # Try to find data without header
            data_lines = [line for line in lines if line.strip() and not line.startswith('#')]
        
        for line in data_lines:
            if not line.strip():
                continue
                
            # Parse different possible formats
            process = self._parse_process_line(line)
            if process:
                processes.append(process)
                self.processes[process.pid] = process
        
        return processes
    
    def _parse_process_line(self, line: str) -> Optional[Process]:
        """Parse a single process line from various formats"""
        line = line.strip()
        if not line:
            return None
            
        # Try different regex patterns for different output formats
        patterns = [
            # Standard Volatility format: Offset(V) Name PID PPID Thds Hnds Sess Wow64 Start Exit
            r'(0x[0-9a-fA-F]+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(.+?)(?:\s+(.+))?$',
            # Simplified format: PID PPID Name
            r'(\d+)\s+(\d+)\s+(.+)',
            # CSV-like format
            r'([^,]+),\s*([^,]+),\s*([^,]+)(?:,\s*(.+))?',
            # Space-separated with quotes
            r'"?([^"]+)"?\s+"?([^"]+)"?\s+"?([^"]+)"?(?:\s+"?(.+?)"?)?'
        ]
        
        for i, pattern in enumerate(patterns):
            match = re.match(pattern, line)
            if match:
                return self._create_process_from_match(match, i)
        
        return None
    
    def _create_process_from_match(self, match, pattern_index: int) -> Process:
        """Create Process object from regex match"""
        groups = match.groups()
        
        if pattern_index == 0:
            # Full Volatility format: Offset Name PID PPID Thds Hnds Sess Wow64 Start Exit
            offset, name, pid, ppid = groups[0], groups[1], int(groups[2]), int(groups[3])
            threads = int(groups[4]) if len(groups) > 4 and groups[4] else None
            handles = int(groups[5]) if len(groups) > 5 and groups[5] else None
            session_str = groups[6] if len(groups) > 6 and groups[6] else None
            session = None if session_str == '------' else int(session_str) if session_str and session_str.isdigit() else None
            wow64 = groups[7] == '1' if len(groups) > 7 and groups[7] and groups[7].isdigit() else None
            create_time = groups[8] if len(groups) > 8 and groups[8] else None
            exit_time = groups[9] if len(groups) > 9 and groups[9] else None
            
            return Process(
                pid=pid, ppid=ppid, name=name, offset=offset,
                threads=threads, handles=handles, session=session,
                wow64=wow64, create_time=create_time, exit_time=exit_time
            )
        else:
            # Simple format: PID PPID Name or variations
            try:
                pid = int(groups[0])
                ppid = int(groups[1])
                name = groups[2]
                return Process(pid=pid, ppid=ppid, name=name)
            except (ValueError, IndexError):
                # Try alternate order
                try:
                    name = groups[0]
                    pid = int(groups[1])
                    ppid = int(groups[2])
                    return Process(pid=pid, ppid=ppid, name=name)
                except (ValueError, IndexError):
                    return None
    
    def parse_json(self, content: str) -> List[Process]:
        """Parse JSON format process data"""
        try:
            data = json.loads(content)
            processes = []
            
            if isinstance(data, list):
                for item in data:
                    process = self._create_process_from_dict(item)
                    if process:
                        processes.append(process)
                        self.processes[process.pid] = process
            elif isinstance(data, dict):
                process = self._create_process_from_dict(data)
                if process:
                    processes.append(process)
                    self.processes[process.pid] = process
                    
            return processes
        except json.JSONDecodeError:
            return []
    
    def _create_process_from_dict(self, data: dict) -> Optional[Process]:
        """Create Process object from dictionary data"""
        try:
            # Handle different JSON key formats
            pid_keys = ['PID', 'pid', 'ProcessId', 'UniqueProcessId']
            ppid_keys = ['PPID', 'ppid', 'ParentPID', 'InheritedFromUniqueProcessId']
            name_keys = ['ImageFileName', 'Name', 'name', 'ProcessName']
            
            pid = None
            for key in pid_keys:
                if key in data:
                    pid = int(data[key])
                    break
            
            ppid = None
            for key in ppid_keys:
                if key in data:
                    ppid = int(data[key])
                    break
            
            name = None
            for key in name_keys:
                if key in data:
                    name = str(data[key])
                    break
                    
            if pid is None or ppid is None or name is None:
                return None
                
            return Process(
                pid=pid,
                ppid=ppid,
                name=name,
                offset=data.get('Offset', data.get('offset')),
                threads=data.get('Threads', data.get('threads')),
                handles=data.get('Handles', data.get('handles')),
                session=data.get('Session', data.get('session')),
                wow64=data.get('Wow64', data.get('wow64')),
                create_time=data.get('CreateTime', data.get('create_time')),
                exit_time=data.get('ExitTime', data.get('exit_time'))
            )
        except (ValueError, KeyError, TypeError):
            return None
    
    def build_tree(self) -> List[Process]:
        """Build the process tree structure"""
        roots = []
        
        # Build parent-child relationships
        for process in self.processes.values():
            parent = self.processes.get(process.ppid)
            if parent:
                parent.children.append(process)
            else:
                # No parent found, this is either a root process or orphan
                if process.ppid == 0 or process.ppid == process.pid:
                    roots.append(process)
                else:
                    self.orphans.append(process)
        
        # Sort children by PID for consistent output
        for process in self.processes.values():
            process.children.sort(key=lambda p: p.pid)
            
        roots.sort(key=lambda p: p.pid)
        return roots
    
    def print_tree(self, roots: List[Process], show_details: bool = False, 
                   max_depth: Optional[int] = None):
        """Print the process tree"""
        print("Process Tree:")
        print("=" * 50)
        
        for root in roots:
            self._print_process_recursive(root, "", True, show_details, 0, max_depth)
        
        if self.orphans:
            print("\nOrphan Processes (parent not found):")
            print("-" * 30)
            for orphan in sorted(self.orphans, key=lambda p: p.pid):
                self._print_process_info(orphan, show_details)
    
    def _print_process_recursive(self, process: Process, prefix: str, 
                               is_last: bool, show_details: bool, 
                               depth: int, max_depth: Optional[int]):
        """Recursively print process and its children"""
        if max_depth is not None and depth > max_depth:
            return
            
        # Print current process
        connector = "└── " if is_last else "├── "
        print(f"{prefix}{connector}{self._format_process(process, show_details)}")
        
        # Print children
        if process.children:
            new_prefix = prefix + ("    " if is_last else "│   ")
            for i, child in enumerate(process.children):
                is_child_last = (i == len(process.children) - 1)
                self._print_process_recursive(
                    child, new_prefix, is_child_last, show_details, depth + 1, max_depth
                )
    
    def _format_process(self, process: Process, show_details: bool) -> str:
        """Format process information for display"""
        base_info = f"{process.name} (PID: {process.pid})"
        
        if not show_details:
            return base_info
        
        details = []
        if process.ppid != 0:
            details.append(f"PPID: {process.ppid}")
        if process.threads:
            details.append(f"Threads: {process.threads}")
        if process.handles:
            details.append(f"Handles: {process.handles}")
        if process.session is not None:
            details.append(f"Session: {process.session}")
        if process.create_time:
            details.append(f"Started: {process.create_time}")
            
        if details:
            return f"{base_info} [{', '.join(details)}]"
        return base_info
    
    def _print_process_info(self, process: Process, show_details: bool):
        """Print information for a single process"""
        print(f"  • {self._format_process(process, show_details)}")


def main():
    parser = argparse.ArgumentParser(
        description="Parse pslist data and display as process tree",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  # Parse from file
  python process_tree_visualizer.py -f pslist_output.txt
  
  # Parse from stdin with details
  cat pslist.json | python process_tree_visualizer.py --details
  
  # Limit tree depth
  python process_tree_visualizer.py -f data.txt --max-depth 3
        """
    )
    
    parser.add_argument('-f', '--file', type=str, 
                       help='Input file containing pslist data')
    parser.add_argument('--format', choices=['auto', 'text', 'json'], 
                       default='auto',
                       help='Input format (default: auto-detect)')
    parser.add_argument('--details', action='store_true',
                       help='Show detailed process information')
    parser.add_argument('--max-depth', type=int,
                       help='Maximum tree depth to display')
    
    args = parser.parse_args()
    
    # Read input data
    if args.file:
        if not Path(args.file).exists():
            print(f"Error: File '{args.file}' not found")
            return 1
        with open(args.file, 'r', encoding='utf-8') as f:
            content = f.read()
    else:
        # Read from stdin
        import sys
        content = sys.stdin.read()
    
    if not content.strip():
        print("Error: No input data provided")
        return 1
    
    # Build process tree
    builder = ProcessTreeBuilder()
    
    # Parse based on format
    if args.format == 'json' or (args.format == 'auto' and content.strip().startswith('{')):
        processes = builder.parse_json(content)
    else:
        processes = builder.parse_volatility_text(content)
    
    if not processes:
        print("Error: No processes could be parsed from input data")
        return 1
    
    # Build and display tree
    roots = builder.build_tree()
    builder.print_tree(roots, args.details, args.max_depth)
    
    # Print summary
    print(f"\nSummary: {len(processes)} processes, {len(roots)} root processes, {len(builder.orphans)} orphans")
    
    return 0


if __name__ == "__main__":
    exit(main())