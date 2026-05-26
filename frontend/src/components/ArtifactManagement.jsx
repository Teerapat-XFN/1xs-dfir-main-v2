import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { toast } from 'react-toastify';
import './ArtifactManagement.css';

const YAML_TEMPLATE = `name: Custom.MyArtifact
description: |
  Description of my custom artifact.
type: CLIENT
author: My Name
parameters:
  - name: SearchPattern
    default: ".*"
    description: "Pattern to search for"
sources:
  - query: |
      SELECT * FROM info()
`;

const ArtifactManagement = () => {
  const { t } = useLanguage();
  const apiUrl = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

  // Tab state
  const [activeTab, setActiveTab] = useState('browse');

  // Browse tab state
  const [artifacts, setArtifacts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [browseLoading, setBrowseLoading] = useState(false);
  const [selectedArtifact, setSelectedArtifact] = useState(null);
  const [artifactDetail, setArtifactDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Create tab state
  const [yamlContent, setYamlContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [editorFeedback, setEditorFeedback] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingArtifactName, setEditingArtifactName] = useState('');

  // Execute tab state
  const [clients, setClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState('');
  const [execArtifactSearch, setExecArtifactSearch] = useState('');
  const [execArtifacts, setExecArtifacts] = useState([]);
  const [selectedExecArtifact, setSelectedExecArtifact] = useState('');
  const [selectedExecArtifactDetail, setSelectedExecArtifactDetail] = useState(null);
  const [execParams, setExecParams] = useState({});
  const [execParamDefs, setExecParamDefs] = useState([]);
  const [execTimeout, setExecTimeout] = useState(3600); // Default 3600 seconds (1 hour)
  const [timeoutPreset, setTimeoutPreset] = useState('1h'); // Track selected preset (default: 1h)
  const [executing, setExecuting] = useState(false);
  const [executeResult, setExecuteResult] = useState(null);
  const [downloadingResults, setDownloadingResults] = useState(false);

  // Monitor tab state
  const [monitorClientId, setMonitorClientId] = useState('');
  const [monitorFlowId, setMonitorFlowId] = useState('');
  const [flowStatus, setFlowStatus] = useState(null);
  const [flowResults, setFlowResults] = useState([]);
  const [monitorLoading, setMonitorLoading] = useState(false);
  const [availableSources, setAvailableSources] = useState([]);
  const [selectedSource, setSelectedSource] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [monitorPage, setMonitorPage] = useState(1);
  const [monitorPageSize, setMonitorPageSize] = useState(20);
  const autoRefreshRef = useRef(null);
  const [expandedRow, setExpandedRow] = useState(null);

  // ----- Browse Tab -----

  // Search artifacts as user types
  const searchArtifactsAsType = async (query) => {
    if (!query || query.length < 2) {
      setSearchResults([]);
      return;
    }
    try {
      const params = new URLSearchParams();
      params.append('search', query);
      if (typeFilter) params.append('artifact_type', typeFilter);

      const res = await fetch(`${apiUrl}/api/artifact-management/list?${params}`);
      const data = await res.json();
      if (data.success) {
        setSearchResults(data.artifacts || []);
      }
    } catch (err) {
      console.error('Error searching artifacts:', err);
    }
  };

  const fetchArtifacts = useCallback(async () => {
    setBrowseLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append('search', searchQuery);
      if (typeFilter) params.append('artifact_type', typeFilter);

      const res = await fetch(`${apiUrl}/api/artifact-management/list?${params}`);
      const data = await res.json();
      if (data.success) {
        setArtifacts(data.artifacts || []);
      } else {
        toast.error(data.detail || 'Failed to fetch artifacts');
      }
    } catch (err) {
      toast.error('Error fetching artifacts: ' + err.message);
    } finally {
      setBrowseLoading(false);
    }
  }, [apiUrl, searchQuery, typeFilter]);

  const fetchArtifactDetail = async (name) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/artifact-management/detail/${encodeURIComponent(name)}`);
      const data = await res.json();
      if (data.success) {
        setArtifactDetail(data.artifact);
      } else {
        toast.error(data.detail || 'Failed to fetch artifact detail');
      }
    } catch (err) {
      toast.error('Error fetching detail: ' + err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleArtifactClick = (artifact) => {
    setSelectedArtifact(artifact.name);
    fetchArtifactDetail(artifact.name);
  };

  const handleCustomize = () => {
    if (!artifactDetail) {
      toast.error(t('artifactNoDetail') || 'No artifact detail loaded');
      return;
    }

    const name = artifactDetail.name || '';
    const isCustom = name.startsWith('Custom.');

    // Try multiple possible field names for the YAML definition
    let yaml = artifactDetail.definition
      || artifactDetail.Definition
      || artifactDetail.raw
      || artifactDetail.content;

    if (yaml) {
      // Keep original name in YAML as-is — backend handles prefix for built-in artifacts
      // (same behavior as Velociraptor server UI)
      setYamlContent(yaml);
    } else {
      // Fallback: build a minimal YAML from available metadata using original name
      const fallbackYaml = [
        `name: ${name || 'Custom.NewArtifact'}`,
        `description: |`,
        `  ${artifactDetail.description || 'Customized artifact'}`,
        artifactDetail.type ? `type: ${artifactDetail.type}` : '',
        artifactDetail.author ? `author: ${artifactDetail.author}` : '',
        `sources:`,
        `  - query: |`,
        `      SELECT * FROM info()`,
      ].filter(Boolean).join('\n');

      setYamlContent(fallbackYaml);
      toast.info(t('artifactDefinitionFallback') || 'YAML definition not available from server, generated a template from metadata.');
    }

    if (!isCustom) {
      toast.info(
        t('artifactRenamedToCustom') ||
        `This is a built-in artifact — saving will create Custom.${name}`
      );
    }

    setIsEditMode(true);
    setEditingArtifactName(name);
    setEditorFeedback(null);
    setActiveTab('create');
  };

  const handleDeleteArtifact = async (name) => {
    if (!window.confirm(`${t('artifactDeleteConfirm') || 'Are you sure you want to delete'} "${name}"?`)) return;

    try {
      const res = await fetch(`${apiUrl}/api/artifact-management/delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artifact_name: name })
      });
      const data = await res.json();
      if (data.success) {
        toast.success(t('artifactDeleted') || 'Artifact deleted');
        setSelectedArtifact(null);
        setArtifactDetail(null);
        fetchArtifacts();
      } else {
        toast.error(data.detail || 'Failed to delete artifact');
      }
    } catch (err) {
      toast.error('Error deleting artifact: ' + err.message);
    }
  };

  const handleExecuteFromBrowse = () => {
    if (selectedArtifact) {
      setSelectedExecArtifact(selectedArtifact);
      loadExecArtifactParams(selectedArtifact);

      // Clear previous execution values
      setSelectedClient('');
      setExecTimeout(3600); // Reset to 1 hour default
      setExecuteResult(null); // Clear previous execution result

      // Clear the selected artifact to prevent modal from showing when returning to Browse tab
      setSelectedArtifact(null);
      setArtifactDetail(null);

      setActiveTab('execute');
    }
  };

  // ----- Create Tab -----

  const handleSaveArtifact = async () => {
    if (!yamlContent.trim()) {
      setEditorFeedback({ type: 'error', message: t('artifactYamlRequired') || 'YAML definition is required' });
      return;
    }

    setSaving(true);
    setEditorFeedback(null);

    try {
      const endpoint = isEditMode ? '/api/artifact-management/update' : '/api/artifact-management/create';
      const method = isEditMode ? 'PUT' : 'POST';

      const payload = { definition: yamlContent };
      if (isEditMode && editingArtifactName) {
        payload.artifact_name = editingArtifactName;
      }

      const res = await fetch(`${apiUrl}${endpoint}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        setEditorFeedback({
          type: 'success',
          message: isEditMode
            ? (t('artifactUpdated') || 'Artifact updated successfully')
            : (t('artifactCreated') || 'Artifact created successfully')
        });
        toast.success(isEditMode ? 'Artifact updated' : 'Artifact created');
      } else {
        setEditorFeedback({ type: 'error', message: data.detail || 'Failed to save artifact' });
      }
    } catch (err) {
      setEditorFeedback({ type: 'error', message: 'Error: ' + err.message });
    } finally {
      setSaving(false);
    }
  };

  // ----- Execute Tab -----

  const fetchClients = async () => {
    try {
      // Use the same endpoint as DiskCollection/MemoryCollection (proven to work)
      const res = await fetch(`${apiUrl}/api/triage/available-clients?online_only=true`);
      if (res.ok) {
        const data = await res.json();
        if (data.clients && data.clients.length > 0) {
          setClients(data.clients);
          return;
        }
      }
    } catch (err) {
      console.error('Error fetching clients:', err);
    }
    toast.error('Failed to load clients');
  };

  const searchExecArtifacts = async (query) => {
    if (!query || query.length < 2) {
      setExecArtifacts([]);
      return;
    }
    try {
      const res = await fetch(`${apiUrl}/api/artifact-management/list?search=${encodeURIComponent(query)}`);
      const data = await res.json();
      if (data.success) {
        setExecArtifacts(data.artifacts || []);
      }
    } catch (err) {
      console.error('Error searching artifacts:', err);
    }
  };

  const loadExecArtifactParams = async (name) => {
    try {
      const res = await fetch(`${apiUrl}/api/artifact-management/detail/${encodeURIComponent(name)}`);
      const data = await res.json();
      if (data.success && data.artifact) {
        setSelectedExecArtifactDetail(data.artifact);
        const allParams = data.artifact.parameters || [];

        // Filter out internal/tool parameters based on Velociraptor's conventions
        // Internal parameters typically:
        // 1. Have no description (user-facing params should always have descriptions)
        // 2. Are explicitly marked as hidden
        const filteredParams = allParams.filter(p => {
          const paramName = p.name || '';

          // Skip parameters without a name
          if (!paramName || paramName.trim() === '') {
            console.log('[Artifact Params] Filtered out: unnamed parameter', p);
            return false;
          }

          // Skip parameters explicitly marked as hidden
          if (p.hidden === true || p.type === 'hidden') {
            console.log('[Artifact Params] Filtered out (hidden):', paramName, p);
            return false;
          }

          // Skip parameters with no description - these are typically internal
          // (user-facing parameters should always have descriptions)
          if (!p.description || p.description.trim() === '') {
            console.log('[Artifact Params] Filtered out (no description):', paramName, p);
            return false;
          }

          // Skip known Velociraptor system parameters
          const systemParams = ['Device', 'ToolsList', 'ToolArgs', 'ToolName'];
          if (systemParams.includes(paramName)) {
            console.log('[Artifact Params] Filtered out (system param):', paramName, p);
            return false;
          }

          console.log('[Artifact Params] Kept:', paramName, p);
          return true;
        });

        setExecParamDefs(filteredParams);
        const defaults = {};
        filteredParams.forEach(p => {
          // For boolean type, default to false if not specified
          if (p.type === 'bool') {
            defaults[p.name] = p.default === 'Y' || p.default === 'true' || p.default === true;
          } else {
            defaults[p.name] = p.default || '';
          }
        });
        setExecParams(defaults);
      } else {
        setSelectedExecArtifactDetail(null);
        setExecParamDefs([]);
        setExecParams({});
      }
    } catch (err) {
      console.error('Error loading artifact params:', err);
    }
  };

  const handleSelectExecArtifact = (name) => {
    setSelectedExecArtifact(name);
    setExecuteResult(null); // Clear previous execution result
    loadExecArtifactParams(name);
  };

  // Function to download flow results
  const downloadFlowResults = async () => {
    // Get flow ID from multiple possible field names
    const flow = executeResult?.flow;
    const flowId = flow?.session_id || flow?.flow_id || flow?.Flow?.session_id || flow?.Flow?.flow_id;

    console.log('[Download] executeResult:', executeResult);
    console.log('[Download] flow:', flow);
    console.log('[Download] flowId:', flowId);
    console.log('[Download] selectedClient:', selectedClient);

    if (!flowId || !selectedClient) {
      toast.error('No flow to download');
      return;
    }

    setDownloadingResults(true);

    try {
      // Fetch all results from all sources
      const res = await fetch(
        `${apiUrl}/api/artifact-management/flow-status/${encodeURIComponent(selectedClient)}/${encodeURIComponent(flowId)}`
      );
      const data = await res.json();

      if (data.success && data.results && data.results.length > 0) {
        // Create filename with artifact name, client ID, and timestamp
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
        const filename = `${selectedExecArtifact}_${selectedClient}_${timestamp}.json`;

        // Convert results to JSON
        const jsonContent = JSON.stringify({
          artifact: selectedExecArtifact,
          client_id: selectedClient,
          flow_id: flowId,
          timestamp: new Date().toISOString(),
          total_rows: data.results.length,
          results: data.results
        }, null, 2);

        // Create blob and download
        const blob = new Blob([jsonContent], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        toast.success(`Downloaded ${data.results.length} rows`);
      } else {
        toast.warning('No results available to download yet. The flow may still be running.');
      }
    } catch (err) {
      toast.error('Error downloading results: ' + err.message);
    } finally {
      setDownloadingResults(false);
    }
  };

  const handleExecute = async () => {
    if (!selectedClient || !selectedExecArtifact) {
      toast.error(t('artifactSelectClientAndArtifact') || 'Please select a client and artifact');
      return;
    }

    // Validate timeout - must be at least 5 minutes (300 seconds)
    if (execTimeout < 300) {
      toast.error(t('artifactTimeoutMinError') || 'Timeout must be at least 5 minutes (300 seconds)');
      return;
    }

    setExecuting(true);
    setExecuteResult(null);

    try {
      // Convert boolean values to 'Y'/'N' for Velociraptor
      const processedParams = {};
      Object.keys(execParams).forEach(key => {
        const paramDef = execParamDefs.find(p => p.name === key);
        const val = execParams[key];
        if (paramDef && paramDef.type === 'bool') {
          processedParams[key] = val ? 'Y' : 'N';
        } else if (typeof val === 'boolean') {
          processedParams[key] = val ? 'Y' : 'N';
        } else {
          processedParams[key] = val;
        }
      });

      const body = {
        client_id: selectedClient,
        artifact_name: selectedExecArtifact,
        parameters: Object.keys(processedParams).length > 0 ? processedParams : undefined,
        timeout: execTimeout
      };

      const res = await fetch(`${apiUrl}/api/artifact-management/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data.success) {
        const flow = data.result?.Flow;
        const flowId = flow?.session_id || flow?.flow_id;
        setExecuteResult({ success: true, flow });

        if (flowId) {
          setMonitorClientId(selectedClient);
          setMonitorFlowId(flowId);
          setSelectedSource('');
          toast.success(`Flow started: ${flowId}`);
        }
      } else {
        setExecuteResult({ success: false, error: data.detail });
        toast.error(data.detail || 'Execute failed');
      }
    } catch (err) {
      setExecuteResult({ success: false, error: err.message });
      toast.error('Error: ' + err.message);
    } finally {
      setExecuting(false);
    }
  };

  // ----- Monitor Tab -----

  const checkFlowStatus = useCallback(async (sourceOverride) => {
    if (!monitorClientId || !monitorFlowId) return;

    setMonitorLoading(true);
    try {
      // Only use sourceOverride if it's a string (ignore React events, objects, etc.)
      const src = (typeof sourceOverride === 'string') ? sourceOverride : selectedSource;
      const params = new URLSearchParams();
      if (src && typeof src === 'string') params.append('source', src);

      const res = await fetch(
        `${apiUrl}/api/artifact-management/flow-status/${encodeURIComponent(monitorClientId)}/${encodeURIComponent(monitorFlowId)}?${params}`
      );
      const data = await res.json();
      if (data.success) {
        setFlowStatus(data.flow);
        const results = data.results || [];
        setFlowResults(results);
        setMonitorPage(1);
        setExpandedRow(null);
        // Ensure available_sources are always strings
        const sources = (data.available_sources || []).map(s => typeof s === 'string' ? s : String(s));
        setAvailableSources(sources);
        // Auto-select source from server response (only if we didn't send one)
        if (data.selected_source && !src) {
          setSelectedSource(String(data.selected_source));
        }
      } else {
        toast.error(data.detail || 'Failed to get flow status');
      }
    } catch (err) {
      toast.error('Error checking status: ' + err.message);
    } finally {
      setMonitorLoading(false);
    }
  }, [apiUrl, monitorClientId, monitorFlowId, selectedSource]);

  // Auto-refresh for monitor
  useEffect(() => {
    if (autoRefresh && monitorClientId && monitorFlowId) {
      autoRefreshRef.current = setInterval(checkFlowStatus, 5000);
    }
    return () => {
      if (autoRefreshRef.current) clearInterval(autoRefreshRef.current);
    };
  }, [autoRefresh, monitorClientId, monitorFlowId, checkFlowStatus]);

  // Auto-load all artifacts on first visit to Browse tab
  useEffect(() => {
    if (activeTab === 'browse' && artifacts.length === 0 && !browseLoading) {
      fetchArtifacts();
    }
  }, [activeTab]);

  // Load clients when execute tab opens
  useEffect(() => {
    if (activeTab === 'execute') {
      fetchClients();
    }
  }, [activeTab]);

  // Load artifact params when selectedExecArtifact changes
  useEffect(() => {
    if (selectedExecArtifact) {
      loadExecArtifactParams(selectedExecArtifact);
    }
  }, [selectedExecArtifact]);

  // ----- Render helpers -----

  const totalPages = Math.ceil(artifacts.length / pageSize);
  const paginatedArtifacts = artifacts.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleSearch = () => {
    setCurrentPage(1);
    fetchArtifacts();
  };

  const renderBrowseTab = () => (
    <div>
      <div className="browse-controls">
        <div className="browse-artifact-search">
          <input
            type="text"
            placeholder={t('artifactSearchPlaceholder') || 'Search artifacts by name... (leave empty for all)'}
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              searchArtifactsAsType(val);
            }}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          />
          {searchQuery && (
            <button
              className="browse-artifact-clear"
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
              }}
              title={t('clear') || 'Clear'}
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); }}>
          <option value="">{t('artifactAllTypes') || 'All Types'}</option>
          <option value="CLIENT">CLIENT</option>
          <option value="SERVER">SERVER</option>
          <option value="CLIENT_EVENT">CLIENT_EVENT</option>
          <option value="SERVER_EVENT">SERVER_EVENT</option>
        </select>
        <button onClick={handleSearch}>
          <i className="fas fa-search"></i> {t('search') || 'Search'}
        </button>
      </div>

      {searchResults.length > 0 && (
        <ul className="browse-artifact-dropdown">
          {searchResults.map((a, i) => (
            <li
              key={i}
              className="browse-artifact-dropdown-item"
              onClick={() => {
                handleArtifactClick(a);
                setSearchQuery(a.name);
                setSearchResults([]);
              }}
            >
              <span className="browse-artifact-dropdown-name">{a.name}</span>
              <span className={`artifact-type-badge ${a.type || ''}`}>{a.type || '-'}</span>
            </li>
          ))}
        </ul>
      )}

      {browseLoading ? (
        <div className="artifact-loading">
          <i className="fas fa-spinner"></i> {t('loading') || 'Loading...'}
        </div>
      ) : artifacts.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-puzzle-piece"></i>
          <p>{t('artifactNoResults') || 'No artifacts found.'}</p>
        </div>
      ) : (
        <>
          <div className="artifact-table-info">
            {t('artifactShowingCount') || 'Showing'} {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, artifacts.length)} {t('artifactOf') || 'of'} {artifacts.length} {t('artifactItems') || 'artifacts'}
            <select
              className="page-size-select"
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
            >
              <option value={20}>20 / {t('artifactPage') || 'page'}</option>
              <option value={50}>50 / {t('artifactPage') || 'page'}</option>
              <option value={100}>100 / {t('artifactPage') || 'page'}</option>
            </select>
          </div>

          <div className="artifact-table-container">
            <table className="artifact-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('artifactName') || 'Name'}</th>
                  <th>{t('artifactType') || 'Type'}</th>
                  <th>{t('artifactAuthor') || 'Author'}</th>
                  <th>{t('artifactDescription') || 'Description'}</th>
                </tr>
              </thead>
              <tbody>
                {paginatedArtifacts.map((a, idx) => (
                  <tr
                    key={idx}
                    className={selectedArtifact === a.name ? 'selected' : ''}
                    onClick={() => handleArtifactClick(a)}
                  >
                    <td className="row-number">{(currentPage - 1) * pageSize + idx + 1}</td>
                    <td><strong>{a.name}</strong></td>
                    <td><span className={`artifact-type-badge ${a.type || ''}`}>{a.type || '-'}</span></td>
                    <td>{a.author || '-'}</td>
                    <td>{a.description ? a.description.substring(0, 100) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <button
                className="pagination-btn"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(1)}
                title="First"
              >
                <i className="fas fa-angle-double-left"></i>
              </button>
              <button
                className="pagination-btn"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => p - 1)}
                title="Previous"
              >
                <i className="fas fa-angle-left"></i>
              </button>

              {(() => {
                const pages = [];
                let start = Math.max(1, currentPage - 2);
                let end = Math.min(totalPages, currentPage + 2);
                if (currentPage <= 3) end = Math.min(totalPages, 5);
                if (currentPage >= totalPages - 2) start = Math.max(1, totalPages - 4);

                for (let i = start; i <= end; i++) {
                  pages.push(
                    <button
                      key={i}
                      className={`pagination-btn ${currentPage === i ? 'active' : ''}`}
                      onClick={() => setCurrentPage(i)}
                    >
                      {i}
                    </button>
                  );
                }
                return pages;
              })()}

              <button
                className="pagination-btn"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                title="Next"
              >
                <i className="fas fa-angle-right"></i>
              </button>
              <button
                className="pagination-btn"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(totalPages)}
                title="Last"
              >
                <i className="fas fa-angle-double-right"></i>
              </button>
            </div>
          )}
        </>
      )}

      {selectedArtifact && (
        <div className="artifact-modal-overlay" onClick={() => { setSelectedArtifact(null); setArtifactDetail(null); }}>
          <div className="artifact-modal" onClick={(e) => e.stopPropagation()}>
            <button className="artifact-modal-close" onClick={() => { setSelectedArtifact(null); setArtifactDetail(null); }}>
              <i className="fas fa-times"></i>
            </button>

            {detailLoading ? (
              <div className="artifact-loading">
                <i className="fas fa-spinner"></i> {t('loading') || 'Loading...'}
              </div>
            ) : artifactDetail ? (
              <>
                <h3>{artifactDetail.name}</h3>
                <div className="detail-meta">
                  <span><strong>{t('artifactType') || 'Type'}:</strong> {artifactDetail.type || '-'}</span>
                  <span><strong>{t('artifactAuthor') || 'Author'}:</strong> {artifactDetail.author || '-'}</span>
                  {artifactDetail.built_in !== undefined && (
                    <span><strong>Built-in:</strong> {artifactDetail.built_in ? 'Yes' : 'No'}</span>
                  )}
                </div>
                <div className="detail-actions">
                  <button className="btn-customize" onClick={handleCustomize}>
                    <i className="fas fa-copy"></i> {t('artifactCustomize') || 'Customize'}
                  </button>
                  <button className="btn-execute-artifact" onClick={handleExecuteFromBrowse}>
                    <i className="fas fa-play"></i> {t('artifactExecute') || 'Execute'}
                  </button>
                  {artifactDetail.built_in === false && (
                    <button className="btn-delete-artifact" onClick={() => handleDeleteArtifact(artifactDetail.name)}>
                      <i className="fas fa-trash"></i> {t('artifactDelete') || 'Delete'}
                    </button>
                  )}
                </div>

                {artifactDetail.parameters && artifactDetail.parameters.length > 0 && (
                  <div className="detail-parameters">
                    <h4>{t('artifactParameters') || 'Parameters'}</h4>
                    {artifactDetail.parameters.map((p, i) => (
                      <div key={i} className="param-item">
                        <span className="param-name">{p.name}</span>
                        {p.description && <span className="param-desc">- {p.description}</span>}
                        {p.default && <span className="param-default">(default: {p.default})</span>}
                      </div>
                    ))}
                  </div>
                )}

                {artifactDetail.definition && (
                  <div className="detail-yaml">
                    <pre>{artifactDetail.definition}</pre>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );

  const renderCreateTab = () => (
    <div className="yaml-editor-section">
      <h3>
        <i className="fas fa-edit"></i>{' '}
        {isEditMode
          ? (t('artifactEditTitle') || 'Edit Artifact')
          : (t('artifactCreateTitle') || 'Create New Artifact')}
      </h3>

      <div className="template-dropdown">
        <select
          onChange={(e) => {
            if (e.target.value === 'template') {
              setYamlContent(YAML_TEMPLATE);
              setIsEditMode(false);
            }
          }}
          value=""
        >
          <option value="">{t('artifactSelectTemplate') || 'Load template...'}</option>
          <option value="template">{t('artifactBasicTemplate') || 'Basic Artifact Template'}</option>
        </select>
      </div>

      <textarea
        className="yaml-textarea"
        value={yamlContent}
        onChange={(e) => setYamlContent(e.target.value)}
        placeholder={t('artifactYamlPlaceholder') || 'Paste or write your artifact YAML definition here...'}
        spellCheck={false}
      />

      <div className="editor-actions">
        <button
          className="btn-save-artifact"
          onClick={handleSaveArtifact}
          disabled={saving || !yamlContent.trim()}
        >
          {saving ? (
            <><i className="fas fa-spinner fa-spin"></i> {t('saving') || 'Saving...'}</>
          ) : (
            <><i className="fas fa-save"></i> {t('artifactSave') || 'Save Artifact'}</>
          )}
        </button>
        <button
          className="btn-clear-editor"
          onClick={() => { setYamlContent(''); setIsEditMode(false); setEditingArtifactName(''); setEditorFeedback(null); }}
        >
          <i className="fas fa-eraser"></i> {t('clear') || 'Clear'}
        </button>
      </div>

      {editorFeedback && (
        <div className={`editor-feedback ${editorFeedback.type}`}>
          <i className={`fas ${editorFeedback.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}`}></i>{' '}
          {editorFeedback.message}
        </div>
      )}
    </div>
  );

  const renderExecuteTab = () => (
    <div className="execute-section">
      <h3><i className="fas fa-play-circle"></i> {t('artifactExecuteTitle') || 'Execute Artifact'}</h3>

      <div className="form-group">
        <label>{t('artifactSelectClient') || 'Select Client'}</label>
        <select value={selectedClient} onChange={(e) => { setSelectedClient(e.target.value); setExecuteResult(null); }}>
          <option value="">{t('artifactChooseClient') || '-- Choose a client --'}</option>
          {clients.map((c, i) => (
            <option key={i} value={c.client_id}>
              {c.hostname || c.client_id} ({c.client_id}){c.os_type ? ` [${c.os_type}]` : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <label>{t('artifactSelectArtifact') || 'Select Artifact'}</label>
        <div className="exec-artifact-search">
          <input
            type="text"
            placeholder={t('artifactSearchToSelect') || 'Type to search artifacts...'}
            value={execArtifactSearch}
            onChange={(e) => {
              const val = e.target.value;
              setExecArtifactSearch(val);
              if (val.length >= 2) {
                searchExecArtifacts(val);
              } else {
                setExecArtifacts([]);
              }
            }}
          />
          {(execArtifactSearch || selectedExecArtifact) && (
            <button
              className="exec-artifact-clear"
              onClick={() => {
                setExecArtifactSearch('');
                setExecArtifacts([]);
                setSelectedExecArtifact('');
                setSelectedExecArtifactDetail(null);
                setExecParamDefs([]);
                setExecParams({});
              }}
              title={t('clear') || 'Clear'}
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
        {execArtifacts.length > 0 && (
          <ul className="exec-artifact-dropdown">
            {execArtifacts.map((a, i) => (
              <li
                key={i}
                className="exec-artifact-dropdown-item"
                onClick={() => {
                  handleSelectExecArtifact(a.name);
                  setExecArtifactSearch(a.name);
                  setExecArtifacts([]);
                }}
              >
                <span className="exec-artifact-dropdown-name">{a.name}</span>
                <span className={`artifact-type-badge ${a.type || ''}`}>{a.type || '-'}</span>
              </li>
            ))}
          </ul>
        )}
        {selectedExecArtifact && (
          <div style={{ marginTop: 8, fontSize: 13, color: '#667eea', fontWeight: 500 }}>
            <i className="fas fa-check-circle"></i> {selectedExecArtifact}
          </div>
        )}
      </div>

      {selectedExecArtifactDetail && (
        <div className="selected-artifact-detail">
          <div className="artifact-detail-row">
            <span className="artifact-detail-label">{t('artifactType') || 'Type'}:</span>
            <span className={`artifact-type-badge ${selectedExecArtifactDetail.type || ''}`}>
              {selectedExecArtifactDetail.type || '-'}
            </span>
          </div>
          {selectedExecArtifactDetail.description && (
            <div className="artifact-detail-row">
              <span className="artifact-detail-label">{t('artifactDescription') || 'Description'}:</span>
              <span className="artifact-detail-desc">{selectedExecArtifactDetail.description}</span>
            </div>
          )}
          {selectedExecArtifactDetail.author && (
            <div className="artifact-detail-row">
              <span className="artifact-detail-label">{t('artifactAuthor') || 'Author'}:</span>
              <span className="artifact-detail-value">{selectedExecArtifactDetail.author}</span>
            </div>
          )}
        </div>
      )}

      {/* Timeout setting */}
      <div className="timeout-setting">
        <div className="timeout-info">
          <label className="timeout-label">
            <i className="fas fa-clock"></i> {t('Execution Timeout') || 'Timeout'}
          </label>
          <div className="timeout-input-wrapper">
            <input
              type="number"
              min="300"
              value={execTimeout}
              onChange={(e) => setExecTimeout(e.target.value === '' ? 0 : parseInt(e.target.value) || 0)}
              className="timeout-input"
              disabled={timeoutPreset !== 'custom'}
              placeholder={timeoutPreset !== 'custom' ? 'Preset selected' : 'Min: 300 seconds (5 min)'}
            />
            <span className="timeout-unit">{t('seconds') || 'seconds'}</span>
          </div>
        </div>
        {timeoutPreset === 'custom' && execTimeout > 0 && execTimeout < 300 && (
          <div className="timeout-warning">
            <i className="fas fa-exclamation-triangle"></i>
            {t('artifactTimeoutWarning') || 'Timeout must be at least 5 minutes (300 seconds)'}
          </div>
        )}
        <div className="timeout-presets">
          <button
            type="button"
            className={`timeout-preset-btn ${timeoutPreset === '5m' ? 'active' : ''}`}
            onClick={() => { setExecTimeout(300); setTimeoutPreset('5m'); }}
          >5m</button>
          <button
            type="button"
            className={`timeout-preset-btn ${timeoutPreset === '10m' ? 'active' : ''}`}
            onClick={() => { setExecTimeout(600); setTimeoutPreset('10m'); }}
          >10m</button>
          <button
            type="button"
            className={`timeout-preset-btn ${timeoutPreset === '30m' ? 'active' : ''}`}
            onClick={() => { setExecTimeout(1800); setTimeoutPreset('30m'); }}
          >30m</button>
          <button
            type="button"
            className={`timeout-preset-btn ${timeoutPreset === '1h' ? 'active' : ''}`}
            onClick={() => { setExecTimeout(3600); setTimeoutPreset('1h'); }}
          >1h</button>
          <button
            type="button"
            className={`timeout-preset-btn ${timeoutPreset === 'custom' ? 'active' : ''}`}
            onClick={() => { setTimeoutPreset('custom'); }}
          >Custom</button>
        </div>
      </div>

      {execParamDefs.length > 0 && (
        <div className="params-form">
          <div className="params-form-header">
            <h4>{t('artifactParameters') || 'Parameters'}</h4>
            <span className="params-count">{execParamDefs.length} {t('parameters') || 'parameters'}</span>
          </div>
          <div className="params-list">
            {execParamDefs.map((p, i) => {
              const isBool = p.type === 'bool' ||
                (p.default && (p.default === 'Y' || p.default === 'N')) ||
                p.name.toLowerCase().includes('enable') ||
                p.name.toLowerCase().includes('disable');
              return (
                <div key={i} className={`param-item-card ${isBool ? 'param-bool-card' : ''}`}>
                  <div className="param-card-header">
                    <div className="param-name-wrapper">
                      <span className="param-card-name">{p.name}</span>
                      {p.description && (
                        <span className="param-info-icon" title={p.description}>
                          <i className="fas fa-info-circle"></i>
                        </span>
                      )}
                    </div>
                    {isBool ? (
                      <label className="toggle-switch">
                        <input
                          type="checkbox"
                          checked={execParams[p.name] || false}
                          onChange={(e) => setExecParams(prev => ({ ...prev, [p.name]: e.target.checked }))}
                        />
                        <span className="toggle-slider"></span>
                      </label>
                    ) : null}
                  </div>
                  {p.description && (
                    <div className="param-card-description">{p.description}</div>
                  )}
                  {!isBool && (
                    <div className="param-card-input">
                      <input
                        type="text"
                        value={execParams[p.name] || ''}
                        onChange={(e) => setExecParams(prev => ({ ...prev, [p.name]: e.target.value }))}
                        placeholder={p.default || `Enter ${p.name.toLowerCase()}...`}
                      />
                      {p.default && (
                        <span className="param-default-hint">Default: {p.default}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <button
        className="btn-execute"
        onClick={handleExecute}
        disabled={executing || !selectedClient || !selectedExecArtifact || execTimeout < 300}
        title={
          !selectedClient ? 'Please select a client' :
          !selectedExecArtifact ? 'Please select an artifact' :
          execTimeout < 300 ? 'Timeout must be at least 5 minutes (300 seconds)' :
          executing ? 'Executing...' : 'Execute artifact'
        }
      >
        {executing ? (
          <><i className="fas fa-spinner fa-spin"></i> {t('executing') || 'Executing...'}</>
        ) : (
          <><i className="fas fa-play"></i> {t('artifactExecute') || 'Execute'}</>
        )}
      </button>

      {executeResult && (
        <div className={`execute-result ${executeResult.success ? '' : 'error'}`}>
          {executeResult.success ? (
            <>
              <i className="fas fa-check-circle"></i>{' '}
              {t('artifactFlowStarted') || 'Flow started successfully.'}
              {executeResult.flow?.session_id && (
                <span> Flow ID: <strong>{executeResult.flow.session_id}</strong></span>
              )}
              <div className="execute-result-actions">
                <button
                  className="btn-monitor-flow"
                  onClick={() => setActiveTab('monitor')}
                >
                  <i className="fas fa-chart-line"></i>
                  {t('artifactGoToMonitor') || 'Monitor'} →
                </button>
                <button
                  className="btn-download-results"
                  onClick={downloadFlowResults}
                  disabled={downloadingResults}
                >
                  <i className={`fas ${downloadingResults ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>
                  {downloadingResults ? 'Downloading...' : 'Download Results'}
                </button>
              </div>
            </>
          ) : (
            <><i className="fas fa-times-circle"></i> {executeResult.error}</>
          )}
        </div>
      )}
    </div>
  );

  const renderMonitorTab = () => (
    <div className="monitor-section">
      <h3><i className="fas fa-chart-line"></i> {t('artifactMonitorTitle') || 'Monitor Flow'}</h3>

      <div className="monitor-controls">
        <div className="form-group">
          <label>Client ID</label>
          <input
            type="text"
            value={monitorClientId}
            onChange={(e) => setMonitorClientId(e.target.value)}
            placeholder="C.xxxxxxxxxx"
          />
        </div>
        <div className="form-group">
          <label>Flow ID</label>
          <input
            type="text"
            value={monitorFlowId}
            onChange={(e) => setMonitorFlowId(e.target.value)}
            placeholder="F.xxxxxxxxxx"
          />
        </div>
        <button className="btn-check-status" onClick={() => { setSelectedSource(''); checkFlowStatus(''); }} disabled={monitorLoading}>
          {monitorLoading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-sync"></i>}
          {' '}{t('artifactCheckStatus') || 'Check Status'}
        </button>
      </div>

      <div className="auto-refresh-toggle">
        <input
          type="checkbox"
          id="autoRefresh"
          checked={autoRefresh}
          onChange={(e) => setAutoRefresh(e.target.checked)}
        />
        <label htmlFor="autoRefresh">{t('artifactAutoRefresh') || 'Auto-refresh every 5 seconds'}</label>
      </div>

      {flowStatus && (
        <div className="flow-status-display">
          <h4><i className="fas fa-info-circle" style={{ color: '#000' }}></i> {t('artifactFlowInfo') || 'Flow Information'}</h4>
          <div className="status-grid">
            <div className="status-item">
              <span className="label">{t('status') || 'Status'}</span>
              <span className={`flow-state ${flowStatus.state || ''}`}>{flowStatus.state || '-'}</span>
            </div>
            <div className="status-item">
              <span className="label">Flow ID</span>
              <span className="value">{flowStatus.session_id || '-'}</span>
            </div>
            {flowStatus.request?.artifacts && (
              <div className="status-item">
                <span className="label">Artifacts</span>
                <span className="value">{flowStatus.request.artifacts.join(', ')}</span>
              </div>
            )}
            {flowStatus.artifacts && !flowStatus.request?.artifacts && (
              <div className="status-item">
                <span className="label">Artifacts</span>
                <span className="value">{Array.isArray(flowStatus.artifacts) ? flowStatus.artifacts.join(', ') : flowStatus.artifacts}</span>
              </div>
            )}
            {flowStatus.create_time && (
              <div className="status-item">
                <span className="label">{t('artifactStartTime') || 'Start Time'}</span>
                <span className="value">{new Date(flowStatus.create_time / 1000).toLocaleString()}</span>
              </div>
            )}
            {flowStatus.active_time && (
              <div className="status-item">
                <span className="label">{t('artifactEndTime') || 'End Time'}</span>
                <span className="value">{new Date(flowStatus.active_time / 1000).toLocaleString()}</span>
              </div>
            )}
            {flowStatus.total_uploaded_bytes !== undefined && (
              <div className="status-item">
                <span className="label">{t('artifactBytesUploaded') || 'Bytes Uploaded'}</span>
                <span className="value">{flowStatus.total_uploaded_bytes?.toLocaleString()}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {availableSources.length > 1 && (
        <div className="source-selector">
          <label><i className="fas fa-layer-group"></i> {t('artifactSelectSource') || 'Select Source'}:</label>
          <div className="source-tabs">
            {availableSources.map((src) => (
              <button
                key={src}
                className={`source-tab ${selectedSource === src ? 'active' : ''}`}
                onClick={() => {
                  setSelectedSource(src);
                  checkFlowStatus(src);
                }}
              >
                {src}
              </button>
            ))}
          </div>
        </div>
      )}

      {flowResults.length > 0 && (() => {
        const columns = Object.keys(flowResults[0]);
        const monitorTotalPages = Math.ceil(flowResults.length / monitorPageSize);
        const paginatedResults = flowResults.slice((monitorPage - 1) * monitorPageSize, monitorPage * monitorPageSize);
        return (
          <div className="results-container">
            <div className="results-header">
              <div className="results-header-left">
                <h4>
                  <i className="fas fa-poll" style={{ marginRight: 8, color: '#fff' }}></i>
                  {t('artifactResults') || 'Results'}
                  <span className="results-count-badge">{flowResults.length}</span>
                </h4>
                {selectedSource && <span className="results-source-label">{selectedSource}</span>}
              </div>
              <span className="results-col-info">{columns.length} fields</span>
            </div>

            <div className="artifact-table-info">
              Showing {(monitorPage - 1) * monitorPageSize + 1}–{Math.min(monitorPage * monitorPageSize, flowResults.length)} of {flowResults.length} rows
              <select
                className="page-size-select"
                value={monitorPageSize}
                onChange={(e) => { setMonitorPageSize(Number(e.target.value)); setMonitorPage(1); }}
              >
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
                <option value={200}>200 / page</option>
              </select>
            </div>

            <div className="results-table-wrapper">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>#</th>
                    {columns.map((col) => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginatedResults.map((row, idx) => {
                    const globalIdx = (monitorPage - 1) * monitorPageSize + idx;
                    return (
                      <tr key={globalIdx} className={expandedRow === globalIdx ? 'expanded-row' : ''} onClick={() => setExpandedRow(expandedRow === globalIdx ? null : globalIdx)}>
                        <td className="row-number">{globalIdx + 1}</td>
                        {columns.map((col) => {
                          const val = row[col];
                          const isEmpty = val === null || val === undefined || val === '';
                          let displayVal;
                          if (isEmpty) {
                            displayVal = '-';
                          } else if (typeof val === 'object') {
                            displayVal = JSON.stringify(val);
                          } else {
                            displayVal = String(val);
                          }
                          return (
                            <td key={col} className={isEmpty ? 'empty-cell' : ''} title={displayVal}>
                              {displayVal}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {monitorTotalPages > 1 && (
              <div className="pagination">
                <button
                  className="pagination-btn"
                  disabled={monitorPage === 1}
                  onClick={() => setMonitorPage(1)}
                  title="First"
                >
                  <i className="fas fa-angle-double-left"></i>
                </button>
                <button
                  className="pagination-btn"
                  disabled={monitorPage === 1}
                  onClick={() => setMonitorPage(p => p - 1)}
                  title="Previous"
                >
                  <i className="fas fa-angle-left"></i>
                </button>

                {(() => {
                  const pages = [];
                  let start = Math.max(1, monitorPage - 2);
                  let end = Math.min(monitorTotalPages, monitorPage + 2);
                  if (monitorPage <= 3) end = Math.min(monitorTotalPages, 5);
                  if (monitorPage >= monitorTotalPages - 2) start = Math.max(1, monitorTotalPages - 4);

                  for (let i = start; i <= end; i++) {
                    pages.push(
                      <button
                        key={i}
                        className={`pagination-btn ${monitorPage === i ? 'active' : ''}`}
                        onClick={() => setMonitorPage(i)}
                      >
                        {i}
                      </button>
                    );
                  }
                  return pages;
                })()}

                <button
                  className="pagination-btn"
                  disabled={monitorPage === monitorTotalPages}
                  onClick={() => setMonitorPage(p => p + 1)}
                  title="Next"
                >
                  <i className="fas fa-angle-right"></i>
                </button>
                <button
                  className="pagination-btn"
                  disabled={monitorPage === monitorTotalPages}
                  onClick={() => setMonitorPage(monitorTotalPages)}
                  title="Last"
                >
                  <i className="fas fa-angle-double-right"></i>
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {flowStatus && flowResults.length === 0 && (
        <div className="empty-state">
          <i className="fas fa-inbox"></i>
          <p>
            {t('artifactNoResultsYet') || 'No results available yet.'}
            {' '}(state: {flowStatus.state || 'unknown'})
          </p>
        </div>
      )}
    </div>
  );

  // ----- Main render -----

  return (
    <div className="artifact-management">
      <h2><i className="fas fa-puzzle-piece"></i> {t('artifactManagement') || 'Artifact Management'}</h2>
      <p className="page-description">{t('artifactManagementDesc') || 'Browse, create, execute, and monitor DFIR artifacts.'}</p>

      <div className="artifact-tabs">
        <button className={`artifact-tab ${activeTab === 'browse' ? 'active' : ''}`} onClick={() => setActiveTab('browse')}>
          <i className="fas fa-list"></i> {t('artifactBrowse') || 'Browse'}
        </button>
        <button className={`artifact-tab ${activeTab === 'create' ? 'active' : ''}`} onClick={() => setActiveTab('create')}>
          <i className="fas fa-plus-circle"></i> {t('artifactCreate') || 'Create'}
        </button>
        <button className={`artifact-tab ${activeTab === 'execute' ? 'active' : ''}`} onClick={() => setActiveTab('execute')}>
          <i className="fas fa-play"></i> {t('artifactExecute') || 'Execute'}
        </button>
        <button className={`artifact-tab ${activeTab === 'monitor' ? 'active' : ''}`} onClick={() => setActiveTab('monitor')}>
          <i className="fas fa-chart-line"></i> {t('artifactMonitor') || 'Monitor'}
        </button>
      </div>

      {activeTab === 'browse' && renderBrowseTab()}
      {activeTab === 'create' && renderCreateTab()}
      {activeTab === 'execute' && renderExecuteTab()}
      {activeTab === 'monitor' && renderMonitorTab()}
    </div>
  );
};

export default ArtifactManagement;
