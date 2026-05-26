import React from 'react';

const LEVEL_COLORS = {
  critical: { bg: '#fee2e2', border: '#dc2626', text: '#991b1b' },
  high: { bg: '#fff7ed', border: '#ea580c', text: '#9a3412' },
  medium: { bg: '#fefce8', border: '#d97706', text: '#92400e' },
  low: { bg: '#f0fdf4', border: '#059669', text: '#166534' },
};

const SeverityBadge = ({ level }) => {
  const c = LEVEL_COLORS[level] || LEVEL_COLORS.low;
  return (
    <span
      className="severity-badge"
      style={{
        background: c.bg,
        color: c.text,
        border: `1px solid ${c.border}`,
        padding: '4px 10px',
        borderRadius: 12,
        fontSize: 11,
        fontWeight: 600,
        textTransform: 'uppercase',
      }}
    >
      {level}
    </span>
  );
};

const SeverityPanel = ({ clients = [], onViewClient }) => {
  // Filter clients with critical/high severity
  const criticalClients = clients.filter(
    (c) => c.severity_level === 'critical' || c.severity_level === 'high'
  ).sort((a, b) => b.severity_score - a.severity_score);

  if (criticalClients.length === 0) {
    return (
      <div className="chart-card" style={{ borderLeft: '4px solid #059669' }}>
        <h3 style={{ color: '#059669', margin: '0 0 15px 0', fontSize: 18 }}>
          No Critical Findings
        </h3>
        <p style={{ color: '#666', fontSize: 14 }}>
          All analyzed clients show low to medium severity levels.
        </p>
      </div>
    );
  }

  return (
    <div className="chart-card" style={{ borderLeft: '4px solid #dc2626' }}>
      <h3 style={{ color: '#dc2626', margin: '0 0 20px 0', fontSize: 18, paddingBottom: 12, borderBottom: '2px solid #fee2e2' }}>
        Critical & High Severity Findings ({criticalClients.length})
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {criticalClients.slice(0, 10).map((client) => (
          <div
            key={client.client_id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 16px',
              background: LEVEL_COLORS[client.severity_level]?.bg || '#f8f9fa',
              borderRadius: 10,
              border: `1px solid ${LEVEL_COLORS[client.severity_level]?.border || '#e0e0e0'}`,
              cursor: 'pointer',
              transition: 'transform 0.2s',
            }}
            onClick={() => onViewClient?.(client.client_id)}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'translateX(4px)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'translateX(0)')}
          >
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: '#333', fontSize: 14, marginBottom: 4 }}>
                {client.hostname || client.client_id}
              </div>
              <div style={{ fontSize: 12, color: '#666' }}>
                {client.os_type} &middot; {client.analysis_count} analyses &middot;
                {client.critical_findings_count} critical findings
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 20, color: LEVEL_COLORS[client.severity_level]?.text }}>
                {client.severity_score}
              </div>
              <SeverityBadge level={client.severity_level} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export { SeverityBadge, LEVEL_COLORS };
export default SeverityPanel;
