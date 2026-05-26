import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { QUARANTINE_DISABLED } from '../utils/featureFlags';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

const QuarantineHost = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const clientId = searchParams.get('client_id') || '';
  const hostname = searchParams.get('hostname') || '';
  const osType = searchParams.get('os_type') || '';

  const [quarantined, setQuarantined] = useState(false);
  const [labels, setLabels] = useState([]);
  const [messageBox, setMessageBox] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const token = localStorage.getItem('dfir_auth_token');

  const authHeaders = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const fetchQuarantineStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/endpoint-actions/quarantine-status/${clientId}`,
        { headers: authHeaders }
      );
      if (!res.ok) throw new Error(`Status check failed: ${res.statusText}`);
      const data = await res.json();
      setQuarantined(!!data.is_quarantined);
      setLabels(data.labels || []);
    } catch (err) {
      console.error('Failed to fetch quarantine status:', err);
      setStatusMessage({ type: 'error', text: `Failed to fetch status: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (clientId) {
      fetchQuarantineStatus();
    }
  }, [clientId]);

  const handleQuarantineAction = async (action) => {
    const actionLabel = action === 'quarantine' ? 'Quarantine' : 'Remove Quarantine from';
    const confirmed = window.confirm(
      `Are you sure you want to ${actionLabel} host "${hostname}" (${clientId})?`
    );
    if (!confirmed) return;

    setActionLoading(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/endpoint-actions/quarantine`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          client_id: clientId,
          os_type: osType,
          action,
          message_box: messageBox,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Action failed: ${res.statusText}`);
      }
      const data = await res.json();
      setStatusMessage({
        type: 'success',
        text: data.message || `${action === 'quarantine' ? 'Quarantine' : 'Unquarantine'} successful.`,
      });
      await fetchQuarantineStatus();
    } catch (err) {
      console.error('Quarantine action failed:', err);
      setStatusMessage({ type: 'error', text: err.message });
    } finally {
      setActionLoading(false);
    }
  };

  const isWindows = osType.toLowerCase() === 'windows';

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        {/* Back button */}
        <button onClick={() => navigate('/clientManagement')} style={styles.backButton}>
          &larr; Back to Client Management
        </button>

        {/* Header */}
        <h1 style={styles.title}>Quarantine Host</h1>

        {/* Client info */}
        <div style={styles.infoSection}>
          <div style={styles.infoRow}>
            <span style={styles.infoLabel}>Hostname</span>
            <span style={styles.infoValue}>{hostname || 'N/A'}</span>
          </div>
          <div style={styles.infoRow}>
            <span style={styles.infoLabel}>Client ID</span>
            <span style={styles.infoValueMono}>{clientId || 'N/A'}</span>
          </div>
          <div style={styles.infoRow}>
            <span style={styles.infoLabel}>OS Type</span>
            <span style={styles.infoValue}>{osType || 'N/A'}</span>
          </div>
        </div>

        {/* Windows-only warning */}
        {!isWindows && osType && (
          <div style={styles.warningBanner}>
            Quarantine is only supported on Windows endpoints. This host is running {osType}.
          </div>
        )}

        {/* Status indicator */}
        {loading ? (
          <div style={styles.spinner}>Loading status...</div>
        ) : (
          <div style={{ ...styles.statusBadge, ...(quarantined ? styles.statusQuarantined : styles.statusActive) }}>
            <span style={styles.shieldIcon}>{quarantined ? '\u26D4' : '\u2705'}</span>
            <span style={styles.statusText}>{quarantined ? 'QUARANTINED' : 'ACTIVE'}</span>
          </div>
        )}

        {/* Labels */}
        {labels.length > 0 && (
          <div style={styles.labelsSection}>
            <span style={styles.labelsTitle}>Labels</span>
            <div style={styles.labelsList}>
              {labels.map((label, idx) => (
                <span key={idx} style={styles.labelChip}>{label}</span>
              ))}
            </div>
          </div>
        )}

        {/* Message Box input */}
        <div style={styles.inputSection}>
          <label style={styles.inputLabel} htmlFor="messageBox">
            Message Box (shown on endpoint when quarantined)
          </label>
          <input
            id="messageBox"
            type="text"
            value={messageBox}
            onChange={(e) => setMessageBox(e.target.value)}
            placeholder="e.g. This host has been isolated for investigation"
            style={styles.textInput}
          />
        </div>

        {/* Action buttons */}
        {!loading && (
          <div style={styles.actionSection}>
            {!quarantined ? (
              <button
                onClick={() => handleQuarantineAction('quarantine')}
                disabled={QUARANTINE_DISABLED || actionLoading || (!isWindows && !!osType) || (statusMessage?.type === 'success')}
                style={{
                  ...styles.actionButton,
                  ...styles.dangerButton,
                  ...((QUARANTINE_DISABLED || actionLoading || (!isWindows && !!osType) || (statusMessage?.type === 'success')) ? styles.disabledButton : {}),
                }}
                title={QUARANTINE_DISABLED ? 'Quarantine disabled' : ''}
              >
                {actionLoading ? 'Processing...' : 'Quarantine Host'}
              </button>
            ) : (
              <button
                onClick={() => handleQuarantineAction('unquarantine')}
                disabled={QUARANTINE_DISABLED || actionLoading || (statusMessage?.type === 'success')}
                style={{
                  ...styles.actionButton,
                  ...styles.successButton,
                  ...((QUARANTINE_DISABLED || actionLoading || (statusMessage?.type === 'success')) ? styles.disabledButton : {}),
                }}
                title={QUARANTINE_DISABLED ? 'Quarantine disabled' : ''}
              >
                {actionLoading ? 'Processing...' : 'Remove Quarantine'}
              </button>
            )}
          </div>
        )}

        {/* Status message */}
        {statusMessage && (
          <div
            style={{
              ...styles.statusMessage,
              ...(statusMessage.type === 'success' ? styles.successMessage : styles.errorMessage),
            }}
          >
            {statusMessage.text}
          </div>
        )}
      </div>
    </div>
  );
};

