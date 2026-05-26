import React, { useState, useEffect } from 'react';
import './CasesList.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8001';

const CasesList = ({ onCaseSelect }) => {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  // Priority colors
  const priorityColors = {
    low: '#10b981',
    medium: '#f59e0b',
    high: '#ef4444',
    critical: '#dc2626'
  };

  // Status colors
  const statusColors = {
    active: '#3b82f6',
    closed: '#6b7280',
    archived: '#9ca3af'
  };

  useEffect(() => {
    fetchCases();
  }, [statusFilter]);

  const fetchCases = async () => {
    try {
      setLoading(true);
      const url = statusFilter === 'all'
        ? `${API_BASE_URL}/api/cases`
        : `${API_BASE_URL}/api/cases?status=${statusFilter}`;

      const response = await fetch(url);
      const data = await response.json();

      if (data.cases) {
        setCases(data.cases);
      }
      setError(null);
    } catch (err) {
      console.error('Error fetching cases:', err);
      setError('Failed to load cases. Please check if the API server is running.');
    } finally {
      setLoading(false);
    }
  };

  const handleCaseClick = (caseId) => {
    if (onCaseSelect) {
      onCaseSelect(caseId);
    }
  };

  const handleCreateCase = () => {
    setShowCreateDialog(true);
  };

  const filteredCases = cases.filter(c => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      c.case_name?.toLowerCase().includes(query) ||
      c.description?.toLowerCase().includes(query) ||
      c.case_id?.toLowerCase().includes(query)
    );
  });

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getStatusBadge = (status) => {
    const color = statusColors[status] || '#6b7280';
    return (
      <span
        className="status-badge"
        style={{ backgroundColor: `${color}20`, color: color, borderColor: color }}
      >
        {status}
      </span>
    );
  };

  const getPriorityBadge = (priority) => {
    const color = priorityColors[priority] || '#6b7280';
    return (
      <span
        className="priority-badge"
        style={{ backgroundColor: `${color}20`, color: color, borderColor: color }}
      >
        {priority}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="cases-container">
        <div className="loading-spinner">
          <div className="spinner"></div>
          <p>Loading cases...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="cases-container">
      {/* Header */}
      <div className="cases-header">
        <div className="header-left">
          <h1>DFIR Cases</h1>
          <p className="subtitle">Manage your incident investigation cases</p>
        </div>
        <button className="create-case-btn" onClick={handleCreateCase}>
          <span className="btn-icon">+</span>
          New Case
        </button>
      </div>

      {/* Filters */}
      <div className="cases-filters">
        <div className="search-box">
          <input
            type="text"
            placeholder="Search cases..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <span className="search-icon">🔍</span>
        </div>

        <div className="status-filters">
          <button
            className={`filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            All
          </button>
          <button
            className={`filter-btn ${statusFilter === 'active' ? 'active' : ''}`}
            onClick={() => setStatusFilter('active')}
          >
            Active
          </button>
          <button
            className={`filter-btn ${statusFilter === 'closed' ? 'active' : ''}`}
            onClick={() => setStatusFilter('closed')}
          >
            Closed
          </button>
          <button
            className={`filter-btn ${statusFilter === 'archived' ? 'active' : ''}`}
            onClick={() => setStatusFilter('archived')}
          >
            Archived
          </button>
        </div>

        <div className="results-count">
          {filteredCases.length} {filteredCases.length === 1 ? 'case' : 'cases'}
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          {error}
          <button onClick={fetchCases} className="retry-btn">Retry</button>
        </div>
      )}

      {/* Cases Grid */}
      {filteredCases.length === 0 ? (
        <div className="no-cases">
          <div className="no-cases-icon">📁</div>
          <h3>No cases found</h3>
          <p>
            {searchQuery
              ? 'Try adjusting your search query'
              : 'Create your first case to start investigating'}
          </p>
          {!searchQuery && (
            <button className="create-case-btn" onClick={handleCreateCase}>
              Create First Case
            </button>
          )}
        </div>
      ) : (
        <div className="cases-grid">
          {filteredCases.map((caseItem) => (
            <div
              key={caseItem.case_id}
              className="case-card"
              onClick={() => handleCaseClick(caseItem.case_id)}
            >
              {/* Card Header */}
              <div className="case-card-header">
                <div className="case-badges">
                  {getStatusBadge(caseItem.status)}
                  {getPriorityBadge(caseItem.priority)}
                </div>
                <div className="case-id">{caseItem.case_id.substring(0, 8)}</div>
              </div>

              {/* Card Body */}
              <div className="case-card-body">
                <h3 className="case-name">{caseItem.case_name}</h3>
                {caseItem.description && (
                  <p className="case-description">
                    {caseItem.description.length > 120
                      ? `${caseItem.description.substring(0, 120)}...`
                      : caseItem.description}
                  </p>
                )}

                {/* Tags */}
                {caseItem.tags && caseItem.tags.length > 0 && (
                  <div className="case-tags">
                    {caseItem.tags.slice(0, 3).map((tag, idx) => (
                      <span key={idx} className="tag">{tag}</span>
                    ))}
                    {caseItem.tags.length > 3 && (
                      <span className="tag">+{caseItem.tags.length - 3}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Card Footer */}
              <div className="case-card-footer">
                <div className="case-stats">
                  <div className="stat">
                    <span className="stat-icon">🖥️</span>
                    <span className="stat-value">{caseItem.client_count || 0}</span>
                    <span className="stat-label">clients</span>
                  </div>
                  <div className="stat">
                    <span className="stat-icon">📊</span>
                    <span className="stat-value">{caseItem.tool_result_count || 0}</span>
                    <span className="stat-label">results</span>
                  </div>
                  <div className="stat">
                    <span className="stat-icon">⏰</span>
                    <span className="stat-value">{caseItem.timeline_event_count || 0}</span>
                    <span className="stat-label">events</span>
                  </div>
                </div>

                <div className="case-dates">
                  <div className="date-item">
                    <span className="date-label">Created:</span>
                    <span className="date-value">{formatDate(caseItem.created_at)}</span>
                  </div>
                  <div className="date-item">
                    <span className="date-label">Modified:</span>
                    <span className="date-value">{formatDate(caseItem.modified_at)}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Case Dialog */}
      {showCreateDialog && (
        <CreateCaseDialog
          onClose={() => setShowCreateDialog(false)}
          onSuccess={() => {
            setShowCreateDialog(false);
            fetchCases();
          }}
          onCaseSelect={onCaseSelect}
        />
      )}
    </div>
  );
};

// Create Case Dialog Component
const CreateCaseDialog = ({ onClose, onSuccess, onCaseSelect }) => {
  const [formData, setFormData] = useState({
    case_name: '',
    description: '',
    priority: 'medium',
    tags: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.case_name.trim()) {
      setError('Case name is required');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const tags = formData.tags
        .split(',')
        .map(t => t.trim())
        .filter(t => t.length > 0);

      const response = await fetch(`${API_BASE_URL}/api/cases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          case_name: formData.case_name,
          description: formData.description,
          priority: formData.priority,
          tags: tags.length > 0 ? tags : null
        })
      });

      const data = await response.json();

      if (data.success && data.case) {
        // Navigate to case detail page
        if (onCaseSelect) {
          onCaseSelect(data.case.case_id);
        }
        onSuccess();
      } else {
        setError('Failed to create case');
      }
    } catch (err) {
      console.error('Error creating case:', err);
      setError('Failed to create case. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-content" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <h2>Create New Case</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Case Name *</label>
            <input
              type="text"
              placeholder="e.g., Ransomware Attack - 2025-01-15"
              value={formData.case_name}
              onChange={(e) => setFormData({...formData, case_name: e.target.value})}
              required
            />
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea
              placeholder="Brief description of the incident..."
              rows="3"
              value={formData.description}
              onChange={(e) => setFormData({...formData, description: e.target.value})}
            />
          </div>

          <div className="form-group">
            <label>Priority</label>
            <select
              value={formData.priority}
              onChange={(e) => setFormData({...formData, priority: e.target.value})}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>

          <div className="form-group">
            <label>Tags</label>
            <input
              type="text"
              placeholder="e.g., ransomware, lateral-movement, phishing (comma-separated)"
              value={formData.tags}
              onChange={(e) => setFormData({...formData, tags: e.target.value})}
            />
            <small>Separate multiple tags with commas</small>
          </div>

          {error && (
            <div className="form-error">
              {error}
            </div>
          )}

          <div className="dialog-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Creating...' : 'Create Case'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CasesList;
