# 📁 สรุป API Architecture & Frontend Mapping (Velociraptor API)

เอกสารสรุปรายการ API ทั้งหมดที่มีในระบบ Backend `velociraptor_api` พร้อม Map เข้ากับ UI Components ในฝั่ง Frontend แบบละเอียด เพื่อใช้เป็นข้อมูลอ้างอิงในการพัฒนา (Knowledge Transfer) ให้กับทีม Frontend.

---

## โครงสร้าง API

โครงสร้าง API ถูกแบ่งออกเป็นหลายไฟล์เพื่อความชัดเจน โดยนำไปรวมกันที่ไฟล์ระดับบนสุดคือ `app/api/velociraptor/api.py`.

### 1. 🔍 หมวด Triage Analysis (การวิเคราะห์เบื้องต้น)
**ไฟล์ที่เกี่ยวข้อง:** `api.py`  
**Frontend Components:** `TriageAnalysis.jsx`, `TriageHistory.jsx`  
หมวดนี้นำไปใช้ในหน้าหลักที่ให้ Analyst เลือก Endpoint และสั่งรัน Tools ต่างๆ

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/triage/available-hostnames` | ดึงรายชื่อ Hostname ทั้งหมดที่มีในระบบ (เฉพาะเครื่องที่ออนไลน์ หรือเคยเชื่อมต่อ) | Dropdown ค้นหา/เลือกเครื่องเป้าหมายในหน้า `TriageAnalysis.jsx` |
| **POST** | `/api/triage/search-client` | ดึงข้อมูล OS, IP, โซนเวลาของ Client ตาม Hostname เพื่อยืนยันว่าเลือกถูกเครื่อง | หน้าจอแสดงข้อมูลเครื่องก่อนเริ่มรัน Triage |
| **POST** | `/api/triage/generic-client-info` | ดึงข้อมูลฮาร์ดแวร์ ซอฟต์แวร์ แบบเจาะลึก (Generic.Client.Info) | ปุ่มดึงข้อมูล System Info เชิงลึกในหน้า Triage |
| **POST** | `/api/triage/analyze` | **[Core]** สั่งรันชุด Triage Tools (เช่น Network, Process, Malware Scan) แบบขนาน | ปุ่ม "Start Analysis" สำหรับเริ่มงานสืบสวนบนเครื่องปลายทาง |
| **GET** | `/api/triage/results/{client_id}` | ดึงผลลัพธ์การสแกนล่าสุดที่บันทึกไว้ในโฟลเดอร์ `triage_results` | แสดงผลเนื้อหาในบล็อกผลลัพธ์แต่ละ Tool ของ `TriageAnalysis.jsx` |
| **DELETE** | `/api/triage/results/{client_id}` | ลบผลลัพธ์การสแกนที่บันทึกไว้ (Clear state) | ปุ่มลบหรือเคลียร์ผลลัพธ์สแกน |
| **POST** | `/api/triage/stop/{client_id}` | ยกเลิกการแสกนหรืองานที่กำลังทำค้างอยู่ให้หยุดกลางคัน | ปุ่ม "Cancel/Stop Analysis" |
| **GET** | `/api/triage/status` | เช็คสถานะการสแกนรวมของระบบฮาร์ตบีท | หน้าแสดงสถานะระบบรวม |
| **GET** | `/api/triage/client-info/{hostname}` | ดึงข้อมูลของ Client ที่ระบุเจาะจงตามชื่อ (Legacy) | Component เก่าหรือหน้าเช็คเครื่องตรงๆ |
| **GET** | `/api/feature-flags` | ดึงการตั้งค่า Feature Flags จากระบบ เพื่อปรับ UI ปิดเปิดฟีเจอร์ | ใช้ตรวจสอบฟีเจอร์ที่เปิด/ปิดในฝั่ง UI หลัก |
| **GET** | `/api/triage/velociraptor-download-url/...` | ดึงลิงก์ดาวน์โหลดผลลัพธ์ (Raw Data) จาก Velociraptor | ลิ้งก์เพื่อ Redirect ดาวน์โหลดไฟล์ดิบ |
| **POST** | `/api/triage/startup-items` | สั่งเปิดดึงข้อมูล Startup Items โดยเฉพาะ | ฟังก์ชันดึงและสแกน Registry สำหรับโปรแกรมออโต้รัน |
| **POST/GET**| `/api/triage/linux-network-config/...` | สั่งเตรียมสร้างดาวน์โหลดและเช็คสถานะการดึงไฟล์ Network Config ของลินุกซ์ | ปุ่มโหลดข้อมูลเครือข่ายลึกๆ สำหรับเครื่อง Linux |
| **[Direct]**| `...-direct` / `...-direct/{hostname}`| API สำรองสำหรับการเรียกคุยกับ MCP โดยตรงแบบข้ามการใช้จังหวะ SSE | กรณีการเชื่อมต่อ SSE ล้มเหลวอย่างรุนแรง |

### 2. 🗂️ หมวด Case Management (การจัดการคดีสืบสวน)
**ไฟล์ที่เกี่ยวข้อง:** `api.py` (เรียกอ้างอิงไปยัง `case_manager.py`)  
**Frontend Components:** `CasesList.jsx`, `CaseDetail.jsx`  
เป็นส่วนจัดการข้อมูลวงจรชีวิตของเคส ใช้เก็บรวบรวมหลักฐานและประวัติที่ได้จากการทำ Triage

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/cases` | ดึงรายการคดีสืบสวนทั้งหมดพร้อมข้อมูลสรุปสั้นๆ (Status, Priority) | หน้าจอหลัก `CasesList.jsx` (Datatable/List) |
| **POST** | `/api/cases` | สร้างคดีสืบสวนแบรนด์ใหม่ (New Case) | Modal/Form สร้างเคสใหม่ |
| **GET** | `/api/cases/{case_id}` | ดูรายละเอียดเชิงลึกของคดี เช่น จำนวน Client แหล่งหลักฐาน และ Tool Results ทั้งหมด | หน้าจัดการลึกระดับคดี `CaseDetail.jsx` |
| **PUT/DEL** | `/api/cases/{case_id}` | ปรับแก้สถานะ (เช่น ปิดเคส) หรือการลบคดีฉีกทิ้ง | เมนู/ปุ่มแก้ไขและลบคดีใน `CaseDetail.jsx` |
| **POST** | `/api/cases/{case_id}/clients` | เพิ่มเครื่องเป้าหมาย (Client) ใหม่เข้าไปผูกกับเคสที่มีอยู่ | ฟอร์มเพิ่มเครื่องเข้าเคส |
| **POST** | `/api/cases/from-triage` | โยกผลลัพธ์ Triage ปัจจุบันที่เพิ่งสแกนเสร็จ เข้าไปแพคสร้างเป็นเคสสืบสวนใน Database | ปุ่ม "Save to Case" ท้ายหน้า `TriageAnalysis.jsx` |
| **GET** | `/api/cases/{case_id}/tool-results` | ดึงผลลัพธ์ของ Tools ต่างๆ ทั้งหมดที่เคยทำและถูกผูกเก็บไว้ในคดีนั้น | แท็บหลักฐานและผลลัพธ์ในหน้าเคส |
| **GET** | `/api/cases/{case_id}/timeline` | ดึงข้อมูลเหตุการณ์รวบยอดจากหลักฐานหลายๆ ชิ้นมาทำเป็นโครงสร้าง Timeline ไทม์โค้ด | แท็บ "Timeline Viewer" ในหน้า `CaseDetail.jsx` |
| **POST/GET**| `/api/cases/{case_id}/notes` | จัดการระบบสมุดบันทึกส่วนตัวในเคสนั้นๆ สำหรับบรรยายเหตุการณ์หรือทีมงานคุยกัน | แท็บ "Notes/Log" ภายในเคส |
| **GET** | `/api/cases/{case_id}/statistics` | ดึงข้อมูลเชิงสถิติของคดี สรุปออกมาเป็นตัวเลข | Dashboard ของเคส หรือ Overview เคส |

