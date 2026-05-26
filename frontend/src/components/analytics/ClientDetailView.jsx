import React, { useState, useMemo } from 'react';
import useClientHistory from './hooks/useClientHistory';
import FindingsTimeline from './charts/FindingsTimeline';
import { SeverityBadge } from './SeverityPanel';

// ── Category colors ──────────────────────────────────────────────────────────
const CATEGORY_COLORS = {
  processes:          { bg: '#fee2e2', text: '#991b1b' },
  network:            { bg: '#fef3c7', text: '#92400e' },
  persistence:        { bg: '#fff7ed', text: '#9a3412' },
  execution_evidence: { bg: '#fce7f3', text: '#9d174d' },
};

// ── Findings Modal ───────────────────────────────────────────────────────────
const FindingsModal = ({ findings, createdAt, onClose }) => {
  // Group by category, sort by score desc
  const grouped = useMemo(() => {
    if (!findings) return {};
    const g = {};
    for (const f of findings) {
      const cat = f.category || 'other';
      if (!g[cat]) g[cat] = [];
      g[cat].push(f);
    }
    // Sort each group by score descending
    for (const cat of Object.keys(g)) {
      g[cat].sort((a, b) => (b.score || 0) - (a.score || 0));
    }
    return g;
  }, [findings]);

  const categoryOrder = ['processes', 'persistence', 'execution_evidence', 'network'];
  const sortedCategories = [
    ...categoryOrder.filter(c => grouped[c]),
    ...Object.keys(grouped).filter(c => !categoryOrder.includes(c)),
  ];

  // Summary counts per category
  const summaryCounts = sortedCategories.map(cat => ({
    cat,
    count: grouped[cat].length,
  }));

  return (
    <div
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0,0,0,0.5)', zIndex: 10000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'white', borderRadius: 16, maxWidth: 720, width: '100%',
          maxHeight: '85vh', display: 'flex', flexDirection: 'column',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '20px 24px', borderBottom: '1px solid #e5e7eb',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, color: '#1e293b' }}>
              <i className="fas fa-exclamation-triangle" style={{ color: '#dc2626', marginRight: 8 }}></i>
              Critical Findings
              <span style={{ fontSize: 14, fontWeight: 400, color: '#64748b', marginLeft: 8 }}>
                ({findings.length})
              </span>
            </h3>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
              {createdAt ? new Date(createdAt).toLocaleString() : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: '#f1f5f9', border: 'none', borderRadius: 8,
              width: 36, height: 36, cursor: 'pointer', fontSize: 16, color: '#64748b',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Summary bar */}
        <div style={{
          padding: '12px 24px', background: '#f8fafc', borderBottom: '1px solid #e5e7eb',
          display: 'flex', gap: 12, flexWrap: 'wrap', flexShrink: 0,
        }}>
          {summaryCounts.map(({ cat, count }) => {
            const colors = CATEGORY_COLORS[cat] || { bg: '#f1f5f9', text: '#475569' };
            return (
              <span key={cat} style={{
                fontSize: 12, padding: '4px 10px', borderRadius: 6,
                background: colors.bg, color: colors.text, fontWeight: 600,
              }}>
                {cat}: {count}
              </span>
            );
          })}
        </div>

        {/* Scrollable findings list */}
        <div style={{ overflowY: 'auto', padding: '16px 24px 24px', flex: 1 }}>
          {sortedCategories.map((cat) => (
            <div key={cat} style={{ marginBottom: 20 }}>
              <h4 style={{
                margin: '0 0 10px', fontSize: 13, textTransform: 'uppercase',
                letterSpacing: '0.05em', color: '#64748b', fontWeight: 700,
              }}>
                {cat.replace(/_/g, ' ')}
              </h4>
              {grouped[cat].map((f, i) => {
                const colors = CATEGORY_COLORS[cat] || { bg: '#f1f5f9', text: '#475569' };
                return (
                  <div key={i} style={{
                    padding: '10px 14px', background: colors.bg, borderRadius: 8,
                    marginBottom: 6, borderLeft: `4px solid ${colors.text}`,
                    overflow: 'hidden',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span style={{
                        fontSize: 11, fontWeight: 700, color: colors.text,
                        background: 'rgba(255,255,255,0.7)', padding: '1px 6px', borderRadius: 4,
                        flexShrink: 0,
                      }}>
                        {f.type}
                      </span>
                      <span style={{
                        fontSize: 11, fontWeight: 600, color: '#dc2626',
                        background: '#fee2e2', padding: '1px 6px', borderRadius: 4,
                        flexShrink: 0,
                      }}>
                        score: {f.score}
                      </span>
                      {f.name && (
                        <span style={{
                          fontSize: 12, color: '#475569', fontWeight: 600,
                          wordBreak: 'break-all', minWidth: 0,
                        }}>
                          {f.name}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: '#334155', lineHeight: 1.5, wordBreak: 'break-word' }}>
                      {f.detail}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ── Main Component ───────────────────────────────────────────────────────────
const ClientDetailView = ({ clientId, onBack, onCompare }) => {
  const { history, loading, error } = useClientHistory(clientId);
  const [selected, setSelected] = useState([]);
  const [findingsModal, setFindingsModal] = useState(null);

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 60, color: '#666' }}>
        <div className="spinner" style={{ margin: '0 auto 16px', borderTopColor: '#1e3a8a', borderColor: 'rgba(30,58,138,0.2)' }}></div>
        Loading client history...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ textAlign: 'center', padding: 60, color: '#dc2626' }}>
        Error: {error}
      </div>
    );
  }

  const items = history?.items || [];
  const client = items[0] || {};

  const toggleSelect = (id) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <button className="action-btn" onClick={onBack} style={{ background: '#f0f0f0', color: '#333', padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer' }}>
          <i className="fas fa-arrow-left"></i> Back
        </button>
        <div>
          <h2 style={{ margin: 0, color: '#fff' }}>{client.hostname || clientId}</h2>
          <div style={{ color: '#cbd5e1', fontSize: 14, marginTop: 4 }}>
            {client.os_type} &middot; {history?.total || 0} analyses &middot; Client ID: {clientId}
          </div>
        </div>
        {selected.length === 2 && (
          <button
            className="action-btn view-btn"
            style={{ marginLeft: 'auto' }}
            onClick={() => onCompare?.(selected[0], selected[1])}
          >
            Compare Selected ({selected.length})
          </button>
        )}
      </div>

      {/* Severity Trend Chart */}
      {items.length > 1 && (
        <div className="chart-card" style={{ marginBottom: 24 }}>
          <h3 style={{ margin: '0 0 16px 0', color: '#333', fontSize: 18 }}>
            Severity Trend
          </h3>
          <FindingsTimeline analyses={items} />
        </div>
      )}

      {/* Analysis Timeline */}
      <div className="chart-card">
        <h3 style={{ margin: '0 0 20px 0', color: '#333', fontSize: 18, paddingBottom: 12, borderBottom: '2px solid #f0f0f0' }}>
          Analysis History
          {selected.length > 0 && (
            <span style={{ fontSize: 13, fontWeight: 400, color: '#666', marginLeft: 12 }}>
              Select 2 analyses to compare
            </span>
          )}
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((analysis) => {
            const isSelected = selected.includes(analysis.id);
            return (
              <div
                key={analysis.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  padding: '16px 20px',
                  background: isSelected ? '#eff6ff' : '#f8f9fa',
                  borderRadius: 10,
                  border: isSelected ? '2px solid #1e3a8a' : '1px solid #e5e7eb',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
                onClick={() => toggleSelect(analysis.id)}
              >
                {/* Checkbox */}
                <div style={{
                  width: 22, height: 22, borderRadius: 4, border: isSelected ? '2px solid #1e3a8a' : '2px solid #ccc',
                  background: isSelected ? '#1e3a8a' : 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                }}>
                  {isSelected && <i className="fas fa-check" style={{ color: 'white', fontSize: 12 }}></i>}
                </div>

                {/* Timeline dot */}
                <div style={{
                  width: 12, height: 12, borderRadius: '50%', flexShrink: 0,
                  background: analysis.severity_level === 'critical' ? '#dc2626'
                    : analysis.severity_level === 'high' ? '#ea580c'
                    : analysis.severity_level === 'medium' ? '#d97706' : '#059669',
                }}></div>

                {/* Info */}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, color: '#333', fontSize: 14, marginBottom: 4 }}>
                    {analysis.created_at ? new Date(analysis.created_at).toLocaleString() : 'Unknown'}
                  </div>
                  <div style={{ fontSize: 12, color: '#666' }}>
                    {(analysis.tools_selected || []).length} tools &middot;
                    {analysis.tool_results?.length || 0} results
                    {analysis.critical_findings_count > 0 && (
                      <span
                        style={{
                          color: '#dc2626', fontWeight: 600, cursor: 'pointer',
                          textDecoration: 'underline', textDecorationStyle: 'dotted',
                          textUnderlineOffset: 2,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFindingsModal({
                            findings: analysis.critical_findings || [],
                            createdAt: analysis.created_at,
                          });
                        }}
                        title="Click to view finding details"
                      >
                        {' '}&middot; {analysis.critical_findings_count} critical findings
                      </span>
                    )}
                  </div>
                </div>

                {/* Category scores */}
                {analysis.categories && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {Object.entries(analysis.categories).map(([cat, data]) => (
                      data.score > 0 && (
                        <span key={cat} style={{
                          fontSize: 10, padding: '2px 6px', borderRadius: 4,
                          background: data.level === 'critical' ? '#fee2e2' : data.level === 'high' ? '#fff7ed' : '#fefce8',
                          color: data.level === 'critical' ? '#991b1b' : data.level === 'high' ? '#9a3412' : '#92400e',
                        }}>
                          {cat}: {data.score}
                        </span>
                      )
                    ))}
                  </div>
                )}

                {/* Score + Badge */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <span style={{ fontWeight: 700, fontSize: 18, color: '#333' }}>{analysis.severity_score}</span>
                  <SeverityBadge level={analysis.severity_level} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Findings Detail Modal */}
      {findingsModal && (
        <FindingsModal
          findings={findingsModal.findings}
          createdAt={findingsModal.createdAt}
          onClose={() => setFindingsModal(null)}
        />
      )}
    </div>
  );
};

export default ClientDetailView;
