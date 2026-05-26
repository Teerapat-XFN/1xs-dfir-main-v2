# DFIR Agent Ecosystem Design

เอกสารนี้สรุปแนวทางออกแบบ DFIR Agent Ecosystem สำหรับต่อยอดจาก `1xs-dfir-main` โดยประยุกต์ใช้ DFIR และ MITRE skills จาก `mukul975/Anthropic-Cybersecurity-Skills`

## 1. Executive Summary

แนวทางที่แนะนำคือใช้ `1xs-dfir-main` เป็นฐานระบบหลัก เพราะมีองค์ประกอบสำคัญอยู่แล้ว ได้แก่

- FastAPI และ React frontend
- Velociraptor integration ผ่าน MCP/gRPC
- Volatility memory analysis module
- Case management
- Timeline builder
- Process tree visualization
- Memory collection และ disk/forensic triage collection
- POC orchestrator และ specialist agents ใน `mcp_bridge/agent`

ระบบใหม่ควรเพิ่มเป็น agent layer ทับของเดิม ไม่ควร rewrite ระบบใหม่ทั้งหมด โดย agent layer จะทำหน้าที่เลือก skill, วางแผนการเก็บหลักฐาน, เรียกเครื่องมือ DFIR, วิเคราะห์ผล, map กับ MITRE ATT&CK และสร้าง report ที่อ้างอิง evidence ได้

## 2. Current 1XS DFIR Capabilities

จากโครงสร้างของ `1xs-dfir-main` ระบบปัจจุบันมี capability ที่สามารถ reuse ได้ดังนี้

| Area | Existing Capability |
| --- | --- |
| Endpoint DFIR | Velociraptor MCP/gRPC, client lookup, triage analysis |
| Memory Forensics | Volatility API, memory upload, Volatility plugins, AI summary |
| Evidence Collection | Memory collection, forensic triage collection, file collection |
| Case Management | Case CRUD, client binding, notes, tool results, statistics |
| Timeline | Timeline builder จากผล analysis และ case timeline |
| Visualization | Process tree, dashboard, analysis UI |
| Malware/IOC | MalwareBazaar/VirusTotal-related workflow |
| Agent POC | Orchestrator selects Volatility or Velociraptor specialist |

จุดที่ควรเพิ่มคือ agent state, skill registry, evidence store, normalized finding schema, MITRE mapping, human approval และ audit trail ของทุก tool call

## 3. Recommended High-Level Architecture

```text
React DFIR UI
  |
FastAPI API Gateway  <-- existing 1xs-dfir-main
  |
DFIR Agent Orchestrator
  |-- Skill Registry / Skill Router
  |-- Evidence Acquisition Agents
  |-- Analysis Agents
  |-- MITRE Mapper / Hypothesis Agent
  |-- Report + QA Agents
  |
Tool Gateway
  |-- Velociraptor MCP/gRPC
  |-- Volatility
  |-- Timeline Builder
  |-- MalwareBazaar / VirusTotal
  |-- Case DB / Evidence Store
```

หลักการออกแบบคือแยก agent layer ออกจาก tool layer ชัดเจน

- Agent layer รับผิดชอบ reasoning, planning, routing, correlation และ reporting
- Tool layer รับผิดชอบการเรียก Velociraptor, Volatility, timeline builder และ external integrations
- Evidence layer รับผิดชอบ hash, provenance, chain of custody และ references
- UI/API layer รับผิดชอบ case workflow, approval และการแสดงผล

## 4. Core Workflow

```text
Case Intake
  -> Skill Selection
  -> Evidence Collection Plan
  -> Human Approval for Heavy or Risky Actions
  -> Evidence Acquisition
  -> Artifact Normalization
  -> Analysis
  -> MITRE Mapping
  -> Timeline Correlation
  -> Findings
  -> QA / Evidence Validation
  -> Report / Containment Recommendation
```

ทุก workflow ควรแยก `observed evidence` ออกจาก `inference` เสมอ เช่น process/network/file/event log ที่พบจริงต้องถูกเก็บเป็น evidence reference ส่วนข้อสรุป เช่น "possible credential dumping" ต้องมี confidence และ evidence refs

## 5. Agentic Development Framework

### Recommended: LangGraph

ควรใช้ LangGraph เป็น framework หลักสำหรับ production/MVP เพราะ DFIR workflow ต้องการคุณสมบัติเหล่านี้

