import React, { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import { useClient } from '../contexts/ClientContext';
import { getDfirAuthHeaders } from '../utils/authFetch';
import './FullDiskImage.css';

const PHASE_CONFIG = {
  windows: [
    { key: 'downloading_tool', label: 'Downloading dd.exe', icon: 'fa-download' },
    { key: 'imaging', label: 'Imaging disk', icon: 'fa-clone' },
    { key: 'hashing', label: 'Computing SHA256', icon: 'fa-fingerprint' },
    { key: 'compressing', label: 'Compressing image', icon: 'fa-compress' },
    { key: 'completed', label: 'Completed', icon: 'fa-check-circle' }
  ],
  linux: [
    { key: 'detecting_tool', label: 'Detecting tool', icon: 'fa-search' },
    { key: 'imaging', label: 'Imaging disk', icon: 'fa-clone' },
    { key: 'hashing', label: 'Computing SHA256', icon: 'fa-fingerprint' },
    { key: 'compressing', label: 'Compressing image', icon: 'fa-compress' },
    { key: 'completed', label: 'Completed', icon: 'fa-check-circle' }
  ]
};

const PhaseSteps = ({ phase, osType }) => {
  const phases = PHASE_CONFIG[osType] || PHASE_CONFIG.linux;
  const currentIdx = phases.findIndex(p => p.key === phase);

  return (
    <div className="phase-steps">
      {phases.map((p, idx) => {
        let stepClass = 'phase-step';
        if (idx < currentIdx) stepClass += ' done';
        else if (idx === currentIdx && phase !== 'completed') stepClass += ' active';
        else if (phase === 'completed') stepClass += ' done';

        return (
          <div key={p.key} className={stepClass}>
            <div className="phase-icon">
              {idx < currentIdx || phase === 'completed' ? (
                <i className="fas fa-check"></i>
              ) : idx === currentIdx ? (
                <i className={`fas ${p.icon} fa-spin-pulse`}></i>
              ) : (
                <i className={`fas ${p.icon}`}></i>
              )}
            </div>
            <span className="phase-label">{p.label}</span>
            <span className="phase-number">{idx + 1}/{phases.length}</span>
          </div>
        );
      })}
    </div>
  );
};

const FullDiskImage = () => {
  const {
    currentClientId,
    detectedOS,
    velociraptorClientInfo,
    genericClientInfo,
    isLoadingClientInfo,
    fetchClientDetails,
    clearClientInfo
  } = useClient();

  // Local state
  const [selectedClient, setSelectedClient] = useState('');
  const [availableClients, setAvailableClients] = useState([]);
  const [isLoadingClients, setIsLoadingClients] = useState(false);
  const [collectionType, setCollectionType] = useState('windows');
  const [availableDisks, setAvailableDisks] = useState([]);
  const [availableVolumes, setAvailableVolumes] = useState([]);
  const [selectedDisk, setSelectedDisk] = useState('');
  const [isLoadingDisks, setIsLoadingDisks] = useState(false);
  const [outputPath, setOutputPath] = useState('');
  const [spaceCheckResult, setSpaceCheckResult] = useState(null);
  const [isCheckingSpace, setIsCheckingSpace] = useState(false);
  const [isImaging, setIsImaging] = useState(false);
  const [currentTaskId, setCurrentTaskId] = useState(null);
  const [currentFlowStatus, setCurrentFlowStatus] = useState(null);
  const [imagingHistory, setImagingHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [expandedOpIdx, setExpandedOpIdx] = useState(null);
  const [expandedOpStatus, setExpandedOpStatus] = useState(null);
  const [isLoadingOpStatus, setIsLoadingOpStatus] = useState(false);

  const getApiBaseUrl = () => {
    if (typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL) {
      return window.APP_CONFIG.VELOCIRAPTOR_API_URL;
    }
    if (typeof process !== 'undefined' && process.env?.REACT_APP_VELOCIRAPTOR_API_URL) {
      return process.env.REACT_APP_VELOCIRAPTOR_API_URL;
    }
    return '';
  };

  const API_BASE_URL = getApiBaseUrl();

  // Cached client info for display
  const displayDetectedOS = detectedOS || null;
  const displayVelociraptorClientInfo = velociraptorClientInfo || null;
  const displayGenericClientInfo = genericClientInfo || null;

  // ── Effects ──────────────────────────────────────────────────────────────

  useEffect(() => {
    loadAvailableClients();
    fetchImagingHistory();
  }, []);

  // Auto-detect OS when client is selected
  useEffect(() => {
    if (selectedClient) {
      const hostname = availableClients.find(c => c.client_id === selectedClient)?.hostname || '';
      fetchClientDetails(selectedClient, hostname);
      fetchImagingHistory(selectedClient);
      // Reset disk-related state
      setAvailableDisks([]);
      setAvailableVolumes([]);
      setSelectedDisk('');
      setSpaceCheckResult(null);
      setCurrentFlowStatus(null);
    } else {
      clearClientInfo();
      setAvailableDisks([]);
      setAvailableVolumes([]);
      setSelectedDisk('');
      setSpaceCheckResult(null);
      setCurrentFlowStatus(null);
      fetchImagingHistory();
    }
  }, [selectedClient]);

  // Sync OS detection
  useEffect(() => {
    if (detectedOS === 'windows' || detectedOS === 'linux') {
      setCollectionType(detectedOS);
    }
  }, [detectedOS]);

  // Set default output path when OS type changes
  useEffect(() => {
    if (collectionType === 'windows') {
      setOutputPath('D:\\forensic_images\\disk_image.img');
    } else {
      setOutputPath('/tmp/forensic_images/disk_image.img');
    }
    setSpaceCheckResult(null);
  }, [collectionType]);

  // Poll imaging status
  useEffect(() => {
    let intervalId;
    if (currentTaskId && isImaging) {
      intervalId = setInterval(() => pollImagingStatus(), 5000);
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [currentTaskId, isImaging]);

  // ── API Functions ────────────────────────────────────────────────────────

  const loadAvailableClients = async () => {
    setIsLoadingClients(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/available-clients?online_only=true`);
      if (response.ok) {
        const data = await response.json();
        setAvailableClients(data.clients || []);
      } else {
        toast.error('Failed to load clients');
      }
    } catch (err) {
      console.error('Error loading clients:', err);
      toast.error('Failed to load clients');
    } finally {
      setIsLoadingClients(false);
    }
  };

  const handleLoadDisks = async () => {
    if (!selectedClient) {
      setError('Please select a client first.');
      return;
    }

    setIsLoadingDisks(true);
    setError('');
    setAvailableDisks([]);
    setAvailableVolumes([]);
    setSelectedDisk('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/disk-image/list-disks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: selectedClient,
          os_type: collectionType
        })
      });

      const data = await response.json();
      if (response.ok && data.success) {
        setAvailableDisks(data.disks || []);
        setAvailableVolumes(data.volumes || []);
        if (data.disks && data.disks.length > 0) {
          setSelectedDisk(data.disks[0].device_id);
          const volCount = (data.volumes || []).length;
          toast.success(`Found ${data.disks.length} disk(s) and ${volCount} volume(s)`);
        } else {
          toast.warning('No disks found on client');
        }
      } else {
        toast.error(`Failed to list disks: ${data.error || 'Unknown error'}`);
      }
    } catch (err) {
      console.error('Error listing disks:', err);
      toast.error(`Error listing disks: ${err.message}`);
    } finally {
      setIsLoadingDisks(false);
    }
  };

  const handleCheckSpace = async () => {
    if (!selectedClient || !selectedDisk || !outputPath) {
      setError('Please select a client, disk, and output path.');
      return;
    }

    // Validate output path format
    let trimmedPath = outputPath.trim();
    const DEFAULT_FILENAME = 'disk_image.img';
    if (collectionType === 'windows') {
      if (!/^[A-Za-z]:\\/.test(trimmedPath)) {
        toast.error('Invalid Output Path. Windows path must start with a drive letter (e.g. D:\\forensic_images\\disk_image.img)', { autoClose: 6000 });
        return;
      }
      // Check if path has a filename with extension, otherwise treat as directory
      const lastSep = trimmedPath.lastIndexOf('\\');
      const lastPart = trimmedPath.substring(lastSep + 1);
      if (!lastPart || !lastPart.includes('.')) {
        // No filename or no extension — treat as directory, append default filename
        const sep = trimmedPath.endsWith('\\') ? '' : '\\';
        trimmedPath = trimmedPath + sep + DEFAULT_FILENAME;
        setOutputPath(trimmedPath);
        toast.info(`Filename not specified, using default: ${trimmedPath}`, { autoClose: 4000 });
      }
    } else {
      if (!trimmedPath.startsWith('/')) {
        toast.error('Invalid Output Path. Linux path must start with / (e.g. /tmp/forensic_images/disk_image.img)', { autoClose: 6000 });
        return;
      }
      // Check if path has a filename with extension, otherwise treat as directory
      const lastSep = trimmedPath.lastIndexOf('/');
      const lastPart = trimmedPath.substring(lastSep + 1);
      if (!lastPart || !lastPart.includes('.')) {
        // No filename or no extension — treat as directory, append default filename
        const sep = trimmedPath.endsWith('/') ? '' : '/';
        trimmedPath = trimmedPath + sep + DEFAULT_FILENAME;
        setOutputPath(trimmedPath);
        toast.info(`Filename not specified, using default: ${trimmedPath}`, { autoClose: 4000 });
      }
    }

    setIsCheckingSpace(true);
    setSpaceCheckResult(null);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/disk-image/check-space`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: selectedClient,
          os_type: collectionType,
          output_path: outputPath,
          disk_device_id: selectedDisk
        })
      });

      const data = await response.json();
      if (response.ok && data.success && data.space_info) {
        // Check if output drive was not found (available=0 but required>0, with warning)
        if (data.space_info.available_bytes === 0 && data.space_info.required_bytes > 0) {
          setSpaceCheckResult(null);
          if (collectionType === 'windows') {
            const driveLetter = outputPath.length >= 2 && outputPath[1] === ':' ? outputPath.substring(0, 2) : outputPath;
            toast.error(
              `Output drive "${driveLetter}" not found on the client machine. Please change the Output Path to a drive that exists on the client (e.g. C:\\forensic_images\\disk_image.img).`,
              { autoClose: 8000 }
            );
          } else {
            toast.error(
              `Could not determine free space for the output path. Please verify the path is accessible on the client (e.g. /tmp/forensic_images/disk_image.img).`,
              { autoClose: 8000 }
            );
          }
        } else if (data.space_info.sufficient) {
          setSpaceCheckResult(data.space_info);
          toast.success('Sufficient disk space available');
        } else {
          setSpaceCheckResult(data.space_info);
          toast.warning('Insufficient disk space at output path');
        }
      } else {
        toast.error(`Space check failed: ${data.error || 'Unknown error'}`);
      }
    } catch (err) {
      console.error('Error checking space:', err);
      toast.error(`Error checking space: ${err.message}`);
    } finally {
      setIsCheckingSpace(false);
    }
  };

  const handleStartImaging = async () => {
    if (!selectedClient || !selectedDisk || !outputPath) {
      setError('Please select a client, disk, and output path.');
      return;
    }

    // Check space first if not already checked
    if (!spaceCheckResult) {
      toast.warning('Please check available disk space first.');
      return;
    }

    if (!spaceCheckResult.sufficient) {
      setError('Cannot start imaging: insufficient disk space at output path.');
      toast.error('Insufficient disk space. Choose a different output path.');
      return;
    }

    setIsImaging(true);
    setError('');
    setSuccessMessage('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/disk-image/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getDfirAuthHeaders() },
        body: JSON.stringify({
          client_id: selectedClient,
          os_type: collectionType,
          disk_device_id: selectedDisk,
          output_path: outputPath,
          block_size: '4M'
        })
      });

      const data = await response.json();
      if (response.ok && data.success) {
        setCurrentTaskId(data.task_id);
        setSuccessMessage('Disk imaging started successfully.');
        toast.success('Disk imaging started successfully');

        // Add to history immediately
        const newOp = {
          client_id: selectedClient,
          hostname: availableClients.find(c => c.client_id === selectedClient)?.hostname || selectedClient,
          flow_id: data.task_id,
          status: 'RUNNING',
          create_time: Math.floor(Date.now() / 1000),
          disk_device: selectedDisk,
          output_path: outputPath
        };
        setImagingHistory(prev => [newOp, ...prev]);
      } else {
        throw new Error(data.error || data.message || 'Failed to start imaging');
      }
    } catch (err) {
      console.error('Error starting imaging:', err);
      setError(err.message || 'An error occurred while starting imaging.');
      setIsImaging(false);
      toast.error(`Error: ${err.message}`);
    }
  };

  const pollImagingStatus = async () => {
    if (!currentTaskId) return;

    try {
      const response = await fetch(`${API_BASE_URL}/api/disk-image/task-status/${currentTaskId}`, { headers: getDfirAuthHeaders() });
      const data = await response.json();

      if (response.ok) {
        setCurrentFlowStatus(data);

        if (data.status === 'completed') {
          setIsImaging(false);
          setSuccessMessage('Disk imaging completed successfully!');
          toast.success('Disk imaging completed!');
          fetchImagingHistory(selectedClient);
        } else if (data.status === 'failed') {
          setIsImaging(false);
          setError(`Imaging failed: ${data.error || 'Unknown error'}`);
          toast.error('Disk imaging failed');
          fetchImagingHistory(selectedClient);
        }
      }
    } catch (err) {
      console.error('Error polling imaging status:', err);
    }
  };

  const fetchImagingHistory = async (clientId = null) => {
    setIsLoadingHistory(true);
    try {
      let url;
      if (clientId && clientId.startsWith('C.')) {
        url = `${API_BASE_URL}/api/disk-image/client/${clientId}?limit=50`;
      } else {
        url = `${API_BASE_URL}/api/disk-image/recent?hours=24`;
      }

      const response = await fetch(url, { headers: getDfirAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        if (data.success && data.operations) {
          setImagingHistory(data.operations);
        }
      }
    } catch (err) {
      console.error('Error fetching imaging history:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // ── Expanded operation detail ─────────────────────────────────────────
  const toggleExpandOp = async (idx) => {
    if (expandedOpIdx === idx) {
      setExpandedOpIdx(null);
      setExpandedOpStatus(null);
      return;
    }
    setExpandedOpIdx(idx);
    setExpandedOpStatus(null);

    const op = imagingHistory[idx];
    if (!op || !op.flow_id || !op.client_id) return;

    setIsLoadingOpStatus(true);
    try {
      // Try task-status first (has phase info for active tasks)
      let res = await fetch(`${API_BASE_URL}/api/disk-image/task-status/${op.flow_id}`);
      let data = res.ok ? await res.json() : null;

      // If not found in in-memory tasks, fall back to flow-based status
      if (!data || !data.success || data.status === 'not_found') {
        res = await fetch(`${API_BASE_URL}/api/disk-image/status/${op.client_id}/${op.flow_id}`);
        data = res.ok ? await res.json() : null;
      }

      if (data && data.success) {
        setExpandedOpStatus(data);
      } else {
        setExpandedOpStatus({ status: op.status?.toLowerCase() || 'unknown', message: 'Could not fetch details' });
      }
    } catch (err) {
      console.error('Error fetching op status:', err);
      setExpandedOpStatus({ status: 'error', message: err.message });
    } finally {
      setIsLoadingOpStatus(false);
    }
  };

  // Auto-refresh expanded op status if it's still running
  useEffect(() => {
    if (expandedOpIdx === null || !expandedOpStatus) return;
    const isRunning = ['running', 'pending'].includes(expandedOpStatus.status);
    if (!isRunning) return;

    const timer = setInterval(() => toggleExpandOp(expandedOpIdx), 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedOpIdx, expandedOpStatus?.status]);

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="full-disk-image-container">
      <div className="page-header">
        <h2><i className="fas fa-clone"></i> Full Disk Image</h2>
        <p>Create forensic disk images (dd-style) of remote endpoints</p>
      </div>

      <div className="content-grid main-layout">
        {/* Left Column: Configuration */}
        <div className="config-section">
          <div className="card config-card">
            <div className="card-header">
              <h3><i className="fas fa-cog"></i> Configuration</h3>
            </div>
            <div className="card-body">
              {/* Client Selection */}
              <div className="form-group">
                <label>Target Client</label>
                <div className="select-wrapper">
                  <select
                    value={selectedClient}
                    onChange={(e) => setSelectedClient(e.target.value)}
                    className="styled-select"
                    disabled={isLoadingClients}
                  >
                    <option value="">{isLoadingClients ? 'Loading clients...' : '-- Select Target Client --'}</option>
                    {availableClients.map(client => (
                      <option key={client.client_id} value={client.client_id}>
                        {client.hostname}
                      </option>
                    ))}
                  </select>
                  {isLoadingClients && <i className="fas fa-spinner fa-spin select-loader"></i>}
                </div>
              </div>

              {/* OS Selection */}
              <div className="form-group">
                <label>Target OS Platform</label>
                <div className="os-selection-group">
                  <button
                    className={`os-option ${collectionType === 'windows' ? 'active' : ''}`}
                    onClick={() => displayDetectedOS !== 'linux' && setCollectionType('windows')}
                    disabled={displayDetectedOS === 'linux'}
                    title={displayDetectedOS === 'linux' ? "Linux client detected. Selection locked." : "Target Windows Client"}
                  >
                    {displayDetectedOS === 'windows' && <span className="detected-badge">Detected</span>}
                    <i className="fab fa-windows"></i>
                    <span>Windows</span>
                  </button>
                  <button
                    className={`os-option ${collectionType === 'linux' ? 'active' : ''}`}
                    onClick={() => displayDetectedOS !== 'windows' && setCollectionType('linux')}
                    disabled={displayDetectedOS === 'windows'}
                    title={displayDetectedOS === 'windows' ? "Windows client detected. Selection locked." : "Target Linux Client"}
                  >
                    {displayDetectedOS === 'linux' && <span className="detected-badge">Detected</span>}
                    <i className="fab fa-linux"></i>
                    <span>Linux</span>
                  </button>
                </div>
              </div>

              {/* Enumerate Button */}
              <div className="form-group">
                <button
                  onClick={handleLoadDisks}
                  disabled={!selectedClient || isLoadingDisks}
                  className="btn-enumerate-full"
                >
                  {isLoadingDisks ? (
                    <><i className="fas fa-spinner fa-spin"></i> Enumerating Disks & Volumes...</>
                  ) : (
                    <><i className="fas fa-search"></i> Enumerate Disks & Volumes</>
                  )}
                </button>
              </div>

              {/* Physical Disk Cards */}
              {availableDisks.length > 0 && (
                <div className="form-group">
                  <label>Source Disk</label>
                  <div className="disk-cards-grid">
                    {availableDisks.map((disk, idx) => (
                      <div
                        key={idx}
                        className={`disk-card ${selectedDisk === disk.device_id ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedDisk(disk.device_id);
                          setSpaceCheckResult(null);
                        }}
                      >
                        <div className="disk-card-header">
                          <div className="disk-card-icon">
                            <i className="fas fa-hdd"></i>
                          </div>
                          <div className="disk-card-title">
                            <span className="disk-device-id">{disk.device_id}</span>
                            {disk.model && <span className="disk-model">{disk.model}</span>}
                          </div>
                          {selectedDisk === disk.device_id && (
                            <div className="disk-card-check">
                              <i className="fas fa-check-circle"></i>
                            </div>
                          )}
                        </div>
                        <div className="disk-card-details">
                          {disk.size && (
                            <span className="disk-detail-badge">
                              <i className="fas fa-database"></i> {formatBytes(disk.size)}
                            </span>
                          )}
                          {disk.interface_type && (
                            <span className="disk-detail-badge">
                              <i className="fas fa-plug"></i> {disk.interface_type}
                            </span>
                          )}
                          {disk.partitions != null && (
                            <span className="disk-detail-badge">
                              <i className="fas fa-th-large"></i> {disk.partitions} partition{disk.partitions !== 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Volume Cards */}
              {availableVolumes.length > 0 && (
                <div className="form-group">
                  <label>Volumes (click to set output path)</label>
                  <div className="disk-cards-grid">
                    {availableVolumes.map((vol, idx) => {
                      const usedBytes = (vol.total_size && vol.free_space) ? vol.total_size - vol.free_space : 0;
                      const usagePercent = vol.total_size ? ((usedBytes / vol.total_size) * 100) : 0;
                      const usageClass = usagePercent >= 90 ? 'critical' : usagePercent >= 70 ? 'warning' : 'healthy';
                      return (
                        <div
                          key={idx}
                          className="volume-card"
                          onClick={() => {
                            const newPath = collectionType === 'windows'
                              ? `${vol.mount_point}\\forensic_images\\disk_image.img`
                              : `${vol.mount_point === '/' ? '' : vol.mount_point}/forensic_images/disk_image.img`;
                            setOutputPath(newPath);
                            setSpaceCheckResult(null);
                            toast.info(`Output path set to ${newPath}`);
                          }}
                        >
                          <div className="volume-card-header">
                            <div className="volume-card-icon">
                              <i className="fas fa-folder-open"></i>
                            </div>
                            <div className="volume-card-title">
                              <span className="volume-mount">{vol.mount_point}</span>
                              {vol.volume_name && <span className="volume-name">{vol.volume_name}</span>}
                            </div>
                            {vol.filesystem && (
                              <span className="volume-fs-badge">{vol.filesystem}</span>
                            )}
                          </div>
                          <div className="volume-space-info">
                            <span className="volume-space-text">
                              {vol.free_space != null ? formatBytes(vol.free_space) : '?'} free
                              {vol.total_size ? ` of ${formatBytes(vol.total_size)}` : ''}
                            </span>
                          </div>
                          {vol.total_size > 0 && (
                            <div className="volume-usage-bar">
                              <div
                                className={`volume-usage-fill ${usageClass}`}
                                style={{ width: `${Math.min(100, usagePercent)}%` }}
                              ></div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Output Path */}
              <div className="form-group">
                <label>Output Path (on client)</label>
                <input
                  type="text"
                  value={outputPath}
                  onChange={(e) => {
                    setOutputPath(e.target.value);
                    setSpaceCheckResult(null);
                  }}
                  className="path-input"
                  placeholder={collectionType === 'windows' ? 'D:\\forensic_images\\disk.img' : '/tmp/forensic_images/disk.img'}
                />
              </div>

              {/* Space Check */}
              <div className="form-group">
                <button
                  onClick={handleCheckSpace}
                  disabled={!selectedClient || !selectedDisk || !outputPath || isCheckingSpace}
                  className="btn-check-space"
                >
                  {isCheckingSpace ? (
                    <><i className="fas fa-spinner fa-spin"></i> Checking Space...</>
                  ) : (
                    <><i className="fas fa-chart-pie"></i> Check Disk Space</>
                  )}
                </button>
              </div>

              {/* Space Check Result */}
              {spaceCheckResult && (
                <div className={`space-check-result ${spaceCheckResult.sufficient ? 'sufficient' : 'insufficient'}`}>
                  <div className="space-check-header">
                    <i className={`fas ${spaceCheckResult.sufficient ? 'fa-check-circle' : 'fa-exclamation-triangle'}`}></i>
                    <span>{spaceCheckResult.sufficient ? 'Sufficient Space' : 'INSUFFICIENT SPACE'}</span>
                  </div>
                  <div className="space-check-details">
                    <div className="space-detail">
                      <span className="space-label">Available:</span>
                      <span className="space-value">{spaceCheckResult.available_human}</span>
                    </div>
                    <div className="space-detail">
                      <span className="space-label">Required:</span>
                      <span className="space-value">{spaceCheckResult.required_human}</span>
                    </div>
                  </div>
                  <div className="space-bar">
                    <div
                      className={`space-bar-fill ${spaceCheckResult.sufficient ? 'fill-green' : 'fill-red'}`}
                      style={{
                        width: `${Math.min(100, spaceCheckResult.required_bytes > 0
                          ? (spaceCheckResult.available_bytes / spaceCheckResult.required_bytes) * 100
                          : 100)}%`
                      }}
                    ></div>
                  </div>
                </div>
              )}

              {/* Start Imaging Button */}
              <div className="action-buttons" style={{ marginTop: '15px' }}>
                <button
                  onClick={handleStartImaging}
                  disabled={isImaging || !selectedClient || !selectedDisk || !outputPath || (spaceCheckResult && !spaceCheckResult.sufficient)}
                  className="btn-primary-large"
                >
                  {isImaging ? (
                    <><i className="fas fa-spinner fa-spin"></i> Imaging in Progress...</>
                  ) : (
                    <><i className="fas fa-clone"></i> Start Disk Imaging</>
                  )}
                </button>
              </div>

              {/* Imaging Progress with Phase Steps */}
              {isImaging && currentFlowStatus && (
                <div className="imaging-progress">
                  <div className="progress-header">
                    <i className="fas fa-hard-drive"></i>
                    <span>Imaging Status: <strong>{currentFlowStatus.flow_state || currentFlowStatus.status}</strong></span>
                  </div>
                  {currentFlowStatus.imaging_tool && (
                    <div className="progress-detail">
                      <span className="tool-badge">{currentFlowStatus.imaging_tool}</span>
                    </div>
                  )}
                  <PhaseSteps phase={currentFlowStatus.phase} osType={collectionType} />
                  {currentFlowStatus.total_bytes > 0 && (
                    <div className="progress-detail">
                      Data transferred: {formatBytes(currentFlowStatus.total_bytes)}
                    </div>
                  )}
                  {currentFlowStatus.duration > 0 && (
                    <div className="progress-detail">
                      Duration: {formatDuration(currentFlowStatus.duration)}
                    </div>
                  )}
                </div>
              )}

              {/* Completion Summary */}
              {!isImaging && currentFlowStatus && currentFlowStatus.status === 'completed' && (
                <div className="imaging-complete-summary">
                  <div className="complete-header">
                    <i className="fas fa-check-circle"></i>
                    <span>Imaging Completed</span>
                  </div>
                  {currentFlowStatus.imaging_tool && (
                    <div className="complete-detail">
                      <span className="complete-label">Tool Used:</span>
                      <span className="tool-badge">{currentFlowStatus.imaging_tool}</span>
                    </div>
                  )}
                  {currentFlowStatus.sha256_hash && (
                    <div className="complete-detail">
                      <span className="complete-label">SHA256:</span>
                      <div className="hash-display">
                        <code>{currentFlowStatus.sha256_hash}</code>
                        <button
                          className="btn-copy-hash"
                          onClick={() => {
                            navigator.clipboard.writeText(currentFlowStatus.sha256_hash);
                            toast.success('SHA256 hash copied to clipboard');
                          }}
                          title="Copy hash to clipboard"
                        >
                          <i className="fas fa-copy"></i>
                        </button>
                      </div>
                    </div>
                  )}
                  {currentFlowStatus.compressed_path && (
                    <div className="complete-detail">
                      <span className="complete-label">Compressed:</span>
                      <code className="compressed-path">{currentFlowStatus.compressed_path}</code>
                    </div>
                  )}
                  {currentFlowStatus.duration > 0 && (
                    <div className="complete-detail">
                      <span className="complete-label">Duration:</span>
                      <span>{formatDuration(currentFlowStatus.duration)}</span>
                    </div>
                  )}
                </div>
              )}

              {error && <div className="alert error"><i className="fas fa-exclamation-circle"></i> {error}</div>}
              {successMessage && <div className="alert success"><i className="fas fa-check-circle"></i> {successMessage}</div>}
            </div>
          </div>
        </div>

        {/* Right Column: Client Information */}
        <div className="status-section">
          <div className="card info-card">
            <div className="card-header">
              <h3><i className="fas fa-info-circle"></i> Client Information</h3>
            </div>
            <div className="card-body">
              {!selectedClient ? (
                <div className="placeholder-info">
                  <i className="fas fa-mouse-pointer"></i>
                  <p>Select a client to view information</p>
                </div>
              ) : isLoadingClientInfo ? (
                <div className="loading-info">
                  <i className="fas fa-circle-notch fa-spin"></i>
                  <p>Fetching client metadata...</p>
                </div>
              ) : displayVelociraptorClientInfo ? (
                <div className="client-info-data">
                  <div className="info-section">
                    <h4 className="section-header">Client Identity</h4>
                    <table className="info-table">
                      <tbody>
                        <tr>
                          <td className="info-label">Client ID</td>
                          <td className="info-value"><code>{selectedClient}</code></td>
                        </tr>
                        {displayVelociraptorClientInfo.OSType && (
                          <tr>
                            <td className="info-label">OS Type</td>
                            <td className="info-value">{displayVelociraptorClientInfo.OSType}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {displayGenericClientInfo && Array.isArray(displayGenericClientInfo) && displayGenericClientInfo.length > 0 && (() => {
                    const firstItem = displayGenericClientInfo[0];
                    let detailed = {};
                    if (Array.isArray(firstItem.DetailedInfo)) {
                      firstItem.DetailedInfo.forEach(i => { if (i.Param) detailed[i.Param] = i.Value; });
                    }

                    // Extract Network Info (support both Windows and Linux)
                    // Network Info may be an array of adapters or a single object
                    let networkInfo = null;
                    const rawNetInfo = (firstItem.WindowsInfo && firstItem.WindowsInfo['Network Info'])
                      || (firstItem.LinuxInfo && firstItem.LinuxInfo['Network Info'])
                      || (firstItem.LinuxInfo && firstItem.LinuxInfo.IPAddresses && { IPAddresses: firstItem.LinuxInfo.IPAddresses });
                    if (rawNetInfo) {
                      if (Array.isArray(rawNetInfo) && rawNetInfo.length > 0) {
                        const virtualPrefixes = ['docker', 'br-', 'veth', 'lo', 'virbr'];
                        const physicalAdapters = rawNetInfo.filter(a => {
                          const name = (a.Name || a.Caption || '').toLowerCase();
                          return !virtualPrefixes.some(p => name.startsWith(p));
                        });
                        const adapters = physicalAdapters.length > 0 ? physicalAdapters : rawNetInfo;
                        const extractIPs = (list) => list.map(a => a.IPAddresses).filter(Boolean)
                          .flatMap(s => Array.isArray(s) ? s : String(s).split(/,\s*/))
                          .map(ip => ip.replace(/\/\d+$/, ''))
                          .filter(ip => ip && !ip.includes(':'));
                        networkInfo = {
                          IPAddresses: extractIPs(adapters),
                          MACAddresses: adapters.map(a => a.MACAddress).filter(Boolean),
                          DNSServers: adapters.map(a => a.DNSServerSearchOrder).filter(a => a && a !== 'Null'),
                          Gateway: adapters.map(a => a.DefaultIPGateway).filter(a => a && a !== 'Null'),
                        };
                      } else if (typeof rawNetInfo === 'object' && !Array.isArray(rawNetInfo)) {
                        networkInfo = rawNetInfo;
                      }
                    }
                    // Filter out IPv6 from IPAddresses (for single-object case)
                    if (networkInfo && networkInfo.IPAddresses && !Array.isArray(networkInfo.IPAddresses)) {
                      const rawIPs = String(networkInfo.IPAddresses).split(/[,;]\s*/);
                      networkInfo = { ...networkInfo, IPAddresses: rawIPs.map(ip => ip.replace(/\/\d+$/, '')).filter(ip => ip && !ip.includes(':')) };
                    }

                    // Extract CPU Info (support both Windows and Linux)
                    let cpuInfo = null;
                    if (firstItem.WindowsInfo && firstItem.WindowsInfo['CPU Info']) {
                      cpuInfo = firstItem.WindowsInfo['CPU Info'];
                    } else if (firstItem.LinuxInfo && firstItem.LinuxInfo['CPU Info']) {
                      cpuInfo = firstItem.LinuxInfo['CPU Info'];
                    }

                    // Extract Memory Info (support both Windows and Linux)
                    let memoryInfo = null;
                    if (firstItem.WindowsInfo && firstItem.WindowsInfo['Memory Info']) {
                      memoryInfo = firstItem.WindowsInfo['Memory Info'];
                    } else if (firstItem.LinuxInfo && firstItem.LinuxInfo['Memory Info']) {
                      memoryInfo = firstItem.LinuxInfo['Memory Info'];
                    }

                    // Extract Disk Info (support both Windows and Linux)
                    let diskInfo = null;
                    if (firstItem.WindowsInfo && firstItem.WindowsInfo['Disk Info']) {
                      diskInfo = firstItem.WindowsInfo['Disk Info'];
                    } else if (firstItem.LinuxInfo && firstItem.LinuxInfo['Disk Info']) {
                      diskInfo = firstItem.LinuxInfo['Disk Info'];
                    }

                    return (
                      <>
                        <div className="info-section">
                          <h4 className="section-header">System Details</h4>
                          <table className="info-table">
                            <tbody>
                              {detailed.Hostname && <tr><td className="info-label">Hostname</td><td className="info-value">{detailed.Hostname}</td></tr>}
                              {detailed.OS && <tr><td className="info-label">OS Version</td><td className="info-value">{detailed.OS}</td></tr>}
                              {detailed.Platform && <tr><td className="info-label">Platform</td><td className="info-value">{detailed.Platform}</td></tr>}
                              {detailed.PlatformFamily && <tr><td className="info-label">Platform Family</td><td className="info-value">{detailed.PlatformFamily}</td></tr>}
                              {detailed.PlatformVersion && <tr><td className="info-label">Platform Version</td><td className="info-value">{detailed.PlatformVersion}</td></tr>}
                              {detailed.Architecture && <tr><td className="info-label">Architecture</td><td className="info-value">{detailed.Architecture}</td></tr>}
                              {detailed.KernelVersion && <tr><td className="info-label">Kernel Version</td><td className="info-value">{detailed.KernelVersion}</td></tr>}
                              {detailed.ClientStart && <tr><td className="info-label">Client Start</td><td className="info-value">{new Date(detailed.ClientStart).toLocaleString()}</td></tr>}
                              {detailed.LocalTZ && <tr><td className="info-label">Timezone</td><td className="info-value">{detailed.LocalTZ}</td></tr>}
                              {displayVelociraptorClientInfo?.last_seen && <tr><td className="info-label">Last Seen</td><td className="info-value">{new Date(displayVelociraptorClientInfo.last_seen / 1000).toLocaleString()}</td></tr>}
                              {displayVelociraptorClientInfo?.last_ip && <tr><td className="info-label">Last IP</td><td className="info-value">{displayVelociraptorClientInfo.last_ip.split(':')[0]}</td></tr>}
                            </tbody>
                          </table>
                        </div>

                        {/* Network Information */}
                        {networkInfo && (
                          <div className="info-section">
                            <h4 className="section-header">Network Information</h4>
                            <table className="info-table">
                              <tbody>
                                {networkInfo.IPAddresses?.length > 0 && <tr><td className="info-label">IP Addresses</td><td className="info-value">{(Array.isArray(networkInfo.IPAddresses) ? networkInfo.IPAddresses : [networkInfo.IPAddresses]).map((ip, i) => <div key={i}>{ip}</div>)}</td></tr>}
                                {networkInfo.MACAddresses?.length > 0 && <tr><td className="info-label">MAC Addresses</td><td className="info-value">{(Array.isArray(networkInfo.MACAddresses) ? networkInfo.MACAddresses : [networkInfo.MACAddresses]).map((m, i) => <div key={i}>{m}</div>)}</td></tr>}
                                {networkInfo.DNSServers?.length > 0 && <tr><td className="info-label">DNS Servers</td><td className="info-value">{(Array.isArray(networkInfo.DNSServers) ? networkInfo.DNSServers : [networkInfo.DNSServers]).map((d, i) => <div key={i}>{d}</div>)}</td></tr>}
                                {networkInfo.Gateway?.length > 0 && <tr><td className="info-label">Gateway</td><td className="info-value">{(Array.isArray(networkInfo.Gateway) ? networkInfo.Gateway : [networkInfo.Gateway]).map((g, i) => <div key={i}>{g}</div>)}</td></tr>}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* CPU Information */}
                        {cpuInfo && (
                          <div className="info-section">
                            <h4 className="section-header">CPU Information</h4>
                            <table className="info-table">
                              <tbody>
                                {cpuInfo.Model && <tr><td className="info-label">CPU Model</td><td className="info-value">{cpuInfo.Model}</td></tr>}
                                {cpuInfo.Cores && <tr><td className="info-label">CPU Cores</td><td className="info-value">{cpuInfo.Cores}</td></tr>}
                                {cpuInfo.LogicalCores && <tr><td className="info-label">Logical Cores</td><td className="info-value">{cpuInfo.LogicalCores}</td></tr>}
                                {cpuInfo.MHz && <tr><td className="info-label">CPU Speed</td><td className="info-value">{cpuInfo.MHz} MHz</td></tr>}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Memory Information */}
                        {memoryInfo && (
                          <div className="info-section">
                            <h4 className="section-header">Memory Information</h4>
                            <table className="info-table">
                              <tbody>
                                {memoryInfo.Total && <tr><td className="info-label">Total Memory</td><td className="info-value">{(memoryInfo.Total / (1024**3)).toFixed(2)} GB</td></tr>}
                                {memoryInfo.Available && <tr><td className="info-label">Available Memory</td><td className="info-value">{(memoryInfo.Available / (1024**3)).toFixed(2)} GB</td></tr>}
                                {memoryInfo.Used && <tr><td className="info-label">Used Memory</td><td className="info-value">{(memoryInfo.Used / (1024**3)).toFixed(2)} GB</td></tr>}
                                {memoryInfo.UsedPercent && <tr><td className="info-label">Memory Usage</td><td className="info-value">{memoryInfo.UsedPercent.toFixed(1)}%</td></tr>}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Disk Information */}
                        {diskInfo && (
                          <div className="info-section">
                            <h4 className="section-header">Disk Information</h4>
                            <table className="info-table">
                              <tbody>
                                {diskInfo.Total && <tr><td className="info-label">Total Disk Space</td><td className="info-value">{(diskInfo.Total / (1024**3)).toFixed(2)} GB</td></tr>}
                                {diskInfo.Free && <tr><td className="info-label">Free Disk Space</td><td className="info-value">{(diskInfo.Free / (1024**3)).toFixed(2)} GB</td></tr>}
                                {diskInfo.Used && <tr><td className="info-label">Used Disk Space</td><td className="info-value">{(diskInfo.Used / (1024**3)).toFixed(2)} GB</td></tr>}
                                {diskInfo.UsedPercent && <tr><td className="info-label">Disk Usage</td><td className="info-value">{diskInfo.UsedPercent.toFixed(1)}%</td></tr>}
                                {diskInfo.Path && <tr><td className="info-label">Mount Path</td><td className="info-value">{diskInfo.Path}</td></tr>}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              ) : (
                <div className="placeholder-info">
                  <i className="fas fa-exclamation-triangle"></i>
                  <p>No detailed info found.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full Width Bottom Section: Imaging History */}
      <div className="history-section" style={{ marginTop: '30px' }}>
        <div className="card history-card">
          <div className="card-header">
            <h3><i className="fas fa-history"></i> {selectedClient ? 'Imaging History' : 'Recent Imaging Operations (24h)'}</h3>
          </div>
          <div className="card-body">
            {isLoadingHistory ? (
              <div className="loading-state"><i className="fas fa-spinner fa-spin"></i></div>
            ) : imagingHistory.length === 0 ? (
              <div className="empty-state">No imaging operations found</div>
            ) : (
              <div className="table-wrapper">
                <table className="collections-table">
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Organization</th>
                      <th>Disk</th>
                      <th>Output Path</th>
                      <th>Tool</th>
                      <th>Status</th>
                      <th>Started</th>
                      <th>Duration</th>
                      <th>SHA256</th>
                    </tr>
                  </thead>
                  <tbody>
                    {imagingHistory.map((op, idx) => (
                      <React.Fragment key={idx}>
                        <tr
                          className={`history-row ${expandedOpIdx === idx ? 'expanded' : ''}`}
                          onClick={() => toggleExpandOp(idx)}
                          style={{ cursor: 'pointer' }}
                        >
                          <td>
                            <div className="client-cell">
                              <i className={`fas fa-chevron-${expandedOpIdx === idx ? 'down' : 'right'}`} style={{ marginRight: '8px', color: '#9ca3af', fontSize: '0.75rem', width: '12px' }}></i>
                              <i className="fas fa-desktop" style={{ marginRight: '8px', color: '#667eea' }}></i>
                              <span>{op.hostname || op.client_id}</span>
                            </div>
                          </td>
                          <td>{op.owner_department || '-'}</td>
                          <td><code>{op.disk_device || '-'}</code></td>
                          <td className="path-cell" title={op.output_path}>{op.output_path || '-'}</td>
                          <td>
                            {op.imaging_tool ? (
                              <span className="tool-badge">{op.imaging_tool}</span>
                            ) : '-'}
                          </td>
                          <td>
                            <span className={`status-badge status-${(op.status || 'UNKNOWN').toLowerCase().replace(/_/g, '-')}`}>
                              {op.status === 'FINISHED' && <i className="fas fa-check-circle"></i>}
                              {op.status === 'RUNNING' && <i className="fas fa-spinner fa-spin"></i>}
                              {op.status === 'IN_PROGRESS' && <i className="fas fa-spinner fa-spin"></i>}
                              {op.status === 'ERROR' && <i className="fas fa-exclamation-circle"></i>}
                              {op.status === 'PENDING' && <i className="fas fa-clock"></i>}
                              {(!op.status || op.status === 'UNKNOWN') && <i className="fas fa-question-circle"></i>}
                              {formatStatus(op.status)}
                            </span>
                          </td>
                          <td>
                            <div className="time-cell">
                              <i className="far fa-clock" style={{ marginRight: '6px', color: '#9ca3af' }}></i>
                              {(() => { const t = op.create_time; const ms = t > 1e18 ? t / 1e6 : t > 1e15 ? t / 1e3 : t > 1e12 ? t : t * 1e3; return new Date(ms).toLocaleString(); })()}
                            </div>
                          </td>
                          <td className="duration-cell">{formatDuration(op.duration)}</td>
                          <td>
                            {op.sha256_hash ? (
                              <span className="hash-cell" title={op.sha256_hash}>
                                {op.sha256_hash.substring(0, 12)}...
                              </span>
                            ) : '-'}
                          </td>
                        </tr>
                        {expandedOpIdx === idx && (
                          <tr className="expanded-detail-row">
                            <td colSpan={8}>
                              <div className="op-detail-panel">
                                {isLoadingOpStatus ? (
                                  <div className="loading-state"><i className="fas fa-spinner fa-spin"></i> Loading status...</div>
                                ) : expandedOpStatus ? (
                                  <div className="op-detail-content">
                                    <div className="op-detail-header">
                                      <span className="op-detail-title">
                                        <i className="fas fa-info-circle"></i> Operation Detail
                                      </span>
                                      <span className={`status-badge status-${(expandedOpStatus.status || '').replace(/_/g, '-')}`}>
                                        {expandedOpStatus.flow_state || expandedOpStatus.status}
                                      </span>
                                    </div>

                                    {/* Phase Steps — only if phase info is available */}
                                    {expandedOpStatus.phase && (
                                      <div style={{ margin: '12px 0' }}>
                                        <PhaseSteps
                                          phase={expandedOpStatus.phase}
                                          osType={op.os_type || (op.disk_device?.startsWith('/dev') ? 'linux' : 'windows')}
                                        />
                                      </div>
                                    )}

                                    <div className="op-detail-grid">
                                      <div className="op-detail-item">
                                        <span className="op-detail-label">Flow ID</span>
                                        <code>{op.flow_id}</code>
                                      </div>
                                      <div className="op-detail-item">
                                        <span className="op-detail-label">Client</span>
                                        <code>{op.client_id}</code>
                                      </div>
                                      {expandedOpStatus.imaging_tool && (
                                        <div className="op-detail-item">
                                          <span className="op-detail-label">Imaging Tool</span>
                                          <span className="tool-badge">{expandedOpStatus.imaging_tool}</span>
                                        </div>
                                      )}
                                      {(expandedOpStatus.duration > 0 || op.duration > 0) && (
                                        <div className="op-detail-item">
                                          <span className="op-detail-label">Duration</span>
                                          <span>{formatDuration(expandedOpStatus.duration || op.duration)}</span>
                                        </div>
                                      )}
                                      {expandedOpStatus.total_bytes > 0 && (
                                        <div className="op-detail-item">
                                          <span className="op-detail-label">Data Transferred</span>
                                          <span>{formatBytes(expandedOpStatus.total_bytes)}</span>
                                        </div>
                                      )}
                                      {(expandedOpStatus.sha256_hash || op.sha256_hash) && (
                                        <div className="op-detail-item" style={{ gridColumn: '1 / -1' }}>
                                          <span className="op-detail-label">SHA256</span>
                                          <code style={{ wordBreak: 'break-all' }}>{expandedOpStatus.sha256_hash || op.sha256_hash}</code>
                                        </div>
                                      )}
                                      {expandedOpStatus.compressed_path && (
                                        <div className="op-detail-item" style={{ gridColumn: '1 / -1' }}>
                                          <span className="op-detail-label">Compressed File</span>
                                          <code>{expandedOpStatus.compressed_path}</code>
                                        </div>
                                      )}
                                      {expandedOpStatus.error && (
                                        <div className="op-detail-item" style={{ gridColumn: '1 / -1' }}>
                                          <span className="op-detail-label" style={{ color: '#dc2626' }}>Error</span>
                                          <span style={{ color: '#dc2626' }}>{expandedOpStatus.error}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="empty-state">No status information available</div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const formatStatus = (s) => {
  if (!s || s.trim() === '') return 'Running';
  return s.replace(/_/g, ' ').split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
};

const formatDuration = (seconds) => {
  if (seconds === undefined || seconds === null || seconds < 0) return '-';
  if (seconds === 0) return '< 1s';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
};

const formatBytes = (bytes) => {
  if (!bytes || bytes === 0) return '-';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
};

export default FullDiskImage;
