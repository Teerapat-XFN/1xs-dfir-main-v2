import React, { useEffect, useState } from 'react';
import useComparison from './hooks/useComparison';
import { SeverityBadge, LEVEL_COLORS } from './SeverityPanel';

const ComparisonView = ({ analysisIdA, analysisIdB, onBack }) => {
  const { comparison, loading, error, compare } = useComparison();
  const [activeTab, setActiveTab] = useState(null);

  useEffect(() => {
    if (analysisIdA && analysisIdB) {
      compare(analysisIdA, analysisIdB);
    }
  }, [analysisIdA, analysisIdB, compare]);

  const EXCLUDED_TOOLS = new Set(['analysis_info', 'process_tree', 'timeline']);

  useEffect(() => {
    if (comparison?.diff?.tools) {
      const tools = Object.keys(comparison.diff.tools).filter(t => !EXCLUDED_TOOLS.has(t));
      if (tools.length > 0 && !activeTab) setActiveTab(tools[0]);
    }
  }, [comparison, activeTab]);

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 60, color: '#666' }}>
        <div className="spinner" style={{ margin: '0 auto 16px', borderTopColor: '#1e3a8a', borderColor: 'rgba(30,58,138,0.2)' }}></div>
        Computing diff...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ textAlign: 'center', padding: 60, color: '#dc2626' }}>
        Error: {error}
        <div style={{ marginTop: 12 }}>
          <button className="action-btn" onClick={onBack} style={{ background: '#f0f0f0', color: '#333', border: 'none', cursor: 'pointer', padding: '8px 16px', borderRadius: 8 }}>
            Back
          </button>
        </div>
      </div>
    );
  }

  if (!comparison) return null;

  const { analysis_a, analysis_b, score_delta, diff, new_critical_findings } = comparison;
  const allTools = diff?.tools || {};
  const tools = Object.fromEntries(
    Object.entries(allTools).filter(([k]) => !EXCLUDED_TOOLS.has(k))
  );
  const summary = diff?.summary || {};

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <button className="action-btn" onClick={onBack} style={{ background: '#f0f0f0', color: '#333', padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer' }}>
          <i className="fas fa-arrow-left"></i> Back
        </button>
        <h2 style={{ margin: 0, color: '#333' }}>Analysis Comparison</h2>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 20, marginBottom: 24 }}>
        {/* Analysis A */}
        <div className="chart-card">
          <div style={{ fontSize: 12, color: '#666', marginBottom: 8, textTransform: 'uppercase', fontWeight: 600 }}>Analysis A (Before)</div>
          <div style={{ fontWeight: 700, color: '#333', marginBottom: 4 }}>{analysis_a.hostname}</div>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 8 }}>
            {analysis_a.created_at ? new Date(analysis_a.created_at).toLocaleString() : '-'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 24 }}>{analysis_a.severity_score}</span>
            <SeverityBadge level={analysis_a.severity_level} />
          </div>
        </div>

        {/* Delta */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <div style={{ fontSize: 36, color: '#1e3a8a' }}><i className="fas fa-arrow-right"></i></div>
          <div style={{
            fontWeight: 700, fontSize: 20,
            color: score_delta > 0 ? '#dc2626' : score_delta < 0 ? '#059669' : '#666',
          }}>
            {score_delta > 0 ? '+' : ''}{score_delta}
          </div>
        </div>

        {/* Analysis B */}
        <div className="chart-card">
          <div style={{ fontSize: 12, color: '#666', marginBottom: 8, textTransform: 'uppercase', fontWeight: 600 }}>Analysis B (After)</div>
          <div style={{ fontWeight: 700, color: '#333', marginBottom: 4 }}>{analysis_b.hostname}</div>
          <div style={{ fontSize: 13, color: '#666', marginBottom: 8 }}>
            {analysis_b.created_at ? new Date(analysis_b.created_at).toLocaleString() : '-'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 700, fontSize: 24 }}>{analysis_b.severity_score}</span>
            <SeverityBadge level={analysis_b.severity_level} />
          </div>
        </div>
      </div>

      {/* New Critical Findings */}
      {new_critical_findings && new_critical_findings.length > 0 && (
        <div className="chart-card" style={{ borderLeft: '4px solid #dc2626', marginBottom: 24 }}>
          <h3 style={{ color: '#dc2626', margin: '0 0 12px 0', fontSize: 16 }}>
            New Critical Findings ({new_critical_findings.length})
          </h3>
          {new_critical_findings.map((f, i) => (
            <div key={i} style={{ padding: '8px 12px', background: '#fee2e2', borderRadius: 6, marginBottom: 6, fontSize: 13 }}>
              <span style={{ fontWeight: 600, color: '#991b1b' }}>[{f.category}]</span>{' '}
              {f.detail}
            </div>
          ))}
        </div>
      )}

      {/* Summary Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
        <div className="metric-card" style={{ padding: 20 }}>
          <div className="metric-content">
            <div className="metric-value" style={{ fontSize: 28 }}>{summary.total_tools}</div>
            <div className="metric-label">Tools Compared</div>
          </div>
        </div>
        <div className="metric-card" style={{ padding: 20, borderTop: '4px solid #059669' }}>
          <div className="metric-content">
            <div className="metric-value" style={{ fontSize: 28, color: '#059669' }}>{summary.total_added}</div>
            <div className="metric-label">Added</div>
          </div>
        </div>
        <div className="metric-card" style={{ padding: 20, borderTop: '4px solid #dc2626' }}>
          <div className="metric-content">
            <div className="metric-value" style={{ fontSize: 28, color: '#dc2626' }}>{summary.total_removed}</div>
            <div className="metric-label">Removed</div>
          </div>
        </div>
        <div className="metric-card" style={{ padding: 20, borderTop: '4px solid #d97706' }}>
          <div className="metric-content">
            <div className="metric-value" style={{ fontSize: 28, color: '#d97706' }}>{summary.total_changed}</div>
            <div className="metric-label">Changed</div>
          </div>
        </div>
      </div>

      {/* Per-tool tabs */}
      <div className="chart-card">
        <div style={{ display: 'flex', gap: 4, marginBottom: 20, flexWrap: 'wrap', borderBottom: '2px solid #f0f0f0', paddingBottom: 12 }}>
          {Object.entries(tools).map(([toolName, toolDiff]) => {
            const total = toolDiff.added_count + toolDiff.removed_count + toolDiff.changed_count;
            return (
              <button
                key={toolName}
                onClick={() => setActiveTab(toolName)}
                style={{
                  padding: '8px 14px', borderRadius: 6, border: 'none', cursor: 'pointer',
                  background: activeTab === toolName ? '#1e3a8a' : '#f0f0f0',
                  color: activeTab === toolName ? 'white' : '#555',
                  fontWeight: 600, fontSize: 13, transition: 'all 0.2s',
                }}
              >
                {toolName} {total > 0 && <span style={{ opacity: 0.8 }}>({total})</span>}
              </button>
            );
          })}
        </div>

        {/* Active Tool Diff */}
        {activeTab && tools[activeTab] && (
          <ToolDiffView toolName={activeTab} diff={tools[activeTab]} />
        )}
      </div>
    </div>
  );
};

