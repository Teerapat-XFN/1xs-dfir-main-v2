# 🧪 Test Progress Bar - Console Commands

## วิธีทดสอบใน Browser Console

### ขั้นตอนที่ 1: เปิด Web UI

```bash
cd /Users/arsene/code/consolidate_web_sse_v2
npm run dev
```

เปิดหน้า: http://localhost:3000
ไปที่: **Forensic > Triage > Analysis**

---

### ขั้นตอนที่ 2: เปิด Browser Console

กด **F12** (Windows) หรือ **Cmd+Option+J** (Mac)

---

### ขั้นตอนที่ 3: ทดสอบ Component Mount

พิมพ์คำสั่งนี้ใน Console:

```javascript
// ตรวจสอบว่า Container mount หรือไม่
console.log('Container:', document.querySelector('.forensic-triage-progress-container'));
```

**ผลที่ควรได้:**
```
Container: <div class="forensic-triage-progress-container">...</div>
```

✅ ถ้าเห็น div element = Component mount แล้ว
❌ ถ้าเห็น null = Component ไม่ mount (มีปัญหา)

---

### ขั้นตอนที่ 4: ทดสอบ Event Dispatch

พิมพ์คำสั่งนี้:

```javascript
// Dispatch event เพื่อสร้าง Progress Bar ทดสอบ
window.dispatchEvent(new CustomEvent('forensic-triage-start', {
  detail: {
    clientId: 'C.test123',
    flowId: 'F.test456',
    hostname: 'TEST-MACHINE'
  }
}));
```

**ข้อความที่ควรเห็นใน Console:**
```
📊 ForensicTriageProgressContainer received event: {clientId: "C.test123", flowId: "F.test456", hostname: "TEST-MACHINE"}
➕ Adding new flow to progress tracker: {clientId: "C.test123", flowId: "F.test456", hostname: "TEST-MACHINE"}
```

---

### ขั้นตอนที่ 5: ตรวจสอบว่า Progress Bar ปรากฏ

พิมพ์คำสั่งนี้:

```javascript
// นับจำนวน Progress Bars ที่มี
console.log('Progress bars:', document.querySelectorAll('.forensic-triage-progress').length);
```

**ผลที่ควรได้:**
```
Progress bars: 1
```

✅ ถ้าเห็น 1 = Progress bar แสดงแล้ว!
❌ ถ้าเห็น 0 = Progress bar ไม่แสดง (มีปัญหา)

---

### ขั้นตอนที่ 6: ดู Progress Bar บนหน้าจอ

**หลังจาก dispatch event แล้ว ควรเห็น Progress Bar แสดงบนหน้าเว็บ:**

```
┌─────────────────────────────────────────┐
│ 🔍 Forensic Triage Collection     [×]  │
│ Client: TEST-MACHINE                    │
│ Flow: F.test456                         │
│ Status: กำลังรอเริ่มต้น...            │
│ ░░░░░░░░░░░░░░░░░░░░ 0%                │
│ Collected: 0 rows                       │
│ Uploaded: 0 MB / 0 MB                   │
│ Duration: 0s                            │
└─────────────────────────────────────────┘
```

**หมายเหตุ:**
- อาจมี error เรื่อง API เพราะไม่มี Flow จริงใน backend (นี่เป็นเรื่องปกติ)
- สิ่งสำคัญคือ Progress Bar **ต้องแสดงบนหน้าจอ**

---

## 🔍 ทดสอบกับ Forensic Triage จริง

### ขั้นตอนการทดสอบ:

1. **เปิด Console ก่อนกด Analyze**
   - กด F12
   - ไปที่ Console tab

2. **เลือก Tool และกด Start Analysis**
   - เลือก **Forensic Triage Collection**
   - กด **Start Analysis**

3. **ดู Console Messages**

**ข้อความที่ควรเห็น:**
```
🔍 Forensic Triage tool detected, starting progress tracking...
✅ Flow ID found: F.ABC123
🚀 Starting forensic triage tracking...
📊 Forensic Triage Progress Started: {clientId: "C.xxx", flowId: "F.xxx", hostname: "..."}
📊 ForensicTriageProgressContainer received event: {clientId: "C.xxx", flowId: "F.xxx", hostname: "..."}
➕ Adding new flow to progress tracker: {clientId: "C.xxx", flowId: "F.xxx", hostname: "..."}
```

