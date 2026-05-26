import React, { useState, useRef, useEffect } from 'react';
import './FileBrowser.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

const FileBrowser = () => {
  const [hostname, setHostname] = useState('');
  const [clientId, setClientId] = useState('');
  const [globPath, setGlobPath] = useState('');
  const globPathRef = useRef(globPath); // Ref to always have the latest path

  // Update ref whenever globPath changes
  const updateGlobPath = (newPath) => {
    setGlobPath(newPath);
    globPathRef.current = newPath;
  };
  const [files, setFiles] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  const [isSearchingClient, setIsSearchingClient] = useState(false);
  const [isLoadingAvailableClients, setIsLoadingAvailableClients] = useState(false);
  const [availableClients, setAvailableClients] = useState([]);
  const [showAvailableClients, setShowAvailableClients] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [collectResult, setCollectResult] = useState(null);
  const [showCollectSuccessPopup, setShowCollectSuccessPopup] = useState(false);
  const [clientOSType, setClientOSType] = useState(''); // Store client OS type

  // Fetch online clients from API
  const fetchOnlineClients = async () => {
    setIsLoadingAvailableClients(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/available-clients?online_only=true`);
      if (response.ok) {
        const data = await response.json();
        setAvailableClients(data.clients || []);
      } else {
        setAvailableClients([]);
      }
    } catch (error) {
      console.error('Error loading online clients:', error);
      setAvailableClients([]);
    } finally {
      setIsLoadingAvailableClients(false);
    }
  };

  // Auto-fetch on mount
  useEffect(() => {
    fetchOnlineClients();
  }, []);

  // Refresh button handler
  const handleListAvailableClients = async () => {
    setClientId('');
    setFiles([]);
    setSelectedFiles(new Set());
    setCollectResult(null);
    setError('');
    setSuccessMessage('');
    setShowAvailableClients(true);
    await fetchOnlineClients();
  };

  // Search client by hostname
  const handleSearchClientByHostname = async (hostnameParam = null) => {
    const searchHostname = hostnameParam || hostname;

    if (!searchHostname.trim()) {
      setError('กรุณาระบุ Hostname');
      return;
    }

    setIsSearchingClient(true);
    setError('');
    setSuccessMessage('');
    setClientId('');
    setGlobPath('');
    globPathRef.current = '';
    setClientOSType('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/search-client`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          hostname: searchHostname.trim()
        }),
      });

      const data = await response.json();

      if (response.ok && data.success && data.client && data.client.client_id) {
        setClientId(data.client.client_id);
        setSuccessMessage(`พบ Client: ${data.client.client_id}`);

        // Store OS type for later use (e.g., file collection)
        const osType = data.client.OSType || data.client.machine_type || '';
        setClientOSType(osType);
        const osLower = osType.toLowerCase();

        let defaultPath = '';
        if (osLower.includes('windows')) {
          // Windows: Use C:\Users
          defaultPath = 'C:\\Users\\*';
        } else if (osLower.includes('linux') || osLower.includes('darwin')) {
          // Linux: Use /home, macOS: Use /Users or /home
          defaultPath = osLower.includes('darwin') ? '/Users/*' : '/home/*';
        } else {
          // Fallback for other OS
          defaultPath = '/home/*';
        }

        updateGlobPath(defaultPath);
        console.log(`Set default path for OS '${osType}': ${defaultPath}`);
      } else {
        setError(data.message || 'ไม่พบ Client ที่ระบุ');
      }
    } catch (err) {
      setError('เกิดข้อผิดพลาดในการเชื่อมต่อกับ server: ' + err.message);
    } finally {
      setIsSearchingClient(false);
    }
  };

  // List files from client
  const handleListFiles = async (pathOverride = null) => {
    console.log('=== handleListFiles called ===');
    console.log('pathOverride:', pathOverride);
    console.log('globPath state:', globPath);

    if (!clientId.trim()) {
      console.error('No client ID provided');
      setError('กรุณาระบุ Client ID หรือค้นหาจาก Hostname');
      return;
    }

    // Use provided path or current globPath state
    // pathOverride takes priority over state - this is key for folder navigation
    let targetPath;

    // Check if pathOverride is provided and is NOT an event object
    if (pathOverride !== undefined && pathOverride !== null && pathOverride?.type !== 'click') {
      targetPath = pathOverride;
      console.log('Using pathOverride:', targetPath);
    } else {
      targetPath = globPath;
      console.log('Using globPath state:', targetPath);
    }

    console.log('Final targetPath:', targetPath, 'Type:', typeof targetPath);

    // Validate targetPath - ensure it's a non-empty string
    if (!targetPath) {
      console.error('targetPath is falsy');
      setError('กรุณาระบุ Path หรือ Glob Pattern');
      return;
    }

    if (typeof targetPath !== 'string') {
      console.error('targetPath is not a string:', typeof targetPath, targetPath);
      setError('Path ต้องเป็นข้อความ (string)');
      return;
    }

    const trimmedPath = targetPath.trim();
    if (!trimmedPath) {
      console.error('targetPath is empty after trim');
      setError('กรุณาระบุ Path หรือ Glob Pattern');
      return;
    }

    setIsLoading(true);
    setError('');
    setSuccessMessage('');
    setFiles([]);
    setSelectedFiles(new Set());
    setCollectResult(null); // Clear collection result from previous operation

    // Debug logging
    console.log('=== List Files Request ===');
    console.log('Client ID:', clientId.trim());
    console.log('Glob Path:', trimmedPath);

    try {
      const requestBody = {
        client_id: clientId.trim(),
        glob_path: trimmedPath
      };
      console.log('Request body:', requestBody);

      const response = await fetch(`${API_BASE_URL}/api/files/list`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();
      console.log('API Response:', data);
      console.log('Files count:', data.files ? data.files.length : 0);

      if (response.ok && data.status === 'success') {
        console.log('Setting files:', data.files);
        setFiles(data.files || []);
        setSuccessMessage(data.message);
      } else {
        setError(data.message || 'เกิดข้อผิดพลาดในการดึงรายการไฟล์');
      }
    } catch (err) {
      setError('เกิดข้อผิดพลาดในการเชื่อมต่อกับ server: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // Toggle file selection
  const toggleFileSelection = (filePath, fileObj) => {
    // Ensure filePath is a string - handle case where it might be an object
    let actualPath = filePath;
    if (typeof filePath !== 'string') {
      // If filePath is an object, try to extract the path from it
      actualPath = filePath?.FullPath || filePath?.OSPath || filePath?.Path || filePath?.Name || '';
      console.log('filePath was not a string, extracted:', actualPath, 'from:', filePath);
    }

    if (!actualPath || typeof actualPath !== 'string') {
      console.error('Invalid filePath:', filePath);
      return;
    }

    // Check if it's a directory - multiple detection methods
    const mode = fileObj?.Mode || '';
    const isDirectory =
      typeof mode === 'string' && mode.startsWith('d') ||  // Unix-style: drwxrwxrwx
      fileObj?.IsDir === true ||                          // Explicit IsDir flag
      (typeof mode === 'string' && mode.includes('dir')) || // Contains 'dir'
      actualPath.endsWith('/') ||                           // Path ends with /
      actualPath.endsWith('\\') ||                          // Path ends with \
      fileObj?.Data === 'FILE_DIR';                       // Velociraptor FILE_DIR type (exact match)

    console.log('File clicked - isDirectory:', isDirectory, 'Mode:', mode, 'Data:', fileObj?.Data, 'Path:', actualPath);

    if (isDirectory) {
      // If it's a directory, navigate into it by updating the glob path
      // Determine the correct path separator based on OS
      const osLower = clientOSType.toLowerCase();
      const isWindows = osLower.includes('windows');
      const pathSeparator = isWindows ? '\\' : '/';

      // Remove trailing separators and add /* or \* pattern based on OS
      let cleanPath = actualPath;
      while (cleanPath.endsWith('/') || cleanPath.endsWith('\\')) {
        cleanPath = cleanPath.slice(0, -1);
      }
      const newPath = cleanPath + pathSeparator + '*';
      console.log('Opening folder, new path:', newPath, 'OS:', clientOSType, 'Separator:', pathSeparator);

      // Update state - no need to wait since we pass newPath directly to handleListFiles
      updateGlobPath(newPath);
      setFiles([]);
      setSelectedFiles(new Set());
      setCollectResult(null);
      setError('');
      setSuccessMessage('');

      // Trigger file listing immediately with the new path
      // No setTimeout needed since we pass pathOverride which bypasses state check
      handleListFiles(newPath);
      return;
    }

    // For regular files, toggle selection
    const newSelected = new Set(selectedFiles);
    if (newSelected.has(actualPath)) {
      newSelected.delete(actualPath);
    } else {
      newSelected.add(actualPath);
    }
    setSelectedFiles(newSelected);
  };

  // Helper function to safely extract file path as a string
  const getFilePathAsString = (file) => {
    const path = file?.FullPath || file?.OSPath || file?.Path || file?.Name;
    if (typeof path === 'string') {
      return path;
    }
    // If path is an object, try to convert to string or return empty string
    if (path && typeof path === 'object') {
      console.warn('File path is an object:', path);
      return String(path) || '';
    }
    return '';
  };

  // Select all files
  const selectAllFiles = () => {
    if (selectedFiles.size === files.length) {
      setSelectedFiles(new Set());
    } else {
      const allPaths = new Set(files.map(f => getFilePathAsString(f)).filter(p => p));
      setSelectedFiles(allPaths);
    }
  };

  // Collect selected files
  const handleCollectFiles = async () => {
    if (selectedFiles.size === 0) {
      setError('กรุณาเลือกไฟล์ที่ต้องการ Download');
      return;
    }

    setIsCollecting(true);
    setError('');
    setSuccessMessage('');
    setCollectResult(null);

    // Determine root and accessor based on OS type
    const osLower = clientOSType.toLowerCase();
    let root = '';
    let accessor = 'auto';

    if (osLower.includes('windows')) {
      root = 'C:';
      accessor = 'auto';
    } else if (osLower.includes('linux') || osLower.includes('darwin')) {
      // For Linux and macOS, use / as root and 'file' accessor
      root = '/';
      accessor = 'file';
    } else {
      // Fallback - try with auto
      root = '/';
      accessor = 'auto';
    }

    console.log(`Collecting files with OS '${clientOSType}': root='${root}', accessor='${accessor}'`);

    try {
      const response = await fetch(`${API_BASE_URL}/api/files/collect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId.trim(),
          file_paths: Array.from(selectedFiles),
          root: root,
          accessor: accessor
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setCollectResult(data);
        // Show popup instead of success message
        setShowCollectSuccessPopup(true);
      } else {
        setError(data.message || 'เกิดข้อผิดพลาดในการ collect ไฟล์');
      }
    } catch (err) {
      setError('เกิดข้อผิดพลาดในการเชื่อมต่อกับ server: ' + err.message);
    } finally {
      setIsCollecting(false);
    }
  };

  // Close the success popup
  const closeCollectSuccessPopup = () => {
    setShowCollectSuccessPopup(false);
  };

  // Format file size
  const formatFileSize = (bytes) => {
    if (!bytes || bytes === 0) return 'N/A';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  };

  // Format date
  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    try {
      return new Date(dateStr).toLocaleString();
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="triage-analysis">
      <div className="triage-header">
        <h1>📁 File Browser & Download</h1>
        <p>Browse endpoint <strong>Virtual File System (VFS)</strong> and download forensic artifacts remotely</p>
      </div>

      {/* Client Selection Section */}
      <div className="form-group">
        <label>🔍 Select Client:</label>

        <div className="input-group">
          <label htmlFor="filebrowser-hostname">Hostname:</label>
          <div className="hostname-search-group">
            {showAvailableClients && availableClients.length > 0 ? (
              <select
                id="filebrowser-availableClients"
                value={hostname}
                onChange={e => {
                  const selectedHostname = e.target.value;
                  setHostname(selectedHostname);
                  // Clear all previous results when changing hostname
                  if (selectedHostname && selectedHostname.trim()) {
                    // Clear all file-related states
                    setFiles([]);
                    setSelectedFiles(new Set());
                    setCollectResult(null);
                    setError('');
                    setSuccessMessage('');
                    // Then search for the new client
                    handleSearchClientByHostname(selectedHostname);
                  } else {
                    // If hostname is cleared, also clear client data
                    setClientId('');
                    setClientOSType('');
                    setGlobPath('');
                    globPathRef.current = '';
                    setFiles([]);
                    setSelectedFiles(new Set());
                    setCollectResult(null);
                  }
                }}
                disabled={isSearchingClient || isLoadingAvailableClients}
                className="client-selector"
                style={{ flex: 1 }}
              >
                <option value="">--- Select Client ---</option>
                {availableClients.map((client) => (
                  <option key={client.client_id || client} value={client.hostname || client}>
                    {client.hostname || client}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                id="filebrowser-hostname"
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                placeholder="ระบุ Hostname (เช่น DESKTOP-ABC123)"
                disabled={isSearchingClient}
                style={{ flex: 1 }}
              />
            )}

            {/* Show Search Client button only when NOT using dropdown */}
            {!showAvailableClients && hostname && (
              <button
                onClick={() => handleSearchClientByHostname()}
                disabled={isSearchingClient || !hostname.trim()}
                className="search-client-btn"
              >
                {isSearchingClient ? '🔍 Searching...' : '🔍 Search Client'}
              </button>
            )}

            <button
              onClick={handleListAvailableClients}
              disabled={isLoadingAvailableClients}
              className="search-client-btn"
              style={{ marginLeft: 8, display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ marginRight: 6 }}>
                <circle cx="6" cy="7" r="3" fill="#fff"/>
                <circle cx="14" cy="7" r="3" fill="#fff"/>
                <rect x="2" y="13" width="12" height="3" rx="1.5" fill="#fff"/>
                <rect x="10" y="13" width="8" height="3" rx="1.5" fill="#fff"/>
              </svg>
              {isLoadingAvailableClients ? '⏳ Loading...' : 'Refresh Clients'}
            </button>
          </div>
        </div>

        {clientId && (
          <div style={{ marginTop: 8 }}>
            <label htmlFor="filebrowser-clientId" style={{ fontWeight: 600, color: '#333', marginBottom: 4, display: 'block' }}>Client ID:</label>
            <input
              type="text"
              id="filebrowser-clientId"
              value={clientId}
              readOnly
              style={{ width: '100%', padding: '12px 15px', border: '2px solid #e1e5e9', borderRadius: 6, fontSize: '1em', background: '#f8f9fa', color: '#764ba2', fontWeight: 700, marginBottom: 0 }}
            />
          </div>
        )}
      </div>

      {/* File Path Input Section */}
      <div className="form-group">
        <label htmlFor="filebrowser-globPath">Path / Glob Pattern:</label>
        <input
          type="text"
          id="filebrowser-globPath"
          value={globPath}
          onChange={(e) => updateGlobPath(e.target.value)}
          placeholder="Windows: C:\\Users\\*\\*.txt, Linux: /var/log/*.log"
          disabled={isLoading || isCollecting}
        />
        <small style={{ color: '#666', marginTop: '4px', display: 'block' }}>
          ตัวอย่าง: C:\\Users\\*\\Documents\\*.pdf, /home/*/.bash_history
        </small>

        <button
          onClick={() => handleListFiles()}
          disabled={isLoading || isCollecting || !clientId}
          className="analyze-btn"
          style={{ marginTop: '12px', width: 'auto' }}
        >
          {isLoading ? '🔍 กำลังค้นหา...' : '🔍 List Files'}
        </button>
      </div>

      {/* Collection Result - Moved here to appear before breadcrumb navigation */}
      {collectResult && (
        <div className="info-card" style={{
          marginTop: '20px',
          background: 'linear-gradient(135deg, #f5f7fa 0%, #ffffff 100%)',
          border: '1px solid #e1e8ed',
          boxShadow: '0 4px 12px rgba(0,0,0,0.08)'
        }}>
          <h3 style={{
            fontSize: '20px',
            marginBottom: '20px',
            color: '#2c3e50',
            borderBottom: '2px solid #764ba2',
            paddingBottom: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <span style={{ fontSize: '24px' }}>📦</span>
            Collection Result
          </h3>

          <div className="result-info" style={{
            display: 'grid',
            gap: '16px'
          }}>
            {/* Summary Cards */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: '12px',
              marginBottom: '8px'
            }}>
              <div style={{
                background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                padding: '16px',
                borderRadius: '8px',
                color: 'white',
                boxShadow: '0 2px 8px rgba(118, 75, 162, 0.3)'
              }}>
                <div style={{ fontSize: '12px', opacity: 0.9, marginBottom: '4px' }}>Flow ID</div>
                <div style={{ fontSize: '16px', fontWeight: 'bold', fontFamily: 'monospace' }}>
                  {collectResult.flow_id || 'N/A'}
                </div>
              </div>

              <div style={{
                background: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
                padding: '16px',
                borderRadius: '8px',
                color: 'white',
                boxShadow: '0 2px 8px rgba(56, 239, 125, 0.3)'
              }}>
                <div style={{ fontSize: '12px', opacity: 0.9, marginBottom: '4px' }}>Status</div>
                <div style={{ fontSize: '16px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                  ✅ {collectResult.status}
                </div>
              </div>

              <div style={{
                background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
                padding: '16px',
                borderRadius: '8px',
                color: 'white',
                boxShadow: '0 2px 8px rgba(245, 87, 108, 0.3)'
              }}>
                <div style={{ fontSize: '12px', opacity: 0.9, marginBottom: '4px' }}>Files Collected</div>
                <div style={{ fontSize: '16px', fontWeight: 'bold' }}>
                  📁 {collectResult.data?.results?.length || 0} files
                </div>
              </div>
            </div>

            {/* Message */}
            {(collectResult.message || collectResult.data?.message) && (
              <div style={{
                background: '#e3f2fd',
                border: '1px solid #90caf9',
                padding: '12px 16px',
                borderRadius: '8px',
                color: '#1976d2',
                fontSize: '14px'
              }}>
                <strong>ℹ️ Message:</strong> {collectResult.message || collectResult.data?.message}
              </div>
            )}

            {/* Download Links Section */}
            {collectResult.data?.results && collectResult.data.results.length > 0 && (
              <div style={{ marginTop: '8px' }}>
                <h4 style={{
                  color: '#764ba2',
                  marginBottom: '16px',
                  fontSize: '18px',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <span style={{ fontSize: '20px' }}>📥</span>
                  Download Files
                </h4>
                <div style={{
                  display: 'grid',
                  gap: '12px'
                }}>
                  {collectResult.data.results.map((file, index) => (
                    <div key={index} style={{
                      background: 'white',
                      padding: '16px',
                      borderRadius: '10px',
                      border: '1px solid #e1e8ed',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
                      transition: 'all 0.3s ease',
                      cursor: 'pointer'
                    }}
                    onMouseOver={(e) => {
                      e.currentTarget.style.boxShadow = '0 4px 12px rgba(118, 75, 162, 0.15)';
                      e.currentTarget.style.transform = 'translateY(-2px)';
                    }}
                    onMouseOut={(e) => {
                      e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.05)';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }}>
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: '12px'
                      }}>
                        <div style={{ flex: 1, minWidth: '200px' }}>
                          <div style={{
                            fontSize: '14px',
                            fontWeight: '600',
                            color: '#2c3e50',
                            marginBottom: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}>
                            <span style={{ fontSize: '18px' }}>📄</span>
                            <span style={{
                              wordBreak: 'break-all',
                              fontFamily: 'monospace',
                              fontSize: '13px'
                            }}>
                              {file.SourceFile?.split('\\').pop() || file.Name || `File ${index + 1}`}
                            </span>
                          </div>
                          <div style={{
                            fontSize: '12px',
                            color: '#7f8c8d',
                            fontFamily: 'monospace',
                            marginBottom: '8px'
                          }}>
                            {file.SourceFile}
                          </div>
                          <div style={{
                            display: 'flex',
                            gap: '16px',
                            flexWrap: 'wrap',
                            fontSize: '12px',
                            color: '#7f8c8d'
                          }}>
                            {file.FileSize && (
                              <span style={{
                                background: '#f8f9fa',
                                padding: '4px 10px',
                                borderRadius: '4px',
                                fontWeight: '500'
                              }}>
                                💾 {formatFileSize(file.FileSize)}
                              </span>
                            )}
                            {file.SourceFileSha256 && (
                              <span style={{
                                background: '#f8f9fa',
                                padding: '4px 10px',
                                borderRadius: '4px',
                                fontFamily: 'monospace',
                                fontSize: '11px'
                              }}>
                                🔐 {file.SourceFileSha256.substring(0, 16)}...
                              </span>
                            )}
                          </div>
                        </div>

                        {file.download_link && (
                          <div>
                            <a
                              href={file.download_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '10px 20px',
                                background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                                color: 'white',
                                textDecoration: 'none',
                                borderRadius: '8px',
                                fontSize: '14px',
                                fontWeight: '600',
                                transition: 'all 0.3s ease',
                                boxShadow: '0 2px 8px rgba(118, 75, 162, 0.3)',
                                whiteSpace: 'nowrap'
                              }}
                              onMouseOver={(e) => {
                                e.target.style.transform = 'scale(1.05)';
                                e.target.style.boxShadow = '0 4px 12px rgba(118, 75, 162, 0.5)';
                              }}
                              onMouseOut={(e) => {
                                e.target.style.transform = 'scale(1)';
                                e.target.style.boxShadow = '0 2px 8px rgba(118, 75, 162, 0.3)';
                              }}
                            >
                              <span style={{ fontSize: '16px' }}>⬇️</span>
                              Download
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {collectResult.data && (
              <details style={{ marginTop: '16px' }}>
                <summary style={{ cursor: 'pointer', color: '#007bff' }}>รายละเอียดเพิ่มเติม (JSON)</summary>
                <pre style={{ background: '#f8f9fa', padding: '12px', borderRadius: '6px', overflow: 'auto' }}>
                  {JSON.stringify(collectResult.data, null, 2)}
                </pre>
              </details>
            )}

            {/* Fallback: Manual download instructions */}
            {(!collectResult.data?.results || collectResult.data.results.length === 0) && (
              <div className="alert alert-info" style={{ marginTop: '16px' }}>
                <p><strong>ℹ️ วิธี Download ไฟล์:</strong></p>
                <ol style={{ marginLeft: '20px', marginTop: '8px' }}>
                  <li>เปิด Velociraptor Web UI</li>
                  <li>ไปที่ Client: <code style={{ background: '#f8f9fa', padding: '2px 6px', borderRadius: '3px' }}>{clientId}</code></li>
                  <li>เลือกแท็บ <strong>Collected Artifacts</strong></li>
                  <li>ค้นหา Flow ID: <code style={{ background: '#f8f9fa', padding: '2px 6px', borderRadius: '3px' }}>{collectResult.flow_id}</code></li>
                  <li>คลิก <strong>Download</strong> เพื่อ download ไฟล์ที่ collect</li>
                </ol>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Error/Success Messages */}
      {error && (
        <div className="error-message">
          <p>❌ {error}</p>
        </div>
      )}

      {successMessage && (
        <div className="success-message">
          <p>✅ {successMessage}</p>
        </div>
      )}

      {/* Files Table */}
      {files.length > 0 && (
        <div className="results-section">
          <div className="section-header" style={{
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            padding: '20px 24px',
            borderRadius: '12px 12px 0 0',
            boxShadow: '0 4px 12px rgba(118, 75, 162, 0.2)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px'
          }}>
            <div>
              <h2 style={{
                margin: 0,
                color: 'white',
                fontSize: '20px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
              }}>
                <span style={{ fontSize: '24px' }}>📂</span>
                <span>รายการไฟล์ที่พบ</span>
              </h2>
              <div style={{
                marginTop: '8px',
                fontSize: '14px',
                color: 'rgba(255, 255, 255, 0.9)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                <span style={{
                  background: 'rgba(255, 255, 255, 0.2)',
                  padding: '4px 12px',
                  borderRadius: '20px',
                  fontWeight: '500'
                }}>
                  {files.length} files
                </span>
                {selectedFiles.size > 0 && (
                  <span style={{
                    background: 'rgba(255, 255, 255, 0.2)',
                    padding: '4px 12px',
                    borderRadius: '20px',
                    fontWeight: '500'
                  }}>
                    {selectedFiles.size} selected
                  </span>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                onClick={selectAllFiles}
                style={{
                  padding: '10px 20px',
                  background: 'rgba(255, 255, 255, 0.95)',
                  color: '#764ba2',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
                onMouseOver={(e) => {
                  e.target.style.transform = 'translateY(-2px)';
                  e.target.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
                }}
                onMouseOut={(e) => {
                  e.target.style.transform = 'translateY(0)';
                  e.target.style.boxShadow = '0 2px 6px rgba(0, 0, 0, 0.1)';
                }}
              >
                {selectedFiles.size === files.length ? '❎ Deselect All' : '☑️ Select All'}
              </button>
              <button
                onClick={handleCollectFiles}
                disabled={selectedFiles.size === 0 || isCollecting}
                style={{
                  padding: '10px 20px',
                  background: selectedFiles.size === 0 || isCollecting
                    ? 'rgba(255, 255, 255, 0.5)'
                    : 'rgba(255, 255, 255, 0.95)',
                  color: selectedFiles.size === 0 || isCollecting ? '#999' : '#28a745',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: '600',
                  cursor: selectedFiles.size === 0 || isCollecting ? 'not-allowed' : 'pointer',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
                onMouseOver={(e) => {
                  if (selectedFiles.size > 0 && !isCollecting) {
                    e.target.style.transform = 'translateY(-2px)';
                    e.target.style.boxShadow = '0 4px 12px rgba(40, 167, 69, 0.3)';
                  }
                }}
                onMouseOut={(e) => {
                  e.target.style.transform = 'translateY(0)';
                  e.target.style.boxShadow = '0 2px 6px rgba(0, 0, 0, 0.1)';
                }}
              >
                {isCollecting ? (
                  <>
                    <span>⬇️</span>
                    <span>กำลัง Collect...</span>
                  </>
                ) : (
                  <>
                    <span>⬇️</span>
                    <span>Collect Selected {selectedFiles.size > 0 && `(${selectedFiles.size})`}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '50px' }}>Select</th>
                  <th>File Path</th>
                  <th>Size</th>
                  <th>Modified Time</th>
                </tr>
              </thead>
              <tbody>
                {files.map((file, index) => {
                  const filePath = getFilePathAsString(file);
                  const isSelected = selectedFiles.has(filePath);
                  // Use same detection logic as toggleFileSelection for consistency
                  const mode = file?.Mode || '';
                  const isDirectory =
                    typeof mode === 'string' && mode.startsWith('d') ||
                    file?.IsDir === true ||
                    (typeof mode === 'string' && mode.includes('dir')) ||
                    filePath.endsWith('/') ||
                    filePath.endsWith('\\') ||
                    file?.Data === 'FILE_DIR';

                  return (
                    <tr
                      key={index}
                      className={isSelected ? 'selected' : ''}
                      onClick={(e) => toggleFileSelection(filePath, file, e)}
                      style={{ cursor: isDirectory ? 'alias' : 'pointer' }}
                      title={isDirectory ? 'Click to open folder' : 'Click to select'}
                    >
                      <td className="checkbox-cell">
                        {!isDirectory && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleFileSelection(filePath, file)}
                            onClick={(e) => e.stopPropagation()}
                          />
                        )}
                        {isDirectory && <span style={{ fontSize: '16px' }}>📁</span>}
                      </td>
                      <td className="file-path">
                        {isDirectory && <span style={{ marginRight: '4px' }}>📁</span>}
                        {filePath}
                      </td>
                      <td>{formatFileSize(file.Size)}</td>
                      <td>{formatDate(file.ModTime || file.Mtime)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Success Popup Modal */}
      {showCollectSuccessPopup && collectResult && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            background: 'white',
            borderRadius: '16px',
            padding: '32px',
            maxWidth: '500px',
            width: '90%',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)',
            animation: 'fadeIn 0.3s ease-out'
          }}>
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center'
            }}>
              <div style={{
                width: '80px',
                height: '80px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20px',
                boxShadow: '0 8px 24px rgba(56, 239, 125, 0.4)'
              }}>
                <span style={{ fontSize: '40px' }}>✅</span>
              </div>

              <h2 style={{
                margin: '0 0 12px 0',
                fontSize: '24px',
                fontWeight: '700',
                color: '#2c3e50'
              }}>
                ไฟล์ถูก Collect เรียบร้อยแล้ว!
              </h2>

              <div style={{
                background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                padding: '16px 24px',
                borderRadius: '12px',
                marginBottom: '20px',
                width: '100%',
                boxShadow: '0 4px 12px rgba(118, 75, 162, 0.3)'
              }}>
                <div style={{ fontSize: '12px', opacity: 0.9, marginBottom: '4px', color: 'white' }}>Flow ID</div>
                <div style={{ fontSize: '18px', fontWeight: 'bold', fontFamily: 'monospace', color: 'white' }}>
                  {collectResult.flow_id || 'N/A'}
                </div>
              </div>

              <div style={{
                display: 'flex',
                gap: '12px',
                width: '100%'
              }}>
                <button
                  onClick={closeCollectSuccessPopup}
                  style={{
                    flex: 1,
                    padding: '14px 24px',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    color: 'white',
                    border: 'none',
                    borderRadius: '10px',
                    fontSize: '16px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.3s ease',
                    boxShadow: '0 4px 12px rgba(118, 75, 162, 0.3)'
                  }}
                  onMouseOver={(e) => {
                    e.target.style.transform = 'translateY(-2px)';
                    e.target.style.boxShadow = '0 6px 20px rgba(118, 75, 162, 0.5)';
                  }}
                  onMouseOut={(e) => {
                    e.target.style.transform = 'translateY(0)';
                    e.target.style.boxShadow = '0 4px 12px rgba(118, 75, 162, 0.3)';
                  }}
                >
                  ตกลง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FileBrowser;