const ToolDiffView = ({ toolName, diff }) => {
  const { added, removed, changed, rows_a_count, rows_b_count } = diff;

  return (
    <div>
      <div style={{ fontSize: 13, color: '#666', marginBottom: 16 }}>
        A: {rows_a_count} rows &rarr; B: {rows_b_count} rows
      </div>

      {/* Added */}
      {added.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <h4 style={{ color: '#059669', margin: '0 0 10px 0', fontSize: 14 }}>
            Added ({added.length})
          </h4>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {added.slice(0, 50).map((row, i) => (
              <DiffRow key={i} row={row} type="added" />
            ))}
            {added.length > 50 && (
              <div style={{ padding: 8, color: '#666', fontSize: 12 }}>...and {added.length - 50} more</div>
            )}
          </div>
        </div>
      )}

      {/* Removed */}
      {removed.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <h4 style={{ color: '#dc2626', margin: '0 0 10px 0', fontSize: 14 }}>
            Removed ({removed.length})
          </h4>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {removed.slice(0, 50).map((row, i) => (
              <DiffRow key={i} row={row} type="removed" />
            ))}
            {removed.length > 50 && (
              <div style={{ padding: 8, color: '#666', fontSize: 12 }}>...and {removed.length - 50} more</div>
            )}
          </div>
        </div>
      )}

      {/* Changed */}
      {changed.length > 0 && (
        <div>
          <h4 style={{ color: '#d97706', margin: '0 0 10px 0', fontSize: 14 }}>
            Changed ({changed.length})
          </h4>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {changed.slice(0, 50).map((c, i) => (
              <div key={i} style={{ padding: '10px 14px', marginBottom: 6, background: '#fffbeb', borderRadius: 6, border: '1px solid #fde68a', fontSize: 12 }}>
                <div style={{ fontWeight: 600, color: '#92400e', marginBottom: 4 }}>{c.key}</div>
                {Object.entries(c.diffs || {}).map(([field, vals]) => (
                  <div key={field} style={{ marginLeft: 8, color: '#666' }}>
                    <span style={{ fontWeight: 600 }}>{field}:</span>{' '}
                    <span style={{ color: '#dc2626', textDecoration: 'line-through' }}>{vals.old}</span>{' '}
                    <span style={{ color: '#059669' }}>{vals.new}</span>
                  </div>
                ))}
              </div>
            ))}
            {changed.length > 50 && (
              <div style={{ padding: 8, color: '#666', fontSize: 12 }}>...and {changed.length - 50} more</div>
            )}
          </div>
        </div>
      )}

      {added.length === 0 && removed.length === 0 && changed.length === 0 && (
        <div style={{ textAlign: 'center', padding: 30, color: '#999', fontSize: 14 }}>
          No differences found for this tool
        </div>
      )}
    </div>
  );
};

const DiffRow = ({ row, type }) => {
  const bgColor = type === 'added' ? '#f0fdf4' : '#fef2f2';
  const borderColor = type === 'added' ? '#bbf7d0' : '#fecaca';

  const displayFields = Object.entries(row).slice(0, 8);

  return (
    <div style={{
      padding: '8px 12px', marginBottom: 4, background: bgColor,
      borderRadius: 4, border: `1px solid ${borderColor}`, fontSize: 12,
      fontFamily: "'Courier New', monospace",
    }}>
      {displayFields.map(([k, v]) => (
        <span key={k} style={{ marginRight: 12 }}>
          <span style={{ color: '#888' }}>{k}=</span>
          <span style={{ color: '#333' }}>{String(v).substring(0, 60)}</span>
        </span>
      ))}
    </div>
  );
};

export default ComparisonView;
