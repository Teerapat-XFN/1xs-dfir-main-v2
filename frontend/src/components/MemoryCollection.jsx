import React, { useState, useEffect, useRef } from 'react';
import { ForensicTriageProgressContainer, startMemoryCollectionTracking } from './ForensicTriageProgress';
import { toast } from 'react-toastify';
import { useClient } from '../contexts/ClientContext';
import { getDfirAuthHeaders } from '../utils/authFetch';
import './MemoryCollection.css';

const MemoryCollection = () => {
  // Use ClientContext for shared client info only
  const {
    currentClientId,
    detectedOS,
    velociraptorClientInfo,
    genericClientInfo,
    isLoadingClientInfo,
    fetchClientDetails,
    clearClientInfo
  } = useClient();

  // Local state (including selectedClient - not shared between Memory and Disk)
  const [selectedClient, setSelectedClient] = useState('');
  const [clients, setClients] = useState([]);
  const [collectionType, setCollectionType] = useState('windows'); // 'windows' or 'linux'
  const [status, setStatus] = useState('');
  const [isCollecting, setIsCollecting] = useState(false);
  const [flowId, setFlowId] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [recentCollections, setRecentCollections] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [preparingDownloads, setPreparingDownloads] = useState(new Set());
  const [readyDownloads, setReadyDownloads] = useState(new Set());
  const [downloadTaskIds, setDownloadTaskIds] = useState(new Map()); // flow_id -> task_id mapping
  const [downloadInfoMap, setDownloadInfoMap] = useState(new Map()); // flow_id -> download_info from prepare result
  const pollingIntervalRef = useRef(null);
  const pollingIntervalsRef = useRef(new Map()); // flow_id -> interval ID mapping

  // Initial load of clients and recent collections
  useEffect(() => {
    fetchClients();
    // Load recent collections (24h) on page load
    fetchRecentCollections();
  }, []);

  // Effect to detect OS when client is selected
  useEffect(() => {
    if (selectedClient) {
      // Find the hostname from the clients list if available
      const client = clients.find(c => c.client_id === selectedClient);
      if (client && client.hostname) {
        fetchClientDetails(selectedClient, client.hostname);
        fetchRecentCollections(selectedClient); // Update collections list for this client
      }
    } else {
      // Clear client info only if it was for this component's client
      if (currentClientId && currentClientId !== selectedClient) {
        clearClientInfo();
      }
      setCollectionType('windows'); // Default reset
      // When no client selected, show recent collections (24h) instead of clearing
      fetchRecentCollections();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClient, clients]);

  // Only show client info if it matches the selected client
  const shouldShowClientInfo = currentClientId === selectedClient;
  const displayDetectedOS = shouldShowClientInfo ? detectedOS : null;
  const displayVelociraptorClientInfo = shouldShowClientInfo ? velociraptorClientInfo : null;
  const displayGenericClientInfo = shouldShowClientInfo ? genericClientInfo : null;

  // Clean up polling on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      // Clear all prepare download polling intervals
      pollingIntervalsRef.current.forEach((intervalId) => {
        clearInterval(intervalId);
      });
      pollingIntervalsRef.current.clear();
    };
  }, []);

  // Check for active downloads when collections load
  useEffect(() => {
    if (recentCollections.length > 0) {
      checkActiveDownloads();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentCollections]);

  // Auto-refresh if there are IN_PROGRESS or RUNNING collections
  useEffect(() => {
    if (recentCollections.length > 0) {
      const hasInProgress = recentCollections.some(c =>
        c.status === 'IN_PROGRESS' || c.status === 'RUNNING'
      );

      if (hasInProgress) {
        console.log('Auto-refreshing memory collections status...');
        const refreshInterval = setInterval(() => {
          fetchRecentCollections(selectedClient || null);
        }, 10000); // Refresh every 10 seconds

        return () => clearInterval(refreshInterval);
      }
    }
  }, [recentCollections, selectedClient]);

  const checkActiveDownloads = async () => {
    const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';
    const finishedCollections = recentCollections.filter(c => c.status === 'FINISHED');

    for (const collection of finishedCollections) {
      // Skip if already tracked as preparing or ready
      if (preparingDownloads.has(collection.flow_id) || readyDownloads.has(collection.flow_id)) {
        continue;
      }

      try {
        const response = await fetch(`${apiUrl}/api/memory-collection/prepare-download/check-flow/${collection.flow_id}`);
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            if (data.status === 'pending') {
              // Still preparing - add to preparing set and start polling
              setPreparingDownloads(prev => new Set(prev).add(collection.flow_id));
              startPollingByFlowId(collection);
            } else if (data.status === 'completed') {
              // Already completed - mark as ready
              if (data.download_info) {
                setDownloadInfoMap(prev => new Map(prev).set(collection.flow_id, data.download_info));
              }
              setReadyDownloads(prev => new Set(prev).add(collection.flow_id));
            }
          }
        }
      } catch (err) {
        console.error('Error checking download status:', err);
      }
    }
  };

  const startPollingByFlowId = (collection) => {
    const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

    const poll = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/memory-collection/prepare-download/check-flow/${collection.flow_id}`);
        const data = await response.json();

        if (data.success) {
          if (data.status === 'completed') {
            // Completed - update state and stop polling
            if (data.download_info) {
              setDownloadInfoMap(prev => new Map(prev).set(collection.flow_id, data.download_info));
            }
            setPreparingDownloads(prev => {
              const newSet = new Set(prev);
              newSet.delete(collection.flow_id);
              return newSet;
            });
            setReadyDownloads(prev => new Set(prev).add(collection.flow_id));
            toast.success(`Download ready for ${collection.hostname || collection.client_id}`);
            return; // Stop polling
          } else if (data.status === 'failed') {
            // Failed - remove from preparing and stop polling
            setPreparingDownloads(prev => {
              const newSet = new Set(prev);
              newSet.delete(collection.flow_id);
              return newSet;
            });
            toast.error(`Download preparation failed for ${collection.hostname || collection.client_id}`);
            return; // Stop polling
          }
        }

        // Still pending - continue polling
        setTimeout(poll, 2000);
      } catch (e) {
        console.error("Poll error", e);
        // Continue polling even on error
        setTimeout(poll, 2000);
      }
    };

    poll(); // Start polling
  };

  const fetchClients = async () => {
    try {
      const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';
      const response = await fetch(`${apiUrl}/api/triage/available-clients?online_only=true`);
      const data = await response.json();

      if (data.clients) {
        setClients(data.clients);
      }
    } catch (error) {
      console.error('Error fetching clients:', error);
      toast.error('Failed to fetch clients');
    }
  };

  const fetchRecentCollections = async (clientId = null) => {
    setIsLoadingHistory(true);
    try {
      const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';
      let url;

      // If a specific client is selected, use the client history endpoint (no time limit)
      if (clientId && clientId.startsWith('C.')) {
        url = `${apiUrl}/api/memory-collection/client/${clientId}?limit=50`;
      } else {
        // Otherwise use the recent endpoint (24h limit)
        url = `${apiUrl}/api/memory-collection/recent?hours=24`;
      }

      const response = await fetch(url, { headers: getDfirAuthHeaders() });

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.collections) {
          setRecentCollections(data.collections);
        }
      }
    } catch (error) {
      console.error('Error fetching recent collections:', error);
    } finally {
      setIsLoadingHistory(false);
    }
  };


  // Update collectionType when detectedOS changes
  useEffect(() => {
    if (detectedOS === 'windows') {
      setCollectionType('windows');
    } else if (detectedOS === 'linux') {
      setCollectionType('linux');
    } else if (detectedOS === 'darwin') {
      setCollectionType('darwin');
    }
  }, [detectedOS]);

  const handleStartCollection = async () => {
    if (!selectedClient) {
      toast.warning('Please select a client first');
      return;
    }

    setIsCollecting(true);
    setStatus('Initiating collection...');
    setDownloadUrl(null);
    setFlowId(null);

    // Clear any existing polling
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }

    try {
      const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';
      let realClientId = selectedClient;

      // If it looks like a hostname (not starting with C.), resolve it
      if (!selectedClient.startsWith('C.')) {
        const searchResp = await fetch(`${apiUrl}/api/triage/search-client`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostname: selectedClient })
        });
        const searchData = await searchResp.json();
        if (searchData.success && searchData.client && searchData.client.client_id) {
          realClientId = searchData.client.client_id;
        } else {
          throw new Error("Could not resolve Client ID from Hostname");
        }
      }

      // Use the new non-blocking start endpoint
      const response = await fetch(`${apiUrl}/api/memory-collection/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getDfirAuthHeaders(),
        },
        body: JSON.stringify({
          client_id: realClientId,
          os_type: collectionType,
        }),
      });

      const data = await response.json();

      if (data.success && data.flow_id) {
        const startedFlowId = data.flow_id;
        setFlowId(startedFlowId);
        setStatus('Collection started successfully. Waiting for completion...');
        toast.success(`Memory collection started for ${selectedClient}`);

        const artifactName = collectionType === 'linux'
          ? 'Exchange.Linux.Memory.AVML'
          : 'Windows.Memory.Acquisition';
        const client = clients.find(c => c.client_id === realClientId || c.hostname === selectedClient);

        // Start progress bar tracking
        startMemoryCollectionTracking(realClientId, startedFlowId, client?.hostname || selectedClient);

        const runningCollection = {
          client_id: realClientId,
          hostname: client?.hostname || selectedClient,
          artifact_name: artifactName,
          flow_id: startedFlowId,
          status: 'RUNNING',
          create_time: Math.floor(Date.now() / 1000),
          duration: 0,
          total_bytes: 0
        };
        setRecentCollections(prev => (
          prev.some(c => c.flow_id === startedFlowId) ? prev : [runningCollection, ...prev]
        ));

        // Start polling for flow completion
        const intervalId = setInterval(() => {
          checkFlowStatus(realClientId, startedFlowId);
        }, 5000);
        pollingIntervalRef.current = intervalId;

        // Refresh collection history
        setTimeout(() => fetchRecentCollections(realClientId), 2000);
      } else {
        setStatus(`Error: ${data.error || data.message || 'Failed to start collection'}`);
        toast.error(`Failed to start collection: ${data.error || data.message}`);
        setIsCollecting(false);
      }
    } catch (error) {
      console.error('Error starting collection:', error);
      setStatus(`Error: ${error.message}`);
      toast.error(`Error: ${error.message}`);
      setIsCollecting(false);
    }
  };

  const extractMemoryFlowId = (payload) => {
    if (!payload || typeof payload !== 'object') return null;
    return (
      payload.flow_id ||
      payload.FlowId ||
      payload.memory_acquisition?.flow_id ||
      payload.memory_acquisition?.FlowId ||
      payload.memory_acquisition_download?.flow_id ||
      payload.memory_acquisition_download?.FlowId ||
      payload.linux_memory_avml?.flow_id ||
      payload.linux_memory_avml?.FlowId ||
      payload.linux_memory_avml_download?.flow_id ||
      payload.linux_memory_avml_download?.FlowId ||
      null
    );
  };

  const handlePrepareDownload = async (collection) => {
    const flowId = collection.flow_id;
    const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

    setPreparingDownloads(prev => new Set(prev).add(flowId));

    try {
      toast.info('Preparing download package in background...');

      // Start the background preparation task
      const response = await fetch(`${apiUrl}/api/memory-collection/prepare-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: collection.client_id,
          flow_id: flowId,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success && data.task_id) {
        const taskId = data.task_id;

        // Store task ID for this flow
        setDownloadTaskIds(prev => new Map(prev).set(flowId, taskId));

        // Start polling for status
        const pollInterval = setInterval(async () => {
          try {
            const statusResponse = await fetch(`${apiUrl}/api/memory-collection/prepare-download/status/${taskId}`);
            const statusData = await statusResponse.json();

            if (statusData.status === 'completed') {
              // Clear interval
              clearInterval(pollInterval);
              pollingIntervalsRef.current.delete(flowId);

              // Store download info from prepare result
              if (statusData.download_info) {
                setDownloadInfoMap(prev => new Map(prev).set(flowId, statusData.download_info));
              }

              // Mark as ready for download
              setPreparingDownloads(prev => {
                const newSet = new Set(prev);
                newSet.delete(flowId);
                return newSet;
              });
              setReadyDownloads(prev => new Set(prev).add(flowId));

              toast.success('Download ready!');
            } else if (statusData.status === 'failed') {
              // Clear interval
              clearInterval(pollInterval);
              pollingIntervalsRef.current.delete(flowId);

              // Remove from preparing
              setPreparingDownloads(prev => {
                const newSet = new Set(prev);
                newSet.delete(flowId);
                return newSet;
              });

              const errorMsg = statusData.error || 'Preparation failed';
              toast.error(`Failed to prepare download: ${errorMsg}`);
            }
            // If status is 'pending', keep polling
          } catch (pollError) {
            console.error('Error polling status:', pollError);
          }
        }, 2000); // Poll every 2 seconds

        // Store interval ID
        pollingIntervalsRef.current.set(flowId, pollInterval);

      } else {
        const errorMsg = data.error || data.message || 'Failed to start preparation';
        toast.error(`Failed to prepare download: ${errorMsg}`);
        setPreparingDownloads(prev => {
          const newSet = new Set(prev);
          newSet.delete(flowId);
          return newSet;
        });
      }
    } catch (error) {
      toast.error(`Error preparing download: ${error.message || 'Network error'}`);
      setPreparingDownloads(prev => {
        const newSet = new Set(prev);
        newSet.delete(flowId);
        return newSet;
      });
    }
  };

  const checkFlowStatus = async (clientId, flowIdToCheck) => {
    try {
      const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';
      const response = await fetch(`${apiUrl}/api/triage/check-flow-status/${clientId}/${flowIdToCheck}`);
      const data = await response.json();

      console.log("Poll status:", data); // Debugging

      if (data.status === 'completed' || data.status === 'FINISHED') {
        // Collection complete
        if (pollingIntervalRef.current) {
          clearInterval(pollingIntervalRef.current);
          pollingIntervalRef.current = null;
        }
        setIsCollecting(false);
        setStatus('Collection completed successfully!');
        setDownloadUrl(data.download_url);
        toast.success('Memory dump is ready for download');

        // Refresh the recent collections list
        if (clientId) {
          fetchRecentCollections(clientId);
        }
      } else if (data.status === 'error' || data.error) {
        // Error
        // Don't stop polling immediately on error unless it's a fatal error, 
        // but if status clearly says 'error', we stop.
        if (pollingIntervalRef.current) {
          clearInterval(pollingIntervalRef.current);
          pollingIntervalRef.current = null;
        }
        setIsCollecting(false);
        setStatus(`Collection failed: ${data.error || 'Unknown error'}`);
        toast.error(`Collection failed: ${data.error || 'Unknown error'}`);
      }
      // If still running (or any other status), continue polling
    } catch (error) {
      console.error('Error checking flow status:', error);
      // Don't stop polling on transient network errors
    }
  };

  return (
    <div className="memory-collection-container">
      <div className="page-header">
        <h2>
          <i className="fas fa-memory"></i>
          Memory Acquisition
        </h2>
        <p>Dump physical memory from endpoints for analysis</p>
      </div>

      <div className="content-grid main-layout">
        {/* Left Column: Configuration */}
        <div className="config-section">
          <div className="card config-card">
            <div className="card-header">
              <h3><i className="fas fa-cog"></i> Configuration</h3>
            </div>
            <div className="card-body">
              <div className="form-group">
                <label>Target Client</label>
                <div className="select-wrapper">
                  <select
                    id="clientSelect"
                    value={selectedClient}
                    onChange={(e) => setSelectedClient(e.target.value)}
                    className="styled-select"
                  >
                    <option value="">-- Select Client --</option>
                    {clients.map((client) => (
                      <option key={client.client_id} value={client.client_id}>
                        {client.hostname}
                      </option>
                    ))}
                  </select>
                  {isLoadingClientInfo && <small style={{ color: '#3b82f6', marginTop: '5px', display: 'block' }}>Detecting OS...</small>}
                </div>
              </div>

              <div className="form-group">
                <label>Target OS Platform</label>
                <div className="os-selection-group">
                  <button
                    className={`os-option ${collectionType === 'windows' ? 'active' : ''}`}
                    onClick={() => detectedOS !== 'linux' && setCollectionType('windows')}
                    disabled={detectedOS === 'linux'}
                  >
                    {detectedOS === 'windows' && <span className="detected-badge">Detected</span>}
                    <i className="fab fa-windows"></i>
                    <span>Windows</span>
                  </button>
                  <button
                    className={`os-option ${collectionType === 'linux' ? 'active' : ''}`}
                    onClick={() => detectedOS !== 'windows' && setCollectionType('linux')}
                    disabled={detectedOS === 'windows'}
                  >
                    {detectedOS === 'linux' && <span className="detected-badge">Detected</span>}
                    <i className="fab fa-linux"></i>
                    <span>Linux</span>
                  </button>
                </div>
              </div>

              <button
                className="btn-primary-large"
                onClick={handleStartCollection}
                disabled={isCollecting || !selectedClient}
              >
                {isCollecting ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>Initiating...</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-play"></i>
                    <span>Start Acquisition</span>
                  </>
                )}
              </button>

              {status && (
                <div className={`status-message ${status.startsWith('Error') || status.startsWith('Collection failed') ? 'error' : 'success'}`}>
                  <i className={`fas fa-${status.startsWith('Error') || status.startsWith('Collection failed') ? 'exclamation-circle' : (isCollecting ? 'sync fa-spin' : 'check-circle')}`}></i>
                  {status}
                </div>
              )}

              {downloadUrl && (
                <div className="download-section" style={{ marginTop: '20px', padding: '15px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e1e5e9' }}>
                  <h4 style={{ margin: '0 0 10px 0', color: '#2c3e50' }}>Collection Results</h4>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <a
                      href={downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary-large"
                      style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.9rem', padding: '10px 20px' }}
                    >
                      <i className="fas fa-download" style={{ marginRight: '8px' }}></i>
                      Download Memory Dump
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Progress & Client Information */}
        <div className="status-section">
          <ForensicTriageProgressContainer
            title="💾 Memory Acquisition"
            containerTitle="📊 Memory Acquisition Progress"
            eventName="memory-collection-start"
            collectionType="memory"
          />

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
                {console.log('🔍 Memory Collection - displayVelociraptorClientInfo:', displayVelociraptorClientInfo)}
                {console.log('🔍 Memory Collection - displayGenericClientInfo:', displayGenericClientInfo)}
                <div className="info-section">
                  <h4 className="section-header">🔍 Client Identity</h4>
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
                    || (firstItem.LinuxInfo && firstItem.LinuxInfo['Network Info']);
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
                        <h4 className="section-header">💻 System Details</h4>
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
                          <h4 className="section-header">🌐 Network Information</h4>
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
                          <h4 className="section-header">🔧 CPU Information</h4>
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
                          <h4 className="section-header">💾 Memory Information</h4>
                          <table className="info-table">
                            <tbody>
                              {memoryInfo.Total && <tr><td className="info-label">Total Memory</td><td className="info-value">{(memoryInfo.Total / (1024 ** 3)).toFixed(2)} GB</td></tr>}
                              {memoryInfo.Available && <tr><td className="info-label">Available Memory</td><td className="info-value">{(memoryInfo.Available / (1024 ** 3)).toFixed(2)} GB</td></tr>}
                              {memoryInfo.Used && <tr><td className="info-label">Used Memory</td><td className="info-value">{(memoryInfo.Used / (1024 ** 3)).toFixed(2)} GB</td></tr>}
                              {memoryInfo.UsedPercent && <tr><td className="info-label">Memory Usage</td><td className="info-value">{memoryInfo.UsedPercent.toFixed(1)}%</td></tr>}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* Disk Information */}
                      {diskInfo && (
                        <div className="info-section">
                          <h4 className="section-header">💿 Disk Information</h4>
                          <table className="info-table">
                            <tbody>
                              {diskInfo.Total && <tr><td className="info-label">Total Disk Space</td><td className="info-value">{(diskInfo.Total / (1024 ** 3)).toFixed(2)} GB</td></tr>}
                              {diskInfo.Free && <tr><td className="info-label">Free Disk Space</td><td className="info-value">{(diskInfo.Free / (1024 ** 3)).toFixed(2)} GB</td></tr>}
                              {diskInfo.Used && <tr><td className="info-label">Used Disk Space</td><td className="info-value">{(diskInfo.Used / (1024 ** 3)).toFixed(2)} GB</td></tr>}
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

      {/* Full Width Bottom Section: Collection History */}
      <div className="history-section" style={{ marginTop: '30px' }}>
        <div className="card history-card">
          <div className="card-header">
            <h3>
              <i className="fas fa-history"></i> {selectedClient ? 'Collection History' : 'Recent Collections (24h)'}
            </h3>
          </div>
          <div className="card-body">
          {isLoadingHistory ? (
            <div className="loading-state"><i className="fas fa-spinner fa-spin"></i></div>
          ) : recentCollections.length === 0 ? (
            <div className="empty-state">No memory collections in the last 24 hours</div>
        ) : (
          <div className="collections-table-wrapper">
            <table className="collections-table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Organization</th>
                  <th>Flow ID</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Duration</th>
                  <th>Size</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recentCollections.map((collection, index) => (
                  <tr key={index}>
                    <td>
                      <div className="client-cell">
                        <i className="fas fa-desktop" style={{ marginRight: '8px', color: '#667eea' }}></i>
                        <span>{collection.hostname || collection.client_id}</span>
                      </div>
                    </td>
                    <td>{collection.owner_department || '-'}</td>
                    <td>
                      <span className="flow-id">{collection.flow_id}</span>
                    </td>
                    <td>
                      <span className={`status-badge status-${collection.status ? collection.status.toLowerCase().replace('_', '-') : 'unknown'}`}>
                        {collection.status === 'FINISHED' && <i className="fas fa-check-circle"></i>}
                        {(collection.status === 'RUNNING' || collection.status === 'IN_PROGRESS') && <i className="fas fa-sync fa-spin"></i>}
                        {collection.status === 'ERROR' && <i className="fas fa-exclamation-circle"></i>}
                        {collection.status === 'PENDING' && <i className="fas fa-clock"></i>}
                        {(!collection.status || collection.status === 'UNKNOWN') && <i className="fas fa-question-circle"></i>}
                        {formatStatus(collection.status)}
                      </span>
                    </td>
                    <td>
                      <div className="time-cell">
                        <i className="far fa-clock" style={{ marginRight: '6px', color: '#9ca3af' }}></i>
                        {(() => { const t = collection.create_time; const ms = t > 1e18 ? t / 1e6 : t > 1e15 ? t / 1e3 : t > 1e12 ? t : t * 1e3; return new Date(ms).toLocaleString(); })()}
                      </div>
                    </td>
                    <td>
                      {collection.duration ? `${Math.floor(collection.duration / 60)}m ${collection.duration % 60}s` : '-'}
                    </td>
                    <td>
                      {collection.total_bytes ? formatBytes(collection.total_bytes) : '-'}
                    </td>
                    <td>
                      <div className="action-buttons-small">
                        {collection.status === 'FINISHED' && (
                          preparingDownloads.has(collection.flow_id) ? (
                            <button className="btn-icon" disabled title="Preparing download...">
                              <i className="fas fa-spinner fa-spin"></i>
                            </button>
                          ) : readyDownloads.has(collection.flow_id) ? (
                            <button
                              onClick={() => {
                                const info = downloadInfoMap.get(collection.flow_id);
                                const url = getDownloadUrlForFlow(info);
                                if (url) {
                                  window.open(url, '_blank');
                                } else {
                                  toast.error('Download URL not available. Please try preparing again.');
                                }
                              }}
                              className="btn-icon"
                              style={{ backgroundColor: '#10b981', color: 'white' }}
                              title="Download Memory Dump"
                            >
                              <i className="fas fa-download"></i>
                            </button>
                          ) : (
                            <button
                              onClick={() => handlePrepareDownload(collection)}
                              className="btn-icon"
                              style={{ backgroundColor: '#f59e0b', color: 'white' }}
                              title="Prepare Download"
                            >
                              <i className="fas fa-box-open"></i>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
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

// Helper function to format bytes
const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
};

// Helper function to format status text
const formatStatus = (status) => {
  if (!status) return 'Unknown';

  // Convert to title case and replace underscores with spaces
  return status
    .replace(/_/g, ' ')
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

// Helper function to generate download URL from prepared download pack
// create_flow_download() returns DownloadInfo like: "fs:/downloads/C.xxx/F.xxx/filename.zip"
const getDownloadUrlForFlow = (downloadInfo) => {
  if (!downloadInfo || !downloadInfo.DownloadInfo) {
    return null;
  }

  // DownloadInfo format: fs:/downloads/C.xxx/F.xxx/hostname-C.xxx-F.xxx.zip
  const vfsPath = downloadInfo.DownloadInfo;
  // Remove 'fs:/' prefix and split into components
  const cleanPath = vfsPath.replace(/^fs:\//, '');
  const components = cleanPath.split('/');

  // Build Velociraptor GUI download URL (same pattern as sysconfig in TriageAnalysis)
  const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
  const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
  return `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;
};

export default MemoryCollection;
