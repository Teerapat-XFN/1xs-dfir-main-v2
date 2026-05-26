import React, { useState, useEffect } from 'react';
import './CaseDetail.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8001';

const CaseDetail = ({ caseId, onBack }) => {

  const [caseData, setCaseData] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [toolResults, setToolResults] = useState([]);
  const [notes, setNotes] = useState([]);
  const [statistics, setStatistics] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');

  const [showAddClientDialog, setShowAddClientDialog] = useState(false);
  const [showAddNoteDialog, setShowAddNoteDialog] = useState(false);

  useEffect(() => {
    if (caseId) {
      fetchCaseData();
    }
  }, [caseId]);

  const fetchCaseData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch case details
      const caseResponse = await fetch(`${API_BASE_URL}/api/cases/${caseId}`);
      const caseData = await caseResponse.json();

      if (caseData.case) {
        setCaseData(caseData.case);
      }

      // Fetch timeline
      const timelineResponse = await fetch(`${API_BASE_URL}/api/cases/${caseId}/timeline`);
      const timelineData = await timelineResponse.json();
      setTimeline(timelineData.timeline || []);

      // Fetch tool results
      const resultsResponse = await fetch(`${API_BASE_URL}/api/cases/${caseId}/tool-results`);
      const resultsData = await resultsResponse.json();
      setToolResults(resultsData.results || []);

      // Fetch notes
      const notesResponse = await fetch(`${API_BASE_URL}/api/cases/${caseId}/notes`);
      const notesData = await notesResponse.json();
      setNotes(notesData.notes || []);

      // Fetch statistics
      const statsResponse = await fetch(`${API_BASE_URL}/api/cases/${caseId}/statistics`);
      const statsData = await statsResponse.json();
      setStatistics(statsData.statistics || {});

    } catch (err) {
      console.error('Error fetching case data:', err);
      setError('Failed to load case data');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (newStatus) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/cases/${caseId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });

      if (response.ok) {
        fetchCaseData();
      }
    } catch (err) {
      console.error('Error updating status:', err);
    }
  };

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

  if (loading) {
    return (
      <div className="case-detail-container">
        <div className="loading-spinner">
          <div className="spinner"></div>
          <p>Loading case...</p>
        </div>
      </div>
    );
  }

  if (error || !caseData) {
    return (
      <div className="case-detail-container">
        <div className="error-state">
          <span className="error-icon">⚠️</span>
          <h2>Case Not Found</h2>
          <p>{error || 'The case you are looking for does not exist.'}</p>
          <button onClick={() => navigate('/cases')}>Back to Cases</button>
        </div>
      </div>
    );
  }

  return (
    <div className="case-detail-container">
      {/* Header */}
      <div className="case-detail-header">
        <button className="back-btn" onClick={onBack}>
          ← Back to Cases
        </button>

        <div className="header-content">
          <div className="header-left">
            <h1>{caseData.case_name}</h1>
            <div className="case-meta">
              <span className="case-id-badge">{caseData.case_id}</span>
              <span className={`status-badge status-${caseData.status}`}>
                {caseData.status}
              </span>
              <span className={`priority-badge priority-${caseData.priority}`}>
                {caseData.priority}
              </span>
            </div>
          </div>

          <div className="header-actions">
            <select
              value={caseData.status}
              onChange={(e) => handleUpdateStatus(e.target.value)}
              className="status-select"
            >
              <option value="active">Active</option>
              <option value="closed">Closed</option>
              <option value="archived">Archived</option>
            </select>

            <button className="action-btn" onClick={() => setShowAddClientDialog(true)}>
              + Add Client
            </button>
          </div>
        </div>
      </div>

      {/* Description */}
      {caseData.description && (
        <div className="case-description-box">
          <p>{caseData.description}</p>
        </div>
      )}

      {/* Stats Cards */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">🖥️</div>
          <div className="stat-content">
            <div className="stat-value">{caseData.clients?.length || 0}</div>
            <div className="stat-label">Clients</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-content">
            <div className="stat-value">{statistics?.tool_result_count || 0}</div>
            <div className="stat-label">Tool Results</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">⏰</div>
          <div className="stat-content">
            <div className="stat-value">{statistics?.timeline_event_count || 0}</div>
            <div className="stat-label">Timeline Events</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">📝</div>
          <div className="stat-content">
            <div className="stat-value">{notes.length}</div>
            <div className="stat-label">Notes</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-container">
        <div className="tabs-header">
          <button
            className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            className={`tab-btn ${activeTab === 'clients' ? 'active' : ''}`}
            onClick={() => setActiveTab('clients')}
          >
            Clients ({caseData.clients?.length || 0})
          </button>
          <button
            className={`tab-btn ${activeTab === 'timeline' ? 'active' : ''}`}
            onClick={() => setActiveTab('timeline')}
          >
            Timeline ({timeline.length})
          </button>
          <button
            className={`tab-btn ${activeTab === 'results' ? 'active' : ''}`}
            onClick={() => setActiveTab('results')}
          >
            Tool Results ({toolResults.length})
          </button>
          <button
            className={`tab-btn ${activeTab === 'notes' ? 'active' : ''}`}
            onClick={() => setActiveTab('notes')}
          >
            Notes ({notes.length})
          </button>
        </div>

        <div className="tabs-content">
          {activeTab === 'overview' && (
            <OverviewTab
              caseData={caseData}
              statistics={statistics}
              formatDate={formatDate}
            />
          )}

          {activeTab === 'clients' && (
            <ClientsTab
              clients={caseData.clients || []}
              caseId={caseId}
              onAddClient={() => setShowAddClientDialog(true)}
            />
          )}

          {activeTab === 'timeline' && (
            <TimelineTab
              timeline={timeline}
              formatDate={formatDate}
            />
          )}

          {activeTab === 'results' && (
            <ResultsTab
              results={toolResults}
              formatDate={formatDate}
            />
          )}

          {activeTab === 'notes' && (
            <NotesTab
              notes={notes}
              caseId={caseId}
              formatDate={formatDate}
              onAddNote={() => setShowAddNoteDialog(true)}
              onRefresh={fetchCaseData}
            />
          )}
        </div>
      </div>

      {/* Add Client Dialog */}
      {showAddClientDialog && (
        <AddClientDialog
          caseId={caseId}
          onClose={() => setShowAddClientDialog(false)}
          onSuccess={() => {
            setShowAddClientDialog(false);
            fetchCaseData();
          }}
        />
      )}

      {/* Add Note Dialog */}
      {showAddNoteDialog && (
        <AddNoteDialog
          caseId={caseId}
          onClose={() => setShowAddNoteDialog(false)}
          onSuccess={() => {
            setShowAddNoteDialog(false);
            fetchCaseData();
          }}
        />
      )}
    </div>
  );
};

