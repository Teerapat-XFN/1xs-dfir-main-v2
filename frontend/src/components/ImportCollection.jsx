import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../contexts/AuthContext';
import { getAuthToken, getDfirAuthHeaders } from '../utils/authFetch';
import './ImportCollection.css';

const API_BASE_URL = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

const ElapsedTime = ({ startTime }) => {
  const [elapsed, setElapsed] = React.useState(0);
  React.useEffect(() => {
    if (!startTime) return;
    const timer = setInterval(() => setElapsed(Math.floor(Date.now() / 1000 - startTime)), 1000);
    return () => clearInterval(timer);
  }, [startTime]);
  if (!startTime) return null;
  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return <span style={{ marginLeft: 8, color: '#94a3b8', fontSize: '0.85rem' }}>({m}m {s}s)</span>;
};

const ImportCollection = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [importStatus, setImportStatus] = useState(null);
  const [autoImport, setAutoImport] = useState(false);
  const [taskId, setTaskId] = useState(null);
  const [taskInfo, setTaskInfo] = useState(null);
  const [importHistory, setImportHistory] = useState([]);
  const fileInputRef = useRef(null);
  const pollRef = useRef(null);
  const xhrRef = useRef(null);

  const isInProgress = importStatus && !['uploaded', 'completed', 'error', null].includes(importStatus);

  useEffect(() => {
    fetchHistory();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // Warn before browser close/refresh during upload or import
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isInProgress || importStatus === 'uploading') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isInProgress, importStatus]);

  const fetchHistory = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/import-collection/history`, { headers: getDfirAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setImportHistory(data.tasks || []);
      }
    } catch (err) {
      console.warn('Failed to fetch import history:', err);
    }
  };

  const startPolling = useCallback((tid) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/import-collection/status/${tid}`, { headers: getDfirAuthHeaders() });
        if (res.ok) {
          const data = await res.json();
          setTaskInfo(data);
          setImportStatus(data.status);
          if (data.status === 'completed') {
            toast.success('Import completed successfully');
            clearInterval(pollRef.current);
            pollRef.current = null;
            fetchHistory();
          } else if (data.status === 'error') {
            toast.error(`Import failed: ${data.error || 'Unknown error'}`);
            clearInterval(pollRef.current);
            pollRef.current = null;
            fetchHistory();
          } else if (data.status === 'uploaded') {
            clearInterval(pollRef.current);
            pollRef.current = null;
            fetchHistory();
          }
        }
      } catch (err) {
        console.warn('Poll error:', err);
      }
    }, 3000);
  }, []);

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); setIsDragging(false); };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && file.name.toLowerCase().endsWith('.zip')) {
      setSelectedFile(file);
    } else {
      toast.warning('Please select a .zip file');
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (file) setSelectedFile(file);
  };

  const formatBytes = (bytes) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const handleUpload = () => {
    if (!selectedFile) return;
    setImportStatus('uploading');
    setUploadProgress(0);
    setTaskInfo(null);

    const formData = new FormData();
    formData.append('file', selectedFile);

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText);
          setTaskId(data.task_id);
          setTaskInfo(data);
          setImportStatus(data.status);
          if (data.status === 'uploaded') {
            toast.success('File uploaded successfully');
            fetchHistory();
          } else {
            toast.info('File uploaded, starting transfer & import...');
            startPolling(data.task_id);
          }
        } catch {
          setImportStatus('error');
          toast.error('Failed to parse server response');
        }
      } else {
        setImportStatus('error');
        try {
          const err = JSON.parse(xhr.responseText);
          toast.error(err.detail || 'Upload failed');
        } catch {
          toast.error(`Upload failed (HTTP ${xhr.status})`);
        }
      }
    });

    xhr.addEventListener('error', () => {
      setImportStatus('error');
      toast.error('Network error during upload');
    });

    const url = `${API_BASE_URL}/api/import-collection/upload?auto_import=${autoImport}`;
    xhr.open('POST', url);
    const token = getAuthToken();
    if (token) {
      xhr.setRequestHeader('X-DFIR-Auth-Token', token);
    }
    xhr.send(formData);
  };

  const handleTriggerImport = async (tid) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/import-collection/import/${tid}`, { method: 'POST', headers: getDfirAuthHeaders() });
      if (res.ok) {
        toast.info('Import started...');
        setTaskId(tid);
        setImportStatus('transferring');
        startPolling(tid);
        fetchHistory();
      } else {
        const err = await res.json();
        toast.error(err.detail || 'Failed to start import');
      }
    } catch (err) {
      toast.error('Failed to trigger import');
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setUploadProgress(0);
    setImportStatus(null);
    setTaskId(null);
    setTaskInfo(null);
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const getStatusBadge = (status) => {
    const map = {
      uploading: { label: 'Uploading', icon: 'fas fa-upload' },
      uploaded: { label: 'Uploaded', icon: 'fas fa-check' },
      transferring: { label: 'Transferring', icon: 'fas fa-exchange-alt' },
      importing: { label: 'Importing', icon: 'fas fa-cog fa-spin' },
      completed: { label: 'Completed', icon: 'fas fa-check-circle' },
      error: { label: 'Error', icon: 'fas fa-times-circle' },
    };
    const s = map[status] || { label: status || '-', icon: 'fas fa-question' };
    return <span className={`import-status-badge status-${status || 'unknown'}`}><i className={s.icon}></i> {s.label}</span>;
  };

  return (
    <div className="import-collection-container">
      {/* Header */}
      <div className="page-header">
        <h2><i className="fas fa-file-import"></i> Import Offline Collection</h2>
        <p>Upload an offline collector .zip file to import into the DFIR server</p>
      </div>

      {/* Warning banner during upload/import */}
      {(importStatus === 'uploading' || isInProgress) && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', marginBottom: 16,
          background: 'linear-gradient(135deg, #fef3c7, #fde68a)', border: '1px solid #f59e0b',
          borderRadius: 8, color: '#92400e', fontSize: '0.9rem', fontWeight: 500,
        }}>
          <i className="fas fa-exclamation-triangle" style={{ fontSize: 16 }}></i>
          <span>
            {importStatus === 'uploading'
              ? 'Uploading file... please do not close or navigate away from this page.'
              : 'Transfer & import in progress... you can navigate away, the process will continue in the background.'}
          </span>
        </div>
      )}

      {/* Upload Section */}
      <div>
        <div className="import-card">
          <div className="import-card-header">
            <h3><i className="fas fa-upload"></i> Upload Collection File</h3>
          </div>
          <div className="import-card-body">
            {!isInProgress ? (
              <>
                <div
                  className={`import-dropzone ${isDragging ? 'dragging' : ''} ${selectedFile ? 'has-file' : ''}`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".zip"
                    onChange={handleFileSelect}
                    style={{ display: 'none' }}
                  />
                  {selectedFile ? (
                    <div className="selected-file-info">
                      <i className="fas fa-file-archive"></i>
                      <div>
                        <strong>{selectedFile.name}</strong>
                        <span>{formatBytes(selectedFile.size)}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="dropzone-placeholder">
                      <i className="fas fa-cloud-upload-alt"></i>
                      <p>Drag & drop a .zip file here, or click to browse</p>
                      <small>Offline collector output (.zip)</small>
                    </div>
                  )}
                </div>

                <div className="import-options">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={autoImport}
                      onChange={(e) => setAutoImport(e.target.checked)}
                    />
                    Auto import after upload
                  </label>
                </div>

                {taskInfo?.error && importStatus === 'error' && (
                  <div className="import-error-msg">
                    <i className="fas fa-exclamation-circle"></i> {taskInfo.error}
                  </div>
                )}

                <div className="import-actions">
                  <button className="btn-import" onClick={handleUpload} disabled={!selectedFile}>
                    <i className="fas fa-upload"></i> {autoImport ? 'Upload & Import' : 'Upload'}
                  </button>
                  {selectedFile && (
                    <button className="btn-reset" onClick={handleReset}>
                      <i className="fas fa-times"></i> Clear
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="import-progress-section">
                {importStatus === 'uploading' && (
                  <div className="progress-block">
                    <div className="progress-label">
                      <i className="fas fa-upload"></i> Uploading {selectedFile?.name}...
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div className="progress-bar-container" style={{ flex: 1 }}>
                        <div className="import-progress-fill" style={{ width: `${uploadProgress}%` }}></div>
                      </div>
                      <span className="progress-text">{uploadProgress}%</span>
                      <button
                        onClick={() => {
                          if (xhrRef.current) { xhrRef.current.abort(); xhrRef.current = null; }
                          handleReset();
                          toast.info('Upload cancelled');
                        }}
                        style={{
                          padding: '6px 14px', borderRadius: 6, border: '1px solid #dc2626',
                          background: 'transparent', color: '#dc2626', fontSize: '0.8rem',
                          fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
                        }}
                      >
                        <i className="fas fa-times"></i> Cancel
                      </button>
                    </div>
                  </div>
                )}

                {importStatus === 'transferring' && (
                  <div className="import-spinner">
                    <i className="fas fa-exchange-alt fa-spin"></i> Transferring file to DFIR server...
                    {taskInfo?.filename && <span style={{ marginLeft: 8, color: '#64748b', fontSize: '0.85rem' }}>({taskInfo.filename})</span>}
                    <ElapsedTime startTime={taskInfo?.created_at} />
                  </div>
                )}

                {importStatus === 'importing' && (
                  <div className="import-spinner">
                    <i className="fas fa-cog fa-spin"></i> Importing collection into server...
                    {taskInfo?.flow_id && <code>Flow: {taskInfo.flow_id}</code>}
                    <ElapsedTime startTime={taskInfo?.created_at} />
                  </div>
                )}
              </div>
            )}

            {importStatus === 'completed' && taskInfo && (
              <div className="import-success-block">
                <i className="fas fa-check-circle"></i>
                <div style={{ flex: 1 }}>
                  <strong>Import completed successfully</strong>
                  <div>File: {taskInfo.filename} ({formatBytes(taskInfo.file_size)})</div>
                  {taskInfo.client_id && <div>Client: <code>{taskInfo.client_id}</code></div>}
                  {taskInfo.hostname && <div>Hostname: <strong>{taskInfo.hostname}</strong></div>}
                </div>
                <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                  {taskInfo.client_id && (
                    <button
                      className="btn-import"
                      onClick={() => navigate(`/offlineAnalysis?client_id=${taskInfo.client_id}&hostname=${taskInfo.hostname || ''}&flow_id=${taskInfo.flow_id || ''}&os_type=${taskInfo.os_type || ''}`)}
                    >
                      <i className="fas fa-chart-line"></i> Run Analysis
                    </button>
                  )}
                  <button className="btn-reset" onClick={handleReset}>
                    <i className="fas fa-plus"></i> Import Another
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* History */}
      {importHistory.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <div className="import-card">
            <div className="import-card-header">
              <h3><i className="fas fa-history"></i> Import History</h3>
            </div>
            <div className="import-card-body" style={{ padding: 0 }}>
              <table className="import-history-table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Size</th>
                    <th>OS</th>
                    <th>Organization</th>
                    <th>Status</th>
                    <th>Client</th>
                    <th>Time</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {importHistory.map((t) => {
                    const canManageTask = !t.owner_username || t.owner_username === user?.username;
                    return (
                    <tr key={t.task_id}>
                      <td><i className="fas fa-file-archive" style={{ marginRight: 8, color: '#6366f1' }}></i>{t.filename || '-'}</td>
                      <td>{formatBytes(t.file_size)}</td>
                      <td>
                        {t.os_type === 'linux' ? (
                          <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: '0.7rem', fontWeight: 600, background: '#264f36', color: '#4ec970', border: '1px solid #4ec970' }}>Linux</span>
                        ) : t.os_type === 'windows' ? (
                          <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: '0.7rem', fontWeight: 600, background: '#1e3a5f', color: '#4fc1ff', border: '1px solid #4fc1ff' }}>Windows</span>
                        ) : t.os_type ? (
                          <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: '0.7rem', fontWeight: 600, background: '#334155', color: '#94a3b8' }}>{t.os_type}</span>
                        ) : '-'}
                      </td>
                      <td>{t.owner_department || '-'}</td>
                      <td>{getStatusBadge(t.status)}</td>
                      <td>{t.hostname ? <strong>{t.hostname}</strong> : <code style={{ fontSize: '0.75rem' }}>{t.client_id || '-'}</code>}</td>
                      <td>{t.created_at ? new Date(t.created_at * 1000).toLocaleString() : '-'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {canManageTask && (t.status === 'uploaded' || t.status === 'error') && (
                          <button
                            className="btn-import-small"
                            onClick={() => handleTriggerImport(t.task_id)}
                            title="Transfer & Import to server"
                          >
                            <i className="fas fa-file-import"></i> Import
                          </button>
                        )}
                        {(t.status === 'transferring' || t.status === 'importing') && (
                          <span className="import-status-badge status-transferring">
                            <i className="fas fa-spinner fa-spin"></i> Processing
                          </span>
                        )}
                        {t.status === 'completed' && t.client_id && (
                          <button
                            className="btn-import-small"
                            onClick={() => navigate(`/offlineAnalysis?client_id=${t.client_id}&hostname=${t.hostname || ''}&flow_id=${t.flow_id || ''}&os_type=${t.os_type || ''}`)}
                            title="Run Triage Analysis"
                            style={{ background: 'linear-gradient(135deg, #059669, #10b981)' }}
                          >
                            <i className="fas fa-chart-line"></i> Analyze
                          </button>
                        )}
                        {t.status === 'completed' && !t.client_id && (
                          <span style={{ color: '#059669', fontSize: '0.85rem' }}>
                            <i className="fas fa-check-circle"></i>
                          </span>
                        )}
                        {canManageTask && <button
                          className="btn-import-small"
                          title="Delete this record"
                          style={{ background: 'transparent', color: '#94a3b8', border: '1px solid #e2e8f0' }}
                          onClick={async () => {
                            if (!window.confirm(`Delete "${t.filename}" from history?`)) return;
                            try {
                              const res = await fetch(`${API_BASE_URL}/api/import-collection/history/${t.task_id}`, {
                                method: 'DELETE',
                                headers: getDfirAuthHeaders(),
                              });
                              if (res.ok) {
                                toast.success('Record deleted');
                                fetchHistory();
                              } else {
                                const err = await res.json().catch(() => ({}));
                                toast.error(err.detail || 'Delete failed');
                              }
                            } catch (e) { toast.error(e.message); }
                          }}
                        >
                          <i className="fas fa-trash-alt"></i>
                        </button>}
                        </div>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImportCollection;
