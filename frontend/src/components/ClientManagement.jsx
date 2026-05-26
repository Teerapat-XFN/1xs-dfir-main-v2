import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { authFetchJson } from '../utils/authFetch';
import { QUARANTINE_DISABLED } from '../utils/featureFlags';

const ClientManagement = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const intervalRef = useRef(null);

  const fetchClients = useCallback(async () => {
    try {
      setError(null);
      const data = await authFetchJson('/api/endpoint-actions/clients');
      setClients(data.clients || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  useEffect(() => {
    if (autoRefresh) {
      intervalRef.current = setInterval(fetchClients, 30000);
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [autoRefresh, fetchClients]);

  const filtered = clients.filter((c) =>
    c.hostname.toLowerCase().includes(search.toLowerCase())
  );

  const onlineCount = clients.filter((c) => c.online).length;

  const formatLastSeen = (microseconds) => {
    if (!microseconds) return 'N/A';
    const ms = microseconds / 1000;
    const date = new Date(ms);
    if (isNaN(date.getTime())) return 'N/A';
    return date.toLocaleString();
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchClients();
    setRefreshing(false);
  };

  const handleQuarantine = async (c) => {
    const action = c.is_quarantined ? 'unquarantine' : 'quarantine';
    if (!window.confirm(`${c.is_quarantined ? 'Unquarantine' : 'Quarantine'} ${c.hostname}?`)) return;
    try {
      await authFetchJson('/api/endpoint-actions/quarantine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: c.client_id, os_type: c.os_type || 'windows', action }),
      });
      // Update UI immediately
      setClients(prev => prev.map(cl =>
        cl.client_id === c.client_id
          ? { ...cl, is_quarantined: action === 'quarantine', labels: action === 'quarantine' ? [...(cl.labels || []).filter(l => l !== 'Quarantine'), 'Quarantine'] : (cl.labels || []).filter(l => l !== 'Quarantine') }
          : cl
      ));
      // Re-fetch after delay to confirm
      setTimeout(fetchClients, 2000);
    } catch (e) {
      alert(`Failed: ${e.message}`);
    }
  };

  // --- Styles ---

  const pageStyle = {
    padding: '24px 32px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: '#e0e0e0',
    minHeight: '100vh',
    backgroundColor: '#1a1a2e',
  };

  const headerStyle = {
    marginBottom: '24px',
  };

  const titleRowStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '16px',
    marginBottom: '16px',
  };

  const titleStyle = {
    fontSize: '24px',
    fontWeight: '700',
    color: '#ffffff',
    margin: 0,
  };

  const statsStyle = {
    display: 'flex',
    gap: '16px',
    alignItems: 'center',
  };

  const statBadgeStyle = (bg) => ({
    padding: '4px 12px',
    borderRadius: '12px',
    fontSize: '13px',
    fontWeight: '600',
    backgroundColor: bg,
    color: '#fff',
  });

  const controlsRowStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
  };

  const searchInputStyle = {
    padding: '8px 14px',
    borderRadius: '6px',
    border: '1px solid #3a3a5c',
    backgroundColor: '#16213e',
    color: '#e0e0e0',
    fontSize: '14px',
    outline: 'none',
    width: '280px',
  };

  const btnStyle = (bg = '#2d6cdf') => ({
    padding: '7px 14px',
    borderRadius: '6px',
    border: 'none',
    backgroundColor: bg,
    color: '#fff',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
  });

  const toggleStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '13px',
    color: '#a0a0c0',
    cursor: 'pointer',
    userSelect: 'none',
  };

  const tableContainerStyle = {
    overflowX: 'auto',
    borderRadius: '8px',
    border: '1px solid #2a2a4a',
    backgroundColor: '#16213e',
  };

  const tableStyle = {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '13px',
  };

  const thStyle = {
    padding: '12px 14px',
    textAlign: 'left',
    fontWeight: '600',
    fontSize: '12px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    color: '#8888aa',
    borderBottom: '1px solid #2a2a4a',
    whiteSpace: 'nowrap',
  };

  const tdStyle = {
    padding: '10px 14px',
    borderBottom: '1px solid #1e1e3a',
    verticalAlign: 'middle',
  };

  const statusDotStyle = (online) => ({
    display: 'inline-block',
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    backgroundColor: online ? '#22c55e' : '#6b7280',
    marginRight: '6px',
    boxShadow: online ? '0 0 6px rgba(34,197,94,0.5)' : 'none',
  });

  const quarantineBadgeStyle = {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: '4px',
    fontSize: '11px',
    fontWeight: '700',
    backgroundColor: '#dc2626',
    color: '#fff',
    marginLeft: '6px',
  };

  const labelBadgeStyle = {
    display: 'inline-block',
    padding: '2px 7px',
    borderRadius: '4px',
    fontSize: '11px',
    fontWeight: '500',
    backgroundColor: '#334155',
    color: '#94a3b8',
    marginRight: '4px',
    marginBottom: '2px',
  };

  const actionBtnStyle = {
    padding: '5px 7px',
    borderRadius: '4px',
    border: '1px solid #3a3a5c',
    backgroundColor: 'transparent',
    color: '#a0b4d0',
    cursor: 'pointer',
    fontSize: '15px',
    lineHeight: '1',
    marginRight: '4px',
    transition: 'background-color 0.15s',
  };

  const spinnerStyle = {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '60px 0',
    color: '#8888aa',
    fontSize: '15px',
    gap: '10px',
  };

  const errorStyle = {
    padding: '16px',
    borderRadius: '8px',
    backgroundColor: '#2d1216',
    border: '1px solid #dc2626',
    color: '#f87171',
    fontSize: '14px',
  };

  const rowHover = {
    ':hover': {
      backgroundColor: '#1e2a4a',
    },
  };

  // --- Render ---

  return (
    <div style={pageStyle}>
      <div style={headerStyle}>
        <div style={titleRowStyle}>
          <h1 style={titleStyle}>Client Management</h1>
          <div style={statsStyle}>
            <span style={statBadgeStyle('#334155')}>
              Total: {clients.length}
            </span>
            <span style={statBadgeStyle('#166534')}>
              Online: {onlineCount}
            </span>
            <span style={statBadgeStyle('#7f1d1d')}>
              Offline: {clients.length - onlineCount}
            </span>
          </div>
        </div>

        <div style={controlsRowStyle}>
          <input
            type="text"
            placeholder="Filter by hostname..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={searchInputStyle}
          />
          <button onClick={handleRefresh} disabled={refreshing} style={btnStyle('#2d6cdf')} title="Refresh">
            {refreshing ? <><span style={{ display: 'inline-block', animation: 'spin 0.8s linear infinite' }}>&#x21bb;</span> Refreshing...</> : <><span>&#x21bb;</span> Refresh</>}
          </button>
          <label style={toggleStyle}>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Auto-refresh (30s)
          </label>
        </div>
      </div>

      {error && (
        <div style={errorStyle}>
          Failed to load clients: {error}
        </div>
      )}

      {loading && clients.length === 0 ? (
        <div style={spinnerStyle}>
          <span style={{
            display: 'inline-block',
            width: '20px',
            height: '20px',
            border: '3px solid #3a3a5c',
            borderTopColor: '#2d6cdf',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }} />
          Loading clients...
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : (
        <div style={tableContainerStyle}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Hostname</th>
                <th style={thStyle}>OS</th>
                <th style={thStyle}>Client ID</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Labels</th>
                <th style={thStyle}>Last Seen</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ ...tdStyle, textAlign: 'center', color: '#6b7280', padding: '40px 14px' }}>
                    {search ? 'No clients match the filter.' : 'No clients found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr
                    key={c.client_id}
                    style={{
                      transition: 'background-color 0.15s',
                      backgroundColor: c.is_quarantined ? '#2d121680' : 'transparent',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = c.is_quarantined ? '#2d1216' : '#1e2a4a')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = c.is_quarantined ? '#2d121680' : 'transparent')}
                  >
                    <td style={tdStyle}>
                      <span
                        style={{ fontWeight: '600', color: '#60a5fa', cursor: 'pointer', textDecoration: 'none' }}
                        onClick={() => navigate(`/clientDetail?client_id=${c.client_id}&hostname=${c.hostname}&os_type=${c.os_type}&online=${c.online}`)}
                        onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                        onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                      >
                        {c.hostname}
                      </span>
                      {c.is_quarantined && (
                        <span style={quarantineBadgeStyle}>QUARANTINED</span>
                      )}
                    </td>
                    <td style={tdStyle}>
                      <span style={{ color: '#a0b4d0' }}>{c.os_type || '-'}</span>
                    </td>
                    <td style={{ ...tdStyle, fontFamily: 'monospace', fontSize: '12px', color: '#8888aa' }}>
                      {c.client_id}
                    </td>
                    <td style={tdStyle}>
                      {c.is_quarantined ? (
                        <>
                          <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', backgroundColor: '#dc2626', marginRight: 6, boxShadow: '0 0 6px rgba(220,38,38,0.5)' }} />
                          <span style={{ color: '#f87171', fontWeight: '600' }}>Quarantined</span>
                        </>
                      ) : (
                        <>
                          <span style={statusDotStyle(c.online)} />
                          <span style={{ color: c.online ? '#22c55e' : '#6b7280', fontWeight: '500' }}>
                            {c.online ? 'Online' : 'Offline'}
                          </span>
                        </>
                      )}
                    </td>
                    <td style={tdStyle}>
                      {(c.labels || []).length > 0
                        ? c.labels.map((l) => (
                            <span key={l} style={labelBadgeStyle}>{l}</span>
                          ))
                        : <span style={{ color: '#4a4a6a' }}>-</span>}
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap', color: '#a0b4d0', fontSize: '12px' }}>
                      {formatLastSeen(c.last_seen_at)}
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                      {[
                        { icon: c.is_quarantined ? '\u{1F513}' : '\u{1F512}', title: QUARANTINE_DISABLED ? 'Quarantine disabled' : (c.is_quarantined ? 'Unquarantine' : 'Quarantine'), color: c.is_quarantined ? '#22c55e' : '#f87171', action: () => handleQuarantine(c), disabled: QUARANTINE_DISABLED },
                        { icon: '\u{1F4BB}', title: 'Live Shell', action: () => navigate(`/liveShell?client_id=${c.client_id}&hostname=${c.hostname}&os_type=${c.os_type}&online=${c.online}`) },
                      ].map((btn, idx) => (
                        <button
                          key={idx}
                          style={{ ...actionBtnStyle, ...(btn.color ? { color: btn.color } : {}), ...((!c.online || btn.disabled) ? { opacity: 0.3, cursor: 'not-allowed' } : {}) }}
                          title={btn.disabled ? btn.title : (c.online ? btn.title : 'Client offline')}
                          onClick={() => !btn.disabled && c.online && btn.action()}
                          onMouseEnter={(e) => { if (c.online) e.currentTarget.style.backgroundColor = '#2a2a4a'; }}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          {btn.icon}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default ClientManagement;