---

## ❌ ถ้าเห็นข้อความนี้แทน

### กรณีที่ 1: ไม่มี flow_id

```
🔍 Forensic Triage tool detected, starting progress tracking...
⚠️ No flow_id in response. Cannot start progress tracking.
Response data: {...}
```

**สาเหตุ:** Backend ไม่ return `flow_id`

**วิธีแก้:**
1. ตรวจสอบ Network tab > ดูที่ POST `/api/triage/analyze`
2. ดู Response ว่ามี `flow_id` หรือไม่:
```json
{
  "status": "success",
  "data": {
    "flow_id": "F.ABC123",  // ⭐ ต้องมี!
    "hostname": "...",
    ...
  }
}
```

**ถ้าไม่มี flow_id:**
- Backend ยังไม่ support progress tracking
- ต้องแก้ไข backend code ให้ return flow_id

---

### กรณีที่ 2: ไม่เห็นข้อความเลย

**สาเหตุที่เป็นไปได้:**

1. **Tool ID ไม่ตรง**
   ```javascript
   // ตรวจสอบ selected tools
   console.log('Selected tools:', selectedTools);
   // ควรเห็น: ["forensic_triage"]
   ```

2. **Component ไม่ mount**
   ```javascript
   console.log('Container:', document.querySelector('.forensic-triage-progress-container'));
   // ควเห็น: <div class="...">
   ```

---

## 🎯 Quick Debug Checklist

```javascript
// 1. ตรวจสอบ Container
console.log('1. Container:', document.querySelector('.forensic-triage-progress-container'));

// 2. Dispatch Test Event
window.dispatchEvent(new CustomEvent('forensic-triage-start', {
  detail: { clientId: 'C.test', flowId: 'F.test', hostname: 'TEST' }
}));

// 3. นับ Progress Bars
console.log('2. Progress bars:', document.querySelectorAll('.forensic-triage-progress').length);

// 4. ตรวจสอบ HTML
console.log('3. HTML:', document.querySelector('.forensic-triage-progress-container')?.innerHTML);
```

---

## ✅ Success Criteria

ถ้า Progress Bar ทำงานได้ คุณจะเห็น:

1. ✅ Container mount (`<div class="forensic-triage-progress-container">`)
2. ✅ Event listener ทำงาน (เห็น console messages)
3. ✅ Progress bar ปรากฏบนหน้าจอ (มองเห็นได้ด้วยตา)
4. ✅ Progress update ทุก 3 วินาที (เลข % เปลี่ยน)

---

## 📸 Screenshot Locations

Progress Bar ควรแสดง **ระหว่าง Success Message และ Analyzed Clients Section**

**ตำแหน่งบนหน้าจอ:**
```
┌─────────────────────────────────────────┐
│ ✅ Analysis started successfully!      │ ← Success Message
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ 📊 Forensic Triage Collection Progress  │ ← Progress Bar Section
│ ┌───────────────────────────────────┐   │
│ │ 🔍 Forensic Triage Collection [×] │   │
│ │ Client: HOSTNAME                  │   │
│ │ Flow: F.ABC123                    │   │
│ │ Status: RUNNING                   │   │
│ │ ████████░░░░░░░░░░░ 45%          │   │
│ └───────────────────────────────────┘   │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│ 📋 Analyzed Clients (1 client)          │ ← Analyzed Clients Section
└─────────────────────────────────────────┘
```

---

## 💡 Tips

1. **Test manual event first** - ถ้าทำงานแสดงว่า component ไม่มีปัญหา
2. **Check Network tab** - ดู API response มี flow_id หรือไม่
3. **Hard refresh** - กด Ctrl+Shift+R (Cmd+Shift+R on Mac)
4. **Clear browser cache** - ถ้า CSS/JS ไม่อัพเดต

Good luck! 🚀