- Stateful workflow
- Durable execution
- Resume/retry ได้
- Human-in-the-loop
- Checkpoint และ audit ได้
- เหมาะกับงานหลายขั้นตอน เช่น collect -> analyze -> correlate -> report

เหมาะสำหรับสร้าง case workflow ที่ต้องใช้เวลานาน เช่น memory acquisition, disk triage, timeline correlation และ report generation

### Optional: CrewAI

ใช้ CrewAI สำหรับ prototype หรือ demo ทีม agent แบบ role-based ได้เร็ว เช่น

- Incident Commander
- Memory Analyst
- Endpoint Analyst
- Threat Hunter
- Report Writer

แต่ production workflow ที่ต้อง audit และ resume ได้ควรใช้ LangGraph เป็นแกนหลัก

### Optional Future: AutoGen Core

ใช้ AutoGen Core ในอนาคตถ้าต้องการ distributed multi-agent architecture หรือ event-driven runtime ขนาดใหญ่ เช่น agent หลายตัวทำงานข้าม service หรือ node

## 6. Skill Selection From Anthropic-Cybersecurity-Skills

ควรเริ่มจาก skill กลุ่ม DFIR, threat hunting, MITRE analysis และ incident reporting ก่อน

### 6.1 DFIR Core Skills

| Skill | Use Case |
| --- | --- |
| `performing-memory-forensics-with-volatility3` | วิเคราะห์ memory dump ด้วย Volatility 3 |
| `extracting-credentials-from-memory-dump` | ตรวจ credential artifacts ใน memory |
| `acquiring-disk-image-with-dd-and-dcfldd` | disk acquisition workflow |
| `analyzing-disk-image-with-autopsy` | disk image analysis |
| `performing-windows-artifact-analysis-with-eric-zimmerman-tools` | Windows artifact analysis |
| `extracting-windows-event-logs-artifacts` | EVTX extraction และ event log triage |
| `analyzing-lnk-file-and-jump-list-artifacts` | LNK/JumpList execution evidence |
| `extracting-browser-history-artifacts` | browser history และ web activity |
| `analyzing-linux-system-artifacts` | Linux artifact analysis |
| `analyzing-linux-audit-logs-for-intrusion` | Linux auditd/security log investigation |
| `analyzing-docker-container-forensics` | container forensic workflow |

### 6.2 MITRE / Threat Hunting Skills

| Skill | Use Case |
| --- | --- |
| `analyzing-apt-group-with-mitre-navigator` | map activity กับ ATT&CK และ actor behavior |
| `analyzing-cyber-kill-chain` | structure incident phases |
| `implementing-diamond-model-analysis` | adversary/infrastructure/capability/victim model |
| `analyzing-indicators-of-compromise` | IOC extraction และ enrichment |
| `hunting-for-persistence-mechanisms-in-windows` | persistence investigation |
| `hunting-for-registry-persistence-mechanisms` | registry persistence |
| `hunting-for-scheduled-task-persistence` | scheduled task persistence |
| `hunting-for-lateral-movement-via-wmi` | WMI lateral movement |
| `detecting-credential-dumping-techniques` | credential access detection |
| `detecting-mimikatz-execution-patterns` | Mimikatz-like behavior |
| `hunting-for-cobalt-strike-beacons` | C2/beacon hunting |
| `hunting-for-data-exfiltration-indicators` | exfiltration indicators |
| `detecting-ransomware-encryption-behavior` | ransomware behavior |
| `hunting-for-shadow-copy-deletion` | ransomware recovery sabotage |

### 6.3 Reporting / IR Skills

| Skill | Use Case |
| --- | --- |
| `generating-threat-intelligence-reports` | executive/technical reporting |
| `implementing-security-information-sharing-with-stix2` | IOC sharing package |
| `eradicating-malware-from-infected-systems` | eradication planning |
| `implementing-siem-use-cases-for-detection` | detection engineering follow-up |

## 7. Proposed Agents

### 7.1 DFIR Case Orchestrator

หน้าที่:

- รับ case objective
- คุม workflow state
- เลือก agent ที่เกี่ยวข้อง
- บังคับ approval gate
- รวมผลลัพธ์เป็น case-level findings

Input:

- case_id
- client_id / hostname
- incident type
- available evidence
- analyst question

Output:

- investigation plan
- selected skills
- ordered task graph
- final findings

### 7.2 Skill Router Agent

หน้าที่:

- เลือก skill จาก skill registry
- map skill กับ artifact type, OS, ATT&CK tactic และ tool ที่มีใน 1XS
- อธิบายเหตุผลว่าทำไมเลือก skill นั้น

