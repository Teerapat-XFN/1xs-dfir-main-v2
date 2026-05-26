import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import './OfflineAnalysis.css';

const getAuthHeaders = () => {
  const token = localStorage.getItem('dfir_auth_token');
  return token ? { 'Authorization': `Bearer ${token}` } : {};
};
const authFetch = (url) => fetch(url, { headers: getAuthHeaders() });

const API_BASE_URL = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

const SEVERITY_COLORS = {
  critical: { bg: '#fee2e2', text: '#991b1b', border: '#dc2626' },
  high: { bg: '#fff7ed', text: '#9a3412', border: '#ea580c' },
  medium: { bg: '#fefce8', text: '#854d0e', border: '#d97706' },
  low: { bg: '#f0fdf4', text: '#166534', border: '#059669' },
};

const ExpandableJSON = ({ data }) => {
  const [expanded, setExpanded] = useState(false);
  if (data == null) return '-';
  if (typeof data !== 'object') return String(data);

  // Flatten nested object into readable key-value pairs
  const flatEntries = [];
  const flatten = (obj, prefix = '') => {
    if (obj == null) return;
    if (typeof obj !== 'object') {
      flatEntries.push([prefix, obj]);
      return;
    }
    if (Array.isArray(obj)) {
      if (obj.length === 0) return;
      obj.forEach((item, i) => flatten(item, prefix ? `${prefix}[${i}]` : `[${i}]`));
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      flatten(v, prefix ? `${prefix}.${k}` : k);
    }
  };
  flatten(data);

  if (flatEntries.length === 0) return '-';

  // Show compact preview when collapsed
  const preview = flatEntries.slice(0, 2).map(([k, v]) => `${k}: ${String(v).substring(0, 30)}`).join(', ');

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
        style={{
          background: expanded ? '#e0e7ff' : '#f1f5f9', border: '1px solid #cbd5e1',
          borderRadius: 4, padding: '2px 8px', fontSize: '0.75rem', cursor: 'pointer',
          color: '#4338ca', whiteSpace: 'nowrap',
        }}
      >
        <i className={`fas fa-chevron-${expanded ? 'down' : 'right'}`} style={{ marginRight: 4, fontSize: '0.65rem' }}></i>
        {expanded ? 'Collapse' : `{${flatEntries.length}} ${preview.length < 60 ? preview : preview.substring(0, 57) + '...'}`}
      </button>
      {expanded && (
        <div style={{
          marginTop: 4, background: '#f8fafc', border: '1px solid #e2e8f0',
          borderRadius: 6, padding: '8px 10px', fontSize: '0.75rem',
          maxHeight: 300, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all',
        }}>
          {flatEntries.map(([k, v], i) => (
            <div key={i} style={{ marginBottom: 2 }}>
              <span style={{ color: '#6366f1', fontWeight: 600 }}>{k}</span>
              <span style={{ color: '#64748b' }}>: </span>
              <span style={{ color: '#1e293b' }}>{String(v)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const LONG_TEXT_KEYS = new Set(['message', 'detail', 'command', 'commandline', 'scriptblock', 'entry', 'rule', 'raw', 'packages', 'setting', 'value', 'execstart', 'description', 'payload', 'contextinfo', 'commands', 'path']);

const ExpandableText = ({ text }) => {
  const [expanded, setExpanded] = useState(false);
  const str = String(text);
  if (str.length <= 80) return str;
  return (
    <span>
      {expanded ? (
        <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
          {str}
          <button onClick={() => setExpanded(false)} style={{ marginLeft: 6, background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}>
            Collapse
          </button>
        </span>
      ) : (
        <span>
          {str.substring(0, 80)}...
          <button onClick={() => setExpanded(true)} style={{ marginLeft: 4, background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}>
            more
          </button>
        </span>
      )}
    </span>
  );
};

const OfflineAnalysis = () => {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [availableTools, setAvailableTools] = useState([]);
  const [toolData, setToolData] = useState({});
  const [toolLoading, setToolLoading] = useState({});
  const [toolPages, setToolPages] = useState({});
  const TOOL_PAGE_SIZE = 50;
  // Server-side pagination for large datasets (MFT)
  const [serverPage, setServerPage] = useState({});
  const SERVER_PAGE_SIZE = 100;

  const [toolSort, setToolSort] = useState({}); // { toolId: { key: 'col', dir: 'asc'|'desc' } }

  const [healthCheck, setHealthCheck] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [eventIdFilter, setEventIdFilter] = useState({}); // { toolId: 'all' | '4624' | ... }
  const [detectedOS, setDetectedOS] = useState('windows'); // 'windows' or 'linux'

  const clientId = searchParams.get('client_id') || '';
  const hostname = searchParams.get('hostname') || '';
  const paramFlowId = searchParams.get('flow_id') || '';
  const paramOsType = searchParams.get('os_type') || '';

  useEffect(() => {
    if (clientId) {
      initAnalysis();
    }
  }, [clientId]);

  const initAnalysis = async () => {
    setLoading(true);
    let os = paramOsType || ''; // from URL param (Import History passes this)

    // If OS not provided, auto-detect by trying Linux first then Windows
    if (!os) {
      try {
        const linRes = await authFetch(`${API_BASE_URL}/api/offline-analysis-linux/available-tools/${clientId}`);
        if (linRes.ok) {
          const linData = await linRes.json();
          if ((linData.tools || []).some(t => t.available)) {
            os = 'linux';
          }
        }
      } catch (e) { /* ignore */ }
      if (!os) os = 'windows';
    }

    // Fetch available tools for detected OS
    setDetectedOS(os);
    if (os === 'linux') {
      try {
        const res = await authFetch(`${API_BASE_URL}/api/offline-analysis-linux/available-tools/${clientId}`);
        if (res.ok) {
          const data = await res.json();
          setAvailableTools(data.tools || []);
        }
      } catch (e) { /* ignore */ }
      // Run Linux analyze for evidence overview
      try {
        const res = await authFetch(`${API_BASE_URL}/api/offline-analysis-linux/analyze/${clientId}`);
        if (res.ok) {
          const data = await res.json();
          setResult(data);
        }
      } catch (e) { /* ignore */ }
      setLoading(false);
    } else {
      try {
        const res = await authFetch(`${API_BASE_URL}/api/offline-analysis/available-tools/${clientId}`);
        if (res.ok) {
          const data = await res.json();
          setAvailableTools(data.tools || []);
        }
      } catch (e) { /* ignore */ }
      runAnalysis();
    }
  };

  const fetchHealthCheck = async () => {
    setHealthLoading(true);
    try {
      const res = await authFetch(`${API_BASE_URL}/api/offline-analysis/health-check/${clientId}`);
      if (res.ok) {
        const data = await res.json();
        setHealthCheck(data);
      }
    } catch (err) {
      toast.error('Health check failed: ' + err.message);
    } finally {
      setHealthLoading(false);
    }
  };

  const fetchAvailableTools = async () => {
    try {
      // Try Windows first
      const winRes = await authFetch(`${API_BASE_URL}/api/offline-analysis/available-tools/${clientId}`);
      if (winRes.ok) {
        const winData = await winRes.json();
        const winTools = winData.tools || [];
        const hasWindowsData = winTools.some(t => t.available);
        if (hasWindowsData) {
          setDetectedOS('windows');
          setAvailableTools(winTools);
          return;
        }
      }
      // Try Linux
      const linRes = await authFetch(`${API_BASE_URL}/api/offline-analysis-linux/available-tools/${clientId}`);
      if (linRes.ok) {
        const linData = await linRes.json();
        const linTools = linData.tools || [];
        if (linTools.some(t => t.available)) {
          setDetectedOS('linux');
          setAvailableTools(linTools);
          return;
        }
      }
      // Fallback to Windows (empty)
      if (winRes.ok) {
        const winData = await winRes.json();
        setAvailableTools(winData.tools || []);
      }
    } catch (err) {
      console.warn('Failed to fetch available tools:', err);
    }
  };

  const SERVER_PAGINATED_TOOLS = ['mft', 'syslog', 'auth-logs', 'audit-log'];

  const runTool = async (toolId, page = 1) => {
    setToolLoading(prev => ({ ...prev, [toolId]: true }));
    try {
      let url;
      const apiBase = detectedOS === 'linux' ? '/api/offline-analysis-linux' : '/api/offline-analysis';
      if (toolId.startsWith('eventlogs_')) {
        const logType = toolId.replace('eventlogs_', '');
        url = `${API_BASE_URL}/api/offline-analysis/eventlogs/${clientId}?log_type=${logType}`;
      } else if (SERVER_PAGINATED_TOOLS.includes(toolId)) {
        url = `${API_BASE_URL}${apiBase}/${toolId}/${clientId}?page=${page}&page_size=${SERVER_PAGE_SIZE}`;
      } else {
        url = `${API_BASE_URL}${apiBase}/${toolId}/${clientId}`;
      }
      const res = await authFetch(url);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Tool failed');
      }
      const data = await res.json();
      setToolData(prev => ({ ...prev, [toolId]: data }));
      if (SERVER_PAGINATED_TOOLS.includes(toolId)) {
        setServerPage(prev => ({ ...prev, [toolId]: page }));
      }
      toast.success(`${toolId}: ${data.total} results`);
    } catch (err) {
      toast.error(`${toolId}: ${err.message}`);
      setToolData(prev => ({ ...prev, [toolId]: { error: err.message } }));
    } finally {
      setToolLoading(prev => ({ ...prev, [toolId]: false }));
    }
  };

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`${API_BASE_URL}/api/offline-analysis/analyze/${clientId}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Analysis failed');
      }
      const data = await res.json();
      setResult(data);
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const formatBytes = (bytes) => {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const TIMESTAMP_KEYS = new Set([
    'timestamp', 'eventtime', 'created', 'modified', 'changed', 'lastaccessed',
    'last_write', 'lastwrite', 'lastwritten', 'lastwritetimestamp',
    'si_created', 'si_modified', 'si_accessed', 'si_changed',
    'fn_created', 'fn_modified', 'fn_accessed', 'fn_changed',
    'created0x10', 'modified0x10', 'accessed0x10', 'changed0x10',
    'created0x30', 'modified0x30', 'accessed0x30', 'changed0x30',
    'lastexecutiontime', 'installeddate', 'installdate',
    'starttime', 'endtime', 'createtime', 'launchtime',
    'firstinstalled', 'lastupdated', 'lastused',
    'sourcecreated', 'sourcemodified', 'sourceaccessed',
  ]);

  const isTimestampKey = (key) => {
    const lower = key.toLowerCase().replace(/[_\s]/g, '');
    return TIMESTAMP_KEYS.has(lower) || lower.endsWith('time') || lower.endsWith('timestamp') || lower.endsWith('at');
  };

  const formatTimestamp = (val) => {
    if (val == null || val === '' || val === '-' || val === 'null') return '-';
    const num = Number(val);
    if (isNaN(num) || num <= 0) return String(val);
    // Epoch seconds (Velociraptor timestamps are typically > 1e9 and < 1e12)
    const ms = num > 1e12 ? num / 1000 : num < 1e10 ? num * 1000 : num * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return String(val);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const formatCellValue = (key, val) => {
    if (val == null) return '-';
    if (typeof val === 'object') return <ExpandableJSON data={val} />;
    if (isTimestampKey(key)) return formatTimestamp(val);
    const str = String(val);
    if (LONG_TEXT_KEYS.has(key.toLowerCase()) && str.length > 80) return <ExpandableText text={str} />;
    return str;
  };

  const getSeverityStyle = (level) => SEVERITY_COLORS[level] || SEVERITY_COLORS.low;

  if (!clientId) {
    return (
      <div className="offline-analysis-container">
        <div className="page-header">
          <h2><i className="fas fa-search"></i> Offline Collection Analysis</h2>
          <p>No client ID specified</p>
        </div>
      </div>
    );
  }

  return (
    <div className="offline-analysis-container">
      {/* Header */}
      <div className="page-header">
        <h2><i className="fas fa-search"></i> Offline Collection Analysis</h2>
        <p>
          {hostname || clientId}
          {detectedOS === 'linux' && <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600, background: '#264f36', color: '#4ec970', border: '1px solid #4ec970' }}>Linux</span>}
          {detectedOS === 'windows' && <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600, background: '#1e3a5f', color: '#4fc1ff', border: '1px solid #4fc1ff' }}>Windows</span>}
        </p>
      </div>

      {loading && (
        <div className="oa-loading">
          <div className="oa-loading-spinner"></div>
          <div className="oa-loading-text">Analyzing Imported Collection</div>
          <div className="oa-loading-sub">Detecting OS and scanning forensic artifacts...</div>
          <div className="oa-loading-steps">
            <div className="oa-loading-step active"><i className="fas fa-search"></i> Detecting OS</div>
            <div className="oa-loading-step"><i className="fas fa-folder-open"></i> Scanning files</div>
            <div className="oa-loading-step"><i className="fas fa-chart-bar"></i> Building overview</div>
          </div>
        </div>
      )}

      {error && detectedOS !== 'linux' && (
        <div className="oa-error">
          <i className="fas fa-exclamation-circle"></i> {error}
          <button onClick={runAnalysis} style={{ marginLeft: 12 }}>Retry</button>
        </div>
      )}

      {(result || detectedOS === 'linux') && (
        <>
          {/* Severity + Summary Cards (Windows only) */}
          {result && <div className="oa-summary-grid">
            {/* Total Files */}
            <div className="oa-card oa-stat-card">
              <i className="fas fa-file"></i>
              <div className="oa-stat-value">{result.total_files}</div>
              <div className="oa-stat-label">Total Files Collected</div>
            </div>

            {/* Evidence Types */}
            <div className="oa-card oa-stat-card">
              <i className="fas fa-layer-group"></i>
              <div className="oa-stat-value">{Object.keys(result.evidence_summary).length}</div>
              <div className="oa-stat-label">Evidence Categories</div>
            </div>

            {/* Client Info */}
            <div className="oa-card oa-stat-card">
              <i className="fas fa-desktop"></i>
              <div className="oa-stat-value" style={{ fontSize: '1rem' }}>{result.hostname || '-'}</div>
              <div className="oa-stat-label">{result.client_id}</div>
            </div>
          </div>}

          {/* Tabs */}
          <div className="oa-tabs">
            {(detectedOS === 'linux' ? [
              { id: 'overview', label: 'Evidence Overview', icon: 'fas fa-th-large' },
              { id: 'deepanalysis', label: 'Deep Analysis', icon: 'fas fa-microscope' },
            ] : [
              { id: 'overview', label: 'Evidence Overview', icon: 'fas fa-th-large' },
              { id: 'healthcheck', label: 'Collection Health', icon: 'fas fa-heartbeat' },
              { id: 'deepanalysis', label: 'Deep Analysis', icon: 'fas fa-microscope' },
            ]).map(tab => (
              <button
                key={tab.id}
                className={`oa-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <i className={tab.icon}></i> {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="oa-tab-content">

            {/* Evidence Overview */}
            {activeTab === 'overview' && result && (
              <div className="oa-evidence-grid">
                {Object.entries(result.evidence_summary || {})
                  .sort((a, b) => b[1].count - a[1].count)
                  .map(([cat, info]) => (
                  <div key={cat} className="oa-evidence-card">
                    <div className="oa-evidence-header">
                      <i className={info.icon}></i>
                      <h4>{info.label}</h4>
                      <span className="oa-evidence-count">{info.count}</span>
                    </div>
                    <div className="oa-evidence-files">
                      {info.files.map((f, i) => (
                        <div key={i} className="oa-evidence-file">
                          <span className="oa-file-path" title={f.path}>
                            {f.path.split('\\').pop() || f.path}
                          </span>
                          <span className="oa-file-size">{formatBytes(f.size)}</span>
                        </div>
                      ))}
                      {info.count > info.files.length && (
                        <div className="oa-evidence-more">+{info.count - info.files.length} more files</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Collection Health Check */}
            {activeTab === 'healthcheck' && (
              <div>
                {!healthCheck && !healthLoading && (
                  <div style={{ textAlign: 'center', padding: 40 }}>
                    <p style={{ color: '#64748b', marginBottom: 16 }}>
                      Check if the imported collection has all expected forensic artifacts.
                    </p>
                    <button className="oa-tool-btn" onClick={fetchHealthCheck} style={{ padding: '10px 24px', fontSize: '1rem' }}>
                      <i className="fas fa-heartbeat"></i> Run Health Check
                    </button>
                  </div>
                )}
                {healthLoading && (
                  <div className="oa-loading">
                    <i className="fas fa-spinner fa-spin"></i> Checking collection completeness...
                  </div>
                )}
                {healthCheck && (
                  <div>
                    {/* Overall Health */}
                    <div style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
                      <div className="oa-card" style={{
                        flex: '1 1 200px', textAlign: 'center', padding: 20,
                        borderLeft: `4px solid ${healthCheck.health === 'good' ? '#059669' : healthCheck.health === 'fair' ? '#d97706' : '#dc2626'}`,
                      }}>
                        <div style={{ fontSize: '2.5rem', fontWeight: 700, color: healthCheck.health === 'good' ? '#059669' : healthCheck.health === 'fair' ? '#d97706' : '#dc2626' }}>
                          {healthCheck.completeness}%
                        </div>
                        <div style={{ fontSize: '0.9rem', color: '#64748b', marginTop: 4 }}>
                          {healthCheck.health === 'good' ? 'Good' : healthCheck.health === 'fair' ? 'Fair' : 'Poor'} — {healthCheck.evidence_found}/{healthCheck.evidence_expected} artifacts found
                        </div>
                      </div>
                      <div className="oa-card" style={{ flex: '1 1 150px', textAlign: 'center', padding: 20 }}>
                        <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#1e293b' }}>{healthCheck.total_files.toLocaleString()}</div>
                        <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Total Files</div>
                      </div>
                      <div className="oa-card" style={{ flex: '1 1 150px', textAlign: 'center', padding: 20 }}>
                        <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#1e293b' }}>{formatBytes(healthCheck.total_bytes)}</div>
                        <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Total Size</div>
                      </div>
                      <div className="oa-card" style={{ flex: '1 1 150px', textAlign: 'center', padding: 20 }}>
                        <div style={{ fontSize: '1.8rem', fontWeight: 700, color: '#1e293b' }}>{healthCheck.total_collected_rows.toLocaleString()}</div>
                        <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Total Rows</div>
                      </div>
                    </div>

                    {/* Categories */}
                    {healthCheck.categories.map((cat, ci) => (
                      <div key={ci} className="oa-card" style={{ marginBottom: 16, padding: 0, overflow: 'hidden' }}>
                        <div style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '12px 16px',
                          background: cat.completeness === 100 ? '#f0fdf4' : cat.completeness >= 50 ? '#fffbeb' : '#fef2f2',
                          borderBottom: '1px solid #e2e8f0',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <i className={cat.icon} style={{ color: '#6366f1', fontSize: '1.1rem' }}></i>
                            <strong>{cat.category}</strong>
                            {cat.critical && <span style={{ background: '#dc2626', color: '#fff', borderRadius: 4, padding: '1px 6px', fontSize: '0.7rem' }}>CRITICAL</span>}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{ width: 100, height: 8, background: '#e2e8f0', borderRadius: 4, overflow: 'hidden' }}>
                              <div style={{ width: `${cat.completeness}%`, height: '100%', borderRadius: 4, background: cat.completeness === 100 ? '#059669' : cat.completeness >= 50 ? '#d97706' : '#dc2626' }}></div>
                            </div>
                            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#475569' }}>{cat.found}/{cat.total}</span>
                          </div>
                        </div>
                        <table style={{ width: '100%', fontSize: '0.85rem', borderCollapse: 'collapse' }}>
                          <tbody>
                            {cat.items.map((item, ii) => (
                              <tr key={ii} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '8px 16px', width: 30 }}>
                                  {item.found ? (
                                    <i className="fas fa-check-circle" style={{ color: '#059669' }}></i>
                                  ) : (
                                    <i className="fas fa-times-circle" style={{ color: '#dc2626' }}></i>
                                  )}
                                </td>
                                <td style={{ padding: '8px 4px', fontWeight: 500, minWidth: 180 }}>
                                  {item.name}
                                  {item.count > 1 && <span style={{ color: '#6366f1', marginLeft: 6, fontSize: '0.75rem' }}>x{item.count}</span>}
                                </td>
                                <td style={{ padding: '8px 4px', color: '#64748b' }}>{item.description}</td>
                                <td style={{ padding: '8px 16px', textAlign: 'right', whiteSpace: 'nowrap', color: '#64748b' }}>
                                  {item.found ? formatBytes(item.total_size) : <span style={{ color: '#dc2626' }}>Missing</span>}
                                </td>
                                {item.warning && (
                                  <td style={{ padding: '8px 16px', color: '#d97706', fontSize: '0.75rem' }}>
                                    <i className="fas fa-exclamation-triangle"></i> {item.warning}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}

                    <button className="oa-tool-btn" onClick={fetchHealthCheck} style={{ marginTop: 8 }}>
                      <i className="fas fa-sync"></i> Re-check
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Suspicious Files */}
            {activeTab === 'suspicious' && (
              <div>
                {(result?.suspicious_files?.length || 0) === 0 ? (
                  <div className="oa-empty">
                    <i className="fas fa-check-circle" style={{ color: '#059669', fontSize: '2rem' }}></i>
                    <p>No suspicious files detected</p>
                  </div>
                ) : (
                  <table className="oa-table">
                    <thead>
                      <tr>
                        <th>Score</th>
                        <th>File Path</th>
                        <th>Size</th>
                        <th>Findings</th>
                        <th>SHA256</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(result?.suspicious_files || []).map((sf, i) => {
                        const level = sf.max_score >= 80 ? 'critical' : sf.max_score >= 60 ? 'high' : sf.max_score >= 40 ? 'medium' : 'low';
                        return (
                          <tr key={i}>
                            <td>
                              <span className={`oa-score-badge oa-score-${level}`}>{sf.max_score}</span>
                            </td>
                            <td className="oa-cell-path" title={sf.path}>
                              {sf.path}
                            </td>
                            <td>{formatBytes(sf.size)}</td>
                            <td>
                              {sf.findings.map((f, j) => (
                                <div key={j} className="oa-finding">{f.detail}</div>
                              ))}
                            </td>
                            <td className="oa-cell-hash">
                              {sf.sha256 ? `${sf.sha256.substring(0, 16)}...` : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* Deep Analysis */}
            {activeTab === 'deepanalysis' && (
              <div>
                <p style={{ color: '#64748b', marginBottom: 20 }}>
                  Parse registry hives and event logs from the imported collection. Click a tool to run analysis.
                </p>
                <div className="oa-tools-grid">
                  {availableTools.map(tool => (
                    <div key={tool.id} className={`oa-tool-card ${!tool.available ? 'disabled' : ''}`}>
                      <div className="oa-tool-header">
                        <i className={tool.icon} style={{ color: tool.available ? '#6366f1' : '#cbd5e1' }}></i>
                        <span>{tool.label}</span>
                        {tool.description && (
                          <span className="oa-tool-info-icon" data-tooltip={tool.description} style={{ cursor: 'help', marginLeft: 4, color: '#94a3b8', fontSize: '0.75rem' }}>
                            <i className="fas fa-info-circle"></i>
                          </span>
                        )}
                        {toolData[tool.id] && !toolData[tool.id].error && (
                          <span className="oa-tool-count">{toolData[tool.id].total}</span>
                        )}
                      </div>
                      <div className="oa-tool-actions">
                        {tool.available ? (
                          <button
                            className="oa-tool-btn"
                            onClick={() => runTool(tool.id)}
                            disabled={toolLoading[tool.id]}
                          >
                            {toolLoading[tool.id] ? (
                              <><i className="fas fa-spinner fa-spin"></i> Analyzing...</>
                            ) : toolData[tool.id] ? (
                              <><i className="fas fa-sync"></i> Re-run</>
                            ) : (
                              <><i className="fas fa-play"></i> Run</>
                            )}
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Data not available</span>
                        )}
                      </div>
                      {toolData[tool.id] && !toolData[tool.id].error && toolData[tool.id].data && toolData[tool.id].data.length > 0 && (() => {
                        const td = toolData[tool.id];
                        const data = td.data;
                        const cols = Object.keys(data[0] || {});
                        const isServerPaged = SERVER_PAGINATED_TOOLS.includes(tool.id) && td.total_pages;

                        // Custom renderer for Windows Services
                        if (tool.id === 'services') {
                          const svcPerPage = 50;
                          const svcSort = toolSort[tool.id];
                          let svcData = [...data];
                          if (svcSort) {
                            svcData.sort((a, b) => {
                              const va = String(a[svcSort.key] ?? '');
                              const vb = String(b[svcSort.key] ?? '');
                              const cmp = va.localeCompare(vb, undefined, { numeric: true });
                              return svcSort.dir === 'asc' ? cmp : -cmp;
                            });
                          }
                          const svcPage = toolPages[tool.id] || 1;
                          const svcStart = (svcPage - 1) * svcPerPage;
                          const svcSlice = svcData.slice(svcStart, svcStart + svcPerPage);
                          const svcTotalPages = Math.ceil(svcData.length / svcPerPage);
                          const getStartBadge = (st) => {
                            const s = String(st || '').toLowerCase();
                            if (s.includes('auto')) return { label: 'Auto', bg: '#dbeafe', color: '#1e40af' };
                            if (s.includes('manual')) return { label: 'Manual', bg: '#fef3c7', color: '#92400e' };
                            if (s.includes('disabled')) return { label: 'Disabled', bg: '#fee2e2', color: '#991b1b' };
                            if (s.includes('boot') || s.includes('system')) return { label: st, bg: '#e0e7ff', color: '#3730a3' };
                            return { label: st || '—', bg: '#f1f5f9', color: '#64748b' };
                          };
                          const svcCols = [
                            { key: 'Name', label: 'SERVICE NAME', width: '20%' },
                            { key: 'StartType', label: 'START TYPE', width: '12%' },
                            { key: 'PathName', label: 'BINARY PATH', width: '35%' },
                            { key: 'DisplayName', label: 'DISPLAY NAME', width: '23%' },
                            { key: 'ObjectName', label: 'ACCOUNT', width: '10%' },
                          ];
                          return (
                            <div className="oa-tool-results">
                              <div className="oa-tool-pagination-info">
                                Showing {svcStart + 1}–{Math.min(svcStart + svcPerPage, svcData.length)} of {svcData.length}
                              </div>
                              <table className="oa-table" style={{ fontSize: '0.85rem' }}>
                                <thead>
                                  <tr style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff' }}>
                                    {svcCols.map(col => {
                                      const isActive = svcSort?.key === col.key;
                                      return (
                                        <th key={col.key} style={{ width: col.width, cursor: 'pointer', userSelect: 'none' }}
                                          onClick={() => {
                                            setToolSort(prev => ({
                                              ...prev,
                                              [tool.id]: { key: col.key, dir: isActive && svcSort.dir === 'desc' ? 'asc' : 'desc' }
                                            }));
                                            setToolPages(prev => ({ ...prev, [tool.id]: 1 }));
                                          }}
                                        >
                                          {col.label} {isActive ? (svcSort.dir === 'desc' ? '▼' : '▲') : <span style={{ opacity: 0.5 }}>⇅</span>}
                                        </th>
                                      );
                                    })}
                                  </tr>
                                </thead>
                                <tbody>
                                  {svcSlice.map((item, i) => {
                                    const badge = getStartBadge(item.StartType);
                                    return (
                                      <tr key={i}>
                                        <td><strong>{item.Name || '—'}</strong></td>
                                        <td>
                                          <span style={{
                                            display: 'inline-block', padding: '2px 10px', borderRadius: 12,
                                            fontSize: '0.75rem', fontWeight: 600,
                                            background: badge.bg, color: badge.color
                                          }}>{badge.label}</span>
                                        </td>
                                        <td><code style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>{item.PathName || '—'}</code></td>
                                        <td>{item.DisplayName || '—'}</td>
                                        <td style={{ fontSize: '0.8rem', color: '#64748b' }}>{item.ObjectName || '—'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                              {svcTotalPages > 1 && (
                                <div className="oa-tool-pagination">
                                  <button disabled={svcPage <= 1} onClick={() => setToolPages(p => ({ ...p, [tool.id]: svcPage - 1 }))}>
                                    <i className="fas fa-chevron-left"></i> Prev
                                  </button>
                                  <span>Page {svcPage} / {svcTotalPages}</span>
                                  <button disabled={svcPage >= svcTotalPages} onClick={() => setToolPages(p => ({ ...p, [tool.id]: svcPage + 1 }))}>
                                    Next <i className="fas fa-chevron-right"></i>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        }

                        // Custom renderer for Scheduled Tasks
                        if (tool.id === 'scheduled_tasks') {
                          const stPerPage = 50;
                          const stPage = toolPages[tool.id] || 1;
                          const stStart = (stPage - 1) * stPerPage;
                          const stSlice = data.slice(stStart, stStart + stPerPage);
                          const stTotalPages = Math.ceil(data.length / stPerPage);
                          return (
                            <div className="oa-tool-results">
                              <div className="oa-tool-pagination-info">
                                Showing {stStart + 1}–{Math.min(stStart + stPerPage, data.length)} of {data.length}
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                {stSlice.map((task, i) => (
                                  <div key={i} style={{
                                    background: '#fff', borderRadius: 8, padding: '16px 20px',
                                    border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                                  }}>
                                    <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: 12, color: '#1e293b' }}>
                                      ⏰ {task.TaskName || 'Unnamed Task'}
                                    </div>
                                    <div style={{ display: 'grid', gap: 8, fontSize: '0.9rem' }}>
                                      {task.OSPath && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>📁 Path:</span>
                                          <code style={{ fontSize: '0.85rem', color: '#334155', wordBreak: 'break-all' }}>{task.OSPath}</code>
                                        </div>
                                      )}
                                      {task.Command && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>⚙️ Command:</span>
                                          <code style={{ fontSize: '0.85rem', color: '#334155' }}>{task.Command}</code>
                                        </div>
                                      )}
                                      {task.Arguments && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>🔧 Arguments:</span>
                                          <code style={{ fontSize: '0.85rem', color: '#334155', wordBreak: 'break-all' }}>{task.Arguments}</code>
                                        </div>
                                      )}
                                      {task.UserId && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>👤 User:</span>
                                          <span>{task.UserId}</span>
                                        </div>
                                      )}
                                      {task.Author && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>✍️ Author:</span>
                                          <span>{task.Author}</span>
                                        </div>
                                      )}
                                      {task.Description && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>📝 Description:</span>
                                          <span style={{ color: '#475569' }}>{task.Description}</span>
                                        </div>
                                      )}
                                      {task.Enabled && (
                                        <div style={{ display: 'flex', gap: 8 }}>
                                          <span style={{ fontWeight: 600, minWidth: 100, color: '#64748b' }}>⚡ Enabled:</span>
                                          <span style={{
                                            padding: '1px 10px', borderRadius: 12, fontSize: '0.8rem', fontWeight: 600,
                                            background: task.Enabled.toLowerCase() === 'true' ? '#dcfce7' : '#fee2e2',
                                            color: task.Enabled.toLowerCase() === 'true' ? '#166534' : '#991b1b'
                                          }}>{task.Enabled.toLowerCase() === 'true' ? 'Yes' : 'No'}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {stTotalPages > 1 && (
                                <div className="oa-tool-pagination">
                                  <button disabled={stPage <= 1} onClick={() => setToolPages(p => ({ ...p, [tool.id]: stPage - 1 }))}>
                                    <i className="fas fa-chevron-left"></i> Prev
                                  </button>
                                  <span>Page {stPage} / {stTotalPages}</span>
                                  <button disabled={stPage >= stTotalPages} onClick={() => setToolPages(p => ({ ...p, [tool.id]: stPage + 1 }))}>
                                    Next <i className="fas fa-chevron-right"></i>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        }

                        // Server-side pagination (MFT etc.)
                        if (isServerPaged) {
                          const sPage = serverPage[tool.id] || 1;
                          const sTotalPages = td.total_pages;
                          const sTotal = td.total;
                          const startRow = (sPage - 1) * SERVER_PAGE_SIZE + 1;
                          const endRow = Math.min(sPage * SERVER_PAGE_SIZE, sTotal);

                          return (
                            <div className="oa-tool-results">
                              <div className="oa-tool-pagination-info">
                                Showing {startRow}–{endRow} of {sTotal.toLocaleString()} entries
                              </div>
                              <table className="oa-table" style={{ fontSize: '0.8rem' }}>
                                <thead><tr><th>#</th>{cols.map(k => <th key={k}>{k}</th>)}</tr></thead>
                                <tbody>
                                  {data.map((row, i) => (
                                    <tr key={i}>
                                      <td style={{ color: '#94a3b8', fontSize: '0.75rem' }}>{startRow + i}</td>
                                      {cols.map(k => (
                                        <td key={k} style={{ maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={typeof row[k] === 'object' ? JSON.stringify(row[k]) : formatCellValue(k, row[k])}>
                                          {formatCellValue(k, row[k])}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {sTotalPages > 1 && (
                                <div className="oa-tool-pagination">
                                  <button disabled={sPage <= 1 || toolLoading[tool.id]} onClick={() => runTool(tool.id, sPage - 1)}>
                                    <i className="fas fa-chevron-left"></i> Prev
                                  </button>
                                  <span>Page {sPage} / {sTotalPages.toLocaleString()}</span>
                                  <button disabled={sPage >= sTotalPages || toolLoading[tool.id]} onClick={() => runTool(tool.id, sPage + 1)}>
                                    Next <i className="fas fa-chevron-right"></i>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        }

                        // Client-side pagination (other tools)
                        // EventID filter for eventlog tools
                        const hasEventId = cols.includes('EventID');
                        const selectedFilter = eventIdFilter[tool.id] || 'all';
                        let filteredData = data;
                        let uniqueEventIds = [];
                        if (hasEventId) {
                          const idCounts = {};
                          data.forEach(r => {
                            const eid = String(r.EventID ?? '');
                            idCounts[eid] = (idCounts[eid] || 0) + 1;
                          });
                          uniqueEventIds = Object.entries(idCounts).sort((a, b) => b[1] - a[1]);
                          if (selectedFilter !== 'all') {
                            filteredData = data.filter(r => String(r.EventID) === selectedFilter);
                          }
                        }

                        // Sort
                        const sort = toolSort[tool.id];
                        if (sort) {
                          filteredData = [...filteredData].sort((a, b) => {
                            const va = String(a[sort.key] ?? '');
                            const vb = String(b[sort.key] ?? '');
                            const cmp = va.localeCompare(vb, undefined, { numeric: true });
                            return sort.dir === 'asc' ? cmp : -cmp;
                          });
                        }

                        const page = toolPages[tool.id] || 1;
                        const totalPages = Math.ceil(filteredData.length / TOOL_PAGE_SIZE);
                        const paged = filteredData.slice((page - 1) * TOOL_PAGE_SIZE, page * TOOL_PAGE_SIZE);

                        return (
                          <div className="oa-tool-results">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                              <div className="oa-tool-pagination-info" style={{ margin: 0 }}>
                                Showing {filteredData.length > 0 ? (page - 1) * TOOL_PAGE_SIZE + 1 : 0}–{Math.min(page * TOOL_PAGE_SIZE, filteredData.length)} of {filteredData.length}
                                {hasEventId && selectedFilter !== 'all' && ` (filtered from ${data.length})`}
                              </div>
                              {hasEventId && uniqueEventIds.length > 1 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <label style={{ fontSize: '0.8rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                                    <i className="fas fa-filter" style={{ marginRight: 4 }}></i>Event ID:
                                  </label>
                                  <select
                                    value={selectedFilter}
                                    onChange={(e) => {
                                      setEventIdFilter(prev => ({ ...prev, [tool.id]: e.target.value }));
                                      setToolPages(prev => ({ ...prev, [tool.id]: 1 }));
                                    }}
                                    style={{
                                      padding: '4px 8px', fontSize: '0.8rem', borderRadius: 6,
                                      border: '1px solid #cbd5e1', background: '#f8fafc', color: '#1e293b',
                                      cursor: 'pointer', minWidth: 160,
                                    }}
                                  >
                                    <option value="all">All Event IDs ({data.length})</option>
                                    {uniqueEventIds.map(([eid, cnt]) => (
                                      <option key={eid} value={eid}>EventID {eid} ({cnt})</option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </div>
                            <table className="oa-table" style={{ fontSize: '0.8rem' }}>
                              <thead><tr><th>#</th>{cols.map(k => {
                                const isActive = sort?.key === k;
                                return (
                                  <th key={k} style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
                                    onClick={() => {
                                      setToolSort(prev => ({
                                        ...prev,
                                        [tool.id]: { key: k, dir: isActive && sort.dir === 'desc' ? 'asc' : 'desc' }
                                      }));
                                      setToolPages(prev => ({ ...prev, [tool.id]: 1 }));
                                    }}
                                  >
                                    {k} {isActive ? (sort.dir === 'desc' ? '▼' : '▲') : <span style={{ color: '#cbd5e1' }}>⇅</span>}
                                  </th>
                                );
                              })}</tr></thead>
                              <tbody>
                                {paged.map((row, i) => (
                                  <tr key={i}>
                                    <td style={{ color: '#94a3b8', fontSize: '0.75rem' }}>{(page - 1) * TOOL_PAGE_SIZE + i + 1}</td>
                                    {cols.map(k => (
                                      <td key={k} style={(typeof row[k] === 'object' && row[k] !== null) || (LONG_TEXT_KEYS.has(k.toLowerCase()) && String(row[k] || '').length > 80) ? { maxWidth: 500 } : { maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={typeof row[k] === 'object' || (LONG_TEXT_KEYS.has(k.toLowerCase()) && String(row[k] || '').length > 80) ? '' : String(row[k] ?? '')}>
                                        {formatCellValue(k, row[k])}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {totalPages > 1 && (
                              <div className="oa-tool-pagination">
                                <button disabled={page <= 1} onClick={() => setToolPages(p => ({ ...p, [tool.id]: page - 1 }))}>
                                  <i className="fas fa-chevron-left"></i> Prev
                                </button>
                                <span>Page {page} / {totalPages}</span>
                                <button disabled={page >= totalPages} onClick={() => setToolPages(p => ({ ...p, [tool.id]: page + 1 }))}>
                                  Next <i className="fas fa-chevron-right"></i>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      {toolData[tool.id]?.error && (
                        <div style={{ color: '#dc2626', fontSize: '0.8rem', padding: '8px 12px' }}>
                          {toolData[tool.id].error}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Timeline */}
            {activeTab === 'timeline' && (
              <div className="oa-timeline">
                {(result?.timeline?.length || 0) === 0 ? (
                  <div className="oa-empty"><p>No timeline data available</p></div>
                ) : (
                  <div className="oa-timeline-chart">
                    {(result?.timeline || []).map((t, i) => {
                      const maxCount = Math.max(...(result?.timeline || []).map(x => x.count));
                      const height = Math.max(4, (t.count / maxCount) * 200);
                      return (
                        <div key={i} className="oa-timeline-bar-wrapper" title={`${t.date}: ${t.count} files`}>
                          <div className="oa-timeline-bar" style={{ height }}></div>
                          <div className="oa-timeline-count">{t.count}</div>
                          <div className="oa-timeline-date">{t.date.substring(5)}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* File Types */}
            {activeTab === 'filetypes' && (
              <div className="oa-filetypes">
                {Object.entries(result?.file_type_breakdown || {})
                  .sort((a, b) => b[1] - a[1])
                  .map(([ext, count]) => {
                    const maxCount = Math.max(...Object.values(result?.file_type_breakdown || {1:1}));
                    const pct = (count / maxCount) * 100;
                    return (
                      <div key={ext} className="oa-filetype-row">
                        <span className="oa-filetype-ext">.{ext}</span>
                        <div className="oa-filetype-bar-bg">
                          <div className="oa-filetype-bar" style={{ width: `${pct}%` }}></div>
                        </div>
                        <span className="oa-filetype-count">{count}</span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default OfflineAnalysis;
