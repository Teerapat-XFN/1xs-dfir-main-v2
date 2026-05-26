import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import DOMPurify from 'dompurify';
import './NotebookManager.css';

const NotebookManager = () => {
  const { t } = useLanguage();
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

  // Configure DOMPurify to allow safe HTML tags
  const sanitizeConfig = {
    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'strong', 'em', 'u', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'pre', 'code', 'a', 'div', 'span'],
    ALLOWED_ATTR: ['href', 'title', 'class', 'id'],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'link', 'style'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover']
  };

  // Sanitize HTML content
  const sanitizeHTML = (html) => {
    if (!html) return '';
    return DOMPurify.sanitize(html, sanitizeConfig);
  };

  // State management
  const [notebooks, setNotebooks] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [selectedNotebook, setSelectedNotebook] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchInCells, setSearchInCells] = useState(false);

  // Create notebook form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newNotebook, setNewNotebook] = useState({
    name: '',
    description: '',
    type: 'global', // global, collection, hunt
    collaborators: ''
  });

  // Add cell form state
  const [showAddCellForm, setShowAddCellForm] = useState(false);
  const [newCell, setNewCell] = useState({
    type: 'markdown', // markdown or vql
    content: ''
  });

  // Delete confirmation modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null); // { type: 'notebook' | 'cell', id: string, name: string }

  // Load notebooks on mount
  useEffect(() => {
    loadNotebooks();
  }, []);

  const loadNotebooks = async () => {
    setIsLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks`);
      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setNotebooks(data.data || []);
        setSuccessMessage(`Loaded ${data.count} notebook(s)`);
        setTimeout(() => setSuccessMessage(''), 3000);
      } else {
        setError('Failed to load notebooks');
      }
    } catch (err) {
      console.error('Error loading notebooks:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const createNotebook = async () => {
    if (!newNotebook.name.trim()) {
      setError('Notebook name is required');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: newNotebook.name,
          description: newNotebook.description,
          notebook_type: newNotebook.type,
          collaborators: newNotebook.collaborators.split(',').map(c => c.trim()).filter(c => c)
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setSuccessMessage(`Notebook created: ${data.data.notebook_id}`);
        setShowCreateForm(false);
        setNewNotebook({ name: '', description: '', type: 'global', collaborators: '' });
        loadNotebooks();
      } else {
        setError(data.message || 'Failed to create notebook');
      }
    } catch (err) {
      console.error('Error creating notebook:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const viewNotebook = async (notebookId) => {
    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/get`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ notebook_id: notebookId }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setSelectedNotebook(data.data);
      } else {
        setError('Failed to load notebook');
      }
    } catch (err) {
      console.error('Error loading notebook:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const exportNotebook = async (notebookId) => {
    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/export`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ notebook_id: notebookId }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        // Download markdown file
        const blob = new Blob([data.data.markdown], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `notebook_${notebookId}_${new Date().toISOString().split('T')[0]}.md`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        setSuccessMessage('Notebook exported successfully');
        setTimeout(() => setSuccessMessage(''), 3000);
      } else {
        setError('Failed to export notebook');
      }
    } catch (err) {
      console.error('Error exporting notebook:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const searchNotebooks = async () => {
    if (!searchQuery.trim()) {
      loadNotebooks();
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: searchQuery,
          search_cells: searchInCells
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setNotebooks(data.data || []);
        setSuccessMessage(`Found ${data.count} matching notebook(s)`);
        setTimeout(() => setSuccessMessage(''), 3000);
      } else {
        setError('Search failed');
      }
    } catch (err) {
      console.error('Error searching notebooks:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const addCell = async () => {
    if (!selectedNotebook || !newCell.content.trim()) {
      setError('Cell content is required');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/add-cell`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          notebook_id: selectedNotebook.metadata.notebook_id,
          cell_type: newCell.type,
          content: newCell.content
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setSuccessMessage('Cell added successfully');
        setShowAddCellForm(false);
        setNewCell({ type: 'markdown', content: '' });
        // Reload notebook after a short delay to allow VQL execution
        setTimeout(() => {
          viewNotebook(selectedNotebook.metadata.notebook_id);
        }, 1000);
      } else {
        setError(data.message || 'Failed to add cell');
      }
    } catch (err) {
      console.error('Error adding cell:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const confirmDelete = (type, id, name = '') => {
    setDeleteTarget({ type, id, name });
    setShowDeleteModal(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;

    setShowDeleteModal(false);

    if (deleteTarget.type === 'cell') {
      await executeCellDeletion(deleteTarget.id);
    } else if (deleteTarget.type === 'notebook') {
      await executeNotebookDeletion(deleteTarget.id);
    }

    setDeleteTarget(null);
  };

  const handleDeleteCancel = () => {
    setShowDeleteModal(false);
    setDeleteTarget(null);
  };

  const executeCellDeletion = async (cellId) => {
    if (!selectedNotebook || !cellId) {
      setError('Invalid cell');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/delete-cell`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          notebook_id: selectedNotebook.metadata.notebook_id,
          cell_id: cellId
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setSuccessMessage('Cell deleted successfully');
        // Reload notebook to show updated list
        setTimeout(() => {
          viewNotebook(selectedNotebook.metadata.notebook_id);
        }, 500);
      } else {
        setError(data.message || 'Failed to delete cell');
      }
    } catch (err) {
      console.error('Error deleting cell:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const executeNotebookDeletion = async (notebookId) => {
    if (!notebookId) {
      setError('Invalid notebook');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_BASE_URL}/api/notebooks/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          notebook_id: notebookId
        }),
      });

      const data = await response.json();

      if (response.ok && data.status === 'success') {
        setSuccessMessage('Notebook deleted successfully');
        // Reload notebooks list
        setTimeout(() => {
          loadNotebooks();
        }, 500);
      } else {
        setError(data.message || 'Failed to delete notebook');
      }
    } catch (err) {
      console.error('Error deleting notebook:', err);
      setError(`Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const formatTimestamp = (timestamp) => {
    if (!timestamp) return 'N/A';
    return new Date(timestamp * 1000).toLocaleString();
  };

  return (
    <div className="notebook-manager">
      <div className="notebook-header">
        <h1>📓 Investigation Notebooks</h1>
        <p className="subtitle">
          Create, browse, and manage investigation notebooks
        </p>
      </div>

      <div style={{
        background: '#f8fafc', border: '1px solid #e2e8f0',
        borderRadius: 8, padding: '12px 16px', marginBottom: 20, fontSize: '0.85rem', color: '#64748b', lineHeight: 1.6,
      }}>
        <i className="fas fa-info-circle" style={{ marginRight: 6, color: '#94a3b8' }}></i>
        บันทึกขั้นตอนการสืบสวน หลักฐานที่พบ รัน VQL query วิเคราะห์ข้อมูลเพิ่มเติม และแชร์ผลการทำงานกับทีม
      </div>

      {/* Messages */}
      {error && (
        <div className="error-message">
          ❌ {error}
          <button onClick={() => setError('')}>×</button>
        </div>
      )}

      {successMessage && (
        <div className="success-message">
          ✅ {successMessage}
          <button onClick={() => setSuccessMessage('')}>×</button>
        </div>
      )}

      {/* Action Buttons */}
      <div className="action-bar">
        <button
          className="btn btn-primary"
          onClick={() => setShowCreateForm(!showCreateForm)}
          disabled={isLoading}
        >
          ➕ Create New Notebook
        </button>

        <button
          className="btn btn-secondary"
          onClick={loadNotebooks}
          disabled={isLoading}
        >
          🔄 Refresh
        </button>

        {selectedNotebook && (
          <button
            className="btn btn-secondary"
            onClick={() => setSelectedNotebook(null)}
          >
            ← Back to List
          </button>
        )}
      </div>

      {/* Create Notebook Form */}
      {showCreateForm && (
        <div className="create-form card">
          <h3>Create New Notebook</h3>

          <div className="form-group">
            <label>Notebook Name *</label>
            <input
              type="text"
              value={newNotebook.name}
              onChange={(e) => setNewNotebook({...newNotebook, name: e.target.value})}
              placeholder="e.g., Incident Response 2024-01"
              disabled={isLoading}
            />
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea
              value={newNotebook.description}
              onChange={(e) => setNewNotebook({...newNotebook, description: e.target.value})}
              placeholder="Investigation notes and documentation"
              rows="3"
              disabled={isLoading}
            />
          </div>

          <div className="form-group">
            <label>Notebook Type</label>
            <select
              value={newNotebook.type}
              onChange={(e) => setNewNotebook({...newNotebook, type: e.target.value})}
              disabled={isLoading}
            >
              <option value="global">Global Notebook (Shared)</option>
              <option value="collection">Collection Notebook</option>
              <option value="hunt">Hunt Notebook</option>
            </select>
          </div>

          <div className="form-group">
            <label>Collaborators (comma-separated emails)</label>
            <input
              type="text"
              value={newNotebook.collaborators}
              onChange={(e) => setNewNotebook({...newNotebook, collaborators: e.target.value})}
              placeholder="analyst@company.com, soc@company.com"
              disabled={isLoading}
            />
          </div>

          <div className="form-actions">
            <button
              className="btn btn-primary"
              onClick={createNotebook}
              disabled={isLoading}
            >
              {isLoading ? 'Creating...' : 'Create Notebook'}
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => setShowCreateForm(false)}
              disabled={isLoading}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Search Bar */}
      {!selectedNotebook && (
        <div className="search-bar card">
          <div className="search-input-group">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && searchNotebooks()}
              placeholder="Search notebooks by name or description..."
              disabled={isLoading}
            />
            <button
              className="btn btn-primary"
              onClick={searchNotebooks}
              disabled={isLoading}
            >
              🔍 Search
            </button>
          </div>

          <div className="search-options">
            <label>
              <input
                type="checkbox"
                checked={searchInCells}
                onChange={(e) => setSearchInCells(e.target.checked)}
                disabled={isLoading}
              />
              <span>Search in cell content</span>
            </label>
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <div className="loading">
          <div className="spinner"></div>
          <p>Loading...</p>
        </div>
      )}

      {/* Notebook List */}
      {!selectedNotebook && !isLoading && (
        <div className="notebooks-grid">
          {notebooks.length === 0 ? (
            <div className="empty-state">
              <p>📭 No notebooks found</p>
              <p className="hint">Create a new notebook or adjust your search</p>
            </div>
          ) : (
            notebooks.map((notebook) => (
              <div key={notebook.notebook_id} className="notebook-card card">
                <div className="notebook-header">
                  <h3>{notebook.name || 'Untitled Notebook'}</h3>
                  <span className="notebook-id">{notebook.notebook_id}</span>
                </div>

                <p className="notebook-description">
                  {notebook.description || 'No description'}
                </p>

                <div className="notebook-meta">
                  <div className="meta-item">
                    <span className="label">Created:</span>
                    <span className="value">{formatTimestamp(notebook.created_time)}</span>
                  </div>
                  <div className="meta-item">
                    <span className="label">Modified:</span>
                    <span className="value">{formatTimestamp(notebook.modified_time)}</span>
                  </div>
                </div>

                <div className="notebook-actions">
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => viewNotebook(notebook.notebook_id)}
                    disabled={isLoading}
                  >
                    📖 View
                  </button>
                  {/* Export button hidden — feature under maintenance */}
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      confirmDelete('notebook', notebook.notebook_id, notebook.name);
                    }}
                    disabled={isLoading}
                    title="Delete this notebook"
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Notebook Detail View */}
      {selectedNotebook && !isLoading && (
        <div className="notebook-detail">
          <div className="notebook-detail-header card">
            <h2>{selectedNotebook.metadata?.name || 'Untitled Notebook'}</h2>
            <p className="description">{selectedNotebook.metadata?.description}</p>

            <div className="metadata-grid">
              <div className="meta-item">
                <strong>Notebook ID:</strong> {selectedNotebook.metadata?.notebook_id}
              </div>
              <div className="meta-item">
                <strong>Created:</strong> {formatTimestamp(selectedNotebook.metadata?.created_time)}
              </div>
              <div className="meta-item">
                <strong>Modified:</strong> {formatTimestamp(selectedNotebook.metadata?.modified_time)}
              </div>
              <div className="meta-item">
                <strong>Cells:</strong> {selectedNotebook.cells?.length || 0}
              </div>
            </div>

            <div className="detail-actions">
              <button
                className="btn btn-primary"
                onClick={() => setShowAddCellForm(!showAddCellForm)}
              >
                ➕ Add Cell
              </button>
              {/* Export Markdown button hidden — feature under maintenance */}
            </div>
          </div>

          {/* Add Cell Form */}
          {showAddCellForm && (
            <div className="add-cell-form card">
              <h3>Add New Cell</h3>

              <div className="form-group">
                <label>Cell Type</label>
                <select
                  value={newCell.type}
                  onChange={(e) => setNewCell({...newCell, type: e.target.value})}
                  disabled={isLoading}
                >
                  <option value="markdown">📝 Markdown</option>
                  <option value="vql">🔍 VQL Query</option>
                </select>
              </div>

              <div className="form-group">
                <label>Content</label>
                <textarea
                  value={newCell.content}
                  onChange={(e) => setNewCell({...newCell, content: e.target.value})}
                  placeholder={newCell.type === 'markdown' ? '# Markdown content here...' : 'SELECT * FROM ...'}
                  rows="10"
                  disabled={isLoading}
                  className="code-textarea"
                />
              </div>

              <div className="form-actions">
                <button
                  className="btn btn-primary"
                  onClick={addCell}
                  disabled={isLoading}
                >
                  Add Cell
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowAddCellForm(false)}
                  disabled={isLoading}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Cells Display */}
          <div className="cells-container">
            <h3>Cells ({selectedNotebook.cells?.filter(cell => cell.input && cell.input.trim()).length || 0})</h3>

            {selectedNotebook.cells && selectedNotebook.cells.filter(cell => cell.input && cell.input.trim()).length > 0 ? (
              selectedNotebook.cells
                .filter(cell => cell.input && cell.input.trim()) // Filter out cells with empty input
                .map((cell, index) => (
                <div key={cell.cell_id || index} className={`cell card cell-${cell.type}`}>
                  <div className="cell-header">
                    <div className="cell-info">
                      <span className="cell-type">
                        {cell.type === 'markdown' ? '📝 Markdown' : '🔍 VQL'}
                      </span>
                      <span className="cell-id">{cell.cell_id}</span>
                      <span className="cell-timestamp">
                        {formatTimestamp(cell.timestamp)}
                      </span>
                    </div>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={() => confirmDelete('cell', cell.cell_id, `Cell ${cell.cell_id}`)}
                      disabled={isLoading}
                      title="Delete this cell"
                    >
                      🗑️ Delete
                    </button>
                  </div>

                  <div className="cell-content">
                    {cell.type === 'markdown' ? (
                      // Render markdown output as sanitized HTML
                      cell.output ? (
                        <div
                          className="markdown-rendered"
                          dangerouslySetInnerHTML={{ __html: sanitizeHTML(cell.output) }}
                        />
                      ) : (
                        <pre className="markdown-content">{cell.input}</pre>
                      )
                    ) : (
                      <>
                        <div className="vql-query">
                          <strong>Query:</strong>
                          <pre><code>{cell.input}</code></pre>
                        </div>
                        {cell.output && (
                          <div className="vql-output">
                            <strong>Results:</strong>
                            {/* Render sanitized HTML output from VQL */}
                            <div
                              className="vql-rendered"
                              dangerouslySetInnerHTML={{ __html: sanitizeHTML(cell.output) }}
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-state">
                <p>📭 No cells in this notebook</p>
                <p className="hint">Add your first cell to get started</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Info Panel - hidden */}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="modal-overlay" onClick={handleDeleteCancel}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>⚠️ Confirm Deletion</h3>
            </div>
            <div className="modal-body">
              <p>Are you sure you want to delete this {deleteTarget?.type}?</p>
              {deleteTarget?.name && (
                <div className="delete-target-info">
                  <strong>{deleteTarget.name}</strong>
                </div>
              )}
              <p className="warning-text">
                {deleteTarget?.type === 'notebook'
                  ? '⚠️ This will delete the notebook and all its cells. This action cannot be undone.'
                  : '⚠️ This will clear the cell content. This action cannot be undone.'}
              </p>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                onClick={handleDeleteCancel}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={handleDeleteConfirm}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotebookManager;