### 3. 🧠 หมวด Memory Collection (การเก็บหน่วยความจำ Ram)
**ไฟล์ที่เกี่ยวข้อง:** `memory_collection.py` (Prefix: `/api/memory-collection`)  
**Frontend Components:** `MemoryCollection.jsx`  
หมวดนี้นำไปใช้ในหน้าเฉพาะสำหรับงานกวาด RAM (Memory Dump)

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/memory-collection/recent` | ดึงประวัติการออเดอร์ให้ดึง Memory กลับมาของ "ทุกเครื่อง" ที่ผ่านมา | ตารางประวัติภาพรวม ในหน้า `MemoryCollection.jsx` |
| **GET** | `/api/memory-collection/client/{client_id}` | ดึงประวัติเฉพาะเครื่องเป้าหมายที่เลือกไว้เท่านั้น | แสดงประวัติเจาะจงเมื่อระบบ Focus ที่ Endpoint นั้น |
| **POST** | `/api/memory-collection/prepare-download` | ขอให้เซิร์ฟเวอร์เร่ง Pack ไฟล์ Memory.zip เพื่อจะนำลงมาวิเคราะห์ที่เครื่อง Local | ปุ่ม "Prepare Download" ท้ายรายการเก็บ RAM เสร็ต |
| **POST** | `/api/triage/create-memory-download/...` | สั่งสร้างไฟล์ดาวน์โหลด Memory Dump ผ่าน Triage Router (API โบราณ/Alternative) | ปุ่มดาวน์โหลดเชื่อมระบบเก่า |
| **GET** | `.../prepare-download/status/{task_id}`| เช็คเปอร์เซ็นต์/สถานะและเช็คสถานะการจัดเตรียมไฟล์ซิปนี้ (Polling) คืนค่าผล | ProgressBar แสดงแถบโหลดจัดเตรียมไฟล์ |

### 4. 💽 หมวด Forensic Triage Collection (เก็บ Disk/Artifact ชิ้นโต)
**ไฟล์ที่เกี่ยวข้อง:** `forensic_triage.py` (Prefix: `/api/forensic-triage-collection`)  
**Frontend Components:** `DiskCollection.jsx`  
สำหรับกวาดโปรไฟล์ทั้งเครื่อง (เช่น KAPE หรือ Full triage) ไม่ใช่แค่การแสกนธรรมดาแบบหมวด 1

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `.../recent` | ดึงประวัติการสั่งกวาดข้อมูล Disk ชุดใหญ่ | ตารางประวัติของหน้า Forensic Data Collection |
| **POST/GET**| `.../prepare-download` | จัดเตรียมรวมไฟล์เป็น Zip ก้อนเดียว และ API ดูสถานะตาม | ปุ่ม Download/Export Full Collection Pack |

### 5. ⏳ หมวด Progress Tracking (แถบติดตามสถานะ Flow สดๆ แบบ Polling)
**ไฟล์ที่เกี่ยวข้อง:** `forensic_triage_progress.py` & `forensic_triage_endpoint.py` (Prefix: `/api/forensic-triage`)  
**Frontend Components:** `ForensicTriageProgress.jsx`  
แกนหลักไว้ทำ "หลอดโหลดไฟล์"

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `.../start-tracking` | บอกตัว Backend Server ว่ามีชิ้นงาน Flow อันใหม่ เริ่มสะกดรอย Bytes Upload ให้ที | เบื้องหลัง Component หลอดโหลดหลังจากสั่งยิง |
| **GET** | `.../progress/{client_id}/{flow_id}`| ดึงสถานะปัจจุบันของ Flow ว่าได้กี่เปอเซนต์ (Uploaded Bytes VS Total) | ใช้คู่กับ Hook setInterval() วนขอข้อมูลทุกวิฯ มาขยับ Bar |
| **POST** | `.../prepare-download` | สร้าง Direct Link เพื่อดาวน์โหลดไฟล์ทีได้มาทั้งหมดผ่าน VFS กลับมาที่หน้าเว็บ | ปุ่มดาวน์โหลดใหญ่ๆ ปรากฏเมื่อหลอดตัน 100% |

### 6. 📊 หมวด Dashboard Analytics (ภาพรวมสถิติ)
**ไฟล์ที่เกี่ยวข้อง:** `dashboard.py` (Prefix: `/api/dashboard`)  
**Frontend Components:** `AnalyticsDashboard.jsx`  

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/dashboard/stats` | ดึงตัวเลขสรุปมาตกแต่ง เช่น (รวมเคสทั้งหมดเคส, เครื่องที่มี Risk สูงสุด) | ตัวเลข (KPI Cards) แถวบนของ Dashboard |
| **GET** | `/api/dashboard/analyses` | ดึงทรานแซคชันล่าสุดแบบลอยๆ แสดงเพื่อดู Activity ทีมทั้งหมด | ตารางกิจกรรมสแกนล่าสุดในส่วนกลาง Dashboard |

