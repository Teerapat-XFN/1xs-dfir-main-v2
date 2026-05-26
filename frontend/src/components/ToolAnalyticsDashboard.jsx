import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { useToolAnalyticsClients, useToolAnalyticsData, useSeverityRows } from './useToolAnalytics';
import './ToolAnalyticsDashboard.css';

// Severity colour palette
const COLORS = {
  critical: '#dc2626',
  high: '#ea580c',
  medium: '#d97706',
  low: '#059669',
};

const PIE_COLORS = [COLORS.critical, COLORS.high, COLORS.medium, COLORS.low];

// Tool display names
const TOOL_LABELS = {
  pslist: 'Process List',
  netstat: 'Network Connections',
  scheduled_tasks: 'Scheduled Tasks',
  process_tracker: 'Process Tracker',
  startup_items: 'Startup Items',
  amcache: 'Amcache',
  shimcache: 'ShimCache',
  userassist: 'UserAssist',
  windows_eventlogs_rdp_auth: 'RDP Auth Logs',
  windows_eventlogs_evtx: 'Event Logs (EVTX)',
  linux_users_root: 'Linux Root Users',
  windows_sys_programs: 'Installed Programs',
  prefetch: 'Prefetch',
  bam: 'BAM',
  linux_users: 'Linux Users',
  windows_eventlogs_cleared: 'Event Logs Cleared',
  windows_eventlogs_kerberoasting: 'Kerberoasting',
};

const TOOL_ICONS = {
  pslist: 'fas fa-microchip',
  netstat: 'fas fa-network-wired',
  scheduled_tasks: 'fas fa-clock',
  process_tracker: 'fas fa-shoe-prints',
  startup_items: 'fas fa-play-circle',
  amcache: 'fas fa-archive',
  shimcache: 'fas fa-database',
  userassist: 'fas fa-user-clock',
  windows_eventlogs_rdp_auth: 'fas fa-desktop',
  windows_eventlogs_evtx: 'fas fa-scroll',
  linux_users_root: 'fas fa-user-shield',
  windows_sys_programs: 'fas fa-box-open',
  prefetch: 'fas fa-bolt',
  bam: 'fas fa-fingerprint',
  linux_users: 'fas fa-users',
  windows_eventlogs_cleared: 'fas fa-eraser',
  windows_eventlogs_kerberoasting: 'fas fa-key',
};

const CATEGORY_LABELS = {
  severity_fields: 'Severity Tools',
  contextual: 'Contextual Tools',
  flat: 'Flat Data',
  binary: 'Binary Detection',
};

// Helpers
function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ── Summary KPI Cards ────────────────────────────────────────────────────────
function KpiCards({ data }) {
  const { analysis_count, tools } = data;
  const toolNames = Object.keys(tools);
  const totalTools = toolNames.length;

  // Aggregate latest severity across all tools
  let totalCritical = 0, totalHigh = 0, totalMedium = 0;
  for (const t of toolNames) {
    const info = tools[t];
    if (info.has_severity && info.across_analyses.length > 0) {
      const latest = info.across_analyses[info.across_analyses.length - 1];
      if (latest.severity_distribution) {
        totalCritical += latest.severity_distribution.critical || 0;
        totalHigh += latest.severity_distribution.high || 0;
        totalMedium += latest.severity_distribution.medium || 0;
      }
    }
  }

  return (
    <div className="ta-kpi-row">
      <div className="ta-kpi-card">
        <div className="kpi-value">{analysis_count}</div>
        <div className="kpi-label">Total Analyses</div>
      </div>
      <div className="ta-kpi-card">
        <div className="kpi-value">{totalTools}</div>
        <div className="kpi-label">Tools Collected</div>
      </div>
      <div className="ta-kpi-card">
        <div className="kpi-value" style={{ color: COLORS.critical }}>{totalCritical}</div>
        <div className="kpi-label">Critical (Latest)</div>
      </div>
      <div className="ta-kpi-card">
        <div className="kpi-value" style={{ color: COLORS.high }}>{totalHigh}</div>
        <div className="kpi-label">High (Latest)</div>
      </div>
      <div className="ta-kpi-card">
        <div className="kpi-value" style={{ color: COLORS.medium }}>{totalMedium}</div>
        <div className="kpi-label">Medium (Latest)</div>
      </div>
    </div>
  );
}

// ── Row Count Trend Line Chart ───────────────────────────────────────────────
function RowCountTrend({ entries }) {
  const chartData = entries.map(e => ({
    date: formatDate(e.created_at),
    rows: e.total_rows,
  }));

  return (
    <div className="ta-chart-card">
      <h4>Row Count Trend</h4>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }} />
          <Line type="monotone" dataKey="rows" stroke="#1e3a8a" strokeWidth={2} dot={{ r: 4 }} name="Rows" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Severity Stacked Bar Chart ───────────────────────────────────────────────
function SeverityStackedBar({ entries }) {
  const chartData = entries.map(e => ({
    date: formatDate(e.created_at),
    critical: e.severity_distribution?.critical || 0,
    high: e.severity_distribution?.high || 0,
    medium: e.severity_distribution?.medium || 0,
    low: e.severity_distribution?.low || 0,
  }));

  return (
    <div className="ta-chart-card">
      <h4>Severity Distribution Over Time</h4>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="critical" stackId="sev" fill={COLORS.critical} name="Critical" />
          <Bar dataKey="high" stackId="sev" fill={COLORS.high} name="High" />
          <Bar dataKey="medium" stackId="sev" fill={COLORS.medium} name="Medium" />
          <Bar dataKey="low" stackId="sev" fill={COLORS.low} name="Low" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Latest Severity Pie ──────────────────────────────────────────────────────
function SeverityPie({ entry }) {
  if (!entry?.severity_distribution) return null;
  const d = entry.severity_distribution;
  const pieData = [
    { name: 'Critical', value: d.critical || 0 },
    { name: 'High', value: d.high || 0 },
    { name: 'Medium', value: d.medium || 0 },
    { name: 'Low', value: d.low || 0 },
  ].filter(s => s.value > 0);

  if (pieData.length === 0) return null;

  return (
    <div className="ta-chart-card">
      <h4>Latest Severity Breakdown</h4>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={pieData}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={80}
            paddingAngle={3}
            dataKey="value"
            label={({ name, value }) => `${name}: ${value}`}
          >
            {pieData.map((_, i) => (
              <Cell key={i} fill={PIE_COLORS[['Critical', 'High', 'Medium', 'Low'].indexOf(pieData[i]?.name)] || '#94a3b8'} />
            ))}
          </Pie>
          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Flat Data Bar Chart ──────────────────────────────────────────────────────
function FlatBarChart({ entries }) {
  const chartData = entries.map(e => ({
    date: formatDate(e.created_at),
    rows: e.total_rows,
  }));

  return (
    <div className="ta-chart-card">
      <h4>Row Count Across Analyses</h4>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
          <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 13 }} />
          <Bar dataKey="rows" fill="#0891b2" radius={[4, 4, 0, 0]} name="Rows" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Binary Detection Section ─────────────────────────────────────────────────
function BinaryDetection({ entries }) {
  return (
    <div className="ta-binary-section">
      {entries.map((e, i) => (
        <div key={i} className="ta-binary-item">
          <span className="analysis-date">{formatDateTime(e.created_at)}</span>
          <span className={`ta-badge ${e.detected ? 'detected' : 'not-detected'}`}>
            {e.detected ? 'DETECTED' : 'Not Detected'}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Priority columns per tool ─────────────────────────────────────────────────
const TOOL_PRIORITY_COLUMNS = {
  pslist: ['Name', 'Exe', 'Authenticode.Trusted', 'CommandLine', 'Pid'],
  netstat: ['Name', 'Raddr', 'Rport', 'Status', 'Authenticode.Trusted'],
  process_tracker: ['Name', 'Authenticode.Trusted', 'TokenIsElevated', 'Pid'],
  scheduled_tasks: ['Name', 'Command', 'Authenticode.Trusted'],
  startup_items: ['Name', 'Path', 'Enabled'],
  amcache: ['Name', 'Path', 'Publisher'],
  shimcache: ['Path', 'Executed'],
  userassist: ['Name', 'NumberOfExecutions'],
  windows_eventlogs_rdp_auth: ['SourceIP', 'LogonType'],
  windows_eventlogs_evtx: ['EventID', 'Channel'],
  linux_users_root: ['User', 'Uid', 'Shell'],
};

function getOrderedColumns(toolName, rows) {
  const priority = TOOL_PRIORITY_COLUMNS[toolName] || [];
  if (!rows || rows.length === 0) return ['_severity', ...priority];

  // Collect all keys from first few rows
  const allKeys = new Set();
  rows.slice(0, 20).forEach(r => Object.keys(r).forEach(k => allKeys.add(k)));
  allKeys.delete('_severity');

  // Priority first, then remaining sorted
  const ordered = ['_severity'];
  for (const col of priority) {
    if (allKeys.has(col)) {
      ordered.push(col);
      allKeys.delete(col);
    }
  }
  // Add remaining columns (auto-detected)
  for (const col of [...allKeys].sort()) {
    ordered.push(col);
  }
  return ordered;
}

// ── Severity Rows Modal ──────────────────────────────────────────────────────
function SeverityRowsModal({ toolName, clientId, initialLevel, onClose }) {
  const { rows, distribution, total, loading, error, fetchRows } = useSeverityRows(clientId, toolName);
  const [activeFilter, setActiveFilter] = useState(initialLevel || null);
  const [visibleCount, setVisibleCount] = useState(50);

  // Fetch on mount
  useEffect(() => {
    fetchRows(initialLevel || null);
  }, [fetchRows, initialLevel]);

  const handleFilterChange = useCallback((level) => {
    // Clicking "All" (null) always resets; clicking active level toggles to "All"
    const newLevel = level === null ? null : (level === activeFilter ? null : level);
    setActiveFilter(newLevel);
    setVisibleCount(50);
    fetchRows(newLevel);
  }, [activeFilter, fetchRows]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const columns = useMemo(() => getOrderedColumns(toolName, rows), [toolName, rows]);
  const visibleRows = rows.slice(0, visibleCount);

  const distTotal = distribution
    ? (distribution.critical || 0) + (distribution.high || 0) + (distribution.medium || 0) + (distribution.low || 0)
    : 0;

  return (
    <div className="ta-modal-overlay" onClick={onClose}>
      <div className="ta-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="ta-modal-header">
          <h2>
            {TOOL_LABELS[toolName] || toolName}
            <span>— Severity Detail</span>
          </h2>
          <button className="ta-modal-close" onClick={onClose}>
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Filter tabs */}
        {distribution && (
          <div className="ta-modal-filters">
            <button
              className={`ta-filter-btn ${!activeFilter ? 'active' : ''}`}
              onClick={() => handleFilterChange(null)}
            >
              All ({distTotal})
            </button>
            {distribution.critical > 0 && (
              <button
                className={`ta-filter-btn ${activeFilter === 'critical' ? 'active-critical' : ''}`}
                onClick={() => handleFilterChange('critical')}
              >
                Critical ({distribution.critical})
              </button>
            )}
            {distribution.high > 0 && (
              <button
                className={`ta-filter-btn ${activeFilter === 'high' ? 'active-high' : ''}`}
                onClick={() => handleFilterChange('high')}
              >
                High ({distribution.high})
              </button>
            )}
            {distribution.medium > 0 && (
              <button
                className={`ta-filter-btn ${activeFilter === 'medium' ? 'active-medium' : ''}`}
                onClick={() => handleFilterChange('medium')}
              >
                Medium ({distribution.medium})
              </button>
            )}
            {distribution.low > 0 && (
              <button
                className={`ta-filter-btn ${activeFilter === 'low' ? 'active-low' : ''}`}
                onClick={() => handleFilterChange('low')}
              >
                Low ({distribution.low})
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="ta-modal-body">
          {loading && (
            <div className="ta-modal-loading">
              <div className="ta-spinner"></div>
              <p>Loading rows...</p>
            </div>
          )}

          {error && (
            <div className="ta-modal-error">
              <p>Error: {error}</p>
            </div>
          )}

          {!loading && !error && rows.length > 0 && (
            <table className="ta-modal-table">
              <thead>
                <tr>
                  {columns.map(col => (
                    <th key={col}>{col === '_severity' ? 'Severity' : col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, i) => (
                  <tr key={i}>
                    {columns.map(col => (
                      <td key={col}>
                        {col === '_severity' ? (
                          <span className={`ta-sev-cell ${row._severity}`}>{row._severity}</span>
                        ) : (
                          row[col] != null ? String(row[col]) : ''
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {!loading && !error && rows.length === 0 && (
            <div className="ta-modal-loading">
              <p>No rows found.</p>
            </div>
          )}
        </div>

        {/* Footer */}
        {rows.length > 0 && (
          <div className="ta-modal-footer">
            <span className="ta-row-count">
              Showing {Math.min(visibleCount, rows.length)} of {total} rows
            </span>
            {visibleCount < rows.length && (
              <button className="ta-load-more-btn" onClick={() => setVisibleCount(v => v + 50)}>
                Load More
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Tool Panel (collapsible) ─────────────────────────────────────────────────
function ToolPanel({ toolName, toolData, clientId }) {
  const [expanded, setExpanded] = useState(false);
  const [modalLevel, setModalLevel] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const entries = toolData.across_analyses;
  const latest = entries[entries.length - 1];
  const latestRows = latest?.total_rows ?? 0;

  // Build severity badges for header
  const latestSev = latest?.severity_distribution;

  const openModal = (level, e) => {
    e.stopPropagation();
    setModalLevel(level);
    setShowModal(true);
  };

  return (
    <div className="ta-tool-panel">
      <div className="ta-panel-header" onClick={() => setExpanded(!expanded)}>
        <div className={`ta-tool-icon ${toolData.category}`}>
          <i className={TOOL_ICONS[toolName] || 'fas fa-cube'}></i>
        </div>
        <div className="ta-panel-info">
          <h3>{TOOL_LABELS[toolName] || toolName}</h3>
          <div className="ta-panel-meta">
            <span>{entries.length} analysis run{entries.length !== 1 ? 's' : ''}</span>
            <span>{latestRows} rows (latest)</span>
          </div>
        </div>
        {toolData.has_severity && latestSev && (
          <div className="ta-severity-badges">
            {latestSev.critical > 0 && (
              <span className="ta-badge critical clickable" onClick={(e) => openModal('critical', e)}>{latestSev.critical} C</span>
            )}
            {latestSev.high > 0 && (
              <span className="ta-badge high clickable" onClick={(e) => openModal('high', e)}>{latestSev.high} H</span>
            )}
            {latestSev.medium > 0 && (
              <span className="ta-badge medium clickable" onClick={(e) => openModal('medium', e)}>{latestSev.medium} M</span>
            )}
            {latestSev.low > 0 && (
              <span className="ta-badge low clickable" onClick={(e) => openModal('low', e)}>{latestSev.low} L</span>
            )}
          </div>
        )}
        {toolData.category === 'binary' && latest && (
          <span className={`ta-badge ${latest.detected ? 'detected' : 'not-detected'}`}>
            {latest.detected ? 'DETECTED' : 'Not Detected'}
          </span>
        )}
        <i className={`fas fa-chevron-down ta-panel-chevron ${expanded ? 'expanded' : ''}`}></i>
      </div>

      {expanded && (
        <div className="ta-panel-body">
          {/* Severity-based tools */}
          {toolData.has_severity && (
            <div className="ta-charts-grid">
              <RowCountTrend entries={entries} />
              <SeverityStackedBar entries={entries} />
              <SeverityPie entry={latest} />
            </div>
          )}

          {/* Flat tools */}
          {toolData.category === 'flat' && (
            <div className="ta-charts-grid">
              <FlatBarChart entries={entries} />
            </div>
          )}

          {/* Binary tools */}
          {toolData.category === 'binary' && (
            <BinaryDetection entries={entries} />
          )}
        </div>
      )}

      {showModal && (
        <SeverityRowsModal
          toolName={toolName}
          clientId={clientId}
          initialLevel={modalLevel}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}

// ── Main Dashboard ───────────────────────────────────────────────────────────
export default function ToolAnalyticsDashboard() {
  const { clients, loading: clientsLoading, error: clientsError } = useToolAnalyticsClients();
  const [selectedClientId, setSelectedClientId] = useState('');
  const { data, loading: dataLoading, error: dataError, refresh } = useToolAnalyticsData(selectedClientId);
  const [activeTab, setActiveTab] = useState('severity_fields');

  // Group tools by category
  const toolsByCategory = useMemo(() => {
    if (!data?.tools) return {};
    const grouped = {};
    for (const [name, info] of Object.entries(data.tools)) {
      const cat = info.category;
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push({ name, ...info });
    }
    return grouped;
  }, [data]);

  // Category tabs with counts
  const tabs = useMemo(() => {
    const categories = ['severity_fields', 'contextual', 'flat', 'binary'];
    return categories
      .map(cat => ({
        key: cat,
        label: CATEGORY_LABELS[cat],
        count: (toolsByCategory[cat] || []).length,
      }))
      .filter(tab => tab.count > 0);
  }, [toolsByCategory]);

  // Loading state
  if (clientsLoading) {
    return (
      <div className="tool-analytics-dashboard">
        <div className="tool-analytics-loading">
          <div className="ta-spinner"></div>
          <p>Loading clients...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (clientsError) {
    return (
      <div className="tool-analytics-dashboard">
        <div className="tool-analytics-error">
          <p>Error: {clientsError}</p>
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="tool-analytics-dashboard">
      {/* Header */}
      <div className="ta-header">
        <div className="ta-header-left">
          <h1><i className="fas fa-chart-bar" style={{ marginRight: 12 }}></i>Data Analytics</h1>
          <p>Per-tool severity analysis across triage runs</p>
        </div>
        <select
          className="ta-client-select"
          value={selectedClientId}
          onChange={(e) => setSelectedClientId(e.target.value)}
        >
          <option value="">-- Select a client --</option>
          {clients.map(c => (
            <option key={c.client_id} value={c.client_id}>
              {c.hostname ? `${c.hostname} (${c.client_id})` : c.client_id}{c.os_type ? ` - ${c.os_type}` : ''} - {c.analysis_count} analyses
            </option>
          ))}
        </select>
      </div>

      {/* No client selected */}
      {!selectedClientId && (
        <div className="ta-empty">
          <i className="fas fa-hand-pointer"></i>
          <h3>Select a Client</h3>
          <p>Choose a client from the dropdown above to view tool-level analytics across analysis runs.</p>
        </div>
      )}

      {/* Data loading */}
      {selectedClientId && dataLoading && (
        <div className="tool-analytics-loading">
          <div className="ta-spinner"></div>
          <p>Loading tool analytics...</p>
        </div>
      )}

      {/* Data error */}
      {selectedClientId && dataError && (
        <div className="tool-analytics-error">
          <p>Error: {dataError}</p>
          <button onClick={refresh}>Retry</button>
        </div>
      )}

      {/* Data loaded */}
      {data && !dataLoading && (
        <>
          <KpiCards data={data} />

          {/* Category tabs */}
          {tabs.length > 0 && (
            <div className="ta-tabs">
              {tabs.map(tab => (
                <button
                  key={tab.key}
                  className={`ta-tab ${activeTab === tab.key ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.key)}
                >
                  {tab.label}
                  <span className="tab-count">{tab.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Tool panels for active tab */}
          <div className="ta-tool-panels">
            {(toolsByCategory[activeTab] || []).map(tool => (
              <ToolPanel
                key={tool.name}
                toolName={tool.name}
                toolData={tool}
                clientId={selectedClientId}
              />
            ))}
            {(!toolsByCategory[activeTab] || toolsByCategory[activeTab].length === 0) && (
              <div className="ta-empty">
                <i className="fas fa-inbox"></i>
                <h3>No tools in this category</h3>
                <p>Try selecting a different category tab above.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
