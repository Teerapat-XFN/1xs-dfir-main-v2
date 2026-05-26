import React from 'react';
import AnalysisTrendChart from './charts/AnalysisTrendChart';
import ToolUsageChart from './charts/ToolUsageChart';
import OsDistributionChart from './charts/OsDistributionChart';
import SeverityHeatmap from './charts/SeverityHeatmap';
import SeverityPanel from './SeverityPanel';

const KPICard = ({ icon, value, label, trend, variant = 'primary' }) => (
  <div className={`metric-card ${variant}`}>
    <div className="metric-icon">{icon}</div>
    <div className="metric-content">
      <div className="metric-value">{value ?? '-'}</div>
      <div className="metric-label">{label}</div>
      {trend && <div className="metric-trend up">{trend}</div>}
    </div>
  </div>
);

const OverviewSection = ({ stats, clients, timeseries, timeRange, onTimeRangeChange, onRefresh, onViewClient }) => {
  const clientItems = clients?.items || [];
  const criticalCount = clientItems.filter((c) => c.severity_level === 'critical').length;
  const highCount = clientItems.filter((c) => c.severity_level === 'high').length;

  return (
    <div>
      {/* KPI Cards */}
      <div className="metrics-grid">
        <KPICard
          icon={<i className="fas fa-chart-bar" style={{ fontSize: 32, color: '#1e3a8a' }}></i>}
          value={stats?.total_analyses ?? 0}
          label="Total Analyses"
          trend={`${stats?.completed ?? 0} completed`}
          variant="primary"
        />
        <KPICard
          icon={<i className="fas fa-desktop" style={{ fontSize: 32, color: '#059669' }}></i>}
          value={stats?.unique_clients ?? 0}
          label="Unique Clients"
          variant="success"
        />
        <KPICard
          icon={<i className="fas fa-exclamation-triangle" style={{ fontSize: 32, color: '#d97706' }}></i>}
          value={criticalCount + highCount}
          label="High-Risk Clients"
          trend={criticalCount > 0 ? `${criticalCount} critical` : null}
          variant="warning"
        />
        <KPICard
          icon={<i className="fas fa-times-circle" style={{ fontSize: 32, color: '#dc2626' }}></i>}
          value={stats?.failed ?? 0}
          label="Failed Analyses"
          variant="info"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="charts-container">
        <div className="chart-card">
          <h3 style={{ margin: '0 0 20px 0', color: '#333', fontSize: 18, paddingBottom: 12, borderBottom: '2px solid #f0f0f0' }}>
            Analysis Trend
          </h3>
          <AnalysisTrendChart data={timeseries?.timeseries || []} />
        </div>
        <div className="chart-card">
          <h3 style={{ margin: '0 0 20px 0', color: '#333', fontSize: 18, paddingBottom: 12, borderBottom: '2px solid #f0f0f0' }}>
            Tool Usage
          </h3>
          <ToolUsageChart data={stats?.tool_usage || []} />
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="charts-container">
        <div className="chart-card">
          <h3 style={{ margin: '0 0 20px 0', color: '#333', fontSize: 18, paddingBottom: 12, borderBottom: '2px solid #f0f0f0' }}>
            OS Distribution
          </h3>
          <OsDistributionChart data={stats?.os_breakdown || []} />
        </div>
        <div className="chart-card">
          <h3 style={{ margin: '0 0 20px 0', color: '#333', fontSize: 18, paddingBottom: 12, borderBottom: '2px solid #f0f0f0' }}>
            Severity Distribution
          </h3>
          <SeverityHeatmap data={timeseries?.severity_distribution} />
        </div>
      </div>

      {/* Critical Findings Panel */}
      <SeverityPanel clients={clientItems} onViewClient={onViewClient} />
    </div>
  );
};

export default OverviewSection;
