import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useLanguage } from './contexts/LanguageContext';
import { ClientProvider } from './contexts/ClientContext';
import { useAuth } from './contexts/AuthContext';
import Login from './components/Login';
import ProtectedRoute from './components/ProtectedRoute';
import UserManagement from './components/UserManagement';
import LanguageSwitcher from './components/LanguageSwitcher';
import './App.css';
import MemoryAnalysis from './components/MemoryAnalysis';
import TriageConfiguration from './components/TriageConfiguration';
import TriageAnalysis from './components/TriageAnalysis';
import NotebookManager from './components/NotebookManager';
import RegisterClient from './components/RegisterClient';
import Dashboard from './components/Dashboard';
import MalwareAnalysis from './components/MalwareAnalysis';
import CasesList from './components/CasesList';
import CaseDetail from './components/CaseDetail';
import FileBrowser from './components/FileBrowser';
import MemoryCollection from './components/MemoryCollection';
import DiskCollection from './components/DiskCollection';
import FullDiskImage from './components/FullDiskImage';
import ArtifactManagement from './components/ArtifactManagement';
import TriageAnalyticsDashboard from './components/TriageAnalyticsDashboard';
import ToolAnalyticsDashboard from './components/ToolAnalyticsDashboard';
import SecurityIntegrations from './components/SecurityIntegrations';
import ImportCollection from './components/ImportCollection';
import OfflineAnalysis from './components/OfflineAnalysis';
import ClientManagement from './components/ClientManagement';
import ClientDetail from './components/ClientDetail';
import QuarantineHost from './components/QuarantineHost';
import LiveShell from './components/LiveShell';
import logo from './assets/mof_thailand.svg';
import { RESPONSE_MENU_HIDDEN } from './utils/featureFlags';
import UserProfile from './components/UserProfile';
import OrganizationManagement from './components/OrganizationManagement';

// Sidebar Component
const Sidebar = ({ collapsed, setCollapsed }) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [expandedMenus, setExpandedMenus] = useState(new Set());

  // Get active item from current URL path
  const getActiveItemFromPath = () => {
    const path = location.pathname.slice(1); // Remove leading '/'
    return path || 'dashboard';
  };

  const activeItem = getActiveItemFromPath();

  const navigationItems = [
    { id: 'dashboard', icon: 'fas fa-chart-area', label: t('dashboard') },
    // { id: 'cases', icon: 'fas fa-folder-open', label: 'Cases' }, // Temporarily hidden
    {
      id: 'forensics',
      icon: 'fas fa-search',
      label: t('forensics'),
      hasSubMenu: true,
      subItems: [
        // { id: 'memoryAnalysis', icon: 'fas fa-memory', label: t('memoryAnalysis') },
        {
          id: 'evidenceCollection',
          icon: 'fas fa-database',
          label: 'Evidence Collection',
          hasSubMenu: true,
          subItems: [
            { id: 'memoryCollection', icon: 'fas fa-memory', label: 'Memory' },
            { id: 'diskCollection', icon: 'fas fa-hdd', label: 'Disk' },
            { id: 'fullDiskImage', icon: 'fas fa-clone', label: 'Full Disk Image' },
          ]
        },
        { id: 'importCollection', icon: 'fas fa-file-import', label: 'Import Collection' },
        {
          id: 'triage',
          icon: 'fas fa-sort',
          label: t('triage'),
          hasSubMenu: true,
          subItems: [
            { id: 'registerClient', icon: 'fas fa-user-plus', label: t('registerClient') },
            { id: 'analysis', icon: 'fas fa-chart-line', label: t('analysis') },
            { id: 'toolAnalytics', icon: 'fas fa-chart-bar', label: 'Tool Analytics' }
          ]
        },
      ]
    },
    ...(!RESPONSE_MENU_HIDDEN && user?.is_admin ? [{
      id: 'response',
      icon: 'fas fa-shield-alt',
      label: 'Response',
      hasSubMenu: true,
      subItems: [
        { id: 'clientManagement', icon: 'fas fa-server', label: 'Client Management' },
      ]
    }] : []),
    { id: 'notebooks', icon: 'fas fa-book', label: 'Notebooks' },
    { id: 'fileBrowser', icon: 'fas fa-folder-open', label: 'File Browser' },
    { id: 'artifactManagement', icon: 'fas fa-puzzle-piece', label: t('artifactManagement') },
    ...(user?.is_admin ? [{ id: 'integrations', icon: 'fas fa-plug', label: t('integrations') }] : []),
    // Hidden for now
    // { id: 'threatNews', icon: 'fas fa-newspaper', label: t('threatNews') },
    // { id: 'vulnerabilities', icon: 'fas fa-lock-open', label: t('vulnerabilities') },
    // { id: 'malwareAnalysis', icon: 'fas fa-bug', label: t('malwareAnalysis') },
    ...(user?.is_admin ? [{
      id: 'settings',
      icon: 'fas fa-cog',
      label: t('settings'),
      hasSubMenu: true,
      subItems: [
        { id: 'users', icon: 'fas fa-users-cog', label: 'User Management' },
        { id: 'organizations', icon: 'fas fa-building', label: 'Organization Management' },
      ]
    }] : []),
  ];

  const toggleSubMenu = (menuId, siblingIds = []) => {
    const newExpanded = new Set(expandedMenus);
    if (newExpanded.has(menuId)) {
      newExpanded.delete(menuId);
    } else {
      // Collapse siblings before expanding the clicked one
      siblingIds.forEach(id => newExpanded.delete(id));
      newExpanded.add(menuId);
    }
    setExpandedMenus(newExpanded);
  };

  const handleMainMenuClick = (item, event) => {
    event.preventDefault();

    // Auto-expand sidebar if collapsed
    if (collapsed) {
      setCollapsed(false);
    }

    // If menu has sub-items, toggle expand/collapse
    if (item.hasSubMenu && item.subItems && item.subItems.length > 0) {
      if (expandedMenus.has(item.id)) {
        // Already expanded → collapse it
        const newExpanded = new Set(expandedMenus);
        newExpanded.delete(item.id);
        setExpandedMenus(newExpanded);
      } else {
        // Collapsed → expand and navigate to first sub-item
        setExpandedMenus(new Set([item.id]));
        const firstSubItem = findFirstSubItem(item.subItems);
        if (firstSubItem) {
          navigate(`/${firstSubItem.id}`);
        }
      }
    } else {
      navigate(`/${item.id}`);
    }
  };

  const findFirstSubItem = (subItems) => {
    for (const subItem of subItems) {
      if (subItem.hasSubMenu && subItem.subItems && subItem.subItems.length > 0) {
        return findFirstSubItem(subItem.subItems);
      }
      return subItem;
    }
    return null;
  };

  const handleNavClick = (itemId, event) => {
    event.preventDefault();

    // Auto-expand sidebar if collapsed
    if (collapsed) {
      setCollapsed(false);
    }

    navigate(`/${itemId}`);

    // Add ripple effect
    const link = event.currentTarget;
    const ripple = document.createElement('span');
    const rect = link.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);

    ripple.style.width = ripple.style.height = size + 'px';
    ripple.style.left = (event.clientX - rect.left - size / 2) + 'px';
    ripple.style.top = (event.clientY - rect.top - size / 2) + 'px';
    ripple.style.position = 'absolute';
    ripple.style.borderRadius = '50%';
    ripple.style.background = 'rgba(255, 255, 255, 0.3)';
    ripple.style.transform = 'scale(0)';
    ripple.style.animation = 'ripple 0.6s linear';
    ripple.style.pointerEvents = 'none';

    link.appendChild(ripple);

    setTimeout(() => {
      if (ripple.parentNode) {
        ripple.remove();
      }
    }, 600);
  };

  const hasActiveChild = (item) => {
    if (!item.subItems) return false;
    return item.subItems.some((subItem) => subItem.id === activeItem || hasActiveChild(subItem));
  };

  const renderMenuItem = (item) => {
    if (item.hasSubMenu) {
      const isExpanded = expandedMenus.has(item.id);
      const isActiveBranch = activeItem === item.id || hasActiveChild(item);
      return (
        <li key={item.id} className="nav-item">
          <a
            href="#"
            className={`nav-link ${isActiveBranch ? 'active' : ''} ${isExpanded ? 'expanded' : ''}`}
            onClick={(e) => handleMainMenuClick(item, e)}
            title={item.label}
          >
            <i className={item.icon}></i>
            <span className={collapsed ? 'hidden' : ''}>{item.label}</span>
            <i className={`fas fa-chevron-${isExpanded ? 'down' : 'right'} submenu-arrow ${collapsed ? 'hidden' : ''}`}></i>
          </a>
          {isExpanded && !collapsed && (
            <ul className="submenu">
              {item.subItems.map((subItem) => {
                if (subItem.hasSubMenu) {
                  const isSubExpanded = expandedMenus.has(subItem.id);
                  const siblingIds = item.subItems.filter(s => s.hasSubMenu && s.id !== subItem.id).map(s => s.id);
                  return (
                    <li key={subItem.id} className="submenu-item">
                      <a
                        href="#"
                        className={`submenu-link ${(activeItem === subItem.id || hasActiveChild(subItem)) ? 'active' : ''} ${isSubExpanded ? 'expanded' : ''}`}
                        title={subItem.label}
                        onClick={(e) => {
                          e.preventDefault();
                          toggleSubMenu(subItem.id, siblingIds);
                        }}
                      >
                        <i className={subItem.icon}></i>
                        <span>{subItem.label}</span>
                        <i className={`fas fa-chevron-${isSubExpanded ? 'down' : 'right'} submenu-arrow`}></i>
                      </a>
                      {isSubExpanded && (
                        <ul className="submenu submenu-nested">
                          {subItem.subItems.map((nestedItem) => {
                            if (nestedItem.hasSubMenu) {
                              const isNestedExpanded = expandedMenus.has(nestedItem.id);
                              const nestedSiblingIds = subItem.subItems.filter(s => s.hasSubMenu && s.id !== nestedItem.id).map(s => s.id);
                              return (
                                <li key={nestedItem.id} className="submenu-item">
                                  <a
                                    href="#"
                                    className={`submenu-link submenu-link-nested ${(activeItem === nestedItem.id || hasActiveChild(nestedItem)) ? 'active' : ''} ${isNestedExpanded ? 'expanded' : ''}`}
                                    title={nestedItem.label}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      toggleSubMenu(nestedItem.id, nestedSiblingIds);
                                    }}
                                  >
                                    <i className={nestedItem.icon}></i>
                                    <span>{nestedItem.label}</span>
                                    <i className={`fas fa-chevron-${isNestedExpanded ? 'down' : 'right'} submenu-arrow`}></i>
                                  </a>
                                  {isNestedExpanded && (
                                    <ul className="submenu submenu-nested-2">
                                      {nestedItem.subItems.map((deepNestedItem) => (
                                        <li key={deepNestedItem.id} className="submenu-item">
                                          <a
                                            href="#"
                                            className={`submenu-link submenu-link-nested-2 ${activeItem === deepNestedItem.id ? 'active' : ''}`}
                                            title={deepNestedItem.label}
                                            onClick={(e) => handleNavClick(deepNestedItem.id, e)}
                                          >
                                            <i className={deepNestedItem.icon}></i>
                                            <span>{deepNestedItem.label}</span>
                                          </a>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </li>
                              );
                            }
                            return (
                              <li key={nestedItem.id} className="submenu-item">
                                <a
                                  href="#"
                                  className={`submenu-link submenu-link-nested ${activeItem === nestedItem.id ? 'active' : ''}`}
                                  title={nestedItem.label}
                                  onClick={(e) => handleNavClick(nestedItem.id, e)}
                                >
                                  <i className={nestedItem.icon}></i>
                                  <span>{nestedItem.label}</span>
                                </a>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                }
                return (
                  <li key={subItem.id} className="submenu-item">
                    <a
                      href="#"
                      className={`submenu-link ${activeItem === subItem.id ? 'active' : ''}`}
                      title={subItem.label}
                      onClick={(e) => handleNavClick(subItem.id, e)}
                    >
                      <i className={subItem.icon}></i>
                      <span>{subItem.label}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      );
    }

    return (
      <li key={item.id} className="nav-item">
        <a
          href="#"
          className={`nav-link ${activeItem === item.id ? 'active' : ''}`}
          onClick={(e) => handleNavClick(item.id, e)}
          title={item.label}
        >
          <i className={item.icon}></i>
          <span className={collapsed ? 'hidden' : ''}>{item.label}</span>
        </a>
      </li>
    );
  };

  return (
    <nav className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        <div className="logo">
          <img src={logo} alt="OneX Logo" className="sidebar-logo" />
          <h1 className={collapsed ? 'hidden' : ''}>MOF CSIRT</h1>
          <span className={collapsed ? 'hidden' : ''}>Digital Forensic and Incident Response Platform</span>
        </div>
        <button
          className="sidebar-toggle"
          onClick={() => setCollapsed(!collapsed)}
        >
          <i className={`fas fa-chevron-${collapsed ? 'right' : 'left'}`}></i>
        </button>
      </div>

      <ul className={`nav-menu ${collapsed ? 'collapsed' : ''}`}>
        {navigationItems.map(renderMenuItem)}
      </ul>
    </nav>
  );
};

// Header Component
const Header = () => {
  const { t } = useLanguage();
  const { user, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = React.useState(false);
  const userMenuRef = React.useRef(null);

  // Close dropdown when clicking outside
  React.useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const displayName = user?.full_name || user?.username || t('securityAdmin');
  const avatarLetter = (user?.username || 'U').charAt(0).toUpperCase();

  return (
    <header className="header">
      <div className="header-logo-title">
        {/* <img src={logo} alt="OneX Logo" className="header-logo" /> */}
        <h2>DFIR Platform</h2>
      </div>
      <div className="header-controls">
        <LanguageSwitcher />
        {isAuthenticated && (
          <div className="user-profile" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', position: 'relative' }} ref={userMenuRef}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer' }} onClick={() => setShowUserMenu(v => !v)}>
              <div className="avatar">{avatarLetter}</div>
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
                <span style={{ color: 'white', fontWeight: 600 }}>{displayName}</span>
                {user?.is_admin && (
                  <span style={{ color: '#9ca3af', fontSize: '0.7rem' }}>Administrator</span>
                )}
              </div>
              <i className="fas fa-chevron-down" style={{ color: '#9ca3af', fontSize: '0.65rem', transition: 'transform 0.2s', transform: showUserMenu ? 'rotate(180deg)' : 'none' }}></i>
            </div>
            {showUserMenu && (
              <div style={{
                position: 'absolute', top: 'calc(100% + 8px)', right: 0, minWidth: 200,
                background: '#1e293b', border: '1px solid #334155', borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,0.3)', zIndex: 9999, overflow: 'hidden',
              }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #334155' }}>
                  <div style={{ color: '#f1f5f9', fontWeight: 600, fontSize: '0.9rem' }}>{displayName}</div>
                  <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>{user?.email || user?.username}</div>
                </div>
                <div style={{ padding: '6px 0' }}>
                  <button onClick={() => { setShowUserMenu(false); navigate('/profile'); }}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 16px', background: 'none', border: 'none', color: '#e2e8f0', fontSize: '0.85rem', cursor: 'pointer', textAlign: 'left' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#334155'}
                    onMouseLeave={e => e.currentTarget.style.background = 'none'}
                  >
                    <i className="fas fa-user-cog" style={{ width: 18, color: '#94a3b8' }}></i> User Settings
                  </button>
                  <button onClick={() => { setShowUserMenu(false); handleLogout(); }}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 16px', background: 'none', border: 'none', color: '#f87171', fontSize: '0.85rem', cursor: 'pointer', textAlign: 'left' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#334155'}
                    onMouseLeave={e => e.currentTarget.style.background = 'none'}
                  >
                    <i className="fas fa-sign-out-alt" style={{ width: 18 }}></i> Logout
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};

// Card Component
const Card = ({ title, description, stats }) => (
  <div className="card">
    <h3>{title}</h3>
    <p>{description}</p>
    <div className="stats">
      {stats.map((stat, index) => (
        <div key={index} className="stat">
          <span className="stat-number">{stat.number}</span>
          <span className="stat-label">{stat.label}</span>
        </div>
      ))}
    </div>
  </div>
);

// Error Boundary Component
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('TriageAnalysis Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: '2rem',
          backgroundColor: '#fef2f2',
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <div style={{
            backgroundColor: 'white',
            borderRadius: '12px',
            padding: '2rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
            maxWidth: '600px',
            textAlign: 'center',
            border: '2px solid #fecaca'
          }}>
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⚠️</div>
            <h2 style={{ color: '#dc2626', marginBottom: '1rem' }}>
              Triage Analysis Error
            </h2>
            <p style={{ color: '#6b7280', marginBottom: '1.5rem' }}>
              There was an error loading the Triage Analysis component.
            </p>
            <details style={{
              textAlign: 'left',
              backgroundColor: '#f9fafb',
              padding: '1rem',
              borderRadius: '8px',
              marginBottom: '1rem'
            }}>
              <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>
                Error Details
              </summary>
              <pre style={{
                fontSize: '0.875rem',
                marginTop: '0.5rem',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word'
              }}>
                {this.state.error?.toString()}
              </pre>
            </details>
            <button
              onClick={() => this.setState({ hasError: false, error: null })}
              style={{
                padding: '0.75rem 1.5rem',
                backgroundColor: '#3b82f6',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600'
              }}
            >
              Try Again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Floating Particles Component
const FloatingParticles = () => {
  useEffect(() => {
    const createParticle = () => {
      const particle = document.createElement('div');
      particle.className = 'particle';
      particle.style.left = Math.random() * window.innerWidth + 'px';
      particle.style.animationDelay = Math.random() * 6 + 's';
      document.body.appendChild(particle);

      setTimeout(() => {
        if (particle.parentNode) {
          particle.remove();
        }
      }, 6000);
    };

    const interval = setInterval(createParticle, 500);

    return () => clearInterval(interval);
  }, []);

  return null;
};

// Main App Component
const App = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const navigate = useNavigate();
  const { t } = useLanguage();

  // Handle case navigation
  const handleCaseSelect = (caseId) => {
    setSelectedCaseId(caseId);
    navigate('/caseDetail');
  };

  const handleBackToCases = () => {
    setSelectedCaseId(null);
    navigate('/cases');
  };

  const cardsData = [
    {
      title: t('detectedThreats'),
      description: t('detectedThreatsDesc'),
      stats: [
        { number: '47', label: t('threats') },
        { number: '+15%', label: t('increased') }
      ]
    },
    {
      title: t('securityIncidents'),
      description: t('securityIncidentsDesc'),
      stats: [
        { number: '23', label: t('incidents') },
        { number: '8', label: t('critical') }
      ]
    },
    {
      title: t('systemVulnerabilities'),
      description: t('systemVulnerabilitiesDesc'),
      stats: [
        { number: '12', label: t('vulnerabilities') },
        { number: '4', label: t('highLevel') }
      ]
    }
  ];

  useEffect(() => {
    // Add Font Awesome CSS
    const link = document.createElement('link');
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
    link.rel = 'stylesheet';
    document.head.appendChild(link);

    // Add custom styles
    const style = document.createElement('style');
    style.textContent = `
      * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }

      body {
        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
        overflow-x: hidden;
      }

      .container {
        display: flex;
        min-height: 100vh;
      }

      /* Sidebar Styles */
      .sidebar {
        width: 292px;
        height: 100vh;
        flex-shrink: 0;
        position: sticky;
        top: 0;
        background:
          radial-gradient(circle at 20% 0%, rgba(59, 130, 246, 0.22), transparent 18rem),
          linear-gradient(180deg, #172033 0%, #0f172a 100%);
        border-right: 1px solid rgba(148, 163, 184, 0.18);
        padding: 1.35rem 0 1rem;
        transition: all 0.3s ease;
        overflow-x: hidden;
        overflow-y: auto;
        box-shadow: 8px 0 28px rgba(15, 23, 42, 0.16);
        scrollbar-width: thin;
        scrollbar-color: rgba(148, 163, 184, 0.35) transparent;
      }

      .sidebar.collapsed {
        width: 80px;
      }

      .sidebar::-webkit-scrollbar {
        width: 6px;
      }

      .sidebar::-webkit-scrollbar-track {
        background: transparent;
      }

      .sidebar::-webkit-scrollbar-thumb {
        background: rgba(148, 163, 184, 0.35);
        border-radius: 999px;
      }

      .sidebar::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: linear-gradient(45deg, rgba(59, 130, 246, 0.05), rgba(37, 99, 235, 0.02));
        z-index: -1;
      }

      .sidebar-header {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 0 1rem 1.1rem;
        margin: 0 0.85rem 0.9rem;
        border-bottom: 1px solid rgba(148, 163, 184, 0.14);
        position: relative;
      }

      .sidebar.collapsed .sidebar-header {
        padding: 0 1rem;
        gap: 1rem;
      }

      .logo {
        text-align: center;
        width: 100%;
        min-width: 0;
      }

      .logo h1.collapsed {
        font-size: 1.2rem;
      }

      .sidebar-toggle {
        background: rgba(15, 23, 42, 0.5);
        border: 1px solid rgba(148, 163, 184, 0.2);
        color: white;
        width: 32px;
        height: 32px;
        border-radius: 8px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.3s ease;
        position: absolute;
        top: 0;
        right: 0;
        z-index: 10;
      }

      .sidebar-toggle:hover {
        background: rgba(59, 130, 246, 0.28);
        transform: translateY(-1px);
      }

      .sidebar.collapsed .sidebar-toggle {
        position: absolute;
        top: 0;
        right: 0;
      }

      .sidebar.collapsed .sidebar-toggle i {
        font-size: 1.2rem;
      }

      .logo h1 {
        color: white;
        font-size: 1.35rem;
        font-weight: 700;
        text-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
      }

      .logo span {
        color: #93c5fd;
        display: block;
        font-size: 0.72rem;
        margin-top: 0.35rem;
        opacity: 0.82;
        line-height: 1.35;
      }

      .nav-menu {
        list-style: none;
        padding: 0 0.85rem;
        transition: all 0.3s ease;
      }

      .nav-menu.collapsed {
        padding: 0 0.5rem;
      }

      .hidden {
        display: none !important;
      }

      .nav-item {
        margin-bottom: 0.35rem;
      }

      .nav-link {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        min-width: 0;
        padding: 0.75rem 0.85rem;
        color: rgba(226, 232, 240, 0.78);
        text-decoration: none;
        border: 1px solid transparent;
        border-radius: 10px;
        transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
        position: relative;
        overflow: hidden;
        white-space: nowrap;
      }

      .sidebar.collapsed .nav-link {
        padding: 1rem;
        justify-content: center;
      }

      .nav-link::before {
        content: '';
        position: absolute;
        top: 0;
        left: -100%;
        width: 100%;
        height: 100%;
        background: linear-gradient(90deg, transparent, rgba(59, 130, 246, 0.2), transparent);
        transition: left 0.5s ease;
      }

      .nav-link:hover::before {
        left: 100%;
      }

      .nav-link:hover {
        background: rgba(59, 130, 246, 0.14);
        border-color: rgba(147, 197, 253, 0.16);
        color: white;
        transform: translateX(3px);
        box-shadow: 0 8px 18px rgba(15, 23, 42, 0.18);
      }

      .nav-link.active {
        background: linear-gradient(135deg, rgba(37, 99, 235, 0.95), rgba(14, 116, 144, 0.9));
        border-color: rgba(191, 219, 254, 0.28);
        color: white;
        box-shadow: 0 10px 24px rgba(37, 99, 235, 0.28);
      }

      .nav-link.active::after {
        content: '';
        position: absolute;
        left: 0.35rem;
        top: 50%;
        width: 3px;
        height: 44%;
        border-radius: 999px;
        background: #bfdbfe;
        transform: translateY(-50%);
      }

      .nav-link i {
        margin-right: 0;
        font-size: 0.95rem;
        width: 20px;
        text-align: center;
      }

      .nav-link > i:not(.submenu-arrow) {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        flex: 0 0 32px;
        border-radius: 9px;
        background: rgba(148, 163, 184, 0.12);
        color: #bfdbfe;
      }

      .nav-link.active > i:not(.submenu-arrow),
      .nav-link:hover > i:not(.submenu-arrow) {
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
      }

      .nav-link span,
      .submenu-link span {
        min-width: 0;
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .submenu-arrow {
        margin-left: auto !important;
        margin-right: 0 !important;
        flex: 0 0 auto;
        width: auto !important;
        font-size: 0.72rem !important;
        color: rgba(203, 213, 225, 0.68);
        transition: transform 0.3s ease;
      }

      .nav-link.expanded .submenu-arrow,
      .submenu-link.expanded .submenu-arrow {
        color: #bfdbfe;
      }

      .submenu {
        list-style: none;
        padding: 0.35rem;
        background: rgba(15, 23, 42, 0.28);
        border: 1px solid rgba(148, 163, 184, 0.1);
        border-radius: 10px;
        margin: 0.35rem 0 0.45rem 0.55rem;
        overflow: hidden;
        animation: slideDown 0.3s ease;
      }

      .submenu-item {
        margin: 0;
      }

      .submenu-link {
        display: flex;
        align-items: center;
        gap: 0.6rem;
        min-width: 0;
        padding: 0.62rem 0.65rem 0.62rem 0.75rem;
        color: rgba(226, 232, 240, 0.68);
        text-decoration: none;
        border-radius: 8px;
        transition: background 0.2s ease, color 0.2s ease, transform 0.2s ease;
        position: relative;
        font-size: 0.9rem;
      }

      .submenu-link::before {
        content: '';
        position: absolute;
        top: 0;
        left: -100%;
        width: 100%;
        height: 100%;
        background: linear-gradient(90deg, transparent, rgba(59, 130, 246, 0.1), transparent);
        transition: left 0.5s ease;
      }

      .submenu-link:hover::before {
        left: 100%;
      }

      .submenu-link:hover {
        background: rgba(59, 130, 246, 0.12);
        color: white;
        transform: translateX(2px);
      }

      .submenu-link.active {
        background: rgba(59, 130, 246, 0.2);
        color: white;
        box-shadow: inset 3px 0 0 #60a5fa;
      }

      .submenu-link i {
        margin-right: 0;
        font-size: 0.85rem;
        width: 18px;
        flex: 0 0 18px;
        text-align: center;
      }

      .submenu-nested {
        background: rgba(15, 23, 42, 0.2);
        margin-left: 0.75rem;
        border-radius: 8px;
        margin-top: 0.25rem;
      }

      .submenu-link-nested {
        padding: 0.56rem 0.6rem;
        font-size: 0.85rem;
        color: rgba(255, 255, 255, 0.5);
      }

      .submenu-link-nested:hover {
        background: rgba(59, 130, 246, 0.15);
        color: white;
        transform: translateX(3px);
      }

      .submenu-link-nested.active {
        background: rgba(59, 130, 246, 0.25);
        color: white;
        border-left: 3px solid #3b82f6;
      }

      /* Main Content */
      .main-content {
        flex: 1;
        min-width: 0;
        padding: 2rem;
        background: #ffffff;
        transition: all 0.3s ease;
        overflow-x: hidden;
      }

      .header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 2rem;
        background: linear-gradient(135deg, #1e293b, #334155);
        padding: 1.5rem 2rem;
        border-radius: 20px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
      }

      .header h2 {
        color: white;
        font-size: 2rem;
        font-weight: 600;
      }

      .header-controls {
        display: flex;
        align-items: center;
        gap: 1rem;
      }

      .user-profile {
        display: flex;
        align-items: center;
        gap: 1rem;
      }

      .avatar {
        width: 50px;
        height: 50px;
        border-radius: 50%;
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-size: 1.2rem;
        font-weight: bold;
        box-shadow: 0 5px 15px rgba(59, 130, 246, 0.3);
      }

      /* Language Switcher Styles */
      .language-switcher {
        position: relative;
      }

      .language-button {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.2);
        border-radius: 25px;
        padding: 0.5rem 1rem;
        color: white;
        cursor: pointer;
        transition: all 0.3s ease;
        backdrop-filter: blur(10px);
      }

      .language-button:hover {
        background: rgba(255, 255, 255, 0.2);
        transform: translateY(-2px);
      }

      .language-button .flag {
        font-size: 1.2rem;
      }

      .language-button .language-name {
        font-size: 0.9rem;
        font-weight: 500;
      }

      .language-dropdown {
        position: absolute;
        top: 100%;
        right: 0;
        background: white;
        border-radius: 15px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
        padding: 0.5rem;
        margin-top: 0.5rem;
        min-width: 150px;
        z-index: 1000;
        animation: slideDown 0.3s ease;
      }

      @keyframes slideDown {
        from {
          opacity: 0;
          transform: translateY(-10px);
        }
        to {
          opacity: 1;
          transform: translateY(0);
        }
      }

      .language-option {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        width: 100%;
        padding: 0.75rem 1rem;
        border: none;
        background: transparent;
        border-radius: 10px;
        cursor: pointer;
        transition: all 0.3s ease;
        color: #374151;
      }

      .language-option:hover {
        background: #f3f4f6;
      }

      .language-option.active {
        background: #3b82f6;
        color: white;
      }

      .language-option .flag {
        font-size: 1.1rem;
      }

      .language-option .language-name {
        font-size: 0.9rem;
        font-weight: 500;
      }

      .content-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
        gap: 2rem;
        margin-bottom: 2rem;
      }

      .card {
        background: #ffffff;
        border-radius: 20px;
        padding: 2rem;
        border: 1px solid #e5e7eb;
        transition: all 0.3s ease;
        position: relative;
        overflow: hidden;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
      }

      .card::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 4px;
        background: linear-gradient(90deg, #3b82f6, #1d4ed8, #2563eb);
        border-radius: 20px 20px 0 0;
      }

      .card:hover {
        transform: translateY(-10px);
        box-shadow: 0 20px 40px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .card h3 {
        color: #1f2937;
        margin-bottom: 1rem;
        font-size: 1.3rem;
      }

      .card p {
        color: #6b7280;
        line-height: 1.6;
      }

      .stats {
        display: flex;
        justify-content: space-between;
        margin-top: 1.5rem;
      }

      .stat {
        text-align: center;
      }

      .stat-number {
        font-size: 2rem;
        font-weight: bold;
        color: #3b82f6;
        display: block;
      }

      .stat-label {
        color: #9ca3af;
        font-size: 0.9rem;
      }

      /* Responsive */
      @media (max-width: 768px) {
        .sidebar.collapsed .logo h1,
        .sidebar.collapsed .logo span,
        .sidebar.collapsed .nav-link span {
          display: none;
        }

        .sidebar.collapsed .nav-link {
          justify-content: center;
        }

        .sidebar.collapsed .nav-link i {
          margin-right: 0;
        }

        .header {
          flex-direction: column;
          gap: 1rem;
          text-align: center;
        }

        .header-controls {
          flex-direction: column;
          gap: 1rem;
        }

        .language-button .language-name {
          display: none;
        }
      }

      /* Floating particles effect */
      .particle {
        position: absolute;
        width: 4px;
        height: 4px;
        background: rgba(59, 130, 246, 0.4);
        border-radius: 50%;
        animation: float 6s infinite ease-in-out;
      }

      @keyframes float {
        0%, 100% { transform: translateY(0px) rotate(0deg); opacity: 0; }
        50% { transform: translateY(-100px) rotate(180deg); opacity: 1; }
      }

      .notification-badge {
        position: absolute;
        top: 50%;
        right: 16px;
        transform: translateY(-50%);
        background: #3b82f6;
        color: white;
        border-radius: 50%;
        width: 20px;
        height: 20px;
        font-size: 0.8rem;
        display: flex;
        align-items: center;
        justify-content: center;
        animation: pulse 2s infinite;
        pointer-events: none;
      }

      @keyframes pulse {
        0% { transform: scale(1); }
        50% { transform: scale(1.1); }
        100% { transform: scale(1); }
      }

      @keyframes ripple {
        to { transform: scale(4); opacity: 0; }
      }

      /* Memory Analysis Page Styles */
      .memory-analysis {
        padding: 0;
      }

      .page-header {
        margin-bottom: 2rem;
        text-align: center;
        background: linear-gradient(135deg, #1e293b, #334155);
        padding: 3rem 2rem;
        border-radius: 20px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
        position: relative;
        overflow: hidden;
      }

      .page-header::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: linear-gradient(45deg, rgba(59, 130, 246, 0.1), rgba(37, 99, 235, 0.05));
        z-index: 1;
      }

      .page-header h1 {
        color: white;
        font-size: 3rem;
        font-weight: 800;
        margin-bottom: 1rem;
        text-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
        position: relative;
        z-index: 2;
      }

      .page-header p {
        color: rgba(255, 255, 255, 0.9);
        font-size: 1.2rem;
        max-width: 600px;
        margin: 0 auto;
        line-height: 1.6;
        position: relative;
        z-index: 2;
      }

      .upload-section {
        margin-bottom: 3rem;
      }

      .upload-area {
        border: 3px dashed #d1d5db;
        border-radius: 20px;
        padding: 3rem 2rem;
        text-align: center;
        transition: all 0.3s ease;
        background: #f9fafb;
        position: relative;
      }

      .upload-area:hover,
      .upload-area.drag-over {
        border-color: #3b82f6;
        background: #eff6ff;
        transform: translateY(-2px);
      }

      .upload-content i {
        font-size: 4rem;
        color: #3b82f6;
        margin-bottom: 1rem;
      }

      .upload-content h3 {
        color: #1f2937;
        font-size: 1.5rem;
        margin-bottom: 0.5rem;
      }

      .upload-content p {
        color: #6b7280;
        margin-bottom: 2rem;
      }

      .upload-btn {
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        color: white;
        border: none;
        padding: 1rem 2rem;
        border-radius: 25px;
        font-size: 1rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.3s ease;
        box-shadow: 0 4px 15px rgba(59, 130, 246, 0.3);
      }

      .upload-btn:hover:not(:disabled) {
        transform: translateY(-2px);
        box-shadow: 0 8px 25px rgba(59, 130, 246, 0.4);
      }

      .upload-btn:disabled {
        opacity: 0.7;
        cursor: not-allowed;
      }

      .upload-progress {
        margin-top: 2rem;
        text-align: center;
      }

      .progress-bar {
        width: 100%;
        height: 8px;
        background: #e5e7eb;
        border-radius: 4px;
        overflow: hidden;
        margin-bottom: 0.5rem;
      }

      .progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #3b82f6, #1d4ed8);
        border-radius: 4px;
        transition: width 0.3s ease;
      }

      .uploaded-files {
        margin-top: 3rem;
      }

      .uploaded-files h3 {
        color: #1f2937;
        font-size: 1.5rem;
        margin-bottom: 1.5rem;
      }

      .files-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
        gap: 1.5rem;
      }

      .file-card {
        background: white;
        border: 1px solid #e5e7eb;
        border-radius: 15px;
        padding: 1.5rem;
        display: flex;
        align-items: center;
        gap: 1rem;
        transition: all 0.3s ease;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
      }

      .file-card:hover {
        transform: translateY(-5px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .file-icon {
        width: 50px;
        height: 50px;
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-size: 1.5rem;
      }

      .file-info {
        flex: 1;
      }

      .file-info h4 {
        color: #1f2937;
        font-size: 1rem;
        margin-bottom: 0.25rem;
        word-break: break-word;
      }

      .file-info p {
        color: #6b7280;
        font-size: 0.9rem;
        margin: 0;
      }

      .upload-date {
        color: #9ca3af !important;
        font-size: 0.8rem !important;
      }

      .file-actions {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }

      .analyze-btn,
      .remove-btn {
        border: none;
        border-radius: 8px;
        padding: 0.5rem 1rem;
        font-size: 0.9rem;
        cursor: pointer;
        transition: all 0.3s ease;
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }

      .analyze-btn {
        background: #10b981;
        color: white;
      }

      .analyze-btn:hover {
        background: #059669;
        transform: translateY(-2px);
      }

      .remove-btn {
        background: #ef4444;
        color: white;
      }

      .remove-btn:hover {
        background: #dc2626;
        transform: translateY(-2px);
      }

      @media (max-width: 768px) {
        .page-header h1 {
          font-size: 2rem;
        }

        .upload-area {
          padding: 2rem 1rem;
        }

        .upload-content i {
          font-size: 3rem;
        }

        .files-grid {
          grid-template-columns: 1fr;
        }

        .file-card {
          flex-direction: column;
          text-align: center;
        }

        .file-actions {
          flex-direction: row;
          justify-content: center;
        }
      }

      /* Triage Configuration Page Styles */
      .triage-configuration {
        padding: 0;
      }

      .download-btn {
        background: #8b5cf6;
        color: white;
      }

      .download-btn:hover {
        background: #7c3aed;
        transform: translateY(-2px);
      }

      /* Register Client Page Styles */
      .register-client {
        padding: 0;
      }

      /* Malware Analysis Page Styles */
      .malware-analysis {
        padding: 0;
      }

      .file-status {
        margin-top: 0.5rem;
      }

      .status-badge {
        display: inline-block;
        padding: 0.25rem 0.75rem;
        border-radius: 20px;
        font-size: 0.75rem;
        font-weight: 500;
        color: white;
        text-transform: uppercase;
      }

      .analysis-results-section {
        margin-top: 3rem;
      }

      .analysis-results-section h3 {
        color: #1f2937;
        font-size: 1.5rem;
        margin-bottom: 1.5rem;
      }

      .results-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(400px, 1fr));
        gap: 1.5rem;
      }

      .result-card {
        background: white;
        border: 1px solid #e5e7eb;
        border-radius: 15px;
        padding: 1.5rem;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
        transition: all 0.3s ease;
      }

      .result-card:hover {
        transform: translateY(-5px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .result-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 1rem;
        padding-bottom: 1rem;
        border-bottom: 1px solid #e5e7eb;
      }

      .result-header h4 {
        color: #1f2937;
        font-size: 1.1rem;
        font-weight: 600;
        margin: 0;
      }

      .threat-level {
        font-size: 0.875rem;
        font-weight: 700;
        text-transform: uppercase;
        padding: 0.25rem 0.75rem;
        border-radius: 20px;
        background: rgba(0, 0, 0, 0.05);
      }

      .result-details {
        margin-bottom: 1rem;
      }

      .result-item {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 0.5rem 0;
        border-bottom: 1px solid #f3f4f6;
      }

      .result-item:last-child {
        border-bottom: none;
      }

      .result-label {
        font-size: 0.875rem;
        color: #6b7280;
        font-weight: 500;
      }

      .result-value {
        font-size: 0.875rem;
        color: #1f2937;
        font-weight: 600;
      }

      .threat-score {
        font-weight: 700;
        font-size: 1rem;
      }

      .indicators {
        margin-top: 1rem;
        padding-top: 1rem;
        border-top: 1px solid #e5e7eb;
      }

      .indicators h5 {
        font-size: 0.875rem;
        font-weight: 600;
        color: #1f2937;
        margin-bottom: 0.5rem;
      }

      .indicators ul {
        list-style: none;
        padding: 0;
        margin: 0;
      }

      .indicators li {
        font-size: 0.875rem;
        color: #6b7280;
        padding: 0.25rem 0;
        position: relative;
        padding-left: 1rem;
      }

      .indicators li::before {
        content: "•";
        color: #3b82f6;
        font-weight: bold;
        position: absolute;
        left: 0;
      }

      @media (max-width: 768px) {
        .results-grid {
          grid-template-columns: 1fr;
        }

        .result-header {
          flex-direction: column;
          gap: 0.5rem;
          align-items: flex-start;
        }

        .result-item {
          flex-direction: column;
          gap: 0.25rem;
          align-items: flex-start;
        }
      }

      .clients-section {
        margin-top: 2rem;
      }

      .section-header {
        display: flex;
        justify-content: flex-end;
        align-items: center;
        margin-bottom: 2rem;
      }

      .section-header h3 {
        color: #1f2937;
        font-size: 1.5rem;
        margin: 0;
      }

      .add-client-btn {
        background: linear-gradient(135deg, #10b981, #059669);
        color: white;
        border: none;
        padding: 0.75rem 1.5rem;
        border-radius: 25px;
        font-size: 0.9rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.3s ease;
        display: flex;
        align-items: center;
        gap: 0.5rem;
        box-shadow: 0 4px 15px rgba(16, 185, 129, 0.3);
      }

      .add-client-btn:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 25px rgba(16, 185, 129, 0.4);
      }

      .download-configuration-btn {
        background: linear-gradient(135deg, #8b5cf6, #7c3aed);
        color: white;
        border: none;
        padding: 1rem 1.5rem;
        border-radius: 25px;
        font-size: 0.95rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.3s ease;
        display: flex;
        align-items: center;
        gap: 0.75rem;
        box-shadow: 0 4px 15px rgba(139, 92, 246, 0.3);
        position: relative;
        overflow: hidden;
      }

      .download-configuration-btn::before {
        content: '';
        position: absolute;
        top: 0;
        left: -100%;
        width: 100%;
        height: 100%;
        background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.2), transparent);
        transition: left 0.5s ease;
      }

      .download-configuration-btn:hover::before {
        left: 100%;
      }

      .download-configuration-btn:hover:not(:disabled) {
        transform: translateY(-3px);
        box-shadow: 0 8px 25px rgba(139, 92, 246, 0.4);
        background: linear-gradient(135deg, #7c3aed, #6d28d9);
      }

      .download-configuration-btn:disabled {
        background: #e5e7eb;
        color: #9ca3af;
        cursor: not-allowed;
        box-shadow: none;
      }

      .download-configuration-btn:disabled:hover {
        transform: none;
        box-shadow: none;
      }

      .download-configuration-btn i {
        font-size: 1.1rem;
      }

      .download-configuration-btn .file-count {
        background: rgba(255, 255, 255, 0.2);
        padding: 0.25rem 0.5rem;
        border-radius: 12px;
        font-size: 0.8rem;
        font-weight: 500;
        backdrop-filter: blur(10px);
      }

      .empty-state {
        text-align: center;
        padding: 4rem 2rem;
        background: #f9fafb;
        border-radius: 20px;
        border: 2px dashed #d1d5db;
      }

      .empty-state i {
        font-size: 4rem;
        color: #9ca3af;
        margin-bottom: 1rem;
      }

      .empty-state h4 {
        color: #374151;
        font-size: 1.5rem;
        margin-bottom: 0.5rem;
      }

      .empty-state p {
        color: #6b7280;
      }

      .clients-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
        gap: 1.5rem;
      }

      .client-card {
        background: white;
        border: 1px solid #e5e7eb;
        border-radius: 15px;
        padding: 1.5rem;
        transition: all 0.3s ease;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05);
      }

      .client-card:hover {
        transform: translateY(-5px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .client-header {
        display: flex;
        align-items: center;
        gap: 1rem;
        margin-bottom: 1rem;
      }

      .client-icon {
        width: 50px;
        height: 50px;
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-size: 1.5rem;
      }

      .client-info {
        flex: 1;
      }

      .client-info h4 {
        color: #1f2937;
        font-size: 1.1rem;
        margin-bottom: 0.25rem;
      }

      .registration-date {
        color: #9ca3af;
        font-size: 0.8rem;
        margin: 0;
      }

      .status-badge {
        padding: 0.25rem 0.75rem;
        border-radius: 15px;
        font-size: 0.8rem;
        font-weight: 600;
      }

      .status-badge.active {
        background: #dcfce7;
        color: #166534;
      }

      .status-badge.inactive {
        background: #fef2f2;
        color: #dc2626;
      }

      .client-actions {
        display: flex;
        gap: 0.5rem;
        flex-wrap: wrap;
      }

      .download-config-btn,
      .toggle-status-btn,
      .remove-client-btn {
        border: none;
        border-radius: 8px;
        padding: 0.5rem 1rem;
        font-size: 0.9rem;
        cursor: pointer;
        transition: all 0.3s ease;
        display: flex;
        align-items: center;
        gap: 0.5rem;
        flex: 1;
        justify-content: center;
      }

      .download-config-btn {
        background: #8b5cf6;
        color: white;
      }

      .download-config-btn:hover {
        background: #7c3aed;
        transform: translateY(-2px);
      }

      .toggle-status-btn.active {
        background: #f59e0b;
        color: white;
      }

      .toggle-status-btn.inactive {
        background: #10b981;
        color: white;
      }

      .toggle-status-btn:hover {
        transform: translateY(-2px);
      }

      .remove-client-btn {
        background: #ef4444;
        color: white;
        flex: 0 0 auto;
      }

      .remove-client-btn:hover {
        background: #dc2626;
        transform: translateY(-2px);
      }

      @media (max-width: 768px) {
        .section-header {
          flex-direction: column;
          gap: 1rem;
          text-align: center;
        }

        .clients-grid {
          grid-template-columns: 1fr;
        }

        .client-header {
          flex-direction: column;
          text-align: center;
        }

        .client-actions {
          flex-direction: column;
        }
      }

      /* Dashboard Styles */
      .dashboard {
        padding: 2rem;
        width: 100%;
        height: 100%;
      }

      .dashboard-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 2rem;
        width: 100%;
        height: 100%;
      }

      .dashboard-section {
        background: white;
        border-radius: 20px;
        padding: 2rem;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.05);
        border: 1px solid #e5e7eb;
        transition: all 0.3s ease;
        min-height: 400px;
        display: flex;
        flex-direction: column;
      }

      .dashboard-section:hover {
        transform: translateY(-5px);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
      }

      .dashboard-section .section-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 1.5rem;
        background: none;
        padding: 0;
        box-shadow: none;
      }

      .section-title {
        display: flex;
        align-items: center;
        gap: 0.75rem;
      }

      .section-title i {
        font-size: 1.5rem;
        color: #3b82f6;
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        background-clip: text;
      }

      .dashboard-section .section-header h2 {
        color: #1f2937;
        font-size: 1.5rem;
        font-weight: 700;
        margin: 0;
      }

      .filter-dropdown {
        position: relative;
      }

      .product-filter {
        background: #f9fafb;
        border: 1px solid #d1d5db;
        border-radius: 8px;
        padding: 0.5rem 1rem;
        font-size: 0.9rem;
        color: #374151;
        cursor: pointer;
        transition: all 0.3s ease;
      }

      .product-filter:hover {
        border-color: #3b82f6;
        background: white;
      }

      .product-filter:focus {
        outline: none;
        border-color: #3b82f6;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
      }

      /* Vulnerabilities List */
      .vulnerabilities-list {
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }

      .vulnerability-item {
        background: #f9fafb;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 1.5rem;
        transition: all 0.3s ease;
      }

      .vulnerability-item:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 25px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .vuln-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 0.5rem;
      }

      .vuln-header h3 {
        color: #1f2937;
        font-size: 1.1rem;
        font-weight: 600;
        margin: 0;
        flex: 1;
      }

      .severity-badge {
        color: white;
        padding: 0.25rem 0.75rem;
        border-radius: 15px;
        font-size: 0.8rem;
        font-weight: 600;
        margin-left: 1rem;
      }

      .vuln-description {
        color: #6b7280;
        margin-bottom: 1rem;
        line-height: 1.5;
      }

      .vuln-details {
        display: flex;
        justify-content: space-between;
        margin-bottom: 0.5rem;
        font-size: 0.9rem;
      }

      .vuln-details .product {
        color: #3b82f6;
        font-weight: 500;
      }

      .vuln-details .date {
        color: #9ca3af;
      }

      .affected-versions {
        color: #6b7280;
        font-size: 0.9rem;
      }

      /* IOC List */
      .ioc-list {
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }

      .ioc-item {
        background: #f9fafb;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 1.5rem;
        transition: all 0.3s ease;
      }

      .ioc-item:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 25px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .ioc-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 0.5rem;
      }

      .ioc-type {
        background: #3b82f6;
        color: white;
        padding: 0.25rem 0.75rem;
        border-radius: 15px;
        font-size: 0.8rem;
        font-weight: 600;
      }

      .confidence-badge {
        color: white;
        padding: 0.25rem 0.75rem;
        border-radius: 15px;
        font-size: 0.8rem;
        font-weight: 600;
      }

      .ioc-value {
        font-family: 'Courier New', monospace;
        background: #1f2937;
        color: #10b981;
        padding: 0.75rem;
        border-radius: 8px;
        margin-bottom: 0.5rem;
        font-size: 0.9rem;
        word-break: break-all;
      }

      .ioc-description {
        color: #6b7280;
        margin-bottom: 1rem;
        line-height: 1.5;
      }

      .ioc-details {
        display: flex;
        justify-content: space-between;
        font-size: 0.9rem;
      }

      .ioc-details .source {
        color: #3b82f6;
        font-weight: 500;
      }

      .ioc-details .date {
        color: #9ca3af;
      }

      /* Malware List */
      .malware-list {
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }

      .malware-item {
        background: #f9fafb;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 1.5rem;
        transition: all 0.3s ease;
      }

      .malware-item:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 25px rgba(0, 0, 0, 0.1);
        border-color: #3b82f6;
      }

      .file-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 1rem;
      }

      .file-name {
        color: #1f2937;
        font-size: 1.1rem;
        font-weight: 600;
        margin: 0;
        flex: 1;
      }

      .file-details {
        display: flex;
        flex-direction: column;
        gap: 1rem;
      }

      .score-section {
        display: flex;
        align-items: center;
        gap: 1rem;
      }

      .score-label {
        color: #6b7280;
        font-size: 0.9rem;
        min-width: 120px;
      }

      .score-bar {
        flex: 1;
        height: 8px;
        background: #e5e7eb;
        border-radius: 4px;
        overflow: hidden;
      }

      .score-fill {
        height: 100%;
        border-radius: 4px;
        transition: width 0.3s ease;
      }

      .score-value {
        color: #1f2937;
        font-weight: 600;
        font-size: 0.9rem;
        min-width: 40px;
        text-align: right;
      }

      .file-info {
        display: flex;
        gap: 1rem;
        font-size: 0.9rem;
      }

      .file-type {
        color: #3b82f6;
        font-weight: 500;
      }

      .file-size {
        color: #6b7280;
      }

      .file-date {
        color: #9ca3af;
      }

      @media (max-width: 1400px) {
        .dashboard-grid {
          grid-template-columns: repeat(2, 1fr);
          gap: 1.5rem;
        }
      }

      @media (max-width: 1024px) {
        .dashboard {
          padding: 1.5rem;
        }
        
        .dashboard-grid {
          gap: 1.5rem;
        }

        .dashboard-section {
          padding: 1.5rem;
          min-height: 350px;
        }
      }

      @media (max-width: 768px) {
        .sidebar {
          width: 280px !important;
        }

        .sidebar.collapsed {
          width: 280px !important;
        }

        .sidebar-header {
          flex-direction: column !important;
          align-items: center !important;
          padding: 0 2rem !important;
        }

        .dashboard {
          padding: 1rem;
        }

        .dashboard-grid {
          grid-template-columns: 1fr;
          gap: 1rem;
        }

        .dashboard-section {
          padding: 1.5rem;
          min-height: 300px;
        }

        .dashboard-section .section-header {
          flex-direction: column;
          gap: 1rem;
          text-align: center;
        }

        .section-title {
          justify-content: center;
        }

        .vuln-header,
        .ioc-header,
        .file-header {
          flex-direction: column;
          gap: 0.5rem;
          align-items: flex-start;
        }

        .severity-badge,
        .confidence-badge {
          margin-left: 0;
        }

        .vuln-details,
        .ioc-details,
        .file-info {
          flex-direction: column;
          gap: 0.5rem;
        }

        .score-section {
          flex-direction: column;
          align-items: flex-start;
          gap: 0.5rem;
        }

        .score-bar {
          width: 100%;
        }
      }

      .header-logo-title {
        display: flex;
        align-items: center;
        gap: 1.5rem;
        padding-left: 0.5rem;
      }
      .header-logo {
        height: 52px;
        width: auto;
        border-radius: 12px;
        box-shadow: 0 2px 8px rgba(59,130,246,0.08);
        background: #fff;
        padding: 2px 6px;
      }
      .sidebar-logo {
        height: 44px;
        width: auto;
        margin-bottom: 0.5rem;
        border-radius: 10px;
        background: #fff;
        box-shadow: 0 2px 8px rgba(59,130,246,0.08);
        padding: 2px 4px;
        display: block;
        margin-left: auto;
        margin-right: auto;
      }
      .sidebar.collapsed .sidebar-logo {
        margin-bottom: 0.25rem;
        height: 36px;
      }

      .file-card.modern {
        position: relative;
        background: #f9fafb;
        border: none;
        border-radius: 18px;
        box-shadow: 0 4px 24px rgba(59,130,246,0.08), 0 1.5px 6px rgba(0,0,0,0.04);
        display: flex;
        align-items: center;
        gap: 1.5rem;
        padding: 1.5rem 2rem 1.5rem 1.2rem;
        transition: box-shadow 0.3s, transform 0.2s;
        overflow: visible;
        min-width: 0;
      }
      .file-card.modern:hover {
        box-shadow: 0 8px 32px rgba(59,130,246,0.16), 0 2px 8px rgba(0,0,0,0.08);
        transform: translateY(-3px) scale(1.02);
      }
      .file-card-bar {
        width: 6px;
        height: 60px;
        border-radius: 6px;
        background: linear-gradient(135deg, #3b82f6, #06b6d4);
        margin-right: 0.5rem;
        flex-shrink: 0;
      }
      .file-icon.large {
        width: 56px;
        height: 56px;
        background: linear-gradient(135deg, #3b82f6 60%, #06b6d4 100%);
        border-radius: 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        font-size: 2.2rem;
        box-shadow: 0 2px 8px rgba(59,130,246,0.10);
        flex-shrink: 0;
      }
      .file-info .file-name {
        font-size: 1.1rem;
        font-weight: 700;
        color: #1e293b;
        margin-bottom: 0.25rem;
        word-break: break-all;
      }
      .file-meta {
        display: flex;
        gap: 1.2rem;
        font-size: 0.95rem;
        color: #64748b;
        margin-bottom: 0.25rem;
      }
      .file-meta .upload-date {
        color: #9ca3af;
        font-size: 0.92em;
      }
      .file-actions.vertical {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        align-items: flex-end;
        margin-left: auto;
      }
      .file-actions.vertical button {
        min-width: 110px;
        justify-content: flex-start;
      }
      @media (max-width: 900px) {
        .file-card.modern {
          flex-direction: column;
          align-items: stretch;
          gap: 1rem;
          padding: 1.2rem 1rem;
        }
        .file-actions.vertical {
          flex-direction: row;
          justify-content: flex-end;
          align-items: center;
          margin-left: 0;
        }
      }

      .uploaded-files.simple-list {
        margin-top: 2.5rem;
        max-width: 480px;
        margin-left: auto;
        margin-right: auto;
      }
      .uploaded-file-list {
        list-style: none;
        padding: 0;
        margin: 0;
        border-radius: 14px;
        background: #f9fafb;
        box-shadow: 0 2px 10px rgba(59,130,246,0.06);
        border: 1px solid #e5e7eb;
      }
      .uploaded-file-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1.2rem;
        padding: 1.1rem 1.5rem;
        border-bottom: 1px solid #e5e7eb;
        font-size: 1.05rem;
      }
      .uploaded-file-item:last-child {
        border-bottom: none;
      }
      .uploaded-file-item .file-name {
        font-weight: 600;
        color: #1e293b;
        flex: 1 1 0;
        word-break: break-all;
      }
      .uploaded-file-item .file-size {
        color: #64748b;
        font-size: 0.98em;
        margin-right: 1.2rem;
        min-width: 80px;
        text-align: right;
      }
      .uploaded-file-item .remove-btn {
        background: #ef4444;
        color: white;
        border: none;
        border-radius: 8px;
        padding: 0.45rem 0.9rem;
        font-size: 1.1rem;
        cursor: pointer;
        transition: background 0.2s, transform 0.2s;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .uploaded-file-item .remove-btn:hover {
        background: #dc2626;
        transform: scale(1.08);
      }
      @media (max-width: 600px) {
        .uploaded-files.simple-list {
          max-width: 98vw;
        }
        .uploaded-file-item {
          padding: 0.8rem 0.5rem;
          font-size: 0.98rem;
        }
        .uploaded-file-item .file-size {
          min-width: 60px;
        }
      }

      .uploaded-file-summary {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 1.5rem;
        padding: 1.5rem 0.5rem;
        width: 100%;
        font-size: 1.08rem;
        background: #f9fafb;
        border-radius: 14px;
        box-shadow: 0 2px 10px rgba(59,130,246,0.06);
        border: 1px solid #e5e7eb;
        margin: 0 auto;
        max-width: 420px;
      }
      .uploaded-file-summary .file-name {
        font-weight: 600;
        color: #1e293b;
        word-break: break-all;
      }
      .uploaded-file-summary .file-size {
        color: #64748b;
        font-size: 0.98em;
        min-width: 80px;
        text-align: right;
      }
      .uploaded-file-summary .remove-btn {
        background: #ef4444;
        color: white;
        border: none;
        border-radius: 8px;
        padding: 0.45rem 0.9rem;
        font-size: 1.1rem;
        cursor: pointer;
        transition: background 0.2s, transform 0.2s;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .uploaded-file-summary .remove-btn:hover {
        background: #dc2626;
        transform: scale(1.08);
      }
      @media (max-width: 600px) {
        .uploaded-file-summary {
          max-width: 98vw;
          font-size: 0.98rem;
          padding: 1rem 0.2rem;
        }
        .uploaded-file-summary .file-size {
          min-width: 60px;
        }
      }

      /* Memory Analysis Results Styles */
      .analyze-result {
        margin-top: 2rem;
        padding: 0 1rem;
      }

      .analysis-error {
        background: #fef2f2;
        border: 1px solid #fecaca;
        border-radius: 12px;
        padding: 2rem;
        text-align: center;
        color: #dc2626;
      }

      .analysis-error .error-icon {
        font-size: 3rem;
        margin-bottom: 1rem;
      }

      .analysis-error h3 {
        margin: 0 0 1rem 0;
        color: #dc2626;
      }

      .analysis-results {
        max-width: 1200px;
        margin: 0 auto;
      }

      .results-header {
        text-align: center;
        margin-bottom: 2rem;
        padding: 2rem;
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        border-radius: 16px;
        color: white;
      }

      .results-header h3 {
        margin: 0 0 0.5rem 0;
        font-size: 1.8rem;
        font-weight: 700;
      }

      .results-header p {
        margin: 0;
        opacity: 0.9;
        font-size: 1.1rem;
      }

      .results-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
        gap: 1.5rem;
        margin-top: 2rem;
      }

      .result-card {
        background: white;
        border-radius: 12px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
        border: 1px solid #e5e7eb;
        overflow: hidden;
        transition: transform 0.2s, box-shadow 0.2s;
      }

      .result-card:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 30px rgba(0, 0, 0, 0.12);
      }

      .result-card.malware-detection {
        border-left: 4px solid #ef4444;
      }

      .result-card.malware-detection .card-header {
        background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%);
        color: #dc2626;
      }

      .card-header {
        background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
        padding: 1.2rem 1.5rem;
        border-bottom: 1px solid #e5e7eb;
        display: flex;
        align-items: center;
        gap: 0.8rem;
      }

      .card-header i {
        font-size: 1.3rem;
        color: #3b82f6;
      }

      .card-header h4 {
        margin: 0;
        font-size: 1.1rem;
        font-weight: 600;
        color: #1e293b;
      }

      .card-content {
        padding: 1.5rem;
      }

      .info-item {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 0.5rem 0;
        border-bottom: 1px solid #f1f5f9;
      }

      .info-item:last-child {
        border-bottom: none;
      }

      .info-item .label {
        font-weight: 600;
        color: #64748b;
        min-width: 120px;
      }

      .info-item .value {
        color: #1e293b;
        font-weight: 500;
        text-align: right;
        word-break: break-all;
      }

      .text-content {
        max-height: 300px;
        overflow-y: auto;
        background: #f8fafc;
        border-radius: 8px;
        padding: 1rem;
      }

      .text-content pre {
        margin: 0;
        font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
        font-size: 0.85rem;
        line-height: 1.4;
        color: #374151;
        white-space: pre-wrap;
        word-wrap: break-word;
      }

      @media (max-width: 768px) {
        .results-grid {
          grid-template-columns: 1fr;
          gap: 1rem;
        }

        .results-header {
          padding: 1.5rem 1rem;
        }

        .results-header h3 {
          font-size: 1.5rem;
        }

        .card-header {
          padding: 1rem;
        }

        .card-content {
          padding: 1rem;
        }

        .info-item {
          flex-direction: column;
          align-items: flex-start;
          gap: 0.3rem;
        }

        .info-item .label {
          min-width: auto;
        }

        .info-item .value {
          text-align: left;
        }
      }
    `;

    document.head.appendChild(style);

    return () => {
      if (link.parentNode) {
        document.head.removeChild(link);
      }
      if (style.parentNode) {
        document.head.removeChild(style);
      }
    };
  }, []);

  // The main authenticated layout (sidebar + header + routes)
  const AuthenticatedLayout = (
    <ClientProvider>
      <div className="container">
        <Sidebar
          collapsed={sidebarCollapsed}
          setCollapsed={setSidebarCollapsed}
        />

        <main className="main-content">
          <Header />

          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<TriageAnalyticsDashboard />} />
            <Route path="/cases" element={<CasesList onCaseSelect={handleCaseSelect} />} />
            <Route path="/caseDetail" element={
              selectedCaseId ? <CaseDetail caseId={selectedCaseId} onBack={handleBackToCases} /> : <Dashboard />
            } />
            <Route path="/memoryAnalysis" element={<MemoryAnalysis />} />
            <Route path="/analysis" element={<TriageAnalysis />} />
            <Route path="/notebooks" element={<NotebookManager />} />
            <Route path="/triageConfiguration" element={<TriageConfiguration />} />
            <Route path="/registerClient" element={<RegisterClient />} />
            <Route path="/fileBrowser" element={<FileBrowser />} />
            <Route path="/memoryCollection" element={<MemoryCollection />} />
            <Route path="/diskCollection" element={<DiskCollection />} />
            <Route path="/fullDiskImage" element={<FullDiskImage />} />
            <Route path="/importCollection" element={<ImportCollection />} />
            <Route path="/offlineAnalysis" element={<OfflineAnalysis />} />
            <Route path="/clientManagement" element={<ClientManagement />} />
            <Route path="/clientDetail" element={<ClientDetail />} />
            <Route path="/quarantineHost" element={<QuarantineHost />} />
            <Route path="/liveShell" element={<LiveShell />} />
            <Route path="/malwareAnalysis" element={<MalwareAnalysis />} />
            <Route path="/artifactManagement" element={<ArtifactManagement />} />
            <Route path="/toolAnalytics" element={<ToolAnalyticsDashboard />} />
            <Route path="/integrations" element={<SecurityIntegrations />} />
            <Route path="/profile" element={<UserProfile />} />
            <Route path="/users" element={<ProtectedRoute requireAdmin><UserManagement /></ProtectedRoute>} />
            <Route path="/organizations" element={<ProtectedRoute requireAdmin><OrganizationManagement /></ProtectedRoute>} />
            <Route path="/triageAnalytics" element={<Navigate to="/dashboard" replace />} />
            <Route path="/triage" element={
              <div className="content-grid">
                <Card
                  title={t('triage')}
                  description={t('triageDesc')}
                  stats={[
                    { number: '5', label: t('activeClients') },
                    { number: '12', label: t('completedAnalysis') }
                  ]}
                />
              </div>
            } />
            <Route path="/threatNews" element={
              <div className="content-grid">
                <Card
                  title={t('threatNews')}
                  description={t('threatNewsDesc')}
                  stats={[
                    { number: '15', label: t('newThreats') },
                    { number: '8', label: t('critical') }
                  ]}
                />
              </div>
            } />
            <Route path="/vulnerabilities" element={
              <div className="content-grid">
                <Card
                  title={t('vulnerabilities')}
                  description={t('vulnerabilitiesDesc')}
                  stats={[
                    { number: '12', label: t('vulnerabilities') },
                    { number: '4', label: t('highLevel') }
                  ]}
                />
              </div>
            } />
          </Routes>
        </main>

        <FloatingParticles />
        <ToastContainer position="bottom-right" theme="dark" />
      </div>
    </ClientProvider>
  );

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/*" element={
        <ProtectedRoute>
          {AuthenticatedLayout}
        </ProtectedRoute>
      } />
    </Routes>
  );
};

export default App;
