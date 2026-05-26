import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { authFetchJson } from '../utils/authFetch';
import './UserManagement.css';
import './OrganizationManagement.css';

const OrganizationManagement = () => {
  const { user: currentUser } = useAuth();
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showAddOrg, setShowAddOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');

  const isAdmin = !!currentUser?.is_admin;

  const loadOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await authFetchJson('/api/organizations');
      setOrganizations(data || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) loadOrganizations();
  }, [isAdmin, loadOrganizations]);

  if (!isAdmin) {
    return (
      <div className="user-mgmt-page">
        <h2>Organization Management</h2>
        <div className="user-mgmt-error">Admin privileges required.</div>
      </div>
    );
  }

  const handleAddOrg = async (e) => {
    e?.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      await authFetchJson('/api/organizations', {
        method: 'POST',
        body: JSON.stringify({ name: newOrgName.trim() }),
      });
      setNewOrgName('');
      setShowAddOrg(false);
      await loadOrganizations();
    } catch (err) {
      alert(`Failed to add organization: ${err.message}`);
    }
  };

  const handleDeleteOrg = async (orgId, orgName) => {
    if (!window.confirm(`ลบหน่วยงาน "${orgName}" ออกจากรายการ?`)) return;
    try {
      await authFetchJson(`/api/organizations/${orgId}`, { method: 'DELETE' });
      await loadOrganizations();
    } catch (err) {
      alert(`Failed to delete: ${err.message}`);
    }
  };

  return (
    <div className="user-mgmt-page">
      <div className="user-mgmt-header">
        <h2>Organization Management</h2>
        <button className="btn-primary" onClick={() => setShowAddOrg(true)}>
          + Add Organization
        </button>
      </div>

      {error && <div className="user-mgmt-error">{error}</div>}
      {loading && <div className="user-mgmt-loading">Loading...</div>}

      {showAddOrg && (
        <div className="user-mgmt-modal-overlay org-modal-overlay" onClick={() => setShowAddOrg(false)}>
          <div className="user-mgmt-modal org-add-modal" onClick={(e) => e.stopPropagation()}>
            <div className="org-modal-header">
              <div className="org-modal-title-group">
                <span className="org-modal-icon" aria-hidden="true">
                  <i className="fas fa-building" />
                </span>
                <div>
                  <h3>Add Organization</h3>
                  <p>เพิ่มหน่วยงานใหม่สำหรับเลือกใช้งานในระบบ</p>
                </div>
              </div>
              <button
                type="button"
                className="org-modal-close"
                aria-label="Close add organization dialog"
                onClick={() => { setShowAddOrg(false); setNewOrgName(''); }}
              >
                <i className="fas fa-times" />
              </button>
            </div>

            <form className="org-add-form" onSubmit={handleAddOrg}>
              <label className="org-field">
                <span>Organization Name <span className="required-mark">*</span></span>
                <div className="org-input-shell">
                  <i className="fas fa-sitemap" aria-hidden="true" />
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="เช่น Digital Forensics Division"
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                  />
                </div>
                <small>ใช้ชื่อที่กระชับและสื่อความหมาย เพื่อให้ค้นหาและเลือกหน่วยงานได้ง่าย</small>
              </label>

              <div className="user-mgmt-modal-actions org-modal-actions">
                <button type="button" onClick={() => { setShowAddOrg(false); setNewOrgName(''); }}>Cancel</button>
                <button className="btn-primary" type="submit" disabled={!newOrgName.trim()}>
                  Add Organization
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <table className="user-mgmt-table">
        <thead>
          <tr>
            <th>Organization Name</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {organizations.map((o) => (
            <tr key={o.id}>
              <td>{o.name}</td>
              <td>{o.created_at ? new Date(o.created_at).toLocaleDateString() : '—'}</td>
              <td>
                <button
                  onClick={() => handleDeleteOrg(o.id, o.name)}
                  className="btn-sm btn-danger"
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
          {organizations.length === 0 && (
            <tr><td colSpan={3} style={{ textAlign: 'center', color: '#94a3b8' }}>No organizations</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default OrganizationManagement;