const styles = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#0f1117',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    padding: '40px 20px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  card: {
    backgroundColor: '#1a1d27',
    borderRadius: '12px',
    padding: '32px',
    width: '100%',
    maxWidth: '600px',
    boxShadow: '0 4px 24px rgba(0, 0, 0, 0.4)',
    border: '1px solid #2a2d3a',
  },
  backButton: {
    background: 'none',
    border: 'none',
    color: '#8b8fa3',
    fontSize: '14px',
    cursor: 'pointer',
    padding: '4px 0',
    marginBottom: '16px',
  },
  title: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#e4e6ef',
    margin: '0 0 24px 0',
  },
  infoSection: {
    backgroundColor: '#141620',
    borderRadius: '8px',
    padding: '16px',
    marginBottom: '24px',
    border: '1px solid #2a2d3a',
  },
  infoRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 0',
    borderBottom: '1px solid #2a2d3a',
  },
  infoLabel: {
    color: '#8b8fa3',
    fontSize: '13px',
    fontWeight: '500',
  },
  infoValue: {
    color: '#e4e6ef',
    fontSize: '14px',
    fontWeight: '600',
  },
  infoValueMono: {
    color: '#e4e6ef',
    fontSize: '13px',
    fontWeight: '500',
    fontFamily: '"SF Mono", "Fira Code", monospace',
  },
  warningBanner: {
    backgroundColor: '#422006',
    color: '#fbbf24',
    border: '1px solid #854d0e',
    borderRadius: '8px',
    padding: '12px 16px',
    fontSize: '14px',
    marginBottom: '24px',
    textAlign: 'center',
  },
  statusBadge: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    padding: '24px',
    borderRadius: '12px',
    marginBottom: '24px',
  },
  statusActive: {
    backgroundColor: '#052e16',
    border: '2px solid #16a34a',
  },
  statusQuarantined: {
    backgroundColor: '#450a0a',
    border: '2px solid #dc2626',
  },
  shieldIcon: {
    fontSize: '32px',
  },
  statusText: {
    fontSize: '22px',
    fontWeight: '800',
    letterSpacing: '2px',
    color: '#e4e6ef',
  },
  spinner: {
    textAlign: 'center',
    color: '#8b8fa3',
    padding: '24px',
    fontSize: '14px',
  },
  labelsSection: {
    marginBottom: '24px',
  },
  labelsTitle: {
    color: '#8b8fa3',
    fontSize: '13px',
    fontWeight: '500',
    display: 'block',
    marginBottom: '8px',
  },
  labelsList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  labelChip: {
    backgroundColor: '#2a2d3a',
    color: '#c4c8db',
    fontSize: '12px',
    padding: '4px 12px',
    borderRadius: '16px',
    border: '1px solid #3a3d4a',
  },
  inputSection: {
    marginBottom: '24px',
  },
  inputLabel: {
    display: 'block',
    color: '#8b8fa3',
    fontSize: '13px',
    fontWeight: '500',
    marginBottom: '8px',
  },
  textInput: {
    width: '100%',
    padding: '10px 14px',
    backgroundColor: '#141620',
    border: '1px solid #2a2d3a',
    borderRadius: '8px',
    color: '#e4e6ef',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
  },
  actionSection: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: '20px',
  },
  actionButton: {
    padding: '14px 36px',
    fontSize: '16px',
    fontWeight: '700',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    color: '#ffffff',
    letterSpacing: '0.5px',
    transition: 'opacity 0.2s',
  },
  dangerButton: {
    backgroundColor: '#dc2626',
  },
  successButton: {
    backgroundColor: '#16a34a',
  },
  disabledButton: {
    opacity: 0.5,
    cursor: 'not-allowed',
  },
  statusMessage: {
    padding: '12px 16px',
    borderRadius: '8px',
    fontSize: '14px',
    textAlign: 'center',
  },
  successMessage: {
    backgroundColor: '#052e16',
    color: '#4ade80',
    border: '1px solid #16a34a',
  },
  errorMessage: {
    backgroundColor: '#450a0a',
    color: '#f87171',
    border: '1px solid #dc2626',
  },
};

export default QuarantineHost;