### 7. 🛠️ หมวด Artifact Management (การจัดการ VQL Custom Scripts)
**ไฟล์ที่เกี่ยวข้อง:** `artifact_management.py` (Prefix: `/api/artifact-management`)  
**Frontend Components:** `ArtifactManagement.jsx`  
หน้าจอสำหรับระดับ Advanced ที่วิเคราะห์จะส่งคำสั่งสดเอง

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `.../list` | ลิสต์ Artifact Scripts ทั้งแบบ Official จาก Velociraptor และแบบ Custom | ตารางจัดการคำสั่ง Artifact (Artifact Repository) |
| **POST** | `.../execute` | กดปุ่มส่งคำสั่ง VQL ที่เลือก ยิงตรงไปให้ Client ปลายทางทำงาน | ปุ่ม "Deploy/Run Script" ท้ายตาราง Artifact |
| **GET** | `.../flow-status/{client_id}/{flow_id}`| ดูคำตอบ(Result)จากคำสั่ง Custom ที่ยิงไป | ส่วนแสดงผลลัพธ์ หรือ Response Box ท้ายกด Run |

### 8. 📂 หมวด VFS File Browser (ระบบครานดูไฟล์เครื่องเป้าหมาย)
**ไฟล์ที่เกี่ยวข้อง:** `api.py` (ฟังก์ชันตรง: `/api/files`)  
**Frontend Components:** `FileBrowser.jsx`  
ใช้งานเสมือน File Explorer ดูช่อง C:\, D:\ หรือ / ของเครื่องเป้าหมายผ่าน Browser

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **POST** | `/api/files/list` | ดึงรายชื่อแฟ้ม/ไฟล์ ใน Path ปลายทาง ณ ตอนนั้นๆ | Tree structure หรือ File List ในหน้า UI `FileBrowser.jsx` |
| **POST** | `/api/files/collect` | สั่งดึงไฟล์ที่มีความน่าสนใจ โยกมาเก็บที่ Server ทันที | เมนูคลิกขวา -> "Download File" รายโฟลเดอร์ |
| **GET** | `/api/download/{client_id}/{flow_id}/{file_path}` | ทำการดาวน์โหลดและพ่นไฟล์ที่ถูก Collect ไว้แล้ว ส่งกลับมาให้เบราว์เซอร์เซฟเป็นไฟล์ | ลิงก์ตอนดาวน์โหลดไฟล์จากผลลัพธ์ |
| **GET** | `/api/vfs/download` | ดาวน์โหลดไฟล์จาก Virtual File System (VFS) โดยระบุ VFS Path ควบ Client | ปุ่มดาวน์โหลดใน File Browser แบบ Direct |

