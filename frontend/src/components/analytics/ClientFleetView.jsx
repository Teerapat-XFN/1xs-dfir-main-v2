import React, { useState, useMemo } from 'react';
import { SeverityBadge } from './SeverityPanel';

const ClientFleetView = ({ clients = [], onViewClient }) => {
  const [sortField, setSortField] = useState('severity_score');
  const [sortDir, setSortDir] = useState('desc');
  const [filterOs, setFilterOs] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('');

  const osTypes = useMemo(() => {
    const types = new Set(clients.map((c) => c.os_type).filter(Boolean));
    return Array.from(types).sort();
  }, [clients]);

  const filtered = useMemo(() => {
    let list = [...clients];
    if (filterOs) list = list.filter((c) => c.os_type === filterOs);
    if (filterSeverity) list = list.filter((c) => c.severity_level === filterSeverity);

    list.sort((a, b) => {
      const av = a[sortField] ?? 0;
      const bv = b[sortField] ?? 0;
      if (typeof av === 'number') return sortDir === 'desc' ? bv - av : av - bv;
      return sortDir === 'desc'
        ? String(bv).localeCompare(String(av))
        : String(av).localeCompare(String(bv));
    });

    return list;
  }, [clients, filterOs, filterSeverity, sortField, sortDir]);

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const SortIcon = ({ field }) => {
    if (sortField !== field) return <i className="fas fa-sort" style={{ opacity: 0.3, marginLeft: 4 }}></i>;
    return <i className={`fas fa-sort-${sortDir === 'desc' ? 'down' : 'up'}`} style={{ marginLeft: 4 }}></i>;
  };

  return (
    <div>
      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <select
          value={filterOs}
          onChange={(e) => setFilterOs(e.target.value)}
          className="time-selector"
          style={{ minWidth: 150 }}
        >
          <option value="">All OS Types</option>
          {osTypes.map((os) => (
            <option key={os} value={os}>{os}</option>
          ))}
        </select>
        <select
          value={filterSeverity}
          onChange={(e) => setFilterSeverity(e.target.value)}
          className="time-selector"
          style={{ minWidth: 150 }}
        >
          <option value="">All Severity</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <div style={{ marginLeft: 'auto', color: '#666', fontSize: 14, alignSelf: 'center' }}>
          {filtered.length} client{filtered.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Table */}
      <div className="recent-analyses-section" style={{ boxShadow: 'none', padding: 0 }}>
        <table className="analyses-table">
          <thead>
            <tr>
              <th onClick={() => toggleSort('hostname')} style={{ cursor: 'pointer' }}>
                Hostname <SortIcon field="hostname" />
              </th>
              <th onClick={() => toggleSort('os_type')} style={{ cursor: 'pointer' }}>
                OS <SortIcon field="os_type" />
              </th>
              <th onClick={() => toggleSort('analysis_count')} style={{ cursor: 'pointer' }}>
                Analyses <SortIcon field="analysis_count" />
              </th>
              <th>Last Analysis</th>
              <th onClick={() => toggleSort('severity_score')} style={{ cursor: 'pointer' }}>
                Severity <SortIcon field="severity_score" />
              </th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', padding: 40, color: '#999' }}>
                  No clients found
                </td>
              </tr>
            ) : (
              filtered.map((client) => (
                <tr key={client.client_id}>
                  <td>
                    <div className="client-cell">
                      <i className="fas fa-desktop"></i>
                      {client.hostname || client.client_id}
                    </div>
                  </td>
                  <td>{client.os_type || '-'}</td>
                  <td>{client.analysis_count}</td>
                  <td>
                    {client.latest_analysis_at
                      ? new Date(client.latest_analysis_at).toLocaleString()
                      : '-'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 700, minWidth: 24 }}>{client.severity_score}</span>
                      <SeverityBadge level={client.severity_level} />
                    </div>
                  </td>
                  <td>
                    <button
                      className="action-btn view-btn"
                      onClick={() => onViewClient?.(client.client_id)}
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ClientFleetView;
