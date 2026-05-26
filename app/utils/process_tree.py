#!/usr/bin/env python3
"""
Process Tree Visualization Module
สำหรับแปลงข้อมูล pslist จาก Velociraptor ให้เป็น Process Tree
"""

import json
from typing import Dict, List, Any, Optional
from dataclasses import dataclass
from collections import defaultdict

@dataclass
class ProcessInfo:
    """Class สำหรับเก็บข้อมูล process"""
    pid: int
    ppid: int
    name: str
    exe: str
    command_line: str
    username: str
    token_elevated: bool
    authenticode_trusted: Optional[str]
    children: List['ProcessInfo'] = None
    
    def __post_init__(self):
        if self.children is None:
            self.children = []

class ProcessTree:
    """Class สำหรับสร้างและจัดการ Process Tree"""
    
    def __init__(self):
        self.processes: Dict[int, ProcessInfo] = {}
        self.roots: List[ProcessInfo] = []
    
    def parse_pslist_data(self, pslist_result) -> None:
        """
        แปลงข้อมูล pslist result จาก Velociraptor เป็น ProcessInfo objects
        รองรับหลาย format:
        - list ของ process dicts (จาก json.loads ของ MCP result)
        - dict ที่มี 'content' key (MCP raw format)
        - string ที่เป็น JSON
        """
        if not pslist_result:
            raise ValueError("pslist_result is None or empty")

        # Handle JSON string
        if isinstance(pslist_result, str):
            try:
                pslist_result = json.loads(pslist_result)
            except json.JSONDecodeError:
                raise ValueError(f"pslist_result is a string but not valid JSON")

        process_items = []

        if isinstance(pslist_result, list):
            # Direct list of process dicts (most common case after json.loads)
            process_items = pslist_result
        elif isinstance(pslist_result, dict) and 'content' in pslist_result:
            # MCP raw format: {"content": [{"text": "..."}, ...]}
            for content_item in pslist_result['content']:
                try:
                    if isinstance(content_item, dict) and 'text' in content_item:
                        process_text = content_item['text']
                    elif hasattr(content_item, 'text'):
                        process_text = content_item.text
                    else:
                        continue

                    parsed = json.loads(process_text)
                    if isinstance(parsed, list):
                        process_items.extend(parsed)
                    elif isinstance(parsed, dict):
                        process_items.append(parsed)
                except (json.JSONDecodeError, AttributeError):
                    continue
        else:
            raise ValueError(f"Unsupported pslist_result format: {type(pslist_result)}")

        # Parse each process entry into ProcessInfo
        for process_data in process_items:
            try:
                if not isinstance(process_data, dict):
                    continue
                process_info = ProcessInfo(
                    pid=process_data.get('Pid', 0),
                    ppid=process_data.get('Ppid', 0),
                    name=process_data.get('Name', ''),
                    exe=process_data.get('Exe', ''),
                    command_line=process_data.get('CommandLine', ''),
                    username=process_data.get('Username', ''),
                    token_elevated=process_data.get('TokenIsElevated', False),
                    authenticode_trusted=process_data.get('Authenticode.Trusted')
                )
                self.processes[process_info.pid] = process_info
            except (KeyError, AttributeError):
                continue
    
    def build_tree(self) -> None:
        """
        สร้าง Process Tree โดยการเชื่อม parent-child relationships
        """
        # สร้าง mapping ของ children
        children_map = defaultdict(list)
        
        for pid, process in self.processes.items():
            if process.ppid == 0 or process.ppid not in self.processes:
                # Root process (no parent or parent not found)
                self.roots.append(process)
            else:
                # Add to parent's children
                children_map[process.ppid].append(process)
        
        # กำหนด children ให้แต่ละ process
        for pid, process in self.processes.items():
            process.children = children_map.get(pid, [])
            # เรียง children ตาม PID
            process.children.sort(key=lambda x: x.pid)
        
        # เรียง roots ตาม PID
        self.roots.sort(key=lambda x: x.pid)
    
    def print_tree(self, output_format: str = 'text') -> str:
        """
        แสดง Process Tree ในรูปแบบต่างๆ
        
        Args:
            output_format: 'text', 'json', 'html'
        """
        if output_format == 'text':
            return self._print_text_tree()
        elif output_format == 'json':
            return self._print_json_tree()
        elif output_format == 'html':
            return self._print_html_tree()
        else:
            raise ValueError(f"Unsupported output format: {output_format}")
    
    def _print_text_tree(self) -> str:
        """แสดง Process Tree ในรูปแบบ text"""
        result = []
        result.append("Process Tree:")
        result.append("=" * 80)
        
        for root in self.roots:
            self._print_process_text(root, "", True, result)
        
        return "\n".join(result)
    
    def _print_process_text(self, process: ProcessInfo, prefix: str, is_last: bool, result: List[str]):
        """Helper function สำหรับพิมพ์ process แบบ text tree"""
        # กำหนดสัญลักษณ์สำหรับ tree structure
        connector = "└── " if is_last else "├── "
        
        # สร้างข้อมูล process
        elevated_marker = " [ELEVATED]" if process.token_elevated else ""
        trusted_marker = f" [{process.authenticode_trusted.upper()}]" if process.authenticode_trusted else ""
        
        process_line = (
            f"{prefix}{connector}{process.name} "
            f"(PID: {process.pid}, User: {process.username})"
            f"{elevated_marker}{trusted_marker}"
        )
        
        result.append(process_line)
        
        # แสดง command line ถ้ามี
        if process.command_line and process.command_line.strip():
            cmd_prefix = "    " if is_last else "│   "
            result.append(f"{prefix}{cmd_prefix}Command: {process.command_line}")
        
        # แสดง executable path ถ้ามีและแตกต่างจาก name
        if process.exe and process.exe.strip() and process.exe not in process.name:
            exe_prefix = "    " if is_last else "│   "
            result.append(f"{prefix}{exe_prefix}Executable: {process.exe}")
        
        # แสดง children
        children = process.children
        for i, child in enumerate(children):
            is_last_child = (i == len(children) - 1)
            child_prefix = prefix + ("    " if is_last else "│   ")
            self._print_process_text(child, child_prefix, is_last_child, result)
    
    def _print_json_tree(self) -> str:
        """แสดง Process Tree ในรูปแบบ JSON"""
        def process_to_dict(process: ProcessInfo) -> Dict[str, Any]:
            return {
                "pid": process.pid,
                "ppid": process.ppid,
                "name": process.name,
                "exe": process.exe,
                "command_line": process.command_line,
                "username": process.username,
                "token_elevated": process.token_elevated,
                "authenticode_trusted": process.authenticode_trusted,
                "children": [process_to_dict(child) for child in process.children]
            }
        
        tree_data = {
            "process_tree": [process_to_dict(root) for root in self.roots],
            "total_processes": len(self.processes),
            "root_processes": len(self.roots)
        }
        
        return json.dumps(tree_data, indent=2, ensure_ascii=False)
    
    def _print_html_tree(self) -> str:
        """แสดง Process Tree ในรูปแบบ HTML"""
        html = """
<!DOCTYPE html>
<html>
<head>
    <title>Process Tree</title>
    <style>
        body { font-family: 'Courier New', monospace; margin: 20px; }
        .process-tree { background: #f5f5f5; padding: 20px; border-radius: 5px; }
        .process { margin: 2px 0; }
        .process-name { font-weight: bold; color: #2c3e50; }
        .process-info { color: #7f8c8d; font-size: 0.9em; }
        .elevated { color: #e74c3c; font-weight: bold; }
        .trusted { color: #27ae60; }
        .untrusted { color: #e67e22; }
        .command { color: #8e44ad; font-style: italic; margin-left: 20px; }
        .exe-path { color: #34495e; margin-left: 20px; }
        ul { list-style-type: none; padding-left: 20px; }
        li { margin: 5px 0; }
    </style>
</head>
<body>
    <h1>Process Tree Visualization</h1>
    <div class="process-tree">
"""
        
        def process_to_html(process: ProcessInfo) -> str:
            elevated_class = "elevated" if process.token_elevated else ""
            trusted_class = ""
            if process.authenticode_trusted:
                trusted_class = "trusted" if process.authenticode_trusted == "trusted" else "untrusted"
            
            html_content = f"""
        <li>
            <div class="process">
                <span class="process-name">{process.name}</span>
                <span class="process-info">
                    (PID: {process.pid}, User: {process.username})
                </span>
                {f'<span class="{elevated_class}"> [ELEVATED]</span>' if process.token_elevated else ''}
                {f'<span class="{trusted_class}"> [{process.authenticode_trusted.upper()}]</span>' if process.authenticode_trusted else ''}
            </div>
"""
            
            if process.command_line and process.command_line.strip():
                html_content += f'            <div class="command">Command: {process.command_line}</div>\n'
            
            if process.exe and process.exe.strip() and process.exe not in process.name:
                html_content += f'            <div class="exe-path">Executable: {process.exe}</div>\n'
            
            if process.children:
                html_content += "            <ul>\n"
                for child in process.children:
                    html_content += process_to_html(child)
                html_content += "            </ul>\n"
            
            html_content += "        </li>\n"
            return html_content
        
        html += "        <ul>\n"
        for root in self.roots:
            html += process_to_html(root)
        html += "        </ul>\n"
        
        html += """
    </div>
    <div style="margin-top: 20px; color: #7f8c8d;">
        <p>Total Processes: """ + str(len(self.processes)) + """</p>
        <p>Root Processes: """ + str(len(self.roots)) + """</p>
    </div>
</body>
</html>
"""
        return html
    
    def get_process_statistics(self) -> Dict[str, Any]:
        """ได้สถิติของ processes"""
        elevated_count = sum(1 for p in self.processes.values() if p.token_elevated)
        trusted_count = sum(1 for p in self.processes.values() if p.authenticode_trusted == "trusted")
        untrusted_count = sum(1 for p in self.processes.values() if p.authenticode_trusted == "untrusted")
        
        # นับ users
        users = set(p.username for p in self.processes.values())
        
        # นับ process names
        process_names = {}
        for p in self.processes.values():
            process_names[p.name] = process_names.get(p.name, 0) + 1
        
        return {
            "total_processes": len(self.processes),
            "root_processes": len(self.roots),
            "elevated_processes": elevated_count,
            "trusted_processes": trusted_count,
            "untrusted_processes": untrusted_count,
            "unique_users": len(users),
            "users": list(users),
            "process_counts": dict(sorted(process_names.items(), key=lambda x: x[1], reverse=True))
        }