### 9. 📓 หมวด Notebooks (Markdown & VQL สตูดิโอ)
**ไฟล์ที่เกี่ยวข้อง:** `api.py` (เรียก `notebook_manager.py`)  
**Frontend Components:** `NotebookManager.jsx`  
คล้ายกันกับระบบสมุดจด Jupyter ไว้รัน VQL ควบกับการบันทึก

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET/POST** | `/api/notebooks` / `.../create` | เรียกดูสมุดบันทึกเดิมและสร้างแฟ้ม Notebook หมาดๆ | ระบบจัดการ List File หน้า `Workspace Notebook` |
| **POST** | `/api/notebooks/cell` | รันแค่ Block หรือ Cell ที่ Focus ไว้ (เซลล์ VQL ส่งผลลัพธ์เป็นตาราง) | ปุ่ม `[Run Cell>` ท้าย Code Editor แตะละกล่อง |
| **POST** | `/api/notebooks/{search\|export}` | ค้นหาเนื้อหาภายใน Notebook / หรือ Export ออกไปใช้ในระบบอื่น | ปุ่ม Search และปุ่ม Export เมนูบาร์ |
| **POST** | `/api/notebooks/add-cell` | เสียบกล่องโค้ดหรือข้อความใหม่เข้าไปในสมุด | ปุ่ม (+) Add Cell |
| **POST** | `/api/notebooks/delete[-cell]` | กระดุมลบ Notebook ทั้งเล่มทิ้ง หรือลบทิ้งแค่ Cell เดียว | ปุ่ม Delete หรือไอคอนรูปถังขยะ |