ตัวอย่าง:

- memory dump -> `performing-memory-forensics-with-volatility3`
- Windows event logs -> `extracting-windows-event-logs-artifacts`
- suspected credential dumping -> `detecting-credential-dumping-techniques`
- suspected ransomware -> `detecting-ransomware-encryption-behavior`, `hunting-for-shadow-copy-deletion`

### 7.3 Evidence Acquisition Agent

หน้าที่:

- สร้าง evidence collection plan
- เรียก Velociraptor collection ผ่าน API เดิม
- แยก action เป็น read-only, heavy collection, risky action
- ขอ approval ก่อน memory dump, disk triage หรือ endpoint-impacting action

ควร reuse endpoints เดิม:

- `/api/triage/analyze`
- `/api/memory-collection/*`
- `/api/forensic-triage-collection/*`
- `/api/files/list`
- `/api/files/collect`

### 7.4 Memory Forensics Agent

หน้าที่:

- เลือก Volatility plugins
- วิเคราะห์ process, network, DLL, malfind, cmdline, svcscan
- หา hidden/injected process
- สรุป memory findings พร้อม evidence refs

ควร reuse:

- Volatility API
- memory upload workflow
- existing AI analysis summary

### 7.5 Endpoint Triage Agent

หน้าที่:

- วิเคราะห์ Velociraptor triage results
- ตรวจ process, netstat, services, scheduled tasks, startup items
- หา suspicious parent/child process
- ส่ง structured findings ให้ Timeline และ MITRE Mapper

### 7.6 Windows Artifact Agent

หน้าที่:

- วิเคราะห์ EVTX, Prefetch, Amcache, Shimcache, BAM, UserAssist, Registry, LNK, JumpList
- หาหลักฐาน execution, persistence, lateral movement และ user activity

### 7.7 Linux Artifact Agent

หน้าที่:

- วิเคราะห์ auth logs, audit logs, shell history, cron, systemd services, users, network config
- หา suspicious login, privilege escalation, persistence และ command execution

### 7.8 Timeline Correlation Agent

หน้าที่:

- รวม event จากหลาย evidence source
- ใช้ `timeline_builder.py` ของเดิมเป็นฐาน
- สร้าง case timeline ที่ deduplicate แล้ว
- ผูกแต่ละ event กับ source/evidence reference

### 7.9 MITRE Mapper / Hypothesis Agent

หน้าที่:

- map finding ไปยัง MITRE ATT&CK tactics/techniques
- สร้าง attack narrative
- สร้าง hypothesis เช่น "credential access -> lateral movement -> exfiltration"
- ให้ confidence score และ evidence refs

### 7.10 Malware & IOC Agent

หน้าที่:

- extract hashes, domains, URLs, IPs, mutexes, filenames
- enrich ด้วย MalwareBazaar/VirusTotal ถ้ามี key
- สร้าง IOC package และ STIX-compatible output ในอนาคต

### 7.11 Containment Advisor Agent

หน้าที่:

- เสนอ containment actions เช่น isolate host, disable account, block IOC
- จัด priority ตาม impact/risk
- ไม่ execute action เองถ้าไม่มี human approval

### 7.12 Report Writer + QA Agent

หน้าที่:

- สร้าง executive summary
- สร้าง technical report
- ตรวจว่า finding ทุกข้อมี evidence refs
- แยก fact/inference/recommendation
- ระบุ residual risk และ next steps

## 8. Skill Registry Design

ควรสร้าง skill registry แบบ local/pinned เพื่อควบคุม version และลดความเสี่ยงจาก upstream change

ตัวอย่าง schema:

```json
{
  "skill_name": "performing-memory-forensics-with-volatility3",
  "version": "pinned-commit-sha",
  "category": "digital-forensics",
  "os": ["windows", "linux"],
  "artifact_types": ["memory_dump"],
  "tools": ["volatility3"],
  "attack_tactics": ["defense-evasion", "credential-access", "discovery"],
  "inputs_required": ["memory_image_path"],
  "outputs": ["process_findings", "network_findings", "malware_indicators"],
  "risk_level": "read_only"
}
```

ควรมี endpoint:

- `GET /api/skills`
- `GET /api/skills/{skill_name}`
- `POST /api/skills/search`
- `POST /api/agents/plan`

## 9. Data Model ที่ควรเพิ่ม

### 9.1 `agent_runs`

เก็บการรัน workflow ระดับ case

| Field | Description |
| --- | --- |
| `run_id` | unique run id |
| `case_id` | related case |
| `objective` | analyst request |
| `state` | running/completed/failed/waiting_approval |
| `started_at` | start time |
| `ended_at` | end time |
| `model` | model used |
| `created_by` | analyst/user |

### 9.2 `agent_steps`

เก็บ step ของแต่ละ agent

| Field | Description |
| --- | --- |
| `step_id` | unique step id |
| `run_id` | related run |
| `agent_name` | agent that executed step |
| `input` | normalized input |
| `output` | normalized output |
| `tool_calls` | tool call metadata |
| `evidence_refs` | evidence IDs used |
| `status` | completed/failed/skipped |

### 9.3 `skill_invocations`

เก็บ skill ที่ถูกเลือกและเหตุผล

| Field | Description |
| --- | --- |
| `skill_invocation_id` | unique id |
| `run_id` | related run |
| `skill_name` | selected skill |
| `skill_version` | pinned version |
| `selection_reason` | why selected |
| `mapped_attack_ids` | ATT&CK IDs |

### 9.4 `evidence_items`

เก็บหลักฐานและ chain of custody

| Field | Description |
| --- | --- |
| `evidence_id` | unique evidence id |
| `case_id` | related case |
| `client_id` | Velociraptor client id |
| `source` | velociraptor/volatility/upload/import |
| `path` | storage path |
| `sha256` | content hash |
| `collected_at` | collection time |
| `collected_by` | agent/user |
| `chain_of_custody` | custody metadata |

### 9.5 `normalized_artifacts`

เก็บ artifact ใน schema กลาง

Artifact types:

- process
- network_connection
- file
- registry_key
- event_log
- service
- scheduled_task
- user_account
- timeline_event
- memory_region

### 9.6 `findings`

เก็บ finding ที่ผ่านการ normalize แล้ว

| Field | Description |
| --- | --- |
| `finding_id` | unique finding id |
| `case_id` | related case |
| `title` | finding title |
| `severity` | low/medium/high/critical |
| `confidence` | 0-100 |
| `description` | finding detail |
| `evidence_refs` | supporting evidence |
| `mitre_techniques` | ATT&CK techniques |
| `recommended_actions` | next actions |

### 9.7 `approvals`

เก็บ approval สำหรับ action ที่มี impact

| Field | Description |
| --- | --- |
| `approval_id` | unique id |
| `run_id` | related run |
| `action` | requested action |
| `risk_level` | low/medium/high |
| `requested_by_agent` | agent name |
| `approved_by_user` | analyst |
| `approved_at` | approval timestamp |
| `status` | pending/approved/rejected |

## 10. Guardrails

DFIR agent ต้อง default เป็น read-only ก่อนเสมอ

### 10.1 Action Categories

| Category | Examples | Approval |
| --- | --- | --- |
| Read-only | list clients, analyze existing results, read case data | Not required |
| Heavy collection | memory dump, disk triage, large file collection | Required |
| Endpoint-impacting | isolate host, kill process, delete/quarantine file | Required, high risk |
| External sharing | submit sample/hash to external service | Required if sensitive |

### 10.2 Evidence Rules

- hash evidence ทุกชิ้นด้วย SHA-256
- log source, collection time, agent/user, client id และ original path
- ห้ามสรุป finding หากไม่มี evidence refs
- report ต้องแยก observed fact, inference และ recommendation
- external enrichment ต้องระบุ source และ timestamp

### 10.3 Prompt/Agent Rules

- ห้ามสร้าง command จาก free text โดยไม่ validate schema
- tool call ต้องผ่าน allowlist
- skill router ต้องอธิบาย selection reason
- destructive action ต้องผ่าน approval table เท่านั้น
- ทุก agent step ต้องถูกบันทึกใน `agent_steps`

## 11. MVP Roadmap

### Phase 1: Skill Registry + Read-only Planning

เป้าหมาย:

- sync/pin selected skills จาก upstream
- สร้าง skill registry local
- เพิ่ม API สำหรับค้นหา skill
- เพิ่ม `/api/agents/plan` เพื่อให้ agent แนะนำ investigation plan โดยยังไม่ยิง tool จริง

Deliverables:

- `skills_registry.json`
- skill search API
- investigation plan schema
- read-only UI panel สำหรับแสดง selected skills และ reasoning

### Phase 2: LangGraph Orchestrator

เป้าหมาย:

- สร้าง graph workflow แรก
- เชื่อม case_id/client_id กับ existing API
- บันทึก `agent_runs` และ `agent_steps`

Workflow:

```text
intake -> select_skills -> plan_collection -> approval_gate -> collect -> analyze -> summarize
```

### Phase 3: Finding Normalization + MITRE Mapping

เป้าหมาย:

- สร้าง `findings` schema
- normalize result จาก Velociraptor และ Volatility
- map ATT&CK tactics/techniques
- เพิ่ม confidence score และ evidence refs

### Phase 4: Timeline Correlation

เป้าหมาย:

- ขยาย timeline builder ให้รับ normalized artifacts
- สร้าง case-level timeline
- เชื่อม timeline event กับ finding และ evidence refs

### Phase 5: Human-in-the-loop Actions

เป้าหมาย:

- เพิ่ม approval workflow
- แยก action risk level
- รองรับ memory/disk collection approval
- เตรียม containment action แต่ยังไม่ auto-execute

### Phase 6: Reporting + Evaluation

เป้าหมาย:

- executive report
- technical report
- IOC report
- QA agent ตรวจ evidence coverage
- test cases จาก sample triage/memory results ที่มีใน repo

## 12. Suggested Implementation Structure

เพิ่ม module ใหม่ใต้ `app/agents`

```text
app/
  agents/
    __init__.py
    graph.py
    state.py
    registry.py
    schemas.py
    guardrails.py
    tool_gateway.py
    agents/
      case_orchestrator.py
      skill_router.py
      evidence_acquisition.py
      memory_forensics.py
      endpoint_triage.py
      windows_artifact.py
      linux_artifact.py
      timeline_correlation.py
      mitre_mapper.py
      malware_ioc.py
      containment_advisor.py
      report_writer.py
    skills/
      skills_registry.json
      pinned/
```

เพิ่ม API ใหม่ใต้ `app/api/agents.py`

```text
POST /api/agents/plan
POST /api/agents/run
GET  /api/agents/runs/{run_id}
GET  /api/agents/runs/{run_id}/steps
POST /api/agents/runs/{run_id}/approve
POST /api/skills/search
GET  /api/skills/{skill_name}
```

## 13. Integration With Existing 1XS Components

| Existing Component | Reuse Strategy |
| --- | --- |
| `mcp_bridge` | ใช้เป็น Velociraptor tool gateway |
| `app/api/velociraptor/api.py` | reuse existing triage/case/file APIs |
| `app/api/volatility/api.py` | reuse memory analysis API |
| `app/utils/timeline_builder.py` | ขยายเป็น timeline correlation engine |
| `app/utils/process_tree.py` | ใช้ใน Endpoint Triage Agent |
| Case DB/API | ใช้เป็น investigation workspace |
| Frontend Case/Triage UI | เพิ่ม agent plan, findings, MITRE view และ approval panel |

## 14. First MVP Use Case

Use case ที่ควรทำก่อน:

> Analyst เลือก case และ hostname แล้วถามว่า "ตรวจสอบว่าเครื่องนี้มี evidence ของ credential dumping หรือ lateral movement หรือไม่"

Expected workflow:

1. Skill Router เลือก skills:
   - `detecting-credential-dumping-techniques`
   - `detecting-mimikatz-execution-patterns`
   - `hunting-for-lateral-movement-via-wmi`
   - `performing-memory-forensics-with-volatility3` ถ้ามี memory dump
2. Evidence Acquisition Agent ตรวจว่ามี triage result ล่าสุดหรือไม่
3. Endpoint Triage Agent วิเคราะห์ process, netstat, services, scheduled tasks, event logs
4. Memory Forensics Agent วิเคราะห์ memory ถ้ามี dump
5. MITRE Mapper map เป็น ATT&CK techniques
6. Timeline Correlation Agent สร้าง event chain
7. Report Writer สร้าง finding พร้อม evidence refs

## 15. References

- Anthropic Cybersecurity Skills repository: https://github.com/mukul975/Anthropic-Cybersecurity-Skills
- Anthropic Cybersecurity Skills v1.2.0 release: https://github.com/mukul975/Anthropic-Cybersecurity-Skills/releases/tag/v1.2.0
- LangGraph overview: https://docs.langchain.com/oss/python/langgraph/overview
- CrewAI documentation: https://docs.crewai.com/en/introduction
- AutoGen Core documentation: https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/index.html

