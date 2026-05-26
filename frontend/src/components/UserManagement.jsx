import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { authFetchJson } from '../utils/authFetch';
import './UserManagement.css';

const emptyForm = {
  username: '',
  password: '',
  confirmPassword: '',
  email: '',
  full_name: '',
  department: '',
  collection_scope: 'own_department',
  is_admin: false,
  is_active: true,
};

// ---- Password complexity rules (mirrors backend NIST SP 800-63B) ----
const PW_RULES = [
  { id: 'length', label: 'At least 8 characters', test: (pw) => pw.length >= 8 },
  { id: 'upper', label: 'Uppercase letter (A-Z)', test: (pw) => /[A-Z]/.test(pw) },
  { id: 'lower', label: 'Lowercase letter (a-z)', test: (pw) => /[a-z]/.test(pw) },
  { id: 'digit', label: 'Digit (0-9)', test: (pw) => /[0-9]/.test(pw) },
  { id: 'special', label: 'Special character (!@#$%^&* etc.)', test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

const usePasswordStrength = (password) =>
  useMemo(() => {
    const results = PW_RULES.map((r) => ({ ...r, passed: r.test(password) }));
    const passed = results.filter((r) => r.passed).length;
    const allPassed = passed === PW_RULES.length;
    let level = 'weak';
    if (passed >= 4) level = 'good';
    if (allPassed) level = 'strong';
    return { results, passed, allPassed, level };
  }, [password]);

const PasswordStrengthIndicator = ({ password }) => {
  const { results, passed, level } = usePasswordStrength(password);
  if (!password) return null;

  const pct = (passed / PW_RULES.length) * 100;

  return (
    <div className="pw-strength">
      <div className="pw-strength-bar">
        <div
          className={`pw-strength-fill pw-strength-${level}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <ul className="pw-strength-rules">
        {results.map((r) => (
          <li key={r.id} className={r.passed ? 'pw-rule-pass' : 'pw-rule-fail'}>
            {r.passed ? '✓' : '✗'} {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
};

const UserManagement = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(emptyForm);
  const [createError, setCreateError] = useState(null);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editError, setEditError] = useState(null);

  const [pwResetId, setPwResetId] = useState(null);
  const [pwResetValue, setPwResetValue] = useState('');

  // Organization dropdown
  const [organizations, setOrganizations] = useState([]);

  const isAdmin = !!currentUser?.is_admin;

  const createPwStrength = usePasswordStrength(createForm.password);
  const resetPwStrength = usePasswordStrength(pwResetValue);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await authFetchJson('/api/auth/users');
      setUsers(data || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOrganizations = useCallback(async () => {
    try {
      const data = await authFetchJson('/api/organizations');
      setOrganizations(data || []);
    } catch (e) {
      console.error('Failed to load organizations:', e);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      loadUsers();
      loadOrganizations();
    }
  }, [isAdmin, loadUsers, loadOrganizations]);

  if (!isAdmin) {
    return (
      <div className="user-mgmt-page">
        <h2>User Management</h2>
        <div className="user-mgmt-error">Admin privileges required.</div>
      </div>
    );
  }

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreateError(null);
    if (!createPwStrength.allPassed) {
      setCreateError('Password does not meet complexity requirements');
      return;
    }
    if (createForm.password !== createForm.confirmPassword) {
      setCreateError('Passwords do not match');
      return;
    }
    try {
      await authFetchJson('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      setShowCreate(false);
      setCreateForm(emptyForm);
      await loadUsers();
    } catch (err) {
      setCreateError(err.message);
    }
  };

  const startEdit = (u) => {
    setEditingId(u.id);
    setEditForm({
      email: u.email || '',
      full_name: u.full_name || '',
      department: u.department || '',
      collection_scope: u.collection_scope || 'own_department',
      is_admin: u.is_admin,
      is_active: u.is_active,
    });
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
    setEditError(null);
  };

  const saveEdit = async (id) => {
    setEditError(null);
    try {
      await authFetchJson(`/api/auth/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(editForm),
      });
      cancelEdit();
      await loadUsers();
    } catch (err) {
      setEditError(err.message);
    }
  };

  const handleDelete = async (id, username) => {
    if (!window.confirm(`Delete user "${username}"? This cannot be undone.`)) return;
    try {
      await authFetchJson(`/api/auth/users/${id}`, { method: 'DELETE' });
      await loadUsers();
    } catch (err) {
      alert(`Failed to delete: ${err.message}`);
    }
  };

  const submitPasswordReset = async (id) => {
    if (!resetPwStrength.allPassed) {
      alert('Password does not meet complexity requirements');
      return;
    }
    try {
      await authFetchJson(`/api/auth/users/${id}/password`, {
        method: 'PUT',
        body: JSON.stringify({ new_password: pwResetValue }),
      });
      setPwResetId(null);
      setPwResetValue('');
      alert('Password updated');
    } catch (err) {
      alert(`Failed: ${err.message}`);
    }
  };

  const closeCreateModal = () => {
    setShowCreate(false);
    setCreateForm(emptyForm);
    setCreateError(null);
  };

  return (
    <div className="user-mgmt-page">
      <div className="user-mgmt-header">
        <h2>User Management</h2>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>
          + Add User
        </button>
      </div>

      {error && <div className="user-mgmt-error">{error}</div>}
      {loading && <div className="user-mgmt-loading">Loading...</div>}

      {/* ---- Create User Modal ---- */}
      {showCreate && (
        <div className="user-mgmt-modal-overlay create-user-overlay" onClick={closeCreateModal}>
          <div className="user-mgmt-modal create-user-modal" onClick={(e) => e.stopPropagation()}>
            <div className="create-user-header">
              <div className="create-user-title">
                <span className="create-user-icon" aria-hidden="true">
                  <i className="fas fa-user-plus" />
                </span>
                <div>
                  <h3>Create User</h3>
                  <p>เพิ่มบัญชีผู้ใช้ใหม่และกำหนดสิทธิ์การเข้าใช้งาน</p>
                </div>
              </div>
              <button type="button" className="create-user-close" aria-label="Close create user dialog" onClick={closeCreateModal}>
                <i className="fas fa-times" />
              </button>
            </div>

            <form className="create-user-form" onSubmit={handleCreate}>
              <div className="create-user-section">
                <div className="create-user-section-title">
                  <span>Account</span>
                  <small>Required login information</small>
                </div>
                <div className="create-user-grid">
                  <label className="create-user-field">
                    <span>Username <span className="required-mark">*</span></span>
                    <div className="create-user-input">
                      <i className="fas fa-user" aria-hidden="true" />
                      <input
                        type="text" required minLength={3}
                        autoFocus
                        placeholder="min 3 characters"
                        value={createForm.username}
                        onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                      />
                    </div>
                  </label>
                  <label className="create-user-field">
                    <span>Department</span>
                    <div className="create-user-input">
                      <i className="fas fa-building" aria-hidden="true" />
                      <select
                        value={createForm.department}
                        onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                      >
                        <option value="">-- Select Department --</option>
                        {organizations.map((o) => (
                          <option key={o.id} value={o.name}>{o.name}</option>
                        ))}
                      </select>
                    </div>
                  </label>
                </div>
              </div>

              <div className="create-user-section">
                <div className="create-user-section-title">
                  <span>Profile</span>
                  <small>Optional contact details</small>
                </div>
                <div className="create-user-grid">
                  <label className="create-user-field">
                    <span>Full Name</span>
                    <div className="create-user-input">
                      <i className="fas fa-id-card" aria-hidden="true" />
                      <input
                        type="text"
                        placeholder="optional"
                        value={createForm.full_name}
                        onChange={(e) => setCreateForm({ ...createForm, full_name: e.target.value })}
                      />
                    </div>
                  </label>
                  <label className="create-user-field">
                    <span>Email</span>
                    <div className="create-user-input">
                      <i className="fas fa-envelope" aria-hidden="true" />
                      <input
                        type="email"
                        placeholder="optional"
                        value={createForm.email}
                        onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      />
                    </div>
                  </label>
                </div>
              </div>

              <div className="create-user-section">
                <div className="create-user-section-title">
                  <span>Password</span>
                  <small>Must meet complexity requirements</small>
                </div>
                <div className="create-user-grid">
                  <label className="create-user-field">
                    <span>Password <span className="required-mark">*</span></span>
                    <div className="create-user-input">
                      <i className="fas fa-lock" aria-hidden="true" />
                      <input
                        type="password" required
                        placeholder="min 8 characters"
                        value={createForm.password}
                        onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                      />
                    </div>
                    <PasswordStrengthIndicator password={createForm.password} />
                  </label>
                  <label className="create-user-field">
                    <span>Confirm Password <span className="required-mark">*</span></span>
                    <div className="create-user-input">
                      <i className="fas fa-key" aria-hidden="true" />
                      <input
                        type="password" required
                        placeholder="re-enter password"
                        value={createForm.confirmPassword}
                        onChange={(e) => setCreateForm({ ...createForm, confirmPassword: e.target.value })}
                      />
                    </div>
                    {createForm.confirmPassword && createForm.password !== createForm.confirmPassword && (
                      <span className="pw-mismatch">Passwords do not match</span>
                    )}
                    {createForm.confirmPassword && createForm.password === createForm.confirmPassword && (
                      <span className="pw-match">Passwords match</span>
                    )}
                  </label>
                </div>
              </div>

              <div className="create-user-section">
                <div className="create-user-section-title">
                  <span>Access</span>
                  <small>Choose role and account status</small>
                </div>
                <div className="create-user-options">
                  <label className={`create-user-option ${createForm.is_admin ? 'selected' : ''}`}>
                    <input
                      type="checkbox"
                      checked={createForm.is_admin}
                      onChange={(e) => setCreateForm({ ...createForm, is_admin: e.target.checked })}
                    />
                    <span className="create-user-option-icon"><i className="fas fa-shield-alt" /></span>
                    <span>
                      <strong>Admin</strong>
                      <small>Can manage users and settings</small>
                    </span>
                  </label>
                  <label className={`create-user-option ${createForm.is_active ? 'selected' : ''}`}>
                    <input
                      type="checkbox"
                      checked={createForm.is_active}
                      onChange={(e) => setCreateForm({ ...createForm, is_active: e.target.checked })}
                    />
                    <span className="create-user-option-icon"><i className="fas fa-check-circle" /></span>
                    <span>
                      <strong>Active</strong>
                      <small>Allow this user to sign in</small>
                    </span>
                  </label>
                </div>
                <div className="create-user-scope">
                  <label className="create-user-field">
                    <span>Collection Visibility</span>
                    <div className="create-user-input">
                      <i className="fas fa-eye" aria-hidden="true" />
                      <select
                        value={createForm.collection_scope}
                        onChange={(e) => setCreateForm({ ...createForm, collection_scope: e.target.value })}
                      >
                        <option value="own_department">Own organization only</option>
                        <option value="all_departments">All organizations</option>
                      </select>
                    </div>
                  </label>
                  <p>
                    Controls Evidence Collection and Import Collection history visibility only.
                    This does not grant user-management privileges.
                  </p>
                </div>
              </div>
              {createError && <div className="user-mgmt-error">{createError}</div>}
              <div className="user-mgmt-modal-actions create-user-actions">
                <button type="button" onClick={closeCreateModal}>Cancel</button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!createPwStrength.allPassed || !createForm.username || createForm.username.length < 3 || createForm.password !== createForm.confirmPassword}
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---- Users Table ---- */}
      <table className="user-mgmt-table">
        <thead>
          <tr>
            <th>Username</th>
            <th>Email</th>
            <th>Full Name</th>
            <th>Department</th>
            <th>Collection Visibility</th>
            <th>Admin</th>
            <th>Active</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const isEditing = editingId === u.id;
            const isSelf = u.id === currentUser?.id;
            return (
              <tr key={u.id}>
                <td><strong>{u.username}</strong>{isSelf && <span className="badge-self">you</span>}</td>
                <td>
                  {isEditing ? (
                    <input
                      type="email"
                      value={editForm.email || ''}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    />
                  ) : (u.email || '—')}
                </td>
                <td>
                  {isEditing ? (
                    <input
                      type="text"
                      value={editForm.full_name || ''}
                      onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                    />
                  ) : (u.full_name || '—')}
                </td>
                <td>
                  {isEditing ? (
                    <select
                      value={editForm.department || ''}
                      onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    >
                      <option value="">-- Select --</option>
                      {organizations.map((o) => (
                        <option key={o.id} value={o.name}>{o.name}</option>
                      ))}
                    </select>
                  ) : (u.department || '—')}
                </td>
                <td>
                  {isEditing ? (
                    <select
                      value={editForm.collection_scope || 'own_department'}
                      onChange={(e) => setEditForm({ ...editForm, collection_scope: e.target.value })}
                    >
                      <option value="own_department">Own organization only</option>
                      <option value="all_departments">All organizations</option>
                    </select>
                  ) : (
                    <span className={`collection-scope-badge ${(u.collection_scope || 'own_department') === 'all_departments' ? 'all' : 'own'}`}>
                      {(u.collection_scope || 'own_department') === 'all_departments' ? 'All organizations' : 'Own organization'}
                    </span>
                  )}
                </td>
                <td>
                  {isEditing ? (
                    <input
                      type="checkbox"
                      checked={!!editForm.is_admin}
                      disabled={isSelf}
                      onChange={(e) => setEditForm({ ...editForm, is_admin: e.target.checked })}
                    />
                  ) : (u.is_admin ? '✓' : '')}
                </td>
                <td>
                  {isEditing ? (
                    <input
                      type="checkbox"
                      checked={!!editForm.is_active}
                      disabled={isSelf}
                      onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                    />
                  ) : (u.is_active ? '✓' : '✗')}
                </td>
                <td>{u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}</td>
                <td>
                  {isEditing ? (
                    <>
                      <button onClick={() => saveEdit(u.id)} className="btn-primary btn-sm">Save</button>
                      <button onClick={cancelEdit} className="btn-sm">Cancel</button>
                      {editError && <div className="user-mgmt-error">{editError}</div>}
                    </>
                  ) : (
                    <>
                      <button onClick={() => startEdit(u)} className="btn-sm" style={{ background: '#3b82f6', color: '#fff', border: 'none' }}>Edit</button>
                      <button onClick={() => { setPwResetId(u.id); setPwResetValue(''); }} className="btn-sm" style={{ background: '#f59e0b', color: '#fff', border: 'none' }}>Reset Password</button>
                      {!isSelf && (
                        <button onClick={() => handleDelete(u.id, u.username)} className="btn-sm btn-danger">Delete</button>
                      )}
                    </>
                  )}
                  {pwResetId === u.id && (
                    <div className="pw-reset-row">
                      <div style={{ width: '100%' }}>
                        <input
                          type="password"
                          placeholder="New password"
                          value={pwResetValue}
                          onChange={(e) => setPwResetValue(e.target.value)}
                          style={{ width: '100%', marginBottom: '0.25rem' }}
                        />
                        <PasswordStrengthIndicator password={pwResetValue} />
                      </div>
                      <button
                        onClick={() => submitPasswordReset(u.id)}
                        className="btn-primary btn-sm"
                        disabled={!resetPwStrength.allPassed}
                      >
                        Set
                      </button>
                      <button onClick={() => { setPwResetId(null); setPwResetValue(''); }} className="btn-sm">Cancel</button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default UserManagement;