### 10. 🦠 หมวด Malware Download (การจัดการตัวอย่างมัลแวร์จำลอง)
**ไฟล์ที่เกี่ยวข้อง:** `malware_download.py` (Prefix: `/api/malware`)  
**Frontend Components:** เครื่องมือ Sandbox ภายใน หรือกล่องกักกัน

| วิธีการ | API Endpoint | หน้าที่การทำงาน | UI Component ที่ใช้งาน |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/malware/samples` | ดึงลิสต์ของมัลแวร์ตัวอย่าง หรือ Suspicious File ชนิดต่างๆ ที่ถูกกักกันไว้ | ตารางในหน้าตรวจสอบ Malware |
| **POST** | `/api/malware/download-sample` | สั่งเปิดดึงดาวน์โหลดไฟล์ Malware เข้ากลไกวิเคราะห์ | ปุ่มให้ฝั่ง UI โหลดไปให้ User วิเคราะห์ต่อ |

---

## 💡 สิ่งจำเป็นต้องรับทราบ สำหรับทีมพัฒนา Front-End

1. **Authentication Token:** 
   * API ส่วนมากถูกหุ้มด้วย `auth.require_authorization` (อิงจาก Role เช่น `"dfir"`)
   * ทุกการเรียกใช้ Axios/Fetch API ไปที่ Backend จำเป็นต้องแนบ Header เสมอ:  
     `Authorization: Bearer <token>`
   * *หากไม่มีการครอบสิทธิ์ ระบบจะตีกลับด้าย 401 Unauthorized*

2. **ระบบอ้างอิงเครื่องปลายทาง (Client Standardization):** 
   * Endpoint ทั้งหมดในระบบ Velociraptor จะไม่สื่อสารด้วย Hostname หรือ IP ตรงๆ ครับ แต่จะผูกตัวผ่าน `client_id` (เช่น `C.123456789`) รหัสนี้เป็นกุญแจสำคัญ
   * **Rule of Thumb:** Frontend ต้องดึงจาก API: `/api/triage/available-clients` หรือ `/api/triage/search-client` ก่อนเริ่มกระบวนการใดๆ เสมอ เพื่อ Map หา `client_id` และค่อยเริ่มเรียกบริการหมวดอื่นครับ

3. **หลักการ Asynchronous และ Polling (การไม่ต้องรอหมุนค้าง):**
   * งานประเภทเก็บ RAM, กวาด Triage ยันไปถึงการรัน Custom Artifact ใช้เวลาวิเคราะห์บนเป้าหมายนาน (ตั้งแต่ 10 วิ ไปยันเป็นชั่วโมง) 
   * ทาง Backend จะไม่ทำเป็น Long-Polling ดอง Request รอจนเสร็จ 
   * **Best Practice UI:** ทันทีที่ API ส่ง `flow_id` กลับมา (ใช้เวลาแค่ 1-2 วินาที) ให้ UI ปล่อยผ่านเป็น "กำลังดำเนินการ" ทันที จากนั้นค่อยให้ Front-End สร้าง Function (`setInterval()` หรือ Poller Mechanism) แอบไปถาม Background เรื่อยๆ กับ API: `.../status/{flow_id}` แทนวิธีดอง API เส้นเดียวจนกว่าจะพังครับ วิธีนี้ระบบ UI จะไม่แฮงค์
