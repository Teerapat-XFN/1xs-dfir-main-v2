import React, { useState, useEffect } from 'react';
import './AnalyticsDashboard.css';

const AnalyticsDashboard = () => {
  const [timeRange, setTimeRange] = useState('24h');
  const [metrics, setMetrics] = useState({
    totalCollections: 0,
    activeCollections: 0,
    completedCollections: 0,
    failedCollections: 0,
    totalDataGB: 0
  });

  const [memoryCollections, setMemoryCollections] = useState([]);
  const [triageCollections, setTriageCollections] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const API_BASE_URL = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

  useEffect(() => {
    fetchAnalyticsData();
    // Refresh every 30 seconds
    const interval = setInterval(fetchAnalyticsData, 30000);
    return () => clearInterval(interval);
  }, [timeRange]);

  const fetchAnalyticsData = async () => {
    try {
      setIsLoading(true);

      // Parse time range to hours
      const hours = timeRange === '24h' ? 24 : timeRange === '7d' ? 168 : 720;

      // Fetch memory collections
      const memoryResponse = await fetch(`${API_BASE_URL}/api/memory-collection/recent?hours=${hours}`);
      const memoryData = await memoryResponse.json();

      // Fetch forensic triage collections
      const triageResponse = await fetch(`${API_BASE_URL}/api/forensic-triage-collection/recent?hours=${hours}`);
      const triageData = await triageResponse.json();

      setMemoryCollections(memoryData.collections || []);
      setTriageCollections(triageData.collections || []);

      // Calculate metrics
      calculateMetrics(memoryData.collections || [], triageData.collections || []);

      setIsLoading(false);
    } catch (error) {
      console.error('Error fetching analytics data:', error);
      setIsLoading(false);
    }
  };

  const calculateMetrics = (memoryColls, triageColls) => {
    const allCollections = [...memoryColls, ...triageColls];

    const totalCollections = allCollections.length;
    const activeCollections = allCollections.filter(c => c.status === 'RUNNING' || c.status === 'IN_PROGRESS').length;
    const completedCollections = allCollections.filter(c => c.status === 'FINISHED').length;
    const failedCollections = allCollections.filter(c => c.status === 'ERROR').length;

    // Calculate total data in GB
    const totalBytes = allCollections.reduce((sum, c) => sum + (c.total_bytes || 0), 0);
    const totalDataGB = (totalBytes / (1024 * 1024 * 1024)).toFixed(2);

    setMetrics({
      totalCollections,
      activeCollections,
      completedCollections,
      failedCollections,
      totalDataGB
    });
  };

  const getStatusDistribution = () => {
    const allCollections = [...memoryCollections, ...triageCollections];
    const statusCounts = {
      FINISHED: 0,
      RUNNING: 0,
      ERROR: 0,
      PENDING: 0
    };

    allCollections.forEach(c => {
      const status = c.status || 'PENDING';
      if (status in statusCounts) {
        statusCounts[status]++;
      } else if (status === 'IN_PROGRESS') {
        statusCounts.RUNNING++;
      }
    });

    return statusCounts;
  };

  const getCollectionTypeDistribution = () => {
    return {
      memory: memoryCollections.length,
      triage: triageCollections.length
    };
  };

  const getTopClients = (limit = 10) => {
    const allCollections = [...memoryCollections, ...triageCollections];
    const clientCounts = {};

    allCollections.forEach(c => {
      const clientName = c.hostname || c.client_id;
      clientCounts[clientName] = (clientCounts[clientName] || 0) + 1;
    });

    return Object.entries(clientCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, limit)
      .map(([client, count]) => ({ client, count }));
  };

  const getRecentActivity = () => {
    const allCollections = [...memoryCollections, ...triageCollections]
      .sort((a, b) => b.create_time - a.create_time)
      .slice(0, 10);

    return allCollections;
  };

  const statusDistribution = getStatusDistribution();
  const collectionTypes = getCollectionTypeDistribution();
  const topClients = getTopClients(10);
  const recentActivity = getRecentActivity();

  const formatBytes = (bytes) => {
    if (!bytes) return '-';
    const gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(2)} GB`;
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  };

  const formatTimestamp = (timestamp) => {
    return new Date(timestamp * 1000).toLocaleString();
  };

  const formatDuration = (seconds) => {
    if (!seconds) return '-';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  return (
    <div className="analytics-dashboard">
      {/* Header */}
      <div className="dashboard-header">
        <div>
          <h1>📊 Analytics Dashboard</h1>
          <p>Real-time forensic collection insights</p>
        </div>
        <div className="header-controls">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="time-range-selector"
          >
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
          <button onClick={fetchAnalyticsData} className="refresh-btn">
            🔄 Refresh
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="loading-container">
          <div className="spinner"></div>
          <p>Loading analytics data...</p>
        </div>
      ) : (
        <>
          {/* Metrics Cards */}
          <div className="metrics-grid">
            <div className="metric-card primary">
              <div className="metric-icon">📦</div>
              <div className="metric-content">
                <div className="metric-value">{metrics.totalCollections}</div>
                <div className="metric-label">Total Collections</div>
              </div>
            </div>

            <div className="metric-card warning">
              <div className="metric-icon">⚡</div>
              <div className="metric-content">
                <div className="metric-value">{metrics.activeCollections}</div>
                <div className="metric-label">Active Collections</div>
              </div>
            </div>

            <div className="metric-card success">
              <div className="metric-icon">✅</div>
              <div className="metric-content">
                <div className="metric-value">{metrics.completedCollections}</div>
                <div className="metric-label">Completed</div>
              </div>
            </div>

            <div className="metric-card danger">
              <div className="metric-icon">❌</div>
              <div className="metric-content">
                <div className="metric-value">{metrics.failedCollections}</div>
                <div className="metric-label">Failed</div>
              </div>
            </div>

            <div className="metric-card info">
              <div className="metric-icon">💾</div>
              <div className="metric-content">
                <div className="metric-value">{metrics.totalDataGB}</div>
                <div className="metric-label">Total Data (GB)</div>
              </div>
            </div>
          </div>

          {/* Charts Section */}
          <div className="charts-container">
            {/* Status Distribution */}
            <div className="chart-card">
              <h3>📊 Collection Status Distribution</h3>
              <div className="status-chart">
                <div className="status-bars">
                  <div className="status-bar-item">
                    <div className="status-bar-label">
                      <span className="status-dot status-finished"></span>
                      Finished
                    </div>
                    <div className="status-bar-wrapper">
                      <div
                        className="status-bar-fill status-finished"
                        style={{ width: `${(statusDistribution.FINISHED / metrics.totalCollections * 100) || 0}%` }}
                      ></div>
                      <span className="status-bar-value">{statusDistribution.FINISHED}</span>
                    </div>
                  </div>

                  <div className="status-bar-item">
                    <div className="status-bar-label">
                      <span className="status-dot status-running"></span>
                      Running
                    </div>
                    <div className="status-bar-wrapper">
                      <div
                        className="status-bar-fill status-running"
                        style={{ width: `${(statusDistribution.RUNNING / metrics.totalCollections * 100) || 0}%` }}
                      ></div>
                      <span className="status-bar-value">{statusDistribution.RUNNING}</span>
                    </div>
                  </div>

                  <div className="status-bar-item">
                    <div className="status-bar-label">
                      <span className="status-dot status-error"></span>
                      Error
                    </div>
                    <div className="status-bar-wrapper">
                      <div
                        className="status-bar-fill status-error"
                        style={{ width: `${(statusDistribution.ERROR / metrics.totalCollections * 100) || 0}%` }}
                      ></div>
                      <span className="status-bar-value">{statusDistribution.ERROR}</span>
                    </div>
                  </div>

                  <div className="status-bar-item">
                    <div className="status-bar-label">
                      <span className="status-dot status-pending"></span>
                      Pending
                    </div>
                    <div className="status-bar-wrapper">
                      <div
                        className="status-bar-fill status-pending"
                        style={{ width: `${(statusDistribution.PENDING / metrics.totalCollections * 100) || 0}%` }}
                      ></div>
                      <span className="status-bar-value">{statusDistribution.PENDING}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Collection Type Distribution */}
            <div className="chart-card">
              <h3>🎯 Collection Type Distribution</h3>
              <div className="pie-chart-container">
                <div className="collection-type-chart">
                  <div className="collection-type-item">
                    <div className="type-icon memory">🧠</div>
                    <div className="type-details">
                      <div className="type-label">Memory Collections</div>
                      <div className="type-value">{collectionTypes.memory}</div>
                    </div>
                  </div>
                  <div className="collection-type-item">
                    <div className="type-icon triage">🔍</div>
                    <div className="type-details">
                      <div className="type-label">Triage Collections</div>
                      <div className="type-value">{collectionTypes.triage}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Top Clients */}
            <div className="chart-card full-width">
              <h3>🖥️ Top 10 Active Clients</h3>
              <div className="top-clients-chart">
                {topClients.map((item, index) => (
                  <div key={index} className="client-bar-item">
                    <div className="client-rank">#{index + 1}</div>
                    <div className="client-name">{item.client}</div>
                    <div className="client-bar-container">
                      <div
                        className="client-bar-fill"
                        style={{
                          width: `${(item.count / topClients[0].count * 100)}%`
                        }}
                      ></div>
                    </div>
                    <div className="client-count">{item.count}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Activity Table */}
          <div className="chart-card recent-activity">
            <h3>⏱️ Recent Collection Activity</h3>
            <div className="activity-table-wrapper">
              <table className="activity-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Started</th>
                    <th>Duration</th>
                    <th>Size</th>
                  </tr>
                </thead>
                <tbody>
                  {recentActivity.map((activity, index) => {
                    const isMemory = activity.artifact_name?.includes('Memory') ||
                                     activity.artifact_name?.includes('Winpmem') ||
                                     activity.artifact_name?.includes('Linpmem');

                    return (
                      <tr key={index}>
                        <td>
                          <div className="client-cell">
                            <i className="fas fa-desktop"></i>
                            {activity.hostname || activity.client_id}
                          </div>
                        </td>
                        <td>
                          <span className={`type-badge ${isMemory ? 'type-memory' : 'type-triage'}`}>
                            {isMemory ? '🧠 Memory' : '🔍 Triage'}
                          </span>
                        </td>
                        <td>
                          <span className={`status-badge status-${activity.status.toLowerCase()}`}>
                            {activity.status}
                          </span>
                        </td>
                        <td>{formatTimestamp(activity.create_time)}</td>
                        <td>{formatDuration(activity.duration)}</td>
                        <td>{formatBytes(activity.total_bytes)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AnalyticsDashboard;
