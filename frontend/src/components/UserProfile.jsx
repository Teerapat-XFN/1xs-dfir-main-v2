import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { authFetchJson } from '../utils/authFetch';
import { toast } from 'react-toastify';
import './UserProfile.css';

const UserProfile = () => {
  const { user, setUser } = useAuth();
  const [profile, setProfile] = useState({ email: '', full_name: '', department: '' });
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [saving, setSaving] = useState(false);
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    if (user) {
      setProfile({
        email: user.email || '',
        full_name: user.full_name || '',
        department: user.department || '',
      });
    }
  }, [user]);

  // --- SHA-256 prehash (same as Login) ---
  const sha256Hash = async (text) => {
    if (window.crypto?.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return 'sha256:' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    return text; // fallback: send plain (server handles both)
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await authFetchJson('/api/auth/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          email: profile.email,
          full_name: profile.full_name,
        }),
      });
      // Update auth context with new user data
      const updatedUser = { ...user, ...updated };
      setUser(updatedUser);
      localStorage.setItem('dfir_auth_user', JSON.stringify(updatedUser));
      toast.success('Profile updated successfully');
    } catch (err) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (!pwValid) {
      toast.error('Password does not meet complexity requirements');
      return;
    }
    if (!pwMatch) {
      toast.error('New passwords do not match');
      return;
    }
    setChangingPw(true);
    try {
      const hashedCurrent = await sha256Hash(passwords.current_password);
      const hashedNew = await sha256Hash(passwords.new_password);
      await authFetchJson('/api/auth/me/password', {
        method: 'PUT',
        body: JSON.stringify({
          current_password: hashedCurrent,
          new_password: hashedNew,
        }),
      });
      setPasswords({ current_password: '', new_password: '', confirm_password: '' });
      toast.success('Password changed successfully');
    } catch (err) {
      toast.error(err.message || 'Failed to change password');
    } finally {
      setChangingPw(false);
    }
  };

  // Password complexity validation (NIST SP 800-63B)
  const pwRules = [
    { label: 'At least 8 characters', test: (pw) => pw.length >= 8 },
    { label: 'Uppercase letter (A-Z)', test: (pw) => /[A-Z]/.test(pw) },
    { label: 'Lowercase letter (a-z)', test: (pw) => /[a-z]/.test(pw) },
    { label: 'Digit (0-9)', test: (pw) => /[0-9]/.test(pw) },
    { label: 'Special character (!@#$%^&*)', test: (pw) => /[^A-Za-z0-9]/.test(pw) },
  ];
  const pwValid = passwords.new_password && pwRules.every(r => r.test(passwords.new_password));
  const pwMatch = passwords.new_password && passwords.new_password === passwords.confirm_password;
  const passedRuleCount = passwords.new_password ? pwRules.filter(r => r.test(passwords.new_password)).length : 0;
  const passwordStrength = passedRuleCount === pwRules.length ? 'strong' : passedRuleCount >= 4 ? 'good' : 'weak';
  const passwordStrengthLabel = passwordStrength === 'strong' ? 'Strong' : passwordStrength === 'good' ? 'Good' : 'Weak';

  const avatarLetter = (user?.username || 'U').charAt(0).toUpperCase();

  return (
    <div className="profile-page">
      <section className="profile-hero">
        <div className="profile-hero-main">
          <div className="profile-avatar" aria-hidden="true">{avatarLetter}</div>
          <div className="profile-identity">
            <div className="profile-eyebrow">User Settings</div>
            <h2>{user?.full_name || user?.username}</h2>
            <div className="profile-meta">
              <span><i className="fas fa-user" aria-hidden="true" /> {user?.username}</span>
              {user?.email && <span><i className="fas fa-envelope" aria-hidden="true" /> {user.email}</span>}
              {user?.department && <span><i className="fas fa-building" aria-hidden="true" /> {user.department}</span>}
            </div>
          </div>
        </div>
        {user?.is_admin && <span className="profile-admin-badge">Admin</span>}
      </section>

      <div className="profile-content-grid">
        <section className="profile-card">
          <div className="profile-card-header">
            <span className="profile-card-icon"><i className="fas fa-user-edit" aria-hidden="true" /></span>
            <div>
              <h3>Edit Profile</h3>
              <p>Update your display information. Organization is managed by an administrator.</p>
            </div>
          </div>

          <form className="profile-form" onSubmit={handleProfileSave}>
            <div className="profile-field">
              <label>Username</label>
              <input value={user?.username || ''} disabled title="Username cannot be changed" />
              <small>Username is managed by the administrator.</small>
            </div>

            <div className="profile-form-row">
              <div className="profile-field">
                <label>Full Name</label>
                <input value={profile.full_name} onChange={(e) => setProfile(p => ({ ...p, full_name: e.target.value }))} placeholder="Enter full name" />
              </div>
              <div className="profile-field">
                <label>Email</label>
                <input type="email" value={profile.email} onChange={(e) => setProfile(p => ({ ...p, email: e.target.value }))} placeholder="Enter email" />
              </div>
            </div>

            <div className="profile-field">
              <label>Department</label>
              <input value={profile.department || 'Not assigned'} disabled title="Department is managed by an administrator" />
            </div>

            <div className="profile-actions">
              <button type="submit" className="profile-btn profile-btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </section>

        <section className="profile-card">
          <div className="profile-card-header">
            <span className="profile-card-icon profile-card-icon-danger"><i className="fas fa-lock" aria-hidden="true" /></span>
            <div>
              <h3>Change Password</h3>
              <p>Use a strong password to protect your account.</p>
            </div>
          </div>

          <form className="profile-form" onSubmit={handlePasswordChange}>
            <div className="profile-field">
              <label>Current Password</label>
              <input type="password" value={passwords.current_password} onChange={(e) => setPasswords(p => ({ ...p, current_password: e.target.value }))} required />
            </div>

            <div className="profile-form-row">
              <div className="profile-field">
                <label>New Password</label>
                <input
                  className={passwords.new_password ? (pwValid ? 'is-valid' : 'is-invalid') : ''}
                  type="password"
                  value={passwords.new_password}
                  onChange={(e) => setPasswords(p => ({ ...p, new_password: e.target.value }))}
                  required
                />
              </div>
              <div className="profile-field">
                <label>Confirm New Password</label>
                <input
                  className={passwords.confirm_password ? (pwMatch ? 'is-valid' : 'is-invalid') : ''}
                  type="password"
                  value={passwords.confirm_password}
                  onChange={(e) => setPasswords(p => ({ ...p, confirm_password: e.target.value }))}
                  required
                />
                {passwords.confirm_password && !pwMatch && (
                  <small className="profile-field-error">Passwords do not match</small>
                )}
              </div>
            </div>

            {passwords.new_password && (
              <div className="password-rules-card">
                <div className="password-rules-top">
                  <span>Password Requirements</span>
                  <strong className={`password-strength-${passwordStrength}`}>{passwordStrengthLabel}</strong>
                </div>
                <div className="password-strength-bar" aria-hidden="true">
                  <span className={`password-strength-fill password-strength-${passwordStrength}`} style={{ width: `${(passedRuleCount / pwRules.length) * 100}%` }} />
                </div>
                <div className="password-rules-list">
                  {pwRules.map((rule, i) => {
                    const pass = rule.test(passwords.new_password);
                    return (
                      <div key={i} className={pass ? 'password-rule-pass' : 'password-rule-fail'}>
                        <i className={pass ? 'fas fa-check-circle' : 'fas fa-times-circle'} aria-hidden="true" /> {rule.label}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="profile-actions">
              <button type="submit" className="profile-btn profile-btn-danger" disabled={changingPw || !pwValid || !pwMatch}>
                {changingPw ? 'Changing...' : 'Change Password'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

export default UserProfile;
