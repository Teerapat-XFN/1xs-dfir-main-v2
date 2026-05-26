import React, { useState, useEffect } from 'react';
import { ForensicTriageProgressContainer, startForensicTriageTracking } from './ForensicTriageProgress';
import { toast } from 'react-toastify';
import { useClient } from '../contexts/ClientContext';
import { getDfirAuthHeaders } from '../utils/authFetch';
import './DiskCollection.css';

const extractForensicFlowId = (payload) => {
  const data = payload?.data || payload;
  const candidates = [
    data?.flow_id,
    data?.forensic_triage?.flow_id,
    data?.forensic_triage_download?.flow_id,
  ];
  for (const candidate of candidates) {
    if (candidate) return candidate;
  }
  if (Array.isArray(data?.forensic_triage)) {
    const item = data.forensic_triage.find((entry) => entry?.flow_id);
    if (item?.flow_id) return item.flow_id;
  }
  return null;
};

const DiskCollection = () => {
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
  const [collectionStatus, setCollectionStatus] = useState(null);
  const [availableClients, setAvailableClients] = useState([]);
  const [isLoadingClients, setIsLoadingClients] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [recentCollections, setRecentCollections] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [preparingDownloads, setPreparingDownloads] = useState(new Set());
  const [readyDownloads, setReadyDownloads] = useState(new Set());
  const [downloadPaths, setDownloadPaths] = useState({}); // Map flow_id -> download path
  const [collectionType, setCollectionType] = useState('windows'); // 'windows' or 'linux'

  // Helper to get API Base URL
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

  // Initial load of clients and recent collections
  useEffect(() => {
    loadAvailableClients();
    // Load recent collections (24h) on page load
    fetchRecentCollections();
  }, []);

  // Effect to fetch collections and detect OS when client is selected
  useEffect(() => {
    // Clear messages when client changes
    setError('');
    setSuccessMessage('');

    if (selectedClient) {
      fetchRecentCollections(selectedClient);

      // Find the client from the list to get OS info
      const client = availableClients.find(c => c.client_id === selectedClient);
      if (client && client.hostname) {
        // Use ClientContext to fetch detailed client info
        fetchClientDetails(selectedClient, client.hostname);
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
  }, [selectedClient, availableClients]);

  // Only show client info if it matches the selected client
  const shouldShowClientInfo = currentClientId === selectedClient;
  const displayDetectedOS = shouldShowClientInfo ? detectedOS : null;
  const displayVelociraptorClientInfo = shouldShowClientInfo ? velociraptorClientInfo : null;
  const displayGenericClientInfo = shouldShowClientInfo ? genericClientInfo : null;

  // Sync collectionType when OS is detected
  useEffect(() => {
    if (shouldShowClientInfo && detectedOS && (detectedOS === 'windows' || detectedOS === 'linux')) {
      setCollectionType(detectedOS);
    }
  }, [detectedOS, shouldShowClientInfo]);

  const loadAvailableClients = async () => {
    setIsLoadingClients(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/available-clients?online_only=true`);
      if (response.ok) {
        const data = await response.json();

        const allClients = data.clients || [];
        setAvailableClients(allClients);
      } else {
        toast.error('Failed to load clients');
      }
    } catch (error) {
      console.error('Error loading available clients:', error);
      toast.error('Failed to load clients');
    } finally {
      setIsLoadingClients(false);
    }
  };

  const fetchRecentCollections = async (clientId = null) => {
    setIsLoadingHistory(true);
    try {
      let url;
      if (clientId && clientId.startsWith('C.')) {
        url = `${API_BASE_URL}/api/forensic-triage-collection/client/${clientId}?limit=50`;
      } else {
        url = `${API_BASE_URL}/api/forensic-triage-collection/recent?hours=24`;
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

  useEffect(() => {
    if (recentCollections.length > 0) {
      checkActiveDownloads();

      // Auto-refresh if there are IN_PROGRESS collections
      const hasInProgress = recentCollections.some(c => c.status === 'IN_PROGRESS' || c.status === 'RUNNING');
      if (hasInProgress) {
        const refreshInterval = setInterval(() => {
          console.log('Auto-refreshing collections status...');
          fetchRecentCollections(selectedClient || null);
        }, 10000); // Refresh every 10 seconds

        return () => clearInterval(refreshInterval);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentCollections, selectedClient]);

  const checkActiveDownloads = async () => {
    const finishedCollections = recentCollections.filter(c => c.status === 'FINISHED');
    for (const collection of finishedCollections) {
      if (preparingDownloads.has(collection.flow_id) || readyDownloads.has(collection.flow_id)) {
        continue;
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/forensic-triage-collection/prepare-download/check-flow/${collection.flow_id}`);
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            if (data.status === 'pending') {
              setPreparingDownloads(prev => new Set(prev).add(collection.flow_id));
              startPollingByFlowId(collection);
            } else if (data.status === 'completed') {
              setReadyDownloads(prev => new Set(prev).add(collection.flow_id));
              if (data.download_info && data.download_info.DownloadInfo) {
                setDownloadPaths(prev => ({
                  ...prev,
                  [collection.flow_id]: data.download_info.DownloadInfo
                }));
              }
            }
          }
        }
      } catch (err) {
        console.error('Error checking download status:', err);
      }
    }
  };

  const startPollingByFlowId = (collection) => {
    const poll = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/forensic-triage-collection/prepare-download/check-flow/${collection.flow_id}`);
        const data = await response.json();
        if (data.success) {
          if (data.status === 'completed') {
            setPreparingDownloads(prev => {
              const newSet = new Set(prev);
              newSet.delete(collection.flow_id);
              return newSet;
            });
            setReadyDownloads(prev => new Set(prev).add(collection.flow_id));
            if (data.download_info && data.download_info.DownloadInfo) {
              setDownloadPaths(prev => ({ ...prev, [collection.flow_id]: data.download_info.DownloadInfo }));
            }
            toast.success(`Download ready for ${collection.hostname || collection.client_id}`);
            return;
          } else if (data.status === 'failed') {
            setPreparingDownloads(prev => {
              const newSet = new Set(prev);
              newSet.delete(collection.flow_id);
              return newSet;
            });
            toast.error(`Download preparation failed for ${collection.hostname}`);
            return;
          }
        }
        setTimeout(poll, 3000);
      } catch (e) {
        console.error("Poll error", e);
      }
    };
    poll();
  };

  const hasPreparingDownload = () => {
    if (!selectedClient || !recentCollections.length) return false;
    return recentCollections.some(collection =>
      collection.client_id === selectedClient &&
      preparingDownloads.has(collection.flow_id)
    );
  };

  const handleStartForensicTriage = async () => {
    if (!selectedClient) {
      setError('Please select a target client.');
      return;
    }

    if (hasPreparingDownload()) {
      setError('Cannot start collection while a download is being prepared for this client.');
      toast.warning('Please wait for the download preparation to complete.');
      return;
    }

    setIsAnalyzing(true);
    setError('');
    setCollectionStatus('starting');
    setSuccessMessage('');

    const artifactName = collectionType === 'linux'
      ? 'Exchange.Linux.Forensics.Targets'
      : 'Windows.KapeFiles.Targets';

    console.log(`[DiskCollection] Selected OS: ${collectionType}, Detected OS: ${detectedOS}, Selected artifact: ${artifactName}`);

    if (detectedOS === 'unknown' || !detectedOS) {
      toast.warning(`OS type could not be definitively determined. Using selected ${collectionType} artifact.`);
    }

    try {
      const requestBody = {
        client_id: selectedClient,
        tools: ['forensic_triage'],
        date_filters: {},
        custom_params: { forensic_triage: { artifact: artifactName } }
      };

      const response = await fetch(`${API_BASE_URL}/api/triage/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getDfirAuthHeaders() },
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();
      if (response.ok) {
        setCollectionStatus('running');
        setSuccessMessage('Forensic Triage started successfully.');
        toast.success('Forensic Triage collection started successfully');

        const startedFlowId = extractForensicFlowId(data);
        if (startedFlowId) {
          startForensicTriageTracking(selectedClient, startedFlowId, selectedClient);
          const newCollection = {
            client_id: selectedClient,
            hostname: availableClients.find(c => c.client_id === selectedClient)?.hostname || selectedClient,
            artifact_name: artifactName,
            flow_id: startedFlowId,
            status: 'RUNNING',
            create_time: Math.floor(Date.now() / 1000),
            duration: 0,
            total_bytes: 0
          };
          setRecentCollections(prev => [newCollection, ...prev]);
        }
        setTimeout(() => fetchRecentCollections(selectedClient), 2000);
      } else {
        throw new Error(data.message || 'Failed to start collection');
      }
    } catch (err) {
      console.error('Error starting forensic triage:', err);
      setError(err.message || 'An error occurred while starting the collection.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePrepareDownload = async (collection) => {
    const flowId = collection.flow_id;
    setPreparingDownloads(prev => new Set(prev).add(flowId));
    try {
      toast.info('Starting download preparation...');
      const response = await fetch(`${API_BASE_URL}/api/forensic-triage-collection/prepare-download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: collection.client_id, flow_id: flowId }),
      });
      const data = await response.json();
      if (response.ok && data.success && data.task_id) {
        toast.info('Download preparation in progress...');
        pollDownloadStatus(data.task_id, collection);
      } else {
        toast.error(`Failed to start download preparation: ${data.message || 'Unknown error'}`);
        setPreparingDownloads(prev => {
          const newSet = new Set(prev);
          newSet.delete(flowId);
          return newSet;
        });
      }
    } catch (error) {
      toast.error(`Error: ${error.message}`);
      setPreparingDownloads(prev => {
        const newSet = new Set(prev);
        newSet.delete(flowId);
        return newSet;
      });
    }
  };

  const pollDownloadStatus = async (taskId, collection, pollInterval = 2000, maxAttempts = 150) => {
    let attempts = 0;
    const poll = async () => {
      try {
        attempts++;
        const response = await fetch(`${API_BASE_URL}/api/forensic-triage-collection/prepare-download/status/${taskId}`);
        const data = await response.json();

        if (data.status === 'completed') {
          toast.success('Download package prepared successfully!');
          setPreparingDownloads(prev => {
            const newSet = new Set(prev);
            newSet.delete(collection.flow_id);
            return newSet;
          });
          setReadyDownloads(prev => new Set(prev).add(collection.flow_id));
          if (data.download_info && data.download_info.DownloadInfo) {
            setDownloadPaths(prev => ({ ...prev, [collection.flow_id]: data.download_info.DownloadInfo }));
          }
          return;
        } else if (data.status === 'failed') {
          toast.error(`Failed to prepare download: ${data.error}`);
          setPreparingDownloads(prev => {
            const newSet = new Set(prev);
            newSet.delete(collection.flow_id);
            return newSet;
          });
          return;
        } else if (data.status === 'pending' && attempts < maxAttempts) {
          setTimeout(poll, pollInterval);
        } else {
          setPreparingDownloads(prev => {
            const newSet = new Set(prev);
            newSet.delete(collection.flow_id);
            return newSet;
          });
          if (attempts >= maxAttempts) toast.warning('Timeout preparing download.');
        }
      } catch (error) {
        if (attempts < maxAttempts) setTimeout(poll, pollInterval);
        else {
          toast.error('Failed to check download status.');
          setPreparingDownloads(prev => {
            const newSet = new Set(prev);
            newSet.delete(collection.flow_id);
            return newSet;
          });
        }
      }
    };
    poll();
  };

  return (
    <div className="forensic-triage-collection-container">
      <div className="page-header">
        <h2><i className="fas fa-hdd"></i> Disk & Forensic Artifacts</h2>
        <p>Collect and analyze disk artifacts and forensic data</p>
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
                    value={selectedClient}
                    onChange={(e) => setSelectedClient(e.target.value)}
                    className="styled-select"
                    disabled={isLoadingClients}
                  >
                    <option value="">{isLoadingClients ? '⏳ Loading clients...' : '-- Select Target Client --'}</option>
                    {availableClients.map(client => (
                      <option key={client.client_id} value={client.client_id}>
                        {client.hostname}
                      </option>
                    ))}
                  </select>
                  {isLoadingClients && <i className="fas fa-spinner fa-spin select-loader"></i>}
                </div>
              </div>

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

              {/* Action Buttons */}
              <div className="action-buttons">
                <button
                  onClick={handleStartForensicTriage}
                  disabled={isAnalyzing || !selectedClient || hasPreparingDownload()}
                  className="btn-primary-large"
                >
                  {isAnalyzing ? <><i className="fas fa-spinner fa-spin"></i> Starting...</> : <><i className="fas fa-play"></i> Start Collection</>}
                </button>
              </div>

              {error && <div className="alert error"><i className="fas fa-exclamation-circle"></i> {error}</div>}
              {successMessage && <div className="alert success"><i className="fas fa-check-circle"></i> {successMessage}</div>}
            </div>
          </div>
        </div>

        {/* Right Column: Status & Client Information */}
        <div className="status-section">
          <ForensicTriageProgressContainer />

          {/* Client Information Display */}
          <div className="card info-card" style={{ marginTop: '20px' }}>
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
                            <h4 className="section-header">💿 Disk Information</h4>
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

      {/* Full Width Bottom Section: Collection History */}
      <div className="history-section" style={{ marginTop: '30px' }}>
        <div className="card history-card">
          <div className="card-header">
            <h3><i className="fas fa-history"></i> {selectedClient ? 'Collection History' : 'Recent (24h)'}</h3>
          </div>
          <div className="card-body">
            {isLoadingHistory ? (
              <div className="loading-state"><i className="fas fa-spinner fa-spin"></i></div>
            ) : recentCollections.length === 0 ? (
              <div className="empty-state">No collections found</div>
            ) : (
              <div className="table-wrapper">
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
                    {recentCollections.map((col, idx) => (
                      <tr key={idx}>
                        <td>
                          <div className="client-cell">
                            <i className="fas fa-desktop" style={{ marginRight: '8px', color: '#667eea' }}></i>
                            <span>{col.hostname || col.client_id}</span>
                          </div>
                        </td>
                        <td>{col.owner_department || '-'}</td>
                        <td>
                          <span className="flow-id">{col.flow_id}</span>
                        </td>
                        <td>
                          <span className={`status-badge status-${(col.status || 'UNKNOWN').toLowerCase().replace(/_/g, '-')}`}>
                            {col.status === 'FINISHED' && <i className="fas fa-check-circle"></i>}
                            {col.status === 'RUNNING' && <i className="fas fa-spinner fa-spin"></i>}
                            {col.status === 'IN_PROGRESS' && <i className="fas fa-spinner fa-spin"></i>}
                            {col.status === 'ERROR' && <i className="fas fa-exclamation-circle"></i>}
                            {col.status === 'PENDING' && <i className="fas fa-clock"></i>}
                            {(!col.status || col.status === 'UNKNOWN') && <i className="fas fa-question-circle"></i>}
                            {formatStatus(col.status)}
                          </span>
                        </td>
                        <td>
                          <div className="time-cell">
                            <i className="far fa-clock" style={{ marginRight: '6px', color: '#9ca3af' }}></i>
                            {(() => { const t = col.create_time; const ms = t > 1e18 ? t / 1e6 : t > 1e15 ? t / 1e3 : t > 1e12 ? t : t * 1e3; return new Date(ms).toLocaleString(); })()}
                          </div>
                        </td>
                        <td className="duration-cell">{formatDuration(col.duration)}</td>
                        <td>{formatBytes(col.total_bytes)}</td>
                        <td>
                          <div className="action-buttons-small">
                            {col.status === 'FINISHED' && (
                              preparingDownloads.has(col.flow_id) ? (
                                <button className="btn-icon" disabled title="Preparing download...">
                                  <i className="fas fa-spinner fa-spin"></i>
                                </button>
                              ) : readyDownloads.has(col.flow_id) ? (
                                <button
                                  onClick={() => window.open(getDownloadUrl(col, downloadPaths[col.flow_id]), '_blank')}
                                  className="btn-icon"
                                  style={{ backgroundColor: '#10b981', color: 'white' }}
                                  title="Download Disk Image"
                                >
                                  <i className="fas fa-download"></i>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handlePrepareDownload(col)}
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



const getDownloadUrl = (col, path) => {
  const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
  const cleanPath = path ? path.replace(/^fs:\//, '') : `downloads/${col.client_id}/${col.flow_id}/victim-${col.client_id}-${col.flow_id}.zip`;
  const components = cleanPath.split('/');
  const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
  return `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;
};

export default DiskCollection;
