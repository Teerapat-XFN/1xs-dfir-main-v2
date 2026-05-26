import React, { useState, useEffect, useRef } from 'react';
import { getDfirAuthHeaders } from '../utils/authFetch';
import './ForensicTriageProgress.css';

/**
 * Forensic Triage Progress Tracker Component
 *
 * Features:
 * - Real-time progress tracking via polling
 * - Persistent state across page refresh
 * - Auto-prepare download when complete
 * - Auto-download with browser tab management
 * - Multiple concurrent flows support
 */

const POLL_INTERVAL_MS = 3000; // Poll every 3 seconds
const MAX_POLL_ATTEMPTS = 1200; // Max 1 hour

const FlowStatus = {
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  PREPARING: 'PREPARING',
  READY: 'READY',
  FINISHED: 'FINISHED',
  ERROR: 'ERROR'
};

const ForensicTriageProgress = ({ clientId, flowId, hostname, onDismiss, apiBaseUrl, title, collectionType }) => {
  const [progress, setProgress] = useState({
    status: FlowStatus.PENDING,
    progress_percent: 0,
    total_rows: 0,
    uploaded_bytes: 0,
    expected_bytes: 0,
    duration_seconds: 0,
    download_url: null,
    error: null
  });

  const pollCountRef = useRef(0);
  const pollIntervalRef = useRef(null);

  const API_BASE = apiBaseUrl || (
    typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL
      ? window.APP_CONFIG.VELOCIRAPTOR_API_URL
      : ''
  );

  // Start tracking on mount
  useEffect(() => {
    startTracking();
    return () => {
      stopPolling();
    };
  }, [clientId, flowId]);

  const startTracking = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/forensic-triage/start-tracking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getDfirAuthHeaders() },
        body: JSON.stringify({ client_id: clientId, flow_id: flowId, collection_type: collectionType || 'forensic_triage' })
      });

      if (response.ok) {
        const data = await response.json();
        setProgress(data);
        // Only skip polling if fully done (READY) or error
        if (data.status !== FlowStatus.READY &&
            data.status !== FlowStatus.ERROR) {
          startPolling();
        }
      } else {
        console.error('Failed to start tracking:', response.statusText);
        setProgress(prev => ({
          ...prev,
          status: FlowStatus.ERROR,
          error: 'Failed to start tracking'
        }));
      }
    } catch (error) {
      console.error('Error starting tracking:', error);
      setProgress(prev => ({
        ...prev,
        status: FlowStatus.ERROR,
        error: error.message
      }));
    }
  };

  const startPolling = () => {
    stopPolling(); // Clear any existing interval

    pollIntervalRef.current = setInterval(async () => {
      pollCountRef.current++;

      try {
        const response = await fetch(`${API_BASE}/api/forensic-triage/progress/${clientId}/${flowId}`, {
          headers: getDfirAuthHeaders()
        });

        if (response.ok) {
          const data = await response.json();
          setProgress(data);

          // Stop polling only when fully done (READY) or error
          if (data.status === FlowStatus.READY ||
              data.status === FlowStatus.ERROR) {
            stopPolling();

            // Auto-dismiss after READY or ERROR
            setTimeout(() => {
              handleDismiss();
            }, 3000);
          }
          // Keep polling during PREPARING and FINISHED (backend will transition to PREPARING→READY)

          // Stop polling after max attempts
          if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
            console.warn('Max poll attempts reached');
            stopPolling();
          }
        }
      } catch (error) {
        console.error('Error polling progress:', error);

        // Stop polling after several failures
        if (pollCountRef.current > 10) {
          stopPolling();
          setProgress(prev => ({
            ...prev,
            status: FlowStatus.ERROR,
            error: 'Lost connection to server'
          }));
        }
      }
    }, POLL_INTERVAL_MS);
  };

  const stopPolling = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  };

  const handleDismiss = async () => {
    stopPolling();

    // Delete saved state from backend
    try {
      await fetch(`${API_BASE}/api/forensic-triage/state/${clientId}/${flowId}`, {
        method: 'DELETE',
        headers: getDfirAuthHeaders()
      });
    } catch (error) {
      console.error('Error deleting state:', error);
    }

    if (onDismiss) {
      onDismiss();
    }
  };

  const getStatusMessage = () => {
    const { status, progress_percent } = progress;
    const messages = {
      [FlowStatus.PENDING]: 'กำลังรอเริ่มต้น...',
      [FlowStatus.RUNNING]: `กำลังเก็บหลักฐาน... ${progress_percent}% เสร็จสิ้น`,
      [FlowStatus.PREPARING]: 'กำลังเตรียมไฟล์...',
      [FlowStatus.READY]: 'เสร็จสิ้น — ดาวน์โหลดได้ที่รายการด้านล่าง',
      [FlowStatus.FINISHED]: 'เสร็จสิ้น — ดาวน์โหลดได้ที่รายการด้านล่าง',
      [FlowStatus.ERROR]: 'เกิดข้อผิดพลาด'
    };
    return messages[status] || 'สถานะไม่ทราบ';
  };

  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 MB';
    const mb = bytes / (1024 * 1024);
    const gb = bytes / (1024 * 1024 * 1024);
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
  };

  const formatDuration = (seconds) => {
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) {
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return `${mins}m ${secs}s`;
    }
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return `${hours}h ${mins}m`;
  };

  const progressPercent = Number.isFinite(Number(progress.progress_percent))
    ? Math.max(0, Math.min(100, Number(progress.progress_percent)))
    : 0;

  return (
    <div className="forensic-triage-progress">
      <div className="progress-header">
        <h4>{title || '🔍 Forensic Triage Collection'}</h4>
        <button className="close-btn" onClick={handleDismiss} title="ปิด">
          ×
        </button>
      </div>

      <div className="progress-info">
        <div className="client-info">
          <strong>Client:</strong> {hostname || clientId}
        </div>
        <div className="flow-info">
          <strong>Flow:</strong> {flowId}
        </div>
      </div>

      <div className="progress-status">
        <span className="status-text">{getStatusMessage()}</span>
        <span className={`status-badge status-${progress.status.toLowerCase()}`}>
          {progress.status}
        </span>
      </div>

      <div className={`forensic-progress-track ${progress.status === FlowStatus.RUNNING || progress.status === FlowStatus.PREPARING ? 'loading' : ''}`}>
        <div
          className={`forensic-progress-fill ${progress.status === FlowStatus.PREPARING ? 'preparing' : ''}`}
          style={{ width: `${progressPercent}%` }}
        />
        <span className="forensic-progress-text">{progress.status === FlowStatus.PREPARING ? 'กำลังเตรียมไฟล์...' : `${progressPercent}%`}</span>
      </div>

      <div className="progress-details">
        <div className="detail-item">
          <span className="detail-label">เก็บข้อมูลแล้ว:</span>
          <span className="detail-value">{progress.total_rows.toLocaleString()} rows</span>
        </div>
        <div className="detail-item">
          <span className="detail-label">อัพโหลดแล้ว:</span>
          <span className="detail-value">
            {progress.expected_bytes > 0 && progress.uploaded_bytes < progress.expected_bytes
              ? `${formatBytes(progress.uploaded_bytes)} / ${formatBytes(progress.expected_bytes)}`
              : formatBytes(progress.uploaded_bytes)
            }
          </span>
        </div>
        <div className="detail-item">
          <span className="detail-label">ระยะเวลา:</span>
          <span className="detail-value">{formatDuration(progress.duration_seconds)}</span>
        </div>
      </div>

      {progress.status === FlowStatus.ERROR && progress.error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          <span>{progress.error}</span>
        </div>
      )}
    </div>
  );
};