def create_process_tree_from_pslist(pslist_result, output_format: str = 'text') -> str:
    """
    Convenience function สำหรับสร้าง process tree จาก pslist result
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist
        output_format: รูปแบบ output ('text', 'json', 'html')
    
    Returns:
        Process tree ในรูปแบบที่ระบุ
    """
    tree = ProcessTree()
    tree.parse_pslist_data(pslist_result)
    tree.build_tree()
    return tree.print_tree(output_format)

def analyze_process_tree(pslist_result) -> Dict[str, Any]:
    """
    วิเคราะห์ process tree และให้สถิติ
    
    Args:
        pslist_result: ผลลัพธ์จาก Velociraptor pslist
    
    Returns:
        สถิติและข้อมูลการวิเคราะห์
    """
    tree = ProcessTree()
    tree.parse_pslist_data(pslist_result)
    tree.build_tree()
    
    stats = tree.get_process_statistics()
    
    # เพิ่มการวิเคราะห์เพิ่มเติม
    suspicious_processes = []
    for process in tree.processes.values():
        # ตรวจสอบ processes ที่น่าสงสัย
        if (process.authenticode_trusted == "untrusted" or 
            process.exe.startswith("C:\\Users") or
            process.exe.startswith("C:\\Temp")):
            suspicious_processes.append({
                "pid": process.pid,
                "name": process.name,
                "exe": process.exe,
                "username": process.username,
                "reason": "Untrusted or unusual location"
            })
    
    stats["suspicious_processes"] = suspicious_processes
    stats["process_tree"] = tree.print_tree('text')
    
    return stats

if __name__ == "__main__":
    print("Process Tree Module - No test data available")