# Client-Specific Memory Collections Feature

## ภาพรวม (Overview)

ฟีเจอร์นี้แสดงประวัติการเก็บ memory dumps ของ client ที่เลือกไว้ โดยจะแสดงเฉพาะ collections ของ client นั้นๆ และอัพเดทแบบ real-time เมื่อมีการเลือก client ใหม่

## การทำงาน (How It Works)

### 1. เมื่อเลือก Target Client
เมื่อผู้ใช้เลือก client จาก dropdown:
1. ระบบจะ detect OS ของ client (Windows/Linux)
2. ระบบจะเรียก API เพื่อดึงประวัติ memory collections ของ client นั้น
3. แสดงตารางประวัติด้านล่าง collection configuration

### 2. API Endpoint

**Endpoint**: `GET /api/memory-collection/client/{client_id}`

**Parameters**:
- `client_id` (path): Client ID ที่ต้องการดูประวัติ
- `limit` (query, optional): จำนวน records สูงสุด (default: 10, max: 100)

**Response**:
```json
{
  "success": true,
  "count": 3,
  "collections": [
    {
      "client_id": "C.1234567890abcdef",
      "hostname": "DESKTOP-ABC123",
      "artifact_name": "Windows.Memory.Acquisition",
      "flow_id": "F.9876543210",
      "status": "FINISHED",
      "create_time": 1703001234,
      "duration": 1820,
      "total_bytes": 8589934592,
      "download_url": "https://...",
      "vfs_url": "https://..."
    }
  ]
}
```

### 3. VQL Query

Backend ใช้ VQL query นี้เพื่อดึงข้อมูล:

```sql
SELECT
    client_id,
    session_id AS flow_id,
    State,
    create_time,
    active_time,
    execution_duration,
    total_collected_rows,
    total_uploaded_bytes,
    total_expected_uploaded_bytes,
    request.artifacts AS artifacts
FROM flows(client_id='{client_id}')
WHERE artifacts =~ 'Windows.Memory.Acquisition'
   OR artifacts =~ 'Linux.Memory.AVML'
ORDER BY create_time DESC
LIMIT {limit}
```

## UI Components

### Previous Collections Card

แสดงเฉพาะเมื่อมีการเลือก client และมีข้อมูลประวัติ:

**Features**:
- ✅ แสดงเฉพาะ collections ของ client ที่เลือก
- ✅ เรียงจากใหม่ไปเก่า (newest first)
- ✅ แสดง status แบบ real-time
- ✅ ปุ่ม Download สำหรับ collections ที่เสร็จแล้ว
- ✅ ปุ่ม VFS Browser สำหรับทุก collections

**Table Columns**:
1. **Artifact** - ชื่อ artifact (Windows.Memory.Acquisition / Linux.Memory.AVML)
2. **Flow ID** - Session ID ของ flow
3. **Status** - สถานะปัจจุบัน (FINISHED/RUNNING/ERROR/PENDING)
4. **Started** - เวลาที่เริ่ม collection
5. **Duration** - ระยะเวลาที่ใช้
6. **Size** - ขนาดไฟล์
7. **Actions** - ปุ่ม Download และ VFS

### States

**Loading State**:
```
🔄 Loading collection history...
```

**Empty State**:
```
📥 No previous memory collections found for this client
```

**Data State**:
- แสดงตารางพร้อมข้อมูล
- Status badges มีสีต่างกันตาม state
- Actions buttons แสดงตามความเหมาะสม

## Code Changes

### Backend: memory_collection_api.py

เพิ่ม endpoint ใหม่:
```python
@router.get("/client/{client_id}", response_model=RecentCollectionsResponse)
async def get_client_collections(client_id: str, limit: int = Query(default=10, ge=1, le=100)):
    """Get all memory acquisition flows for a specific client"""
    # ... implementation
```

### Frontend: MemoryCollection.jsx

**New State Variables**:
```javascript
const [clientCollections, setClientCollections] = useState([]);
const [isLoadingClientHistory, setIsLoadingClientHistory] = useState(false);
```

**New Function**:
```javascript
const fetchClientCollections = async (clientId) => {
  setIsLoadingClientHistory(true);
  try {
    const response = await fetch(`${apiUrl}/api/memory-collection/client/${clientId}?limit=10`);
    // ... process response
  } finally {
    setIsLoadingClientHistory(false);
  }
};
```

**Effect Hook**:
```javascript
useEffect(() => {
  if (selectedClient) {
    fetchClientDetails(client.hostname);
    fetchClientCollections(selectedClient); // NEW
  } else {
    setClientCollections([]); // Clear when deselected
  }
}, [selectedClient, clients]);
```

## ตัวอย่างการใช้งาน (Usage Example)

### Scenario 1: เลือก Client ที่มีประวัติ

1. ผู้ใช้เลือก "DESKTOP-ABC123" จาก dropdown
2. ระบบแสดง loading indicator
3. แสดงตาราง 3 รายการ:
   - Memory dump เมื่อ 2 ชั่วโมงที่แล้ว (FINISHED, 8GB)
   - Memory dump เมื่อ 5 ชั่วโมงที่แล้ว (FINISHED, 7.8GB)
   - Memory dump เมื่อ 1 วันที่แล้ว (FINISHED, 8GB)
4. ผู้ใช้สามารถ download หรือ browse ใน VFS ได้ทันที

### Scenario 2: เลือก Client ที่ไม่มีประวัติ

1. ผู้ใช้เลือก "LAPTOP-XYZ789" จาก dropdown
2. ระบบแสดง loading indicator
3. แสดงข้อความ "No previous memory collections found for this client"
4. Card จะยังคงแสดงอยู่ พร้อมให้ทำ collection ใหม่

### Scenario 3: Collection กำลังทำงาน

1. ผู้ใช้ Start Collection สำหรับ client
2. Status แสดง "RUNNING" พร้อม spinning icon
3. ตารางประวัติด้านล่างแสดง collection ใหม่ที่กำลังทำงาน
4. เมื่อเสร็จ status จะเปลี่ยนเป็น "FINISHED" และแสดงปุ่ม Download

## Performance Considerations

### Caching
- ไม่มี cache ในปัจจุบัน - query ใหม่ทุกครั้งที่เลือก client
- สามารถเพิ่ม cache ใน frontend ได้ถ้าจำเป็น

### Query Optimization
- จำกัด limit ที่ 10 รายการเพื่อ performance
- Query เฉพาะ client_id ที่เลือก (ไม่ scan ทั้งระบบ)
- Order by create_time DESC เพื่อได้ collections ล่าสุด

### Real-time Updates
- ไม่มี auto-refresh ในปัจจุบัน
- ผู้ใช้ต้อง refresh หน้าหรือเลือก client ใหม่
- สามารถเพิ่ม polling interval ได้ถ้าต้องการ

## Differences: Client-Specific vs All Recent

### Client-Specific Collections
- แสดงเฉพาะ client ที่เลือก
- แสดงทุก collection (ไม่จำกัดเวลา)
- จำกัดแค่ 10 รายการล่าสุด
- แสดงเฉพาะเมื่อเลือก client

### All Recent Collections (24h)
- แสดงทุก clients
- แสดงเฉพาะ 24 ชั่วโมงล่าสุด
- จำกัดแค่ 100 รายการ
- แสดงตลอดเวลา (ไม่ขึ้นกับการเลือก client)

## Troubleshooting

### ไม่แสดงตาราง

**สาเหตุ**:
1. ยังไม่ได้เลือก client
   - **วิธีแก้**: เลือก client จาก dropdown

2. Client ไม่มีประวัติ memory collections
   - **วิธีแก้**: ปกติ - แสดงข้อความ "No previous memory collections"

3. API error
   - **วิธีแก้**: ตรวจสอบ console log, ตรวจสอบ backend connection

### แสดงข้อมูลผิด

**สาเหตุ**: Cache จาก client ก่อนหน้า

**วิธีแก้**:
- ตรวจสอบ useEffect dependency array
- ตรวจสอบว่า clearClientCollections ทำงานเมื่อ deselect

### Download link ไม่ทำงาน

**สาเหตุ**: Collection status ไม่ใช่ FINISHED

**วิธีแก้**:
- รอให้ collection เสร็จ
- ใช้ VFS link แทน

## Future Enhancements

1. **Auto-refresh**: Polling ทุก 30 วินาทีเมื่อมี RUNNING collections
2. **Filter by Status**: กรองแสดงเฉพาะ FINISHED, RUNNING, etc.
3. **Export History**: Export ประวัติเป็น CSV/JSON
4. **Delete Old Collections**: ลบ collections เก่าที่ไม่ใช้แล้ว
5. **Comparison Tool**: เปรียบเทียบ memory dumps หลายๆ ครั้ง
6. **Timeline View**: แสดง collections บน timeline
7. **Notes/Tags**: เพิ่ม notes หรือ tags ให้แต่ละ collection
8. **Notification**: แจ้งเตือนเมื่อ collection เสร็จ

## Related Files

**Backend**:
- `velociraptor_agent/memory_collection_api.py` - API router with new endpoint
- `velociraptor_agent/velociraptor_api.py` - Main app with router registration

**Frontend**:
- `src/components/MemoryCollection.jsx` - Main component with new UI
- `src/components/MemoryCollection.css` - Existing styles (reused)

**Documentation**:
- `docs/CLIENT_SPECIFIC_COLLECTIONS.md` - This file
- `docs/MEMORY_COLLECTION_HISTORY.md` - Related: All recent collections
