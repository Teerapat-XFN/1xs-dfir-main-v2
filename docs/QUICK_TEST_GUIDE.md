# 🚀 Quick Test Guide - Progress Bar

## วิธีทดสอบอย่างรวดเร็ว

### ขั้นตอนที่ 1: เปิด Browser Console (F12)

เปิด Web UI และไปที่หน้า Triage Analysis

### ขั้นตอนที่ 2: Test Event Manually

พิมพ์ใน Console:

```javascript
// Test 1: ตรวจสอบว่า container mount หรือไม่
console.log('Container:', document.querySelector('.forensic-triage-progress-container'));
// ควรเห็น: <div class="forensic-triage-progress-container">...

// Test 2: Dispatch event เพื่อเพิ่ม progress bar
window.dispatchEvent(new CustomEvent('forensic-triage-start', {
  detail: {
    clientId: 'C.test123',
    flowId: 'F.test456',
    hostname: 'TEST-MACHINE'
  }
}));

// Test 3: ตรวจสอบว่ามี progress bar เพิ่มมาหรือไม่
console.log('Progress bars:', document.querySelectorAll('.forensic-triage-progress').length);
// ควรเห็น: 1 (หรือมากกว่า ถ้ามีหลาย flows)
```

### ข้อความที่ควรเห็นใน Console:

```
📊 ForensicTriageProgressContainer received event: {clientId: "C.test123", flowId: "F.test456", hostname: "TEST-MACHINE"}
➕ Adding new flow to progress tracker: {clientId: "C.test123", flowId: "F.test456", hostname: "TEST-MACHINE"}
```

### หลังจาก dispatch event แล้ว:

Progress bar ควรปรากฏบนหน้าเว็บ!

---

## ทดสอบกับ Forensic Triage จริง

### 1. ไปที่ Forensic > Triage > Analysis

### 2. เปิด Console (F12) ก่อนกด Analyze

### 3. เลือก Tool และกด Start Analysis

ดูใน Console ว่ามีข้อความนี้หรือไม่:

```
🔍 Forensic Triage tool detected, starting progress tracking...
✅ Flow ID found: F.ABC123
🚀 Starting forensic triage tracking...
📊 Forensic Triage Progress Started: {...}
📊 ForensicTriageProgressContainer received event: {...}
➕ Adding new flow to progress tracker: {...}
```

### 4. ตรวจสอบ Progress Bar

หลังกด Start Analysis ควรเห็น Progress Bar ปรากฏทันที!

**ตำแหน่ง:** ระหว่าง Success Message และ Analyzed Clients Section

**หน้าตา:**
```
📊 Forensic Triage Collection Progress
┌─────────────────────────────────────────┐
│ 🔍 Forensic Triage Collection     [×]  │
│ Client: TEST-MACHINE                    │
│ Flow: F.ABC123                          │
│ Status: RUNNING                         │
│ ████████████░░░░░░░░░░ 45%             │
│ Collected: 5,420 rows                   │
│ Uploaded: 135.0 MB / 300.0 MB           │
│ Duration: 2m 5s                         │
└─────────────────────────────────────────┘
```

---

## ⚠️ ถ้าไม่เห็น Progress Bar

### ปัญหา 1: Backend ไม่ return flow_id

**ตรวจสอบ:** Network tab > POST /api/triage/analyze

**Response ควรมี:**
```json
{
  "status": "success",
  "data": {
    "flow_id": "F.ABC123",  // ⭐ ต้องมี!
    ...
  }
}
```

**ถ้าไม่มี flow_id:**
- Backend ยังไม่ support progress tracking
- ต้องแก้ไข backend ให้ return flow_id

---

### ปัญหา 2: Event ไม่ถูก dispatch

**ตรวจสอบ Console:**
- ถ้าไม่เห็น `🔍 Forensic Triage tool detected...`
- แสดงว่า `selectedTools.includes('forensic_triage')` = false

**แก้ไข:**
- ตรวจสอบว่า tool ID ถูกต้อง
- ดูว่า `selectedTools` มีอะไรบ้าง: `console.log(selectedTools)`

---

### ปัญหา 3: Component ไม่โหลด

**ตรวจสอบ:**
```javascript
console.log('Container:', document.querySelector('.forensic-triage-progress-container'));
```

**ถ้า return null:**
- Component ไม่ได้ mount
- Check import และ JSX

---

## 📋 Checklist

หลังแก้ไขเสร็จ:

- [x] Container mount เสมอ (ไม่มี condition)
- [x] Event listener ใน ForensicTriageProgressContainer
- [x] Event listener ใน TriageAnalysis
- [x] startForensicTriageTracking dispatch event
- [x] addFlow function ใช้ setActiveFlows กับ prev
- [ ] Backend return flow_id ← **ต้องทำ!**

---

## 💡 Tips

1. **Test ด้วย Manual Event ก่อน** - ใช้ code ในขั้นตอนที่ 2
2. **ดู Console ทุกครั้ง** - มี debug messages เยอะ
3. **Hard Refresh (Ctrl+Shift+R)** - เมื่อแก้ไข code
4. **ใช้ React DevTools** - ดู state แบบ real-time

---

## 🎉 Success!

ถ้าเห็น Progress Bar แสดงว่า integrate สำเร็จแล้ว!

ขั้นตอนต่อไป:
1. ให้ backend return flow_id
2. ทดสอบกับ flow จริง
3. ตรวจสอบว่า progress update ทุก 3 วินาที
4. ทดสอบ auto-download เมื่อเสร็จ

Good luck! 🚀
