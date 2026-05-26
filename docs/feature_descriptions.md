# คำอธิบายคุณลักษณะของระบบ DFIR Web Application

## สารบัญ

1. [Triage Analysis](#1-triage-analysis)
2. [Evidence Collection](#2-evidence-collection)
3. [Notebook](#3-notebook)
4. [File Browser](#4-file-browser)
5. [Artifact Management](#5-artifact-management)

---

## 1. Triage Analysis

### ภาพรวม
Triage Analysis เป็นฟีเจอร์หลักของระบบ DFIR ที่ช่วยให้ผู้ตรวจสอบ (Investigator) สามารถทำการวิเคราะห์เครื่องคอมพิวเตอร์เป้าหมาย (Endpoint) แบบอัตโนมัติผ่าน Velociraptor Server โดยระบบจะส่งคำสั่ง VQL (Velociraptor Query Language) ไปเก็บรวบรวมข้อมูลจาก Velociraptor Agent ที่ติดตั้งอยู่บนเครื่องเป้าหมาย และนำผลลัพธ์กลับมาแสดงผลในรูปแบบที่เข้าใจง่ายบนหน้า Web Application

### การทำงาน
1. ผู้ใช้เลือก Client (เครื่องเป้าหมาย) จากรายการ Hostname ที่ลงทะเบียนอยู่ใน Velociraptor Server
2. ผู้ใช้เลือก Forensic Tools ที่ต้องการใช้ในการวิเคราะห์ โดยสามารถเลือกได้ทั้งเครื่องมือสำหรับ Windows และ Linux
3. ระบบจะส่งคำสั่งไปยัง Velociraptor Server ผ่าน gRPC API เพื่อเรียกใช้ MCP (Model Context Protocol) Tools
4. ผลลัพธ์ที่ได้จะถูกประมวลผลและแสดงผลในรูปแบบตาราง, กราฟ, Process Tree Visualization และ Timeline

### เครื่องมือวิเคราะห์ที่รองรับ

#### Windows Forensic Tools
| เครื่องมือ | คำอธิบาย |
|---|---|
| Process List (PsList) | แสดงรายการ Processes ทั้งหมดที่กำลังทำงานอยู่บนเครื่องเป้าหมาย รวมถึงข้อมูล PID, PPID, ชื่อ Process, Path ของ Executable, Token Elevation Status, ลายเซ็นดิจิทัล (Authenticode) และค่า Hash (MD5, SHA1, SHA256) เพื่อใช้ในการตรวจสอบความถูกต้องของ Process |
| Process Tracker | ติดตาม Processes ด้วย Custom Artifact (Custom.Windows.ProcessTracker.PSList) ซึ่งให้ข้อมูลเพิ่มเติมเกี่ยวกับ Process Lineage |
| Network Statistics (NetStat) | แสดงรายการการเชื่อมต่อเครือข่ายทั้งหมด (TCP/UDP) พร้อมข้อมูล Process ที่เป็นเจ้าของการเชื่อมต่อ, IP Address ต้นทางและปลายทาง, Port, สถานะการเชื่อมต่อ |
| Scheduled Tasks | แสดงรายการ Scheduled Tasks ที่ตั้งค่าไว้ในระบบ เพื่อตรวจหา Persistence Mechanism ที่ผู้โจมตีอาจสร้างขึ้น |
| Installed Programs | แสดงรายการซอฟต์แวร์ทั้งหมดที่ติดตั้งอยู่ในระบบ ดึงข้อมูลจาก Registry (Uninstall Keys) |
| Startup Items | แสดงรายการโปรแกรมที่ตั้งค่าให้เปิดทำงานอัตโนมัติเมื่อบูตเครื่อง เพื่อตรวจหา Persistence Mechanism |
| Execution Evidence (Amcache) | ตรวจสอบ Amcache.hve เพื่อค้นหาหลักฐานการรันโปรแกรม แสดงข้อมูล File Path, SHA1 Hash, Timestamp ของการรันครั้งแรก |
| Execution Evidence (BAM) | ตรวจสอบ Background Activity Moderator (BAM) เพื่อค้นหาหลักฐานการรันโปรแกรมล่าสุด |
| Execution Evidence (UserAssist) | ตรวจสอบ UserAssist Registry Key เพื่อค้นหาหลักฐานโปรแกรมที่ผู้ใช้เปิดใช้งานผ่าน Windows Explorer |
| Execution Evidence (ShimCache) | ตรวจสอบ Application Compatibility Cache (ShimCache) เพื่อค้นหาหลักฐานโปรแกรมที่เคยถูกรันหรือเคยมีอยู่ในระบบ |
| Execution Evidence (Prefetch) | ตรวจสอบ Prefetch Files เพื่อค้นหาหลักฐานการรันโปรแกรม พร้อมจำนวนครั้งที่รัน (Run Count) และเวลาที่รันล่าสุด |

#### Windows Event Log Analysis Tools
| เครื่องมือ | คำอธิบาย |
|---|---|
| Event Logs Cleared | ตรวจหาเหตุการณ์การลบ Event Logs (Event ID 1102, 104) ซึ่งเป็นสัญญาณบ่งชี้การปกปิดร่องรอย (Anti-Forensics) |
| DHCP Events | วิเคราะห์เหตุการณ์ DHCP เพื่อติดตามการเปลี่ยนแปลง IP Address และกิจกรรมเครือข่าย |
| Event Log Files (EVTX) | เข้าถึงและวิเคราะห์ Windows Event Log Files (.evtx) โดยตรง รองรับการกรองด้วย Channel Regex และ Event ID Regex |
| Event Log Hunter (EVTXHunter) | ค้นหาเหตุการณ์เฉพาะข้าม Event Log Files หลายไฟล์ รองรับการค้นหาด้วย IOC Regex, Path Regex, Channel Regex |
| Explicit Logon | วิเคราะห์ Event ID 4648 เพื่อตรวจหาการใช้ Credential แบบ Explicit ซึ่งเป็นสัญญาณของ Lateral Movement |
| Kerberoasting Detection | ตรวจหาเหตุการณ์ที่บ่งชี้การโจมตีแบบ Kerberoasting จาก Event Logs |
| Event Log Modifications | ตรวจหาการแก้ไขการตั้งค่า Event Log Configuration ซึ่งอาจบ่งชี้การปิด Audit Policy |
| PowerShell Module Loading | วิเคราะห์ PowerShell Module Loading Events (Event ID 4103) เพื่อตรวจหา Malicious PowerShell Activity |
| PowerShell Script Execution | วิเคราะห์ PowerShell Script Block Logging (Event ID 4104) เพื่อตรวจสอบ Script ที่ถูกรัน |
| RDP Authentication | วิเคราะห์เหตุการณ์การเชื่อมต่อ Remote Desktop Protocol (RDP) เพื่อตรวจหา Lateral Movement |
| Scheduled Task Events | วิเคราะห์เหตุการณ์ที่เกี่ยวข้องกับ Scheduled Tasks จาก Event Logs เพื่อตรวจหา Persistence |

#### Linux Forensic Tools
| เครื่องมือ | คำอธิบาย |
|---|---|
| Linux Process List | แสดงรายการ Processes ทั้งหมดที่กำลังทำงานอยู่บนเครื่อง Linux เป้าหมาย |
| Linux Services | แสดงรายการ Services (systemd units) ที่ทำงานอยู่ในระบบ |
| Linux Network Statistics | แสดงรายการการเชื่อมต่อเครือข่ายพร้อมข้อมูล Process ที่เกี่ยวข้อง |
| Linux Network Configuration | เก็บรวบรวมไฟล์ Configuration เครือข่าย (DNS, Hosts, IP Forwarding, ARP, UFW Rules) |
| Linux Users | แสดงรายการผู้ใช้ทั้งหมดในระบบ |
| Linux Groups | แสดงรายการกลุ่มผู้ใช้ในระบบ |
| Interactive Users | แสดงเฉพาะผู้ใช้ที่สามารถ Login เข้าระบบได้ (มี Shell ที่ใช้งานได้) |
| Root Users | แสดงผู้ใช้ที่มีสิทธิ์ Root (UID 0) |
| Last User Login | แสดงประวัติการ Login ล่าสุดของผู้ใช้ |
| Command History | เก็บรวบรวมประวัติคำสั่งที่ใช้งานใน Bash Shell (.bash_history) |
| System Config | เก็บรวบรวมการตั้งค่าระบบ (Hostname, Timezone, Kernel Parameters) |
| User Config | เก็บรวบรวมไฟล์ Config ของผู้ใช้ (.bashrc, .profile, .ssh/authorized_keys) |
| PAM Configuration | เก็บรวบรวมการตั้งค่า Pluggable Authentication Modules (PAM) |
| Linux Autoruns | แสดงโปรแกรมที่ตั้งค่าให้เริ่มทำงานอัตโนมัติ (rc.local, init.d, systemd) |
| Crontab | แสดงงาน Scheduled Tasks ที่ตั้งค่าไว้ใน Crontab |
| System Logs | เก็บรวบรวมไฟล์ Log ของระบบจาก /var/log/ |
| APT History | แสดงประวัติการติดตั้ง/ถอนการติดตั้ง Packages ด้วย APT |
| Linux Mounts | แสดงรายการ Mounted Filesystems และ Partitions |
| Debian Packages | แสดงรายการ Packages ที่ติดตั้งในระบบ Debian/Ubuntu (dpkg) |
| RHEL/CentOS Packages | แสดงรายการ Packages ที่ติดตั้งในระบบ RHEL/CentOS (rpm) |
| SuSE Packages | แสดงรายการ Packages ที่ติดตั้งในระบบ SuSE (zypper) |

### ฟีเจอร์เสริม
- **Date Filtering**: รองรับการกรองข้อมูลตามช่วงเวลา (DateAfter/DateBefore, StartDate/EndDate) สำหรับ Event Log Tools
- **Custom Parameters**: รองรับการกำหนดค่าพิเศษ เช่น ChannelRegex, IDRegex, IocRegex สำหรับการค้นหาเฉพาะทาง
- **Process Tree Visualization**: แสดงผล Process Tree แบบกราฟิกเพื่อให้เห็นความสัมพันธ์ระหว่าง Parent-Child Processes รวมถึงการไฮไลต์ High-Risk Processes (Elevated Token + Untrusted Signature หรือ Suspicious Path)
- **Timeline View**: รวบรวมเหตุการณ์จากทุกเครื่องมือที่ใช้วิเคราะห์และจัดเรียงตามลำดับเวลา เพื่อให้เห็นภาพรวมของเหตุการณ์
- **Export Results**: สามารถดาวน์โหลดผลลัพธ์การวิเคราะห์ในรูปแบบ JSON
- **Analytics Dashboard**: แสดงสถิติและกราฟสรุปภาพรวมของผลการวิเคราะห์ ประกอบด้วย Severity Heatmap, Tool Usage Chart, OS Distribution, Analysis Trend Chart และ Findings Timeline

---

## 2. Evidence Collection

### ภาพรวม
Evidence Collection เป็นฟีเจอร์สำหรับการเก็บรวบรวมหลักฐานดิจิทัล (Digital Evidence) จากเครื่องเป้าหมายผ่าน Velociraptor Server แบ่งออกเป็น 2 ประเภทหลัก คือ Memory Collection (การเก็บหน่วยความจำ) และ Disk Collection (การเก็บข้อมูลจาก Disk Forensic Triage)

### 2.1 Memory Collection

#### คำอธิบาย
ฟีเจอร์สำหรับเก็บรวบรวม Memory Dump (ภาพถ่ายหน่วยความจำ) จากเครื่องเป้าหมาย เพื่อนำไปวิเคราะห์หา Malware, Injected Code, Hidden Processes และหลักฐานอื่นที่อยู่ในหน่วยความจำเท่านั้น

#### การทำงาน
1. ผู้ใช้เลือก Client จากรายการ Clients ที่ลงทะเบียนอยู่ใน Velociraptor Server
2. ระบบตรวจจับระบบปฏิบัติการของเครื่องเป้าหมายอัตโนมัติ (Windows หรือ Linux)
3. ระบบส่งคำสั่งผ่าน Velociraptor gRPC API เพื่อเรียกใช้ Artifact ที่เหมาะสม:
   - **Windows**: ใช้ `Windows.Memory.Acquisition` สำหรับ Full Memory Dump ผ่าน WinPMEM Driver
   - **Linux**: ใช้ `Linux.Memory.Acquisition.Avml` สำหรับ Full Memory Dump ผ่าน AVML (Acquire Volatile Memory for Linux)
4. ระบบแสดงสถานะการเก็บรวบรวมแบบ Real-time (PENDING, RUNNING, FINISHED, ERROR)
5. เมื่อเสร็จสิ้น ผู้ใช้สามารถดาวน์โหลดไฟล์ Memory Dump จาก Velociraptor Server ได้

#### ข้อมูลที่แสดง
- **Collection History**: ประวัติการเก็บ Memory Dump ย้อนหลัง 24 ชั่วโมง
- **Flow Status**: สถานะของ Collection Flow (PENDING → RUNNING → FINISHED)
- **File Size**: ขนาดของ Memory Dump ที่เก็บได้
- **Duration**: ระยะเวลาที่ใช้ในการเก็บรวบรวม
- **Download Links**: ลิงก์สำหรับดาวน์โหลด Memory Dump จาก Velociraptor Server

### 2.2 Disk Collection (Forensic Triage Collection)

#### คำอธิบาย
ฟีเจอร์สำหรับเก็บรวบรวม Forensic Triage Artifacts จาก Disk ของเครื่องเป้าหมาย โดยเก็บเฉพาะไฟล์ที่สำคัญสำหรับการวิเคราะห์ทางนิติวิทยาศาสตร์ดิจิทัล (Digital Forensics) โดยไม่จำเป็นต้องทำ Full Disk Image

#### การทำงาน
1. ผู้ใช้เลือก Client จากรายการ Clients ที่ลงทะเบียนอยู่ใน Velociraptor Server
2. ระบบตรวจจับระบบปฏิบัติการอัตโนมัติ (Windows หรือ Linux)
3. ระบบส่งคำสั่งผ่าน Velociraptor gRPC API เพื่อเก็บรวบรวม Forensic Artifacts ที่เหมาะสมตามระบบปฏิบัติการ
4. ระบบแสดงสถานะ Progress ของการเก็บรวบรวมแบบ Real-time พร้อมรายละเอียดของแต่ละ Artifact ที่กำลังเก็บ
5. เมื่อเสร็จสิ้น ผู้ใช้สามารถดาวน์โหลดผลลัพธ์จาก Velociraptor Server

#### ข้อมูลที่เก็บรวบรวม
- **Collection History**: ประวัติการเก็บ Forensic Triage ย้อนหลัง 24 ชั่วโมง
- **Collection Progress**: แสดงความคืบหน้าของการเก็บรวบรวมแบบ Real-time
- **Download**: ดาวน์โหลดผลลัพธ์ของการเก็บรวบรวมในรูปแบบไฟล์ ZIP

---

## 3. Notebook

### ภาพรวม
Notebook เป็นฟีเจอร์สำหรับจัดการ Velociraptor Notebooks ซึ่งเป็นเอกสารแบบ Interactive ที่สามารถรวม Markdown Text และ VQL Queries ไว้ในที่เดียวกัน ใช้สำหรับบันทึกขั้นตอนการวิเคราะห์, สร้าง VQL Query เพื่อค้นหาข้อมูลเพิ่มเติม และแชร์ผลการวิเคราะห์ระหว่างทีม โดยระบบจะสื่อสารกับ Velociraptor Server ผ่าน gRPC API เพื่อจัดการ Notebooks และส่งคำสั่ง VQL ไปประมวลผลบน Server โดยตรง

### การทำงาน

#### 3.1 การจัดการ Notebooks
- **แสดงรายการ Notebooks**: ดึงรายการ Notebooks ทั้งหมดจาก Velociraptor Server และเก็บข้อมูลในฐานข้อมูลท้องถิ่น (SQLite) เพื่อให้ค้นหาและจัดการได้รวดเร็ว
- **สร้าง Notebook ใหม่**: สร้าง Notebook ใหม่บน Velociraptor Server โดยกำหนดชื่อ, คำอธิบาย, ประเภท (Global, Collection, Hunt) และผู้ร่วมงาน (Collaborators)
- **ดูรายละเอียด Notebook**: แสดง Cells ทั้งหมดภายใน Notebook พร้อมผลลัพธ์ที่ประมวลผลแล้ว (Rendered Output)
- **ลบ Notebook**: ลบ Notebook ออกจาก Velociraptor Server และฐานข้อมูลท้องถิ่น

#### 3.2 การจัดการ Cells
- **เพิ่ม Cell**: สร้าง Cell ใหม่ในรูปแบบ Markdown (ข้อความ) หรือ VQL (Query) ระบบจะส่งคำสั่งไปยัง Velociraptor Server เพื่อสร้าง Cell และประมวลผล
- **ลบ Cell**: ลบ Cell ออกจาก Notebook บน Velociraptor Server
- **ดูผลลัพธ์**: แสดงผลลัพธ์ของ VQL Cell ในรูปแบบตาราง HTML ที่ผ่านการ Sanitize เพื่อความปลอดภัย (ป้องกัน XSS)

#### 3.3 ฟีเจอร์เพิ่มเติม
- **ค้นหา Notebooks**: ค้นหา Notebooks ด้วยชื่อหรือเนื้อหาภายใน Cells
- **Export**: ส่งออก Notebook เป็นไฟล์ HTML สำหรับแชร์หรือเก็บเป็นหลักฐาน
- **ประเภท Notebook**: รองรับ 3 ประเภท
  - **Global**: Notebook ที่ไม่ผูกกับ Client หรือ Hunt ใด สำหรับบันทึกทั่วไป
  - **Collection**: Notebook ที่ผูกกับ Collection Flow เฉพาะเจาะจง
  - **Hunt**: Notebook ที่ผูกกับ Hunt เพื่อวิเคราะห์ผลลัพธ์จากการ Hunt ข้าม Clients หลายเครื่อง

---

## 4. File Browser

### ภาพรวม
File Browser เป็นฟีเจอร์ที่ช่วยให้ผู้ตรวจสอบสามารถท่องดูไฟล์และไดเรกทอรีบนเครื่องเป้าหมายได้แบบ Remote ผ่าน Velociraptor Server โดยไม่ต้องเข้าถึงเครื่องเป้าหมายโดยตรง และสามารถเลือกเก็บรวบรวม (Collect) ไฟล์ที่ต้องการกลับมายัง Server ได้

### การทำงาน

#### 4.1 การเรียกดูไฟล์ (File Listing)
1. ผู้ใช้เลือก Client จากรายการ Available Clients หรือค้นหาด้วย Hostname
2. ระบบตรวจจับระบบปฏิบัติการของเครื่องเป้าหมายอัตโนมัติเพื่อกำหนด Default Path ที่เหมาะสม
3. ผู้ใช้กำหนด Glob Pattern (เช่น `C:\Users\*\Documents\*` หรือ `/home/*/.*`) สำหรับกำหนดขอบเขตของไฟล์ที่ต้องการดู
4. ระบบส่งคำสั่งผ่าน MCP Tool (`vql_glob_files`) ไปยัง Velociraptor Server เพื่อค้นหาไฟล์ตาม Glob Pattern ที่ระบุ
5. ผลลัพธ์แสดงรายการไฟล์พร้อมข้อมูล Metadata (ชื่อไฟล์, ขนาด, วันที่แก้ไข, สิทธิ์การเข้าถึง)

#### 4.2 การเก็บรวบรวมไฟล์ (File Collection)
1. ผู้ใช้เลือกไฟล์ที่ต้องการเก็บรวบรวมจากรายการที่แสดง (เลือกได้หลายไฟล์พร้อมกัน)
2. ระบบส่งคำสั่งผ่าน Velociraptor API เพื่อเรียกใช้ `Generic.Collectors.File` Artifact บนเครื่องเป้าหมาย
3. Velociraptor Agent จะอัปโหลดไฟล์ที่เลือกกลับมายัง Server
4. ระบบแสดงสถานะของ Collection Flow และให้ลิงก์สำหรับดาวน์โหลดเมื่อเสร็จสิ้น

#### 4.3 ข้อมูลที่แสดง
- **File Name**: ชื่อไฟล์
- **Full Path**: เส้นทางเต็มของไฟล์บนเครื่องเป้าหมาย
- **Size**: ขนาดไฟล์
- **Mode**: สิทธิ์การเข้าถึงไฟล์
- **Modification Time**: เวลาที่แก้ไขล่าสุด
- **Access Time**: เวลาที่เข้าถึงล่าสุด

---

## 5. Artifact Management

### ภาพรวม
Artifact Management เป็นฟีเจอร์สำหรับจัดการ Velociraptor Artifacts แบบครบวงจร ตั้งแต่การค้นหา, สร้าง, แก้ไข, ลบ, รัน (Execute) และติดตามผลลัพธ์ (Monitor) โดย Artifact คือชุดคำสั่ง VQL ที่กำหนดว่าจะเก็บรวบรวมข้อมูลอะไร และประมวลผลอย่างไรบนเครื่องเป้าหมาย ระบบสื่อสารกับ Velociraptor Server ผ่าน gRPC API เพื่อจัดการ Artifacts โดยตรง

### การทำงาน

#### 5.1 Browse (ค้นหาและเรียกดู Artifacts)
- ค้นหา Artifacts จาก Velociraptor Server ด้วยชื่อหรือ Keyword
- กรอง Artifacts ตามประเภท (CLIENT, SERVER, NOTEBOOK)
- ดูรายละเอียดของ Artifact ประกอบด้วย:
  - **ชื่อและคำอธิบาย**: วัตถุประสงค์ของ Artifact
  - **ประเภท**: CLIENT (รันบนเครื่องเป้าหมาย), SERVER (รันบน Server), NOTEBOOK (ใช้ใน Notebook)
  - **ผู้สร้างและลิขสิทธิ์**: ข้อมูลผู้พัฒนา Artifact
  - **Parameters**: พารามิเตอร์ที่สามารถกำหนดค่าได้เมื่อรัน Artifact
  - **YAML Definition**: โค้ด VQL เต็มรูปแบบของ Artifact
- รองรับ Pagination สำหรับการแสดงผล Artifacts จำนวนมาก

#### 5.2 Create (สร้าง Custom Artifact)
- สร้าง Custom Artifact ใหม่โดยเขียน YAML Definition
- มี Template เริ่มต้นให้สำหรับผู้ใช้ที่ต้องการสร้าง Artifact ใหม่
- ระบบจะส่ง YAML Definition ไปยัง Velociraptor Server ผ่านคำสั่ง `artifact_set()` เพื่อสร้าง Artifact

#### 5.3 Update (แก้ไข Artifact)
- แก้ไข Custom Artifact ที่มีอยู่แล้ว หรือ Customize Built-in Artifact
- ระบบจะบันทึกการเปลี่ยนแปลงไปยัง Velociraptor Server โดยอัตโนมัติ
- รองรับการ Customize Artifact โดยการสร้างสำเนาที่มีชื่อขึ้นต้นด้วย `Custom.`

#### 5.4 Execute (รัน Artifact บนเครื่องเป้าหมาย)
1. ผู้ใช้เลือก Client ที่ต้องการรัน Artifact
2. ค้นหาและเลือก Artifact ที่ต้องการรัน
3. กำหนดค่า Parameters ของ Artifact (ถ้ามี)
4. กำหนด Timeout (ค่าเริ่มต้น 1 ชั่วโมง) โดยมี Preset ให้เลือก
5. ระบบส่งคำสั่งผ่าน `collect_client()` VQL Function ไปยัง Velociraptor Server เพื่อสร้าง Collection Flow
6. แสดง Flow ID สำหรับใช้ติดตามผลลัพธ์

#### 5.5 Monitor (ติดตามผลลัพธ์)
- ติดตามสถานะของ Collection Flow (RUNNING, FINISHED, ERROR)
- ดูผลลัพธ์ของ Artifact ที่รันเสร็จแล้ว
- รองรับ Auto-refresh เพื่ออัปเดตสถานะอัตโนมัติ
- เลือกดูผลลัพธ์แยกตาม Artifact Source (กรณี Artifact มีหลาย Sources)
- แสดงผลลัพธ์ในรูปแบบตารางพร้อมฟีเจอร์ Expand Row เพื่อดูรายละเอียดเพิ่มเติม

#### 5.6 Delete (ลบ Artifact)
- ลบ Custom Artifact ออกจาก Velociraptor Server
- ใช้คำสั่ง `artifact_delete()` VQL Function เพื่อลบ Artifact
- **หมายเหตุ**: สามารถลบได้เฉพาะ Custom Artifacts เท่านั้น ไม่สามารถลบ Built-in Artifacts ได้

---

## สถาปัตยกรรมการสื่อสาร

```
┌─────────────────┐     HTTP/REST API      ┌──────────────────┐     gRPC API        ┌─────────────────────┐
│                  │ ──────────────────────► │                  │ ──────────────────► │                     │
│  Web Application │                        │  FastAPI Backend  │                     │  Velociraptor Server│
│  (React.js)      │ ◄────────────────────── │  (Python)         │ ◄────────────────── │                     │
│                  │     JSON Response      │                  │     gRPC Response   │                     │
└─────────────────┘                        └──────────────────┘                     └─────────────────────┘
                                                   │                                         │
                                                   │  MCP (SSE)                              │
                                                   │ ──────────────────────────────────────►  │
                                                   │       (Model Context Protocol)           │
                                                   │                                         │
                                                   ▼                                         ▼
                                           ┌──────────────────┐                     ┌─────────────────────┐
                                           │  SQLite / PostgreSQL│                   │  Velociraptor Agent  │
                                           │  (Local Database)   │                   │  (บนเครื่องเป้าหมาย)  │
                                           └──────────────────┘                     └─────────────────────┘
```

### รายละเอียดการสื่อสาร
1. **Web Application → FastAPI Backend**: ผู้ใช้โต้ตอบผ่าน Web Browser ส่ง HTTP Request ไปยัง FastAPI Backend
2. **FastAPI Backend → Velociraptor Server**: Backend ส่งคำสั่ง VQL ผ่าน gRPC API ไปยัง Velociraptor Server
3. **FastAPI Backend → MCP Server**: สำหรับบาง Tools ใช้การสื่อสารผ่าน MCP (Model Context Protocol) via SSE (Server-Sent Events)
4. **Velociraptor Server → Velociraptor Agent**: Velociraptor Server ส่งคำสั่งไปยัง Agent ที่ติดตั้งอยู่บนเครื่องเป้าหมายเพื่อเก็บรวบรวมข้อมูล
5. **Velociraptor Agent → Velociraptor Server**: Agent ส่งผลลัพธ์กลับมายัง Server
6. **Velociraptor Server → FastAPI Backend**: Server ส่งผลลัพธ์กลับผ่าน gRPC Response
7. **FastAPI Backend → Web Application**: Backend ประมวลผลและส่งผลลัพธ์ในรูปแบบ JSON กลับไปแสดงผลบน Web Application
