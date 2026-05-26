import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import ProcessTreeVisualization from './ProcessTreeVisualization';

const ProcessTreeFromFile = ({ clientId }) => {
  const { t } = useLanguage();
  const [triageData, setTriageData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // ใช้ runtime config หรือ fallback เป็น localhost:8001
  const getApiBaseUrl = () => {
    // ลองอ่านจาก window.APP_CONFIG ก่อน (runtime config)
    if (typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL) {
      return window.APP_CONFIG.VELOCIRAPTOR_API_URL;
    }

    // ลองอ่านจาก environment variable (build time)
    if (typeof process !== 'undefined' && process.env?.REACT_APP_VELOCIRAPTOR_API_URL) {
      return process.env.REACT_APP_VELOCIRAPTOR_API_URL;
    }

    // fallback เป็น default
    return '';
  };

  const API_BASE_URL = getApiBaseUrl();

  useEffect(() => {
    if (clientId) {
      loadTriageDataFromFile();
    }
  }, [clientId]);

  const loadTriageDataFromFile = async () => {
    setIsLoading(true);
    setError('');

    try {
      // เรียก API เพื่อโหลดข้อมูล triage ที่ save ไว้แล้ว
      const response = await fetch(`${API_BASE_URL}/api/triage/results/${clientId}`);

      if (response.ok) {
        const data = await response.json();

        // ตรวจสอบว่ามี pslist data หรือไม่
        if (data.data && data.data.pslist) {
          const pslistData = data.data.pslist;

          // รูปแบบที่ 1: MCP Response object ที่มี .content array
          if (pslistData.content && Array.isArray(pslistData.content)) {
            const pslistContent = pslistData.content;

            if (pslistContent.length > 0) {
              const firstItem = pslistContent[0];

              // ยืนยันว่าเป็นข้อมูล pslist จริง (มี PID, Name, etc.)
              if (firstItem.text) {
                try {
                  const processData = JSON.parse(firstItem.text);
                  if (processData.Pid !== undefined && processData.Name) {
                    setTriageData(data.data);
                    console.log('✅ Loaded REAL triage data from Velociraptor pslist (MCP format)');
                    console.log(`📊 Found ${pslistContent.length} processes`);
                  } else {
                    setError('Invalid pslist data format - missing required fields');
                  }
                } catch (e) {
                  setError('Failed to parse pslist data');
                }
              } else {
                setError('Invalid pslist data structure');
              }
            } else {
              setError('Empty or invalid pslist content');
            }
          }
          // รูปแบบที่ 2: Direct array (จากการ extract MCP content แล้ว)
          else if (Array.isArray(pslistData)) {
            if (pslistData.length > 0) {
              const firstItem = pslistData[0];

              // ยืนยันว่าเป็นข้อมูล pslist จริง (มี Pid, Name, etc.)
              if (firstItem && (firstItem.Pid !== undefined || firstItem.Name)) {
                // แปลงข้อมูลให้อยู่ในรูปแบบที่ ProcessTreeVisualization ใช้งานได้
                // สร้าง object ที่มี .content property เหมือน MCP Response format
                const normalizedData = {
                  ...data.data,
                  pslist: {
                    content: pslistData.map(process => ({
                      type: 'text',
                      text: JSON.stringify(process)
                    }))
                  }
                };
                setTriageData(normalizedData);
                console.log('✅ Loaded triage data from direct array format');
                console.log(`📊 Found ${pslistData.length} processes`);
              } else {
                setError('Invalid pslist data format - missing required fields (Pid, Name)');
              }
            } else {
              setError('Empty pslist array');
            }
          } else {
            setError('Invalid pslist data structure - not an array or MCP format');
          }
        } else {
          setError('No process list data found in saved results');
        }
      } else if (response.status === 404) {
        setError(`No saved analysis found for client ${clientId}`);
      } else {
        setError('Failed to load triage results');
      }
    } catch (error) {
      console.error('Error loading triage data:', error);
      setError('Failed to connect to server');
    } finally {
      setIsLoading(false);
    }
  };

  const refreshData = () => {
    loadTriageDataFromFile();
  };

  if (isLoading) {
    return (
      <div className="process-tree-container">
        <div className="loading-message">
          <p>Loading saved analysis results...</p>
          <div className="spinner"></div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="process-tree-container">
        <div className="error-message">
          <p>{error}</p>
          <button onClick={refreshData} className="retry-btn">
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!triageData || !triageData.pslist) {
    return (
      <div className="process-tree-container">
        <div className="no-data">
          <h4>📊 Process Tree Visualization</h4>
          <p>❌ ไม่มีข้อมูล Process Tree</p>
          <p>💡 ต้องเลือก <strong>Process List (PsList)</strong> ในขั้นตอนการวิเคราะห์เพื่อแสดง Process Tree</p>
          <div style={{ 
            background: '#f8f9fa', 
            padding: '15px', 
            borderRadius: '8px', 
            marginTop: '10px',
            border: '1px solid #e9ecef'
          }}>
            <p style={{ margin: '0 0 10px 0', fontWeight: 'bold', color: '#495057' }}>วิธีการแสดง Process Tree:</p>
            <ol style={{ margin: '0', paddingLeft: '20px', color: '#6c757d' }}>
              <li>เลือก <strong>Process List (PsList)</strong> ในรายการ Tools</li>
              <li>กดปุ่ม <strong>เริ่มการวิเคราะห์</strong></li>
              <li>Process Tree จะแสดงที่นี่หลังจากวิเคราะห์เสร็จ</li>
            </ol>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="process-tree-from-file">
      <div className="data-source-info">
        <div>
          <h4>📁 Process Tree from Saved Analysis</h4>
          <p>Client: {clientId} | Source: Triage Results</p>
          <p>✅ Data Source: REAL pslist from {triageData.pslist?.content?.length || 0} processes</p>
        </div>
        <button onClick={refreshData} className="refresh-btn">
          🔄 Refresh Data
        </button>
      </div>
      
      <ProcessTreeVisualization 
        pslistData={triageData.pslist} 
        clientId={clientId}
      />
    </div>
  );
};

export default ProcessTreeFromFile;