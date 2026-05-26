import React, { useState } from 'react';
import './CoPilotTheme.css';

// Mock Data
const MOCK_STATS = [
    { id: 1, title: 'Total Agents', value: '1,248', change: '+12%', isPositive: true },
    { id: 2, title: 'Active Alerts', value: '47', change: '+5%', isPositive: false },
    { id: 3, title: 'Offline Hosts', value: '3', change: '-2%', isPositive: true },
    { id: 4, title: 'Events (24h)', value: '8.4M', change: '+15%', isPositive: true },
];

const MOCK_ALERTS = [
    { id: 101, severity: 'high', title: 'Suspicious PowerShell Execution', host: 'DESKTOP-FIN-01', time: '2 mins ago', status: 'New' },
    { id: 102, severity: 'medium', title: 'Failed Login Attempt (Multiple)', host: 'SERVER-AD-02', time: '15 mins ago', status: 'In Progress' },
    { id: 103, severity: 'critical', title: 'Mimikatz Dump Detected', host: 'CEO-LAPTOP', time: '1 hour ago', status: 'Escalated' },
    { id: 104, severity: 'low', title: 'New Service Installed', host: 'HR-PC-05', time: '3 hours ago', status: 'Resolved' },
    { id: 105, severity: 'high', title: 'Outbound Connection to C2', host: 'DEV-WORKSTATION', time: '5 hours ago', status: 'Resolved' },
];

const SidebarItem = ({ icon, label, active, onClick }) => (
    <div className={`co-nav-item ${active ? 'active' : ''}`} onClick={onClick}>
        <i className={`fas fa-${icon}`}></i>
        <span>{label}</span>
    </div>
);

const StatusBadge = ({ severity }) => {
    let className = 'co-status-badge';
    let label = severity;

    if (severity === 'high' || severity === 'critical') {
        className += ' warning'; // Using warning color for visibility in dark mode, or customize further
        if (severity === 'critical') className = 'co-status-badge' + ' negative'; // Custom class needed? reusing negative logic
    } else if (severity === 'medium') {
        className += ' warning';
    } else {
        className += ' active';
    }

    const colorMap = {
        'high': 'rgb(255, 1, 86)',
        'critical': 'rgb(255, 1, 86)',
        'medium': 'rgb(255, 182, 0)',
        'low': 'rgb(0, 225, 155)'
    };

    return (
        <span
            className="co-status-badge"
            style={{
                color: colorMap[severity],
                backgroundColor: `rgba(${colorMap[severity].replace('rgb(', '').replace(')', '')}, 0.1)`
            }}
        >
            {severity}
        </span>
    );
};

const CoPilotMockup = () => {
    const [activeTab, setActiveTab] = useState('dashboard');

    return (
        <div className="co-app-container">
            {/* Sidebar */}
            <aside className="co-sidebar">
                <div className="co-sidebar-header">
                    <div className="co-brand">
                        <i className="fas fa-shield-halved" style={{ color: 'var(--co-primary)' }}></i>
                        SOC<span>CoPilot</span>
                    </div>
                </div>

                <div className="co-nav-section">Main Menu</div>
                <SidebarItem icon="chart-line" label="Dashboard" active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} />
                <SidebarItem icon="crosshairs" label="Threat Hunting" active={activeTab === 'hunting'} onClick={() => setActiveTab('hunting')} />
                <SidebarItem icon="triangle-exclamation" label="Alerts" active={activeTab === 'alerts'} onClick={() => setActiveTab('alerts')} />
                <SidebarItem icon="network-wired" label="Endpoints" active={activeTab === 'endpoints'} onClick={() => setActiveTab('endpoints')} />

                <div className="co-nav-section" style={{ marginTop: '24px' }}>Analysis</div>
                <SidebarItem icon="microchip" label="Forensics" />
                <SidebarItem icon="file-code" label="Malware Analysis" />
                <SidebarItem icon="book" label="Notebooks" />

                <div className="co-nav-section" style={{ marginTop: '24px' }}>Configuration</div>
                <SidebarItem icon="gear" label="Settings" />
                <SidebarItem icon="users" label="User Management" />
            </aside>

            {/* Main Content */}
            <main className="co-main">
                {/* Header */}
                <header className="co-header">
                    <div className="co-search-wrapper">
                        <i className="fas fa-search co-search-icon"></i>
                        <input type="text" className="co-search-input" placeholder="Search hosts, IPs, or events..." />
                    </div>

                    <div className="co-user-menu">
                        <div className="co-nav-item">
                            <i className="fas fa-bell"></i>
                        </div>
                        <div className="co-nav-item">
                            <i className="fas fa-question-circle"></i>
                        </div>
                        <div className="co-avatar">
                            JD
                        </div>
                    </div>
                </header>

                <div className="co-content-scroll">
                    <div className="co-breadcrumb" style={{ marginBottom: '24px' }}>
                        Main Menu / <span>Dashboard</span>
                    </div>

                    {/* Stats Grid */}
                    <div className="co-grid">
                        {MOCK_STATS.map(stat => (
                            <div key={stat.id} className="co-card" style={{ gridColumn: 'span 3' }}>
                                <div className="co-stat-label">{stat.title}</div>
                                <div className="co-stat-value">{stat.value}</div>
                                <div>
                                    <span className={`co-stat-change ${stat.isPositive ? '' : 'negative'}`}>
                                        {stat.isPositive ? '↑' : '↓'} {stat.change}
                                    </span>
                                    <span style={{ fontSize: '12px', color: 'var(--co-text-tertiary)', marginLeft: '8px' }}>vs last week</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Charts Row (Mockup via CSS/Containers) */}
                    <div className="co-grid">
                        <div className="co-card" style={{ gridColumn: 'span 8' }}>
                            <div className="co-card-header">
                                <h3 className="co-card-title">Event Volume</h3>
                                <div className="co-nav-item" style={{ fontSize: '12px', padding: '4px 12px' }}>Last 24 Hours ▼</div>
                            </div>
                            <div style={{ height: '240px', display: 'flex', alignItems: 'flex-end', gap: '12px', paddingBottom: '20px', borderBottom: '1px solid var(--co-border)' }}>
                                {/* Fake Bar Chart */}
                                {[40, 65, 45, 80, 55, 70, 45, 90, 60, 50, 75, 60, 85, 95, 70, 50].map((h, i) => (
                                    <div key={i} style={{
                                        flex: 1,
                                        height: `${h}%`,
                                        backgroundColor: i === 13 ? 'var(--co-primary)' : 'rgba(255, 255, 255, 0.1)',
                                        borderRadius: '4px 4px 0 0',
                                        transition: 'all 0.3s'
                                    }}></div>
                                ))}
                            </div>
                        </div>

                        <div className="co-card" style={{ gridColumn: 'span 4' }}>
                            <div className="co-card-header">
                                <h3 className="co-card-title">Threat Categories</h3>
                            </div>
                            <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                                {/* Fake Donut Chart */}
                                <div style={{
                                    width: '160px',
                                    height: '160px',
                                    borderRadius: '50%',
                                    border: '16px solid rgba(255, 255, 255, 0.05)',
                                    borderTopColor: 'var(--co-primary)',
                                    borderRightColor: 'var(--co-info)',
                                    transform: 'rotate(45deg)'
                                }}></div>
                                <div style={{ position: 'absolute', textAlign: 'center' }}>
                                    <div style={{ fontSize: '24px', fontWeight: '700' }}>85%</div>
                                    <div style={{ fontSize: '12px', color: 'var(--co-text-secondary)' }}>Mitigated</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Recent Alerts */}
                    <div className="co-card">
                        <div className="co-card-header">
                            <h3 className="co-card-title">Recent Security Alerts</h3>
                            <div style={{ color: 'var(--co-primary)', fontSize: '13px', cursor: 'pointer', fontWeight: '600' }}>View All</div>
                        </div>
                        <table className="co-table">
                            <thead>
                                <tr>
                                    <th>Severity</th>
                                    <th>Alert Name</th>
                                    <th>Host</th>
                                    <th>Time</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {MOCK_ALERTS.map(alert => (
                                    <tr key={alert.id}>
                                        <td><StatusBadge severity={alert.severity} /></td>
                                        <td style={{ fontWeight: '500' }}>{alert.title}</td>
                                        <td style={{ color: 'var(--co-text-secondary)' }}>{alert.host}</td>
                                        <td style={{ color: 'var(--co-text-tertiary)' }}>{alert.time}</td>
                                        <td>
                                            <span style={{
                                                fontSize: '12px',
                                                color: alert.status === 'New' ? 'var(--co-primary)' : 'var(--co-text-secondary)'
                                            }}>● {alert.status}</span>
                                        </td>
                                        <td>
                                            <i className="fas fa-ellipsis-h" style={{ color: 'var(--co-text-tertiary)', cursor: 'pointer' }}></i>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                </div>
            </main>
        </div>
    );
};

export default CoPilotMockup;
