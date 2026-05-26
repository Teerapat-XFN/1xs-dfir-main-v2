แผนผัง: Tool → Low-level Function
realtime_collection (ส่วนใหญ่ทั้งหมด)
รัน artifact แล้ว รอผลลัพธ์ทันที ก่อน return

Tool	Artifact
windows_pslist	Windows.System.Pslist
windows_process_tracker	Custom.Windows.ProcessTracker.PSList
windows_netstat_enriched	Windows.Network.NetstatEnriched/Netstat
windows_scheduled_tasks	Windows.System.TaskScheduler
windows_services	Windows.System.Services
windows_sys_programs	Windows.Sys.Programs
windows_execution_amcache/bam/userassist/shimcache/prefetch	(each artifact)
windows_eventlogs_* (ทุก event log tools)	Windows Event Logs
generic_detection_yara_glob	Generic YARA
linux_pslist, linux_netstat_enriched, linux_services, linux_users, ฯลฯ	Linux Sys.*
get_client_timezone	Windows.System.PowerShell
realtime_collection + include_flow_id=True (พิเศษ)
เหมือนกัน แต่ แนบ flow_id ติดมาในผลลัพธ์ ด้วย (เพื่อใช้สร้าง download pack)

Tool	Artifact
windows_memory_acquisition	Windows.Memory.Acquisition
linux_memory_avml	Exchange.Linux.Memory.AVML
start_collection (ไม่รอผล)
สั่ง flow แล้ว return flow_id ทันที ไม่รอให้เสร็จ

Tool	Artifact	timeout
collect_forensic_triage	Windows.KapeFiles.Targets / Exchange.Linux.Forensics.Targets	3600s (60 นาที)
collect_artifact (generic)	artifact ใดก็ได้ที่ส่งมา	default
get_flow_status + get_flow_results (ใช้คู่กัน)
poll ตรวจสถานะ จนกว่า flow จะ FINISHED แล้วดึงผล

Tool	วิธีทำงาน
get_collection_results	loop poll get_flow_status() → ถ้า FINISHED เรียก get_flow_results() (max_retries=10, retry=30s)
run_vql_query (raw VQL)
รัน VQL query โดยตรง ไม่ผ่าน artifact wrapper

Tool	ใช้ที่ไหน
list_clients, get_available_clients, list_artifacts	query clients() / artifact_definitions()
check_flow_completion, wait_for_flow	query flow_logs() / watch_monitoring()
Notebook tools	query VFS / notebook cells
สรุปสั้น

ส่วนใหญ่ทุก tool  →  realtime_collection()    (รอผลทันที)
memory tools       →  realtime_collection(include_flow_id=True)
forensic_triage    →  start_collection()       (async, ไม่รอ)
collect_artifact   →  start_collection()       (generic)
get_collection_results → get_flow_status() + get_flow_results()
admin/utility tools    → run_vql_query()        (raw VQL)