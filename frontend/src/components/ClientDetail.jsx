import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { authFetchJson } from '../utils/authFetch';
import { QUARANTINE_DISABLED } from '../utils/featureFlags';

const ClientDetail = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const clientId = searchParams.get('client_id') || '';
  const hostname = searchParams.get('hostname') || '';
  const osType = searchParams.get('os_type') || '';
  const online = searchParams.get('online') === 'true';

  const [clientInfo, setClientInfo] = useState(null);
  const [quarantineStatus, setQuarantineStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchInfo = useCallback(async () => {
    try {
      const [infoRes, qRes] = await Promise.all([
        authFetchJson(`/api/endpoint-actions/client-info/${clientId}`).catch(() => null),
        authFetchJson(`/api/endpoint-actions/quarantine-status/${clientId}`).catch(() => null),
      ]);
      if (infoRes?.success) setClientInfo(infoRes);
      if (qRes?.success) setQuarantineStatus(qRes);
    } catch (e) {
      console.warn('Failed to fetch client info:', e);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    if (clientId) fetchInfo();
  }, [clientId, fetchInfo]);

  const handleQuarantine = async () => {
    const isQ = quarantineStatus?.is_quarantined;
    const action = isQ ? 'unquarantine' : 'quarantine';
    if (!window.confirm(`${isQ ? 'Unquarantine' : 'Quarantine'} ${hostname || clientId}?`)) return;
    setActionLoading(true);
    try {
      const res = await authFetchJson('/api/endpoint-actions/quarantine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: clientId, os_type: osType || 'windows', action }),
      });
      // Update UI immediately
      setQuarantineStatus(prev => ({ ...prev, is_quarantined: res.is_quarantined ?? (action === 'quarantine') }));
      // Re-fetch after delay to confirm
      setTimeout(() => fetchInfo(), 2000);
    } catch (e) {
      alert(`Failed: ${e.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  const isQuarantined = quarantineStatus?.is_quarantined;

  const infoFields = [];
  if (clientInfo) {
    const c = clientInfo;
    if (c.hostname) infoFields.push(['Hostname', c.hostname]);
    if (c.fqdn) infoFields.push(['FQDN', c.fqdn]);
    if (c.os_type) infoFields.push(['OS', c.os_type]);
    if (c.os_version) infoFields.push(['OS Version', c.os_version]);
    if (c.architecture) infoFields.push(['Architecture', c.architecture]);
    if (c.platform) infoFields.push(['Platform', c.platform]);
    if (c.last_ip) infoFields.push(['Last IP', c.last_ip]);
    if (c.agent_version) infoFields.push(['Agent Version', c.agent_version]);
    if (c.mac_addresses?.length) infoFields.push(['MAC Addresses', c.mac_addresses.join(', ')]);
    if (c.first_seen) infoFields.push(['First Seen', new Date(c.first_seen / 1000).toLocaleString()]);
    if (c.last_seen) infoFields.push(['Last Seen', new Date(c.last_seen / 1000).toLocaleString()]);
  }

  const cardStyle = { background: '#16213e', border: '1px solid #2a2a4a', borderRadius: 10, padding: '20px 24px' };
  const labelStyle = { fontSize: 12, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 };
  const valueStyle = { fontSize: 14, color: '#e0e0e0', marginTop: 2, wordBreak: 'break-all' };

  const actionBtnStyle = (borderColor, hoverBg) => ({
    display: 'flex', alignItems: 'center', gap: 8, padding: '8px 18px',
    background: '#16213e', border: `1px solid ${borderColor}`,
    borderRadius: 8, cursor: actionLoading ? 'wait' : 'pointer',
    color: '#e0e0e0', fontSize: 13, fontWeight: 600, transition: 'all 0.15s', whiteSpace: 'nowrap',
  });

  return (
    <div style={{ padding: '24px 32px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', color: '#e0e0e0', minHeight: '100vh', backgroundColor: '#1a1a2e' }}>
      <button
        onClick={() => navigate('/clientManagement')}
        style={{ background: 'none', border: 'none', color: '#8888aa', cursor: 'pointer', fontSize: '14px', marginBottom: '16px', padding: 0 }}
      >
        <i className="fas fa-arrow-left" style={{ marginRight: 6 }}></i> Back to Client Management
      </button>

      {/* Quarantine Warning Banner */}
      {isQuarantined && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '12px 20px', marginBottom: 16,
          background: '#2d1216', border: '1px solid #dc2626', borderRadius: 8,
          color: '#fca5a5', fontSize: 14, fontWeight: 500,
        }}>
          <i className="fas fa-exclamation-triangle" style={{ fontSize: 18, color: '#f87171' }}></i>
          <span>This host is currently <strong style={{ color: '#f87171' }}>quarantined</strong> — network access is isolated. Only the management server can communicate with this endpoint.</span>
        </div>
      )}

      {/* Header: client info left + action buttons right */}
      <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, borderColor: isQuarantined ? '#dc2626' : '#2a2a4a' }}>
        <div style={{
          width: 56, height: 56, borderRadius: '50%',
          background: online ? 'linear-gradient(135deg, #059669, #10b981)' : 'linear-gradient(135deg, #4b5563, #6b7280)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <i className={osType === 'windows' ? 'fab fa-windows' : osType === 'linux' ? 'fab fa-linux' : osType === 'darwin' ? 'fab fa-apple' : 'fas fa-desktop'}
             style={{ fontSize: 24, color: '#fff' }}></i>
        </div>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#fff' }}>
            {hostname || clientId}
            {isQuarantined && (
              <span style={{ marginLeft: 10, padding: '3px 10px', borderRadius: 4, fontSize: 12, fontWeight: 700, backgroundColor: '#dc2626', color: '#fff', verticalAlign: 'middle' }}>
                Quarantined
              </span>
            )}
          </h1>
          <div style={{ display: 'flex', gap: 20, marginTop: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: '#8888aa' }}>
              <i className="fas fa-fingerprint" style={{ marginRight: 4 }}></i>
              <code style={{ fontSize: 12 }}>{clientId}</code>
            </span>
            {osType && <span style={{ fontSize: 13, color: '#8888aa' }}><i className="fas fa-laptop" style={{ marginRight: 4 }}></i>{osType}</span>}
            <span style={{ fontSize: 13, color: online ? '#22c55e' : '#6b7280', fontWeight: 600 }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', backgroundColor: online ? '#22c55e' : '#6b7280', marginRight: 6, boxShadow: online ? '0 0 6px rgba(34,197,94,0.5)' : 'none' }}></span>
              {online ? 'Online' : 'Offline'}
            </span>
          </div>
        </div>
        {/* Action buttons in header */}
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <button
            onClick={handleQuarantine}
            disabled={QUARANTINE_DISABLED || actionLoading || (!online && !isQuarantined)}
            style={{
              ...actionBtnStyle(isQuarantined ? '#059669' : '#dc2626'),
              ...(QUARANTINE_DISABLED || (!online && !isQuarantined) ? { opacity: 0.4, cursor: 'not-allowed' } : {}),
            }}
            title={QUARANTINE_DISABLED ? 'Quarantine disabled' : (!online && !isQuarantined ? 'Client is offline' : '')}
            onMouseEnter={(e) => { if (online || isQuarantined) e.currentTarget.style.backgroundColor = isQuarantined ? '#052e16' : '#2d1216'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#16213e'; }}
          >
            <i className={isQuarantined ? 'fas fa-lock-open' : 'fas fa-lock'}
               style={{ color: isQuarantined ? '#22c55e' : '#dc2626' }}></i>
            {actionLoading ? 'Processing...' : isQuarantined ? 'Unquarantine' : 'Quarantine'}
          </button>
          <button
            onClick={() => online && navigate(`/liveShell?client_id=${clientId}&hostname=${hostname}&os_type=${osType}&online=${online}`)}
            disabled={!online}
            style={{
              ...actionBtnStyle('#8b5cf6'),
              ...(!online ? { opacity: 0.4, cursor: 'not-allowed' } : {}),
            }}
            title={!online ? 'Client is offline' : ''}
            onMouseEnter={(e) => { if (online) e.currentTarget.style.backgroundColor = '#1e1b4b'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#16213e'; }}
          >
            <i className="fas fa-terminal" style={{ color: '#8b5cf6' }}></i>
            Live Shell
          </button>
        </div>
      </div>

      {/* Client Information - full width */}
      <div style={cardStyle}>
        <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 600, color: '#c0c0d0' }}>
          <i className="fas fa-info-circle" style={{ marginRight: 8, color: '#6366f1' }}></i>Client Information
        </h3>
        {loading ? (
          <div style={{ color: '#6b7280', fontSize: 13 }}><i className="fas fa-spinner fa-spin"></i> Loading...</div>
        ) : infoFields.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px 32px' }}>
            {infoFields.map(([label, value]) => (
              <div key={label}>
                <div style={labelStyle}>{label}</div>
                <div style={valueStyle}>{value}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px 32px' }}>
            <div><div style={labelStyle}>Hostname</div><div style={valueStyle}>{hostname || '-'}</div></div>
            <div><div style={labelStyle}>OS</div><div style={valueStyle}>{osType || '-'}</div></div>
            <div><div style={labelStyle}>Client ID</div><div style={valueStyle}><code style={{ fontSize: 12 }}>{clientId}</code></div></div>
            <div><div style={labelStyle}>Status</div><div style={valueStyle}>{online ? 'Online' : 'Offline'}</div></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ClientDetail;