// Overview Tab
const OverviewTab = ({ caseData, statistics, formatDate }) => (
  <div className="overview-tab">
    <div className="info-section">
      <h3>Case Information</h3>
      <div className="info-grid">
        <div className="info-item">
          <span className="info-label">Case ID:</span>
          <span className="info-value">{caseData.case_id}</span>
        </div>
        <div className="info-item">
          <span className="info-label">Status:</span>
          <span className="info-value">{caseData.status}</span>
        </div>
        <div className="info-item">
          <span className="info-label">Priority:</span>
          <span className="info-value">{caseData.priority}</span>
        </div>
        <div className="info-item">
          <span className="info-label">Created:</span>
          <span className="info-value">{formatDate(caseData.created_at)}</span>
        </div>
        <div className="info-item">
          <span className="info-label">Last Modified:</span>
          <span className="info-value">{formatDate(caseData.modified_at)}</span>
        </div>
        {caseData.closed_at && (
          <div className="info-item">
            <span className="info-label">Closed:</span>
            <span className="info-value">{formatDate(caseData.closed_at)}</span>
          </div>
        )}
      </div>
    </div>

    {caseData.tags && caseData.tags.length > 0 && (
      <div className="info-section">
        <h3>Tags</h3>
        <div className="tags-list">
          {caseData.tags.map((tag, idx) => (
            <span key={idx} className="tag">{tag}</span>
          ))}
        </div>
      </div>
    )}

    {statistics && (
      <div className="info-section">
        <h3>Event Type Distribution</h3>
        <div className="distribution-list">
          {statistics.event_type_distribution?.map((item, idx) => (
            <div key={idx} className="distribution-item">
              <span className="dist-label">{item.event_type}</span>
              <span className="dist-value">{item.count}</span>
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
);

// Clients Tab
const ClientsTab = ({ clients, caseId, onAddClient }) => {
  if (!clients || clients.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🖥️</div>
        <h3>No Clients Added</h3>
        <p>Add clients to this case to start analysis</p>
        <button className="add-btn" onClick={onAddClient}>Add First Client</button>
      </div>
    );
  }

  return (
    <div className="clients-tab">
      <div className="clients-list">
        {clients.map((client, idx) => (
          <div key={idx} className="client-card">
            <div className="client-header">
              <h4>{client.client_name || client.client_id}</h4>
              <span className="client-id">{client.client_id}</span>
            </div>

            {client.client_info && (
              <div className="client-info">
                <div className="info-row">
                  <span className="label">OS:</span>
                  <span>{client.client_info.os || 'N/A'}</span>
                </div>
                <div className="info-row">
                  <span className="label">Hostname:</span>
                  <span>{client.client_info.hostname || 'N/A'}</span>
                </div>
              </div>
            )}

            {client.tools_selected && client.tools_selected.length > 0 && (
              <div className="tools-section">
                <span className="section-label">Tools Used:</span>
                <div className="tools-tags">
                  {client.tools_selected.map((tool, tidx) => (
                    <span key={tidx} className="tool-tag">{tool}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="client-footer">
              <span className="added-date">Added: {new Date(client.added_at).toLocaleDateString()}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// Timeline Tab
const TimelineTab = ({ timeline, formatDate }) => {
  if (!timeline || timeline.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">⏰</div>
        <h3>No Timeline Events</h3>
        <p>Timeline events will appear here once you add analysis results</p>
      </div>
    );
  }

  return (
    <div className="timeline-tab">
      <div className="timeline-list">
        {timeline.map((event, idx) => (
          <div key={idx} className="timeline-event">
            <div className="event-icon">{event.icon || '📄'}</div>
            <div className="event-content">
              <div className="event-header">
                <h4>{event.title}</h4>
                <span className={`event-priority priority-${event.priority}`}>
                  {event.priority}
                </span>
              </div>
              <p className="event-description">{event.description}</p>
              <div className="event-meta">
                <span className="event-tool">{event.tool_name}</span>
                <span className="event-client">{event.client_name || event.client_id}</span>
                <span className="event-time">{formatDate(event.event_timestamp)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// Results Tab
const ResultsTab = ({ results, formatDate }) => {
  if (!results || results.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📊</div>
        <h3>No Tool Results</h3>
        <p>Tool analysis results will appear here</p>
      </div>
    );
  }

  return (
    <div className="results-tab">
      <div className="results-list">
        {results.map((result, idx) => (
          <div key={idx} className="result-card">
            <div className="result-header">
              <h4>{result.tool_name}</h4>
              <span className="result-status">{result.status}</span>
            </div>
            <div className="result-info">
              <span>Client: {result.client_id}</span>
              <span>Rows: {result.row_count}</span>
              <span>Executed: {formatDate(result.executed_at)}</span>
            </div>
            {result.results_summary && (
              <p className="result-summary">{result.results_summary}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// Notes Tab
const NotesTab = ({ notes, caseId, formatDate, onAddNote, onRefresh }) => {
  if (!notes || notes.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📝</div>
        <h3>No Notes</h3>
        <p>Add notes to document your investigation</p>
        <button className="add-btn" onClick={onAddNote}>Add First Note</button>
      </div>
    );
  }

  return (
    <div className="notes-tab">
      <button className="add-note-btn" onClick={onAddNote}>+ Add Note</button>
      <div className="notes-list">
        {notes.map((note, idx) => (
          <div key={idx} className="note-card">
            <div className="note-header">
              <span className={`note-type ${note.note_type}`}>{note.note_type}</span>
              <span className="note-date">{formatDate(note.created_at)}</span>
            </div>
            <p className="note-text">{note.note_text}</p>
            {note.author && (
              <div className="note-footer">
                <span className="note-author">By: {note.author}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

// Add Client Dialog
const AddClientDialog = ({ caseId, onClose, onSuccess }) => {
  const [clientId, setClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!clientId.trim()) {
      setError('Client ID is required');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`${API_BASE_URL}/api/cases/${caseId}/clients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_name: clientName
        })
      });

      if (response.ok) {
        onSuccess();
      } else {
        setError('Failed to add client');
      }
    } catch (err) {
      setError('Failed to add client');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-content" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <h2>Add Client to Case</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Client ID *</label>
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="C.abc123..."
              required
            />
          </div>

          <div className="form-group">
            <label>Client Name (Optional)</label>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="DESKTOP-001"
            />
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="dialog-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Adding...' : 'Add Client'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// Add Note Dialog
const AddNoteDialog = ({ caseId, onClose, onSuccess }) => {
  const [noteText, setNoteText] = useState('');
  const [noteType, setNoteType] = useState('general');
  const [author, setAuthor] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!noteText.trim()) {
      setError('Note text is required');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const response = await fetch(`${API_BASE_URL}/api/cases/${caseId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note_text: noteText,
          note_type: noteType,
          author: author
        })
      });

      if (response.ok) {
        onSuccess();
      } else {
        setError('Failed to add note');
      }
    } catch (err) {
      setError('Failed to add note');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-content" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <h2>Add Note</h2>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Note Type</label>
            <select value={noteType} onChange={(e) => setNoteType(e.target.value)}>
              <option value="general">General</option>
              <option value="observation">Observation</option>
              <option value="hypothesis">Hypothesis</option>
              <option value="conclusion">Conclusion</option>
            </select>
          </div>

          <div className="form-group">
            <label>Note *</label>
            <textarea
              rows="5"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Enter your investigation notes..."
              required
            />
          </div>

          <div className="form-group">
            <label>Author (Optional)</label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Your name"
            />
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="dialog-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Adding...' : 'Add Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CaseDetail;