// Container component to manage multiple progress trackers
export const ForensicTriageProgressContainer = ({
  apiBaseUrl,
  title,
  containerTitle,
  eventName = 'forensic-triage-start',
  collectionType = 'forensic_triage',
}) => {
  const [activeFlows, setActiveFlows] = useState([]);

  const API_BASE = apiBaseUrl || (
    typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL
      ? window.APP_CONFIG.VELOCIRAPTOR_API_URL
      : ''
  );

  // Restore active flows on mount
  useEffect(() => {
    restoreActiveFlows();
  }, []);

  // Listen for new flow start events
  useEffect(() => {
    const handleFlowStart = (event) => {
      const { clientId, flowId, hostname } = event.detail;
      console.log(`📊 ProgressContainer received ${eventName}:`, { clientId, flowId, hostname });
      addFlow(clientId, flowId, hostname);
    };

    window.addEventListener(eventName, handleFlowStart);

    return () => {
      window.removeEventListener(eventName, handleFlowStart);
    };
  }, [eventName]);

  const restoreActiveFlows = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/forensic-triage/active-flows?collection_type=${collectionType}`, {
        headers: getDfirAuthHeaders()
      });

      if (response.ok) {
        const result = await response.json();

        if (result.success && result.flows) {
          console.log('Restoring', result.flows.length, 'active flows');
          setActiveFlows(result.flows);
        }
      }
    } catch (error) {
      console.error('Error restoring active flows:', error);
    }
  };

  const addFlow = (clientId, flowId, hostname) => {
    setActiveFlows(prev => {
      // Check if flow already exists
      const exists = prev.some(flow =>
        flow.client_id === clientId && flow.flow_id === flowId
      );

      if (!exists) {
        console.log('➕ Adding new flow to progress tracker:', { clientId, flowId, hostname });
        return [...prev, { client_id: clientId, flow_id: flowId, hostname }];
      }

      console.log('⚠️ Flow already exists in tracker:', { clientId, flowId });
      return prev;
    });
  };

  const removeFlow = (clientId, flowId) => {
    setActiveFlows(prev =>
      prev.filter(flow => !(flow.client_id === clientId && flow.flow_id === flowId))
    );
  };

  return (
    <div className="forensic-triage-progress-container">
      {activeFlows.length > 0 && (
        <div style={{ marginBottom: '10px' }}>
          <h3 style={{ fontSize: '18px', fontWeight: '600', color: '#333', margin: '0 0 10px 0' }}>
            {containerTitle || '📊 Forensic Triage Collection Progress'}
          </h3>
        </div>
      )}
      {activeFlows.map(flow => (
        <ForensicTriageProgress
          key={`${flow.client_id}:${flow.flow_id}`}
          clientId={flow.client_id}
          flowId={flow.flow_id}
          hostname={flow.hostname}
          apiBaseUrl={API_BASE}
          title={title}
          collectionType={collectionType}
          onDismiss={() => removeFlow(flow.client_id, flow.flow_id)}
        />
      ))}
    </div>
  );
};

// Export both components
export default ForensicTriageProgress;
export { ForensicTriageProgress };

// Helper function to start tracking from anywhere in the app
export const startForensicTriageTracking = (clientId, flowId, hostname) => {
  const event = new CustomEvent('forensic-triage-start', {
    detail: { clientId, flowId, hostname }
  });
  window.dispatchEvent(event);
};

// Helper function to start memory collection tracking
export const startMemoryCollectionTracking = (clientId, flowId, hostname) => {
  const event = new CustomEvent('memory-collection-start', {
    detail: { clientId, flowId, hostname }
  });
  window.dispatchEvent(event);
};
