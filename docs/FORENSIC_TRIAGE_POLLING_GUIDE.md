# Forensic Triage Polling - คู่มือการใช้งาน

## วิธีการทำงาน

1. **เริ่ม Collection** - Backend เริ่ม Forensic Triage และ return flow_id ทันที
2. **Polling ไม่จำกัดเวลา** - Frontend ตรวจสอบทุก 30 วินาที จนกว่าจะเสร็จ
3. **หยุดอัตโนมัติ** - เมื่อ complete แล้ว polling หยุดและแสดง download link
4. **ใช้ tool อื่นได้** - ระหว่างรอ user สามารถเลือก tool อื่นๆ ต่อได้

## การติดตั้งใน TriageAnalysis.jsx

### 1. Import Poller

```javascript
import { getForensicTriagePoller } from '../utils/forensicTriagePoller';
```

### 2. เพิ่ม State และ Initialize Poller

```javascript
const TriageAnalysis = () => {
  // ... existing states ...

  const [forensicTriagePoller, setForensicTriagePoller] = useState(null);

  useEffect(() => {
    // Initialize poller
    const poller = getForensicTriagePoller(API_BASE_URL);
    setForensicTriagePoller(poller);

    // Cleanup on unmount - stop all polling
    return () => {
      if (poller) {
        poller.stopAllPolling();
      }
    };
  }, []);

  // ... rest of component ...
}
```

### 3. เมื่อได้ Forensic Triage Result - เริ่ม Polling

เพิ่มใน `handleAnalyze` function หลังจาก API return:

```javascript
// ใน handleAnalyze function, หลังจาก response.ok
if (response.ok) {
  const data = await response.json();

  // ... existing code ...
  setAnalysisResults(prevResults => ({
    ...prevResults,
    ...data.data
  }));

  // ถ้าเป็น forensic_triage และมี flow_id - เริ่ม polling
  if (selectedTools.includes('forensic_triage') &&
      data.data?.forensic_triage?.flow_id &&
      data.data?.forensic_triage?.status === 'running') {

    const flowId = data.data.forensic_triage.flow_id;
    const clientId = data.data.forensic_triage_download?.client_id;

    console.log('🔄 Starting forensic triage polling:', { flowId, clientId });

    // Start unlimited polling
    forensicTriagePoller.startPolling(
      clientId,
      flowId,
      // onComplete callback
      (completedData) => {
        console.log('✅ Forensic Triage completed!', completedData);

        // Update results with download links
        setAnalysisResults(prev => ({
          ...prev,
          forensic_triage: {
            ...prev.forensic_triage,
            status: 'completed'
          },
          forensic_triage_download: completedData
        }));

        // Show notification
        alert('✅ Forensic Triage Collection เสร็จแล้ว!\n\nคุณสามารถ download ได้แล้ว');
      },
      // onError callback
      (errorData) => {
        console.error('❌ Forensic Triage error:', errorData);
        setError(`Forensic Triage failed: ${errorData.error || 'Unknown error'}`);
      },
      // onProgress callback (optional)
      (progressData) => {
        if (progressData.status === 'running') {
          const uploaded = progressData.total_uploaded_bytes;
          if (uploaded) {
            console.log(`📊 Progress: ${(uploaded / (1024 * 1024)).toFixed(2)} MB uploaded`);
          }
        }
      }
    );
  }

  // ... rest of code ...
}
```

### 4. แสดง Polling Status ใน UI

เพิ่มใน JSX เพื่อแสดงว่ากำลัง polling:

```javascript
{/* Forensic Triage Status */}
{analysisResults?.forensic_triage?.status === 'running' &&
 forensicTriagePoller?.isPolling(analysisResults.forensic_triage.flow_id) && (
  <div style={{
    backgroundColor: '#fff3cd',
    border: '1px solid #ffc107',
    borderRadius: '6px',
    padding: '15px',
    marginBottom: '15px'
  }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
      <div className="spinner" style={{
        border: '3px solid #f3f3f3',
        borderTop: '3px solid #ffc107',
        borderRadius: '50%',
        width: '20px',
        height: '20px',
        animation: 'spin 1s linear infinite'
      }}></div>
      <div>
        <strong>🔄 Forensic Triage Collection กำลังทำงาน...</strong>
        <p style={{ margin: '5px 0 0 0', fontSize: '13px' }}>
          ตรวจสอบอัตโนมัติทุก 30 วินาที • Flow ID: {analysisResults.forensic_triage.flow_id}
        </p>
        <p style={{ margin: '5px 0 0 0', fontSize: '12px', color: '#666' }}>
          💡 คุณสามารถเลือก tool อื่นๆ ต่อได้ระหว่างรอ
        </p>
      </div>
    </div>
  </div>
)}

{/* Add CSS for spinner animation */}
<style>{`
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
`}</style>
```

### 5. ปุ่มหยุด Polling (Optional)

```javascript
<button
  onClick={() => {
    const flowId = analysisResults?.forensic_triage?.flow_id;
    if (flowId && forensicTriagePoller) {
      forensicTriagePoller.stopPolling(flowId);
      alert('🛑 หยุด polling แล้ว\n\nคุณสามารถเช็ค status ด้วยตนเองบน Velociraptor Web UI');
    }
  }}
  style={{
    padding: '8px 16px',
    backgroundColor: '#dc3545',
    color: 'white',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer'
  }}
>
  🛑 หยุด Polling
</button>
```

## คุณสมบัติ

✅ **ไม่จำกัดเวลา** - Poll จนกว่าจะเสร็จ (อาจ 10-60+ นาที)
✅ **หยุดอัตโนมัติ** - เมื่อ complete หรือ error
✅ **ไม่ Block UI** - User ใช้งาน tool อื่นได้
✅ **Retry on Network Error** - ไม่หยุดเมื่อมี network glitch
✅ **Multiple Flows** - รองรับหลาย flow พร้อมกัน
✅ **Progress Tracking** - แสดง bytes uploaded

## การ Debug

```javascript
// ดู active polls
console.log('Active polls:', forensicTriagePoller.getActivePolls());

// Check if polling
console.log('Is polling?', forensicTriagePoller.isPolling('F.XXXXX'));

// Stop all
forensicTriagePoller.stopAllPolling();
```

## หมายเหตุ

- **Interval**: 30 วินาที (สามารถปรับได้ใน `forensicTriagePoller.js` → `this.pollInterval`)
- **Auto Stop**: หยุดเมื่อ status = `completed` หรือ `error`
- **Cleanup**: Component unmount จะหยุด polling อัตโนมัติ
- **Browser Refresh**: หาก refresh หน้าจะต้องเริ่ม polling ใหม่

## สรุป Flow

```
1. User เลือก Forensic Triage → Start Analysis
2. Backend เริ่ม collection (< 1 min) → Return flow_id + status="running"
3. Frontend เริ่ม polling (ทุก 30s, ไม่จำกัดเวลา)
4. User ใช้ tool อื่นต่อได้
5. [10-60 นาทีผ่านไป...]
6. Polling detect: status="completed"
7. หยุด polling + แสดง download link + alert ✅
8. User download ได้เลย!
```
