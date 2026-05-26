import React, { useState } from 'react';
import useDashboardData from './hooks/useDashboardData';
import OverviewSection from './OverviewSection';
import ClientFleetView from './ClientFleetView';
import ClientDetailView from './ClientDetailView';
import ComparisonView from './ComparisonView';
import './TriageAnalyticsDashboard.css';

const VIEWS = {
  OVERVIEW: 'overview',
  FLEET: 'fleet',
  CLIENT_DETAIL: 'client_detail',
  COMPARISON: 'comparison',
};

const TriageAnalyticsDashboard = () => {
  const [timeRange, setTimeRange] = useState('30d');
  const [currentView, setCurrentView] = useState(VIEWS.OVERVIEW);
  const [selectedClientId, setSelectedClientId] = useState(null);
  const [compareIds, setCompareIds] = useState([null, null]);

  const { stats, clients, timeseries, loading, error, refresh } = useDashboardData(timeRange);

  const handleViewClient = (clientId) => {
    setSelectedClientId(clientId);
    setCurrentView(VIEWS.CLIENT_DETAIL);
  };

  const handleCompare = (idA, idB) => {
    setCompareIds([idA, idB]);
    setCurrentView(VIEWS.COMPARISON);
  };

  const handleBack = () => {
    if (currentView === VIEWS.COMPARISON) {
      setCurrentView(VIEWS.CLIENT_DETAIL);
    } else if (currentView === VIEWS.CLIENT_DETAIL) {
      setCurrentView(VIEWS.FLEET);
    } else {
      setCurrentView(VIEWS.OVERVIEW);
    }
  };

  if (loading && !stats) {
    return (
      <div className="triage-analytics-loading">
        <div className="spinner"></div>
        <p>Loading Triage Analytics...</p>
      </div>
    );
  }

  return (
    <div className="triage-analytics-dashboard">
      {/* Header */}
      <div className="analytics-header">
        <div className="header-left">
          <h1>Triage Analytics Dashboard</h1>
          <p>Monitoring and analysis insights from forensics collection, severity scoring & threat detection</p>
        </div>
        <div className="header-controls">
          {/* View Tabs */}
          <div style={{ display: 'flex', gap: 4, marginRight: 16 }}>
            {[
              { id: VIEWS.OVERVIEW, label: 'Overview', icon: 'fa-chart-pie' },
              { id: VIEWS.FLEET, label: 'Client Fleet', icon: 'fa-server' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setCurrentView(tab.id)}
                style={{
                  padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
                  background: currentView === tab.id ? '#1e3a8a' : '#f0f0f0',
                  color: currentView === tab.id ? 'white' : '#555',
                  fontWeight: 600, fontSize: 13, transition: 'all 0.2s',
                  display: 'flex', alignItems: 'center', gap: 6,
                }}
              >
                <i className={`fas ${tab.icon}`}></i> {tab.label}
              </button>
            ))}
          </div>

          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="time-selector"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
          </select>

          <button onClick={refresh} className="refresh-btn" disabled={loading}>
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div style={{
          background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10,
          padding: '12px 20px', marginBottom: 20, color: '#dc2626', fontSize: 14,
        }}>
          {error}
          <button onClick={refresh} style={{ marginLeft: 12, color: '#1e3a8a', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
            Retry
          </button>
        </div>
      )}

      {/* Content */}
      {currentView === VIEWS.OVERVIEW && (
        <OverviewSection
          stats={stats}
          clients={clients}
          timeseries={timeseries}
          timeRange={timeRange}
          onTimeRangeChange={setTimeRange}
          onRefresh={refresh}
          onViewClient={handleViewClient}
        />
      )}

      {currentView === VIEWS.FLEET && (
        <ClientFleetView
          clients={clients?.items || []}
          onViewClient={handleViewClient}
        />
      )}

      {currentView === VIEWS.CLIENT_DETAIL && selectedClientId && (
        <ClientDetailView
          clientId={selectedClientId}
          onBack={handleBack}
          onCompare={handleCompare}
        />
      )}

      {currentView === VIEWS.COMPARISON && (
        <ComparisonView
          analysisIdA={compareIds[0]}
          analysisIdB={compareIds[1]}
          onBack={handleBack}
        />
      )}
    </div>
  );
};

export default TriageAnalyticsDashboard;
