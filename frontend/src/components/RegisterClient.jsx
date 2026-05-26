import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { toast } from 'react-toastify';

const RegisterClient = () => {
  const { t } = useLanguage();
  const [orgs, setOrgs] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('windows');

  const getApiBaseUrl = () => {
    if (typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL) {
      return window.APP_CONFIG.VELOCIRAPTOR_API_URL;
    }
    if (typeof process !== 'undefined' && process.env?.REACT_APP_VELOCIRAPTOR_API_URL) {
      return process.env.REACT_APP_VELOCIRAPTOR_API_URL;
    }
    return '';
  };

  const API_BASE_URL = getApiBaseUrl();
  const VELO_VERSION = 'v0.76.1';
  const VELO_RELEASE = 'v0.76';

  useEffect(() => {
    fetchOrgs();
  }, []);

  const fetchOrgs = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/orgs`);
      if (!response.ok) throw new Error(`Failed to fetch organizations (${response.status})`);
      const data = await response.json();
      if (data.success && data.orgs) setOrgs(data.orgs);
      else setOrgs([]);
    } catch (err) {
      console.error('Failed to fetch organizations:', err);
      setError(err.message);
      setOrgs([]);
    } finally {
      setLoading(false);
    }
  };

  const handleOrgSelect = (e) => {
    const orgId = e.target.value;
    if (!orgId) { setSelectedOrg(null); return; }
    const org = orgs.find(o => o.OrgId === orgId);
    setSelectedOrg(org || null);
  };

  const handleDownloadConfig = async () => {
    if (!selectedOrg) return;
    setDownloading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/orgs/${selectedOrg.OrgId}/client-config`);
      if (!response.ok) throw new Error(`Failed to download config (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `client.${selectedOrg.OrgId}.config.yaml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Client config downloaded');
    } catch (err) {
      toast.error(`Failed to download: ${err.message}`);
    } finally {
      setDownloading(false);
    }
  };

  const copyToClipboard = (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => {
        toast.success('Copied to clipboard');
      }).catch(() => {
        toast.error('Failed to copy');
      });
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        toast.success('Copied to clipboard');
      } catch {
        toast.error('Failed to copy');
      }
      document.body.removeChild(textarea);
    }
  };

  const configFileName = selectedOrg ? `client.${selectedOrg.OrgId}.config.yaml` : 'client.root.config.yaml';

  const CodeBlock = ({ children, label, copyText }) => {
    const textToCopy = copyText || (typeof children === 'string' ? children : '');
    return (
      <div style={{ position: 'relative', margin: '8px 0' }}>
        {label && <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '4px', fontWeight: 600 }}>{label}</div>}
        <div style={{
          backgroundColor: '#1e293b',
          color: '#e2e8f0',
          padding: '14px 48px 14px 16px',
          borderRadius: '8px',
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
          fontSize: '0.85rem',
          lineHeight: '1.7',
          overflowX: 'auto',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}>
          {children}
        </div>
        <button
          onClick={() => copyToClipboard(textToCopy)}
          title="Copy to clipboard"
          style={{
            position: 'absolute',
            top: label ? '28px' : '8px',
            right: '8px',
            background: 'rgba(255,255,255,0.1)',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: '4px',
            color: '#94a3b8',
            cursor: 'pointer',
            padding: '4px 8px',
            fontSize: '0.8rem',
            transition: 'all 0.2s',
          }}
          onMouseEnter={(e) => { e.target.style.background = 'rgba(255,255,255,0.2)'; e.target.style.color = '#fff'; }}
          onMouseLeave={(e) => { e.target.style.background = 'rgba(255,255,255,0.1)'; e.target.style.color = '#94a3b8'; }}
        >
          <i className="fas fa-copy"></i>
        </button>
      </div>
    );
  };

  const ConfigBlock = ({ children, copyText }) => {
    const textToCopy = copyText || (typeof children === 'string' ? children : '');
    return (
      <div style={{ position: 'relative', margin: '8px 0' }}>
        <div style={{
          backgroundColor: '#f8fafc',
          color: '#334155',
          padding: '14px 48px 14px 16px',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
          fontSize: '0.82rem',
          lineHeight: '1.6',
          overflowX: 'auto',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}>
          {children}
        </div>
        <button
          onClick={() => copyToClipboard(textToCopy)}
          title="Copy to clipboard"
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            background: '#e2e8f0',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            color: '#64748b',
            cursor: 'pointer',
            padding: '4px 8px',
            fontSize: '0.8rem',
          }}
      >
        <i className="fas fa-copy"></i>
      </button>
    </div>
    );
  };

  const Step = ({ number, title, children, color = '#2563eb' }) => (
    <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
      <div style={{
        width: '30px', height: '30px', borderRadius: '50%',
        backgroundColor: color, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '0.85rem', fontWeight: 700, flexShrink: 0, marginTop: '2px',
      }}>
        {number}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, color: '#1e293b', marginBottom: '6px', fontSize: '0.95rem' }}>{title}</div>
        {children}
      </div>
    </div>
  );

  return (
    <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '20px', fontFamily: "'Inter', 'Segoe UI', sans-serif" }}>
      {/* Header */}
      <div className="page-header">
        <h2><i className="fas fa-user-plus"></i> Register Client</h2>
        <p>Install Velociraptor agent on target endpoints</p>
      </div>

      {/* Org Selector */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <div className="card-header">
          <h3><i className="fas fa-cog"></i> Configuration</h3>
        </div>
        <div className="card-body">
          <div className="form-group">
            <label>Organization</label>
            <select
              value={selectedOrg?.OrgId || ''}
              onChange={handleOrgSelect}
              disabled={loading}
              className="styled-select"
            >
              <option value="">{loading ? 'Loading organizations...' : '-- Select Organization --'}</option>
              {orgs.map((org) => (
                <option key={org.OrgId} value={org.OrgId}>{org.Name} ({org.OrgId})</option>
              ))}
            </select>
          </div>

          {selectedOrg && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              padding: '12px', backgroundColor: '#f0fdf4', borderRadius: '8px',
              border: '1px solid #bbf7d0',
            }}>
              <i className="fas fa-check-circle" style={{ color: '#16a34a' }}></i>
              <div>
                <span style={{ fontWeight: 600, color: '#15803d' }}>{selectedOrg.Name}</span>
                <span style={{ fontSize: '0.85rem', color: '#6b7280', fontFamily: 'monospace', marginLeft: '8px' }}>({selectedOrg.OrgId})</span>
              </div>
            </div>
          )}

          {error && (
            <div className="alert error" style={{ marginTop: '15px' }}>
              <i className="fas fa-exclamation-circle"></i> {error}
              <button onClick={fetchOrgs} style={{ marginLeft: 'auto', background: 'none', border: '1px solid #dc3545', color: '#dc3545', borderRadius: '4px', padding: '4px 10px', cursor: 'pointer' }}>Retry</button>
            </div>
          )}
        </div>
      </div>

      {/* Installation Instructions */}
      {selectedOrg && (
        <div className="card">
          <div className="card-header">
            <h3><i className="fas fa-terminal"></i> Installation Instructions</h3>
          </div>
          <div className="card-body">
            {/* OS Tabs */}
            <div style={{ display: 'flex', gap: '4px', marginBottom: '24px', background: '#f1f5f9', borderRadius: '10px', padding: '4px', width: 'fit-content' }}>
              <button
                onClick={() => setActiveTab('windows')}
                style={{
                  padding: '10px 24px', border: 'none', borderRadius: '8px', cursor: 'pointer',
                  fontWeight: 600, fontSize: '0.9rem', transition: 'all 0.2s',
                  backgroundColor: activeTab === 'windows' ? '#fff' : 'transparent',
                  color: activeTab === 'windows' ? '#0078d4' : '#64748b',
                  boxShadow: activeTab === 'windows' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                <i className="fab fa-windows" style={{ marginRight: '8px' }}></i>Windows
              </button>
              <button
                onClick={() => setActiveTab('linux')}
                style={{
                  padding: '10px 24px', border: 'none', borderRadius: '8px', cursor: 'pointer',
                  fontWeight: 600, fontSize: '0.9rem', transition: 'all 0.2s',
                  backgroundColor: activeTab === 'linux' ? '#fff' : 'transparent',
                  color: activeTab === 'linux' ? '#e95420' : '#64748b',
                  boxShadow: activeTab === 'linux' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                <i className="fab fa-linux" style={{ marginRight: '8px' }}></i>Linux
              </button>
            </div>

            {/* Windows Instructions */}
            {activeTab === 'windows' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <Step number={1} title="Prepare Files" color="#0078d4">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 12px 0' }}>
                    Download both files below and place them in the <strong>same folder</strong> on the target machine (e.g. <code style={{ backgroundColor: '#e9ecef', padding: '2px 6px', borderRadius: '3px' }}>C:\Users\admin\Downloads\</code>):
                  </p>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' }}>
                    <a
                      href={`https://github.com/Velocidex/velociraptor/releases/download/${VELO_RELEASE}/velociraptor-${VELO_VERSION}-windows-amd64.exe`}
                      target="_blank" rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '8px',
                        padding: '10px 20px', backgroundColor: '#0078d4',
                        color: '#fff', border: 'none', borderRadius: '6px',
                        fontSize: '0.9rem', fontWeight: 600, textDecoration: 'none',
                      }}
                    >
                      <i className="fas fa-download"></i>
                      {`velociraptor-${VELO_VERSION}-windows-amd64.exe`}
                    </a>
                    <button
                      onClick={handleDownloadConfig}
                      disabled={downloading}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '8px',
                        padding: '10px 20px', backgroundColor: downloading ? '#9ca3af' : '#16a34a',
                        color: '#fff', border: 'none', borderRadius: '6px',
                        fontSize: '0.9rem', fontWeight: 600, cursor: downloading ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <i className={`fas ${downloading ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>
                      {downloading ? 'Downloading...' : configFileName}
                    </button>
                  </div>
                  <p style={{ color: '#94a3b8', fontSize: '0.82rem', margin: '4px 0 0 0' }}>
                    <i className="fas fa-info-circle" style={{ marginRight: '4px' }}></i>
                    If the target machine has no internet access, download both files from another machine and copy them over.
                  </p>
                </Step>

                <Step number={2} title="Install as Windows Service" color="#0078d4">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 8px 0' }}>
                    Open <strong>PowerShell as Administrator</strong>, navigate to the folder containing both files, and run:
                  </p>
                  <CodeBlock>{`.\\velociraptor-${VELO_VERSION}-windows-amd64.exe --config .\\${configFileName} service install`}</CodeBlock>
                </Step>

                <Step number={3} title="Verify Installation" color="#0078d4">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 8px 0' }}>
                    Check that the Velociraptor service is running:
                  </p>
                  <CodeBlock>{`Get-Service Velociraptor`}</CodeBlock>
                  <p style={{ color: '#94a3b8', fontSize: '0.82rem', margin: '6px 0 0 0' }}>
                    Status should show <strong>Running</strong>. If not, start it with: <code style={{ backgroundColor: '#e9ecef', padding: '2px 6px', borderRadius: '3px' }}>Start-Service Velociraptor</code>
                  </p>
                </Step>
              </div>
            )}

            {/* Linux Instructions */}
            {activeTab === 'linux' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <Step number={1} title="Download Velociraptor Agent" color="#e95420">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 8px 0' }}>
                    Download the Velociraptor binary and place it in <code style={{ backgroundColor: '#e9ecef', padding: '2px 6px', borderRadius: '3px' }}>/usr/local/bin/</code>:
                  </p>
                  <CodeBlock>{`sudo wget https://github.com/Velocidex/velociraptor/releases/download/${VELO_RELEASE}/velociraptor-${VELO_VERSION}-linux-amd64 -O /usr/local/bin/velociraptor`}</CodeBlock>
                  <CodeBlock>{`sudo chmod +x /usr/local/bin/velociraptor`}</CodeBlock>
                </Step>

                <Step number={2} title="Download Client Configuration" color="#e95420">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 8px 0' }}>
                    Download the config file and place it at <code style={{ backgroundColor: '#e9ecef', padding: '2px 6px', borderRadius: '3px' }}>/etc/velociraptor/{configFileName}</code>
                  </p>
                  <button
                    onClick={handleDownloadConfig}
                    disabled={downloading}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '8px',
                      padding: '10px 20px', backgroundColor: downloading ? '#9ca3af' : '#e95420',
                      color: '#fff', border: 'none', borderRadius: '6px',
                      fontSize: '0.9rem', fontWeight: 600, cursor: downloading ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <i className={`fas ${downloading ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>
                    {downloading ? 'Downloading...' : `Download ${configFileName}`}
                  </button>
                  <CodeBlock label="Create config directory and move the file">{`sudo mkdir -p /etc/velociraptor && sudo mv ${configFileName} /etc/velociraptor/`}</CodeBlock>
                </Step>

                <Step number={3} title="Create Systemd Service" color="#e95420">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 8px 0' }}>
                    Create the service file:
                  </p>
                  <CodeBlock>{`sudo vim /etc/systemd/system/velociraptor.client.service`}</CodeBlock>
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '10px 0 8px 0' }}>
                    Paste the following content:
                  </p>
                  <ConfigBlock>{`[Unit]
Description=Velociraptor linux amd64
After=syslog.target network.target

[Service]
Type=simple
Restart=always
RestartSec=120
LimitNOFILE=20000
Environment=LANG=en_US.UTF-8
ExecStart=/usr/local/bin/velociraptor --config /etc/velociraptor/${configFileName} client -v

[Install]
WantedBy=multi-user.target`}</ConfigBlock>
                  <p style={{ color: '#94a3b8', fontSize: '0.82rem', margin: '6px 0 0 0' }}>
                    <i className="fas fa-info-circle" style={{ marginRight: '4px' }}></i>
                    <code style={{ backgroundColor: '#e9ecef', padding: '2px 6px', borderRadius: '3px' }}>/etc/velociraptor/{configFileName}</code> is the path to the config file downloaded in Step 2
                  </p>
                </Step>

                <Step number={4} title="Enable and Start Service" color="#e95420">
                  <CodeBlock label="Reload systemd">{`sudo systemctl daemon-reload`}</CodeBlock>
                  <CodeBlock label="Enable service to start on boot">{`sudo systemctl enable --now velociraptor.client.service`}</CodeBlock>
                  <CodeBlock label="Start the service">{`sudo systemctl start velociraptor.client.service`}</CodeBlock>
                </Step>

                <Step number={5} title="Verify Installation" color="#e95420">
                  <p style={{ color: '#6b7280', fontSize: '0.9rem', margin: '0 0 8px 0' }}>
                    Check that the service status is <strong>Active (Running)</strong>:
                  </p>
                  <CodeBlock>{`sudo systemctl status velociraptor.client.service`}</CodeBlock>
                </Step>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!selectedOrg && !error && !loading && (
        <div className="card">
          <div className="card-body">
            <div className="placeholder-info">
              <i className="fas fa-user-plus"></i>
              <p>Select an organization to view installation instructions</p>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="card">
          <div className="card-body">
            <div className="loading-info">
              <i className="fas fa-spinner fa-spin"></i>
              <p>Loading organizations...</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RegisterClient;
