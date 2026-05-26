/**
 * ตัวอย่างการแก้ไข TriageAnalysis.jsx
 * เพื่อ integrate Forensic Triage Progress Tracking
 *
 * ⭐ หมายเหตุ: นี่คือตัวอย่างเท่านั้น ไม่ใช่ไฟล์เต็ม
 * แสดงเฉพาะส่วนที่ต้องเพิ่ม/แก้ไข
 */

// ============================================
// ส่วนที่ 1: เพิ่ม Import ที่ด้านบนสุดของไฟล์
// ============================================
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import ProcessTreeVisualization from './ProcessTreeVisualization';
import ProcessTreeFromFile from './ProcessTreeFromFile';
import Timeline from './Timeline';
import './TriageAnalysis.css';

// ⭐ เพิ่มบรรทัดนี้
import { ForensicTriageProgressContainer, startForensicTriageTracking } from './ForensicTriageProgress';


// ============================================
// ส่วนที่ 2: เพิ่ม State ใน Component
// ============================================
const TriageAnalysis = () => {
  const [clientId, setClientId] = useState('');
  const [selectedTools, setSelectedTools] = useState([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResults, setAnalysisResults] = useState(null);
  // ... existing states

  // ⭐ เพิ่ม state นี้
  const [activeForensicFlows, setActiveForensicFlows] = useState([]);

  // ... rest of states


  // ============================================
  // ส่วนที่ 3: เพิ่ม useEffect สำหรับ Event Listener
  // ============================================

  // ⭐ เพิ่ม useEffect นี้ (ใส่หลัง existing useEffects)
  useEffect(() => {
    // Listen for forensic triage start events
    const handleForensicTriageStart = (event) => {
      const { clientId, flowId, hostname } = event.detail;
      console.log('📊 Forensic Triage Progress Started:', { clientId, flowId, hostname });

      setActiveForensicFlows(prev => {
        // Check if already exists
        const exists = prev.find(f => f.clientId === clientId && f.flowId === flowId);
        if (!exists) {
          return [...prev, { clientId, flowId, hostname }];
        }
        return prev;
      });
    };

    window.addEventListener('forensic-triage-start', handleForensicTriageStart);

    return () => {
      window.removeEventListener('forensic-triage-start', handleForensicTriageStart);
    };
  }, []);


  // ============================================
  // ส่วนที่ 4: แก้ไข handleAnalyze Function
  // ============================================

  const handleAnalyze = async () => {
    // ... existing code ...

    try {
      // ... existing code ...

      const response = await fetch(`${API_BASE_URL}/api/triage/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      const data = await response.json();

      if (response.ok) {
        console.log('Setting analysis results:', data.data);

        // Merge new results with existing results
        setAnalysisResults(prevResults => ({
          ...prevResults,
          ...data.data
        }));
        setSelectedClient(clientId);

        // ⭐⭐⭐ เพิ่มส่วนนี้: เริ่ม Progress Tracking สำหรับ Forensic Triage ⭐⭐⭐
        if (selectedTools.includes('forensic_triage')) {
          console.log('🔍 Forensic Triage tool detected, starting progress tracking...');

          // ดึง flow_id จาก response
          const flowId = data.data?.flow_id;

          if (flowId) {
            console.log('✅ Flow ID found:', flowId);

            // ดึง hostname (ถ้ามี)
            const hostname = data.data?.hostname || data.data?.client_hostname || clientId;

            // เริ่ม progress tracking
            console.log('🚀 Starting forensic triage tracking...');
            startForensicTriageTracking(clientId, flowId, hostname);
          } else {
            console.warn('⚠️ No flow_id in response. Cannot start progress tracking.');
            console.log('Response data:', data.data);
          }
        }
        // ⭐⭐⭐ จบส่วนที่เพิ่ม ⭐⭐⭐

        // ... rest of existing code (Installed Programs logging, etc.)
        if (data.data && data.data.windows_sys_programs) {
          // ... existing Installed Programs code ...
        }

      } else {
        // ... existing error handling ...
      }

    } catch (err) {
      // ... existing error handling ...
    }
  };


  // ============================================
  // ส่วนที่ 5: แก้ไข JSX Return
  // ============================================

  return (
    <div className="triage-analysis-container">
      <h2 className="text-2xl font-bold mb-4">{t.triageAnalysisTitle}</h2>

      {/* Client Selection Section */}
      <div className="client-selection-section">
        {/* ... existing client selection code ... */}
      </div>

      {/* ⭐⭐⭐ เพิ่มส่วนนี้: Forensic Triage Progress Bars ⭐⭐⭐ */}
      {activeForensicFlows.length > 0 && (
        <div className="forensic-progress-section" style={{ marginTop: '20px', marginBottom: '20px' }}>
          <h3 style={{ marginBottom: '10px', fontSize: '18px', fontWeight: '600' }}>
            📊 Forensic Triage Collection Progress
          </h3>
          <ForensicTriageProgressContainer
            apiBaseUrl={API_BASE_URL}
          />
        </div>
      )}
      {/* ⭐⭐⭐ จบส่วนที่เพิ่ม ⭐⭐⭐ */}

      {/* Analysis Status */}
      {isAnalyzing && (
        <div className="analysis-status">
          {/* ... existing loading animation ... */}
        </div>
      )}

      {/* Analysis Results Section */}
      {analysisResults && (
        <div className="analysis-results">
          {/* ... existing results display ... */}
        </div>
      )}

      {/* ... rest of existing JSX ... */}
    </div>
  );
};

export default TriageAnalysis;


// ============================================
// สรุปสิ่งที่ต้องทำ:
// ============================================

/*
1. ✅ เพิ่ม import ForensicTriageProgressContainer และ startForensicTriageTracking
2. ✅ เพิ่ม state: activeForensicFlows
3. ✅ เพิ่ม useEffect สำหรับ event listener
4. ✅ แก้ไข handleAnalyze เพื่อเรียก startForensicTriageTracking
5. ✅ เพิ่ม Progress Container ใน JSX
*/

/*
หลังจากแก้ไขเสร็จ Workflow จะเป็น:

1. User เลือก Forensic Triage Collection tool
2. กด Analyze
3. Backend start collection และ return flow_id
4. Frontend เรียก startForensicTriageTracking(clientId, flowId, hostname)
5. Progress bar ปรากฏ
6. Auto-poll progress ทุก 3 วินาที
7. เมื่อเสร็จ auto-prepare download
8. แสดงปุ่ม download และ auto-download
9. Browser tab ปิดอัตโนมัติ

Perfect! 🎉
*/
