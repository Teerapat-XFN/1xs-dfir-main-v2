# Process Tree Visualization Guide

## Overview
Process Tree Visualization ถูกรวมเข้าไปใน Velociraptor Agent แล้ว! เมื่อคุณรัน forensic analysis ที่มี `pslist` tool ระบบจะสร้าง process tree visualization โดยอัตโนมัติ

## การใช้งาน

### 1. การรัน Analysis ปกติ
```bash
# รันการวิเคราะห์ที่รวม pslist
python3 velociraptor_agent.py
```

เมื่อ analysis รัน pslist tool ระบบจะ:
- ✅ สร้าง Process Tree จาก raw pslist data
- ✅ แสดงผลในคอนโซลพร้อม color coding
- ✅ บันทึกเป็นไฟล์ HTML สำหรับดูแบบ interactive
- ✅ วิเคราะห์หา suspicious processes
- ✅ แสดง alerts และคำแนะนำ

### 2. Output ที่ได้รับ

#### Console Output
```
🌳 PROCESS TREE ANALYSIS SUMMARY
============================================================
📊 Total Processes: 60
🌿 Root Processes: 9
🔐 Elevated Processes: 49
✅ Trusted Processes: 58
❌ Untrusted Processes: 1
⚠️  Suspicious Processes: 2
👥 Unique Users: 6
📄 HTML Report: process_tree_CLIENT001_20250904_110635.html
============================================================

Process Tree:
================================================================================
└── System (PID: 4, User: NT AUTHORITY\SYSTEM) [ELEVATED]
    └── smss.exe (PID: 256, User: NT AUTHORITY\SYSTEM) [ELEVATED] [TRUSTED]
        ├── services.exe (PID: 548) [ELEVATED] [TRUSTED]
        │   ├── svchost.exe (PID: 640) [ELEVATED] [TRUSTED]
        │   └── svchost.exe (PID: 696) [ELEVATED] [TRUSTED]
        └── explorer.exe (PID: 2344) [ELEVATED] [TRUSTED]
            ├── msedge.exe (PID: 3924) [ELEVATED] [TRUSTED]
            └── sysinfo.exe (PID: 1900) [ELEVATED] [UNTRUSTED] ⚠️
```

#### Alerts System
```
🚨 PROCESS TREE ALERTS:
  ⚠️ Found 1 untrusted processes
  🚨 Found 2 suspicious processes
    - sysinfo.exe (PID: 1900) - Untrusted or unusual location
    - backdoor.exe (PID: 5678) - Unusual location
  ⚠️ High elevated processes ratio: 89.5%
```

### 3. ไฟล์ที่ถูกสร้าง

#### HTML Report
ไฟล์ HTML interactive จะถูกบันทึกอัตโนมัติ:
- **Format**: `process_tree_{CLIENT_ID}_{TIMESTAMP}.html`
- **ตัวอย่าง**: `process_tree_CLIENT001_20250904_110635.html`
- **Features**:
  - Tree structure แบบ interactive
  - Color coding สำหรับ trusted/untrusted/elevated
  - Command line details
  - Executable paths
  - Click-to-expand functionality

#### Log Files
- **Analysis log**: `velociraptor_agent_debug.log`
- **ประกอบด้วย**: Process tree generation steps, errors, warnings

## Features

### 🎯 Process Tree Visualization
- **Hierarchical Structure**: แสดง parent-child relationships
- **Color Coding**: 
  - 🟢 Trusted processes
  - 🔴 Untrusted processes  
  - 🟡 Elevated privileges
- **Details**: Command line, executable path, usernames

### 🔍 Security Analysis
- **Suspicious Process Detection**:
  - Untrusted Authenticode signatures
  - Processes running from unusual locations (`C:\Users\`, `C:\Temp\`, etc.)
  - Elevated processes with suspicious patterns
- **Statistics**:
  - Total/Root/Elevated process counts
  - Trusted vs Untrusted ratios
  - Unique user accounts

### 📊 Alert System
- **Real-time Alerts**: แสดง alerts ทันทีระหว่าง analysis
- **Risk Levels**: จัดระดับความเสี่ยงของแต่ละ process
- **Recommendations**: คำแนะนำการดำเนินการต่อไป

### 💾 Multiple Output Formats
- **Text**: สำหรับ console และ logging
- **HTML**: สำหรับ interactive viewing
- **JSON**: สำหรับ API integration

## การ Customize

### ปรับ Console Output Length
```python
# ใน velociraptor_agent.py
process_tree_integration = integrate_process_tree_with_pslist_result(
    pslist_result, 
    client_id,
    max_console_length=5000  # เพิ่มความยาว output
)
```

### เปลี่ยน HTML Filename Pattern
```python
# ใน process_tree_integration.py
filename = f"my_custom_tree_{client_id}_{timestamp}"
```

## Troubleshooting

### ❌ "Process tree generation failed"
**สาเหตุ**: pslist data format ไม่ถูกต้อง
**แก้ไข**: ตรวจสอบว่า pslist tool ทำงานปกติและมี content data

### ⚠️ "No processes parsed"
**สาเหตุ**: JSON parsing error
**แก้ไข**: ตรวจสอบ log files สำหรับ JSON format errors

### 📁 "HTML file not saved"
**สาเหตุ**: Permission issues
**แก้ไข**: ตรวจสอบ write permissions ในไดเรกทอรี

## Advanced Usage

### Manual Process Tree Generation
```python
from process_tree import create_process_tree_from_pslist, analyze_process_tree

# สร้าง tree
tree_text = create_process_tree_from_pslist(pslist_data, 'text')
tree_html = create_process_tree_from_pslist(pslist_data, 'html')

# วิเคราะห์
analysis = analyze_process_tree(pslist_data)
```

### Custom Integration
```python
from process_tree_integration import integrate_process_tree_with_pslist_result

result = integrate_process_tree_with_pslist_result(
    pslist_data,
    "CUSTOM_CLIENT",
    save_html=True,
    display_in_console=False,  # ไม่แสดงใน console
    max_console_length=1000
)
```

## Security Considerations

### Process Analysis Patterns
ระบบตรวจจับ patterns ต่อไปนี้:

1. **Untrusted Executables**:
   - Authenticode signature = "untrusted"
   - Missing or invalid signatures

2. **Unusual Locations**:
   - `C:\Users\*\Downloads\*`
   - `C:\Temp\*`
   - `C:\Windows\Temp\*`
   - User profile directories

3. **Privilege Escalation**:
   - High percentage of elevated processes
   - Unusual elevation patterns

4. **Suspicious Behavior**:
   - Processes with suspicious command line arguments
   - Parent-child relationships ที่ผิดปกติ

### Best Practices

1. **Review HTML Reports**: ใช้ HTML reports สำหรับ detailed analysis
2. **Check Alerts**: ให้ความสำคัญกับ process tree alerts
3. **Cross-Reference**: เปรียบเทียบกับ baseline ของระบบ
4. **Document Findings**: บันทึก suspicious processes สำหรับการตรวจสอบต่อไป

## Integration Status

✅ **Fully Integrated** - Process tree visualization รัน automatically เมื่อ pslist tool ถูกใช้ใน forensic analysis

✅ **Production Ready** - ทดสอบแล้วกับข้อมูล pslist จริง

✅ **Cross-Platform Compatible** - ทำงานได้กับ Windows pslist data

---

สำหรับข้อมูลเพิ่มเติมหรือการ troubleshooting กรุณาตรวจสอบ log files หรือติดต่อผู้พัฒนา