import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import ProcessTreeVisualization from './ProcessTreeVisualization';
import ProcessTreeFromFile from './ProcessTreeFromFile';
import Timeline from './Timeline';
// Force reload - Linux Process List fix
import './TriageAnalysis.css';
import { ForensicTriageProgressContainer, startForensicTriageTracking } from './ForensicTriageProgress';

// Memory Download Button Component
const MemoryDownloadButton = ({ clientId, flowId, upload }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [downloadInfo, setDownloadInfo] = useState(null);

  const API_BASE_URL = typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL
    ? window.APP_CONFIG.VELOCIRAPTOR_API_URL
    : (typeof process !== 'undefined' && process.env?.REACT_APP_VELOCIRAPTOR_API_URL
      ? process.env.REACT_APP_VELOCIRAPTOR_API_URL
      : '');

  const handleGetDownloadLink = async () => {
    setIsLoading(true);

    try {
      // Get Velociraptor download URLs
      const response = await fetch(`${API_BASE_URL}/api/triage/velociraptor-download-url/${clientId}/${flowId}`);

      if (!response.ok) {
        throw new Error(`Failed to get download URL: ${response.statusText}`);
      }

      const data = await response.json();
      console.log('Velociraptor download info:', data);

      setDownloadInfo(data);

      // Show download options
      const message = `📥 Download Options:\n\n` +
        `1️⃣ Memory Dump Direct Download:\n${data.download_url}\n\n` +
        `2️⃣ Download Entire Flow (ZIP):\n${data.flow_zip_url}\n\n` +
        `3️⃣ Browse VFS & Download Files:\n${data.vfs_url}\n\n` +
        `⚠️ You may need to login to Velociraptor Web UI first`;

      alert(message);

    } catch (err) {
      console.error('Error getting download URL:', err);
      alert(`❌ Failed to get download URL: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <button
        onClick={handleGetDownloadLink}
        disabled={isLoading}
        style={{
          padding: '12px 24px',
          backgroundColor: isLoading ? '#999' : '#007bff',
          color: 'white',
          border: 'none',
          borderRadius: '6px',
          cursor: isLoading ? 'wait' : 'pointer',
          fontSize: '14px',
          fontWeight: '600',
          boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}
      >
        {isLoading ? (
          <>
            <span>⏳</span>
            <span>Getting Download Link...</span>
          </>
        ) : (
          <>
            <span>🔗</span>
            <span>Get Velociraptor Download Link</span>
          </>
        )}
      </button>

      {downloadInfo && (
        <div style={{
          backgroundColor: '#e7f3ff',
          border: '1px solid #007bff',
          borderRadius: '6px',
          padding: '15px',
          fontSize: '13px'
        }}>
          <p style={{ fontWeight: 'bold', marginBottom: '10px', color: '#007bff' }}>
            📥 Download Links Ready:
          </p>

          <div style={{ marginBottom: '10px' }}>
            <strong>1. Memory Dump Direct Download:</strong>
            <button
              onClick={() => {
                // Open download URL in new tab with auto-close after download starts
                const downloadWindow = window.open('', '_blank');

                if (downloadWindow) {
                  // Write a simple page with auto-download and auto-close
                  downloadWindow.document.write(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                      <title>Downloading Memory Dump...</title>
                      <style>
                        body {
                          font-family: Arial, sans-serif;
                          display: flex;
                          flex-direction: column;
                          justify-content: center;
                          align-items: center;
                          height: 100vh;
                          margin: 0;
                          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                          color: white;
                        }
                        .container {
                          text-align: center;
                          padding: 40px;
                          background: rgba(255, 255, 255, 0.1);
                          border-radius: 10px;
                          backdrop-filter: blur(10px);
                        }
                        .spinner {
                          border: 4px solid rgba(255, 255, 255, 0.3);
                          border-top: 4px solid white;
                          border-radius: 50%;
                          width: 50px;
                          height: 50px;
                          animation: spin 1s linear infinite;
                          margin: 20px auto;
                        }
                        @keyframes spin {
                          0% { transform: rotate(0deg); }
                          100% { transform: rotate(360deg); }
                        }
                        .message {
                          font-size: 18px;
                          margin-top: 20px;
                        }
                        .countdown {
                          font-size: 14px;
                          margin-top: 10px;
                          opacity: 0.8;
                        }
                      </style>
                    </head>
                    <body>
                      <div class="container">
                        <div class="spinner"></div>
                        <div class="message">🧠 Starting Memory Dump Download...</div>
                        <div class="countdown">This window will close automatically in <span id="timer">5</span> seconds</div>
                        <div style="margin-top: 20px; font-size: 12px; opacity: 0.7;">
                          If download doesn't start, you may need to login to Velociraptor first
                        </div>
                      </div>
                      <script>
                        // Start download immediately
                        window.location.href = '${downloadInfo.download_url}';

                        // Countdown and auto-close
                        let seconds = 5;
                        const timerElement = document.getElementById('timer');
                        const countdown = setInterval(() => {
                          seconds--;
                          timerElement.textContent = seconds;
                          if (seconds <= 0) {
                            clearInterval(countdown);
                            window.close();
                          }
                        }, 1000);
                      </script>
                    </body>
                    </html>
                  `);
                  downloadWindow.document.close();
                }
              }}
              style={{
                display: 'block',
                width: '100%',
                marginTop: '5px',
                padding: '8px 12px',
                backgroundColor: '#dc3545',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                textAlign: 'center',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              🧠 Download Memory Dump ({downloadInfo.filename})
            </button>
            <p style={{ fontSize: '11px', color: '#666', marginTop: '5px' }}>
              ✓ Opens new tab, starts download, and closes automatically
            </p>
          </div>

          <div style={{ marginBottom: '10px' }}>
            <strong>2. Download Full Flow (ZIP) - Via Velociraptor:</strong>
            <button
              onClick={() => window.open(downloadInfo.flow_zip_url, '_blank')}
              style={{
                display: 'block',
                width: '100%',
                marginTop: '5px',
                padding: '8px 12px',
                backgroundColor: '#28a745',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                textAlign: 'center',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              ⬇️ Download ZIP from Velociraptor
            </button>
            <p style={{ fontSize: '11px', color: '#666', marginTop: '5px' }}>
              ⚠️ Requires Velociraptor Web UI login
            </p>
          </div>

          <div>
            <strong>3. Browse VFS - Via Velociraptor:</strong>
            <button
              onClick={() => window.open(downloadInfo.vfs_url, '_blank')}
              style={{
                display: 'block',
                width: '100%',
                marginTop: '5px',
                padding: '8px 12px',
                backgroundColor: '#6c757d',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                textAlign: 'center',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              📂 Open VFS Browser
            </button>
            <p style={{ fontSize: '11px', color: '#666', marginTop: '5px' }}>
              ⚠️ Requires Velociraptor Web UI login
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

const TriageAnalysis = () => {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();

  const downloadData = (data, filename, toolName) => {
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}_${toolName}_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };


  const getToolIcon = (toolName) => {
    const iconMap = {
      'pslist': '📋',
      'process_tracker': '🔍',
      'netstat': '🌐',
      'scheduled_tasks': '⏰',
      'windows_sys_programs': '📦',
      'amcache': '📦',
      'bam': '🎯',
      'userassist': '👤',
      'shimcache': '🔄',
      'prefetch': '⚡',
      'startup_items': '🚀',
      'memory_acquisition': '💾',
      'linux_pslist': '📋',
      'linux_services': '⚙️',
      'linux_netstat': '🌐',
      'linux_netstat_enriched': '🌐',
      'linux_network_config': '🛡️',
      'linux_users': '👥',
      'linux_groups': '🏢',
      'linux_users_interactive': '👤',
      'linux_users_root': '👑',
      'linux_last_user_login': '🔐',
      'linux_collection_sysconfig': '⚙️',
      'linux_collection_userconfig': '👤',
      'linux_system_pam': '🔒',
      'linux_collection_autoruns': '🚀',
      'linux_crontab': '⏰',
      'linux_collection_syslogs': '📝',
      'linux_collection_history': '📜',
      'linux_apt_history': '📦',
      'linux_mounts': '💾',
      'linux_debian_packages': '📦',
      'linux_rhel_packages': '📦',
      'linux_suse_packages': '📦',
      'windows_services': '⚙️',
      'windows_recentdocs': '📂',
      'windows_shellbags': '🗂️',
      'virustotal_analysis': '🛡️'
    };
    return iconMap[toolName] || '📄';
  };

  const getToolDisplayName = (toolName) => {
    const nameMap = {
      'pslist': 'Process List',
      'process_tracker': 'Process Tracker',
      'netstat': 'Network Statistics',
      'scheduled_tasks': 'Scheduled Tasks',
      'windows_sys_programs': 'Installed Programs',
      'amcache': 'AMCache Analysis',
      'bam': 'BAM Evidence',
      'userassist': 'UserAssist Registry',
      'shimcache': 'ShimCache Data',
      'prefetch': 'Prefetch Files',
      'startup_items': 'Startup Items',
      'memory_acquisition': 'Memory Acquisition',
      'linux_pslist': 'Linux Process List',
      'linux_services': 'Linux Services',
      'linux_netstat': 'Linux Network Statistics',
      'linux_netstat_enriched': 'Linux Network Statistics (Enriched)',
      'linux_network_config': 'Linux Network Configuration',
      'linux_users': 'Linux Users',
      'linux_groups': 'Linux Groups',
      'linux_users_interactive': 'Interactive Users',
      'linux_users_root': 'Root Users',
      'linux_last_user_login': 'Last User Login',
      'linux_command_history': 'Command History',
      'linux_collection_sysconfig': 'System Config',
      'linux_collection_userconfig': 'User Config',
      'linux_system_pam': 'PAM Configuration',
      'linux_collection_autoruns': 'Linux Autoruns',
      'linux_crontab': 'Crontab',
      'linux_collection_syslogs': 'System Logs',
      'linux_apt_history': 'APT History',
      'linux_mounts': 'Linux Mount Points',
      'linux_debian_packages': 'Debian Packages',
      'linux_rhel_packages': 'RHEL/CentOS Packages',
      'linux_suse_packages': 'SuSE Packages',
      'windows_services': 'Windows Services',
      'windows_recentdocs': 'Recent Documents',
      'windows_shellbags': 'Shell Bags',
      'virustotal_analysis': 'VirusTotal Analysis'
    };
    return nameMap[toolName] || toolName.replace(/_/g, ' ').toUpperCase();
  };

  const getToolDescription = (toolName) => {
    const descriptionMap = {
      'pslist': 'รายการ processes ที่กำลังทำงานในระบบ Windows',
      'process_tracker': 'ติดตาม processes ด้วย Custom.Windows.ProcessTracker.PSList artifact (ต้องติดตั้งใน Velociraptor server)',
      'netstat': 'การเชื่อมต่อเครือข่ายและพอร์ตที่เปิดใช้งานใน Windows',
      'scheduled_tasks': 'งานที่ตั้งเวลาไว้ในระบบ Windows เพื่อการทำงานอัตโนมัติ',
      'windows_sys_programs': 'รายการโปรแกรมที่ติดตั้งในระบบจาก Registry และ Filesystem',
      'amcache': 'หลักฐานการดำเนินการโปรแกรมจาก AMCache registry',
      'bam': 'Background Activity Moderator - ติดตามการใช้งานแอปพลิเคชัน',
      'userassist': 'บันทึกการใช้งานโปรแกรมของผู้ใช้จาก UserAssist registry',
      'shimcache': 'ข้อมูลแคชของ Application Compatibility Shim',
      'prefetch': 'ไฟล์ Prefetch ที่เก็บข้อมูลการเปิดโปรแกรม',
      'startup_items': 'รายการโปรแกรมที่เปิดอัตโนมัติเมื่อ boot ระบบ Windows',
      'memory_acquisition': 'รวบรวม memory dump สำหรับการวิเคราะห์ malware และ incident response',
      'linux_pslist': 'รายการ processes ที่กำลังทำงานในระบบ Linux',
      'linux_services': 'รายการ services ที่ทำงานอยู่ในระบบ (systemd/init)',
      'linux_netstat': 'การเชื่อมต่อเครือข่ายและพอร์ตที่เปิดใช้งานใน Linux',
      'linux_netstat_enriched': 'การเชื่อมต่อเครือข่ายพร้อมข้อมูล process ที่เชื่อมต่อใน Linux',
      'linux_users': 'บัญชีผู้ใช้ที่มีในระบบ Linux',
      'linux_groups': 'กลุ่มผู้ใช้ที่กำหนดไว้ในระบบ Linux',
      'linux_users_interactive': 'ผู้ใช้ที่สามารถ login เข้าระบบได้ (shell users)',
      'linux_users_root': 'ผู้ใช้ที่มีสิทธิ์ root (UID 0)',
      'linux_last_user_login': 'ประวัติการ login ล่าสุดของผู้ใช้',
      'linux_collection_sysconfig': 'การตั้งค่าระบบ hostname, timezone, kernel parameters',
      'linux_collection_userconfig': 'ไฟล์ config ของผู้ใช้ .bashrc, .profile, .ssh/authorized_keys',
      'linux_system_pam': 'การตั้งค่า Pluggable Authentication Modules (PAM)',
      'linux_collection_autoruns': 'โปรแกรมที่เริ่มทำงานอัตโนมัติ rc.local, init.d, systemd',
      'linux_crontab': 'งาน scheduled tasks ใน crontab',
      'linux_collection_syslogs': 'ไฟล์ log ของระบบ /var/log/',
      'linux_collection_history': 'ประวัติคำสั่งที่ผู้ใช้รัน .bash_history, .zsh_history',
      'linux_apt_history': 'ประวัติการติดตั้ง/ถอนการติดตั้ง packages ด้วย APT',
      'linux_mounts': 'ระบบไฟล์ที่ mount อยู่ในระบบ Linux',
      'linux_debian_packages': 'รายการ packages ที่ติดตั้งในระบบ Debian/Ubuntu (dpkg)',
      'linux_rhel_packages': 'รายการ packages ที่ติดตั้งในระบบ RHEL/CentOS/Fedora (rpm)',
      'linux_suse_packages': 'รายการ packages ที่ติดตั้งในระบบ SuSE (zypper)',
      'windows_services': 'รายการ services ที่ทำงานในระบบ Windows และ startup type',
      'windows_recentdocs': 'เอกสารและไฟล์ที่เปิดล่าสุด (Most Recently Used entries)',
      'windows_shellbags': 'ประวัติการนำทางใน Windows Explorer และ folder access history',
      'virustotal_analysis': 'ผลการตรวจสอบ SHA1 hash ของ high-risk processes กับ VirusTotal'
    };
    return descriptionMap[toolName] || 'ข้อมูลที่รวบรวมจากการวิเคราะห์ระบบ';
  };

  const isToolApplicable = (toolId) => {
    // If no client selected or Windows client, don't restrict yet (checkboxes are handled by OS type)
    if (!clientId.trim() || clientOSType.toLowerCase() !== 'linux') return true;

    // Package managers are platform-specific
    const platform = clientPlatform.toLowerCase();

    if (toolId === 'linux_debian_packages' || toolId === 'linux_apt_history') {
      return platform === 'ubuntu' || platform === 'debian' || platform === 'kali' || platform === 'raspbian' || platform === 'linuxmint' || platform === 'elementary';
    }

    if (toolId === 'linux_rhel_packages') {
      return platform === 'rhel' || platform === 'centos' || platform === 'fedora' || platform === 'rocky' || platform === 'alma' || platform === 'scientific' || platform === 'amazon';
    }

    if (toolId === 'linux_suse_packages') {
      return platform === 'suse' || platform === 'opensuse' || platform === 'sles' || platform === 'sled';
    }

    return true; // All other tools are applicable
  };
  const [clientId, setClientId] = useState('');
  const [hostname, setHostname] = useState('');
  const [isFromImport, setIsFromImport] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSearchingClient, setIsSearchingClient] = useState(false);
  const [analysisResults, setAnalysisResults] = useState(null);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [viewMode, setViewMode] = useState('tabs'); // 'tabs' or 'dashboard'
  const [analyzedClients, setAnalyzedClients] = useState([]);
  const [selectedClient, setSelectedClient] = useState('');
  const [selectedTools, setSelectedTools] = useState([]);
  const [clientOSType, setClientOSType] = useState('');
  const [clientPlatform, setClientPlatform] = useState(''); // distribution name (ubuntu, centos, etc.)
  const [clientInfo, setClientInfo] = useState(null);
  const [velociraptorClientInfo, setVelociraptorClientInfo] = useState(null);
  const [isLoadingVelociraptorInfo, setIsLoadingVelociraptorInfo] = useState(false);
  const [genericClientInfo, setGenericClientInfo] = useState(null); // ข้อมูลจาก Generic.Client.Info

  // Helper: check if genericClientInfo has real data (not just error objects)
  const hasValidGenericClientInfo = genericClientInfo &&
    Array.isArray(genericClientInfo) &&
    genericClientInfo.length > 0 &&
    genericClientInfo.some(item => item && typeof item === 'object' && !item.error && Object.keys(item).length > 0);
  const [isLoadingClients, setIsLoadingClients] = useState(false);
  const [availableClients, setAvailableClients] = useState([]);
  const [customParams, setCustomParams] = useState({}); // เก็บ custom parameters สำหรับแต่ละ tool
  const [isLoadingAvailableClients, setIsLoadingAvailableClients] = useState(false);
  const [showAvailableClients, setShowAvailableClients] = useState(true);
  const [abortController, setAbortController] = useState(null);
  const [dateFilters, setDateFilters] = useState({});
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' หรือ tool name
  const [itemsPerPage, setItemsPerPage] = useState(50); // จำนวนรายการต่อหน้า
  const [currentPage, setCurrentPage] = useState(1); // หน้าปัจจุบัน (สำหรับ Installed Programs)
  const [toolPages, setToolPages] = useState({}); // เก็บหน้าปัจจุบันของแต่ละ tool
  const [hasSearchedClient, setHasSearchedClient] = useState(false); // ติดตามว่ามีการค้นหา client แล้วหรือยัง
  const [analysisTimeout, setAnalysisTimeout] = useState(null); // เก็บ timeout ID สำหรับการวิเคราะห์
  const [activeForensicFlows, setActiveForensicFlows] = useState([]); // เก็บ forensic triage flows ที่กำลังรัน
  const [expandedNetstatRows, setExpandedNetstatRows] = useState(new Set()); // เก็บแถวที่ขยายสำหรับ Linux Network Statistics
  const [eventLogFilters, setEventLogFilters] = useState({}); // { [toolName]: { eventId: '', source: '', keyword: '' } }
  const [expandedEvtxChannels, setExpandedEvtxChannels] = useState(new Set());
  const [expandedEvtxEventIds, setExpandedEvtxEventIds] = useState(new Set());
  const [evtxEventIdPages, setEvtxEventIdPages] = useState({}); // { [eidKey]: currentPage }

  // Linux Network Config download states
  const [networkConfigDownloadStatus, setNetworkConfigDownloadStatus] = useState(null); // "preparing", "ready", "error", null
  const [networkConfigDownloadTaskId, setNetworkConfigDownloadTaskId] = useState(null);
  const [networkConfigDownloadError, setNetworkConfigDownloadError] = useState(null);
  const [networkConfigDownloadInfo, setNetworkConfigDownloadInfo] = useState(null);

  const [commandHistoryDownloadStatus, setCommandHistoryDownloadStatus] = useState(null); // "preparing", "ready", "error", null
  const [commandHistoryDownloadError, setCommandHistoryDownloadError] = useState(null);
  const [commandHistoryDownloadInfo, setCommandHistoryDownloadInfo] = useState(null);

  // Linux System Config download states
  const [sysConfigDownloadStatus, setSysConfigDownloadStatus] = useState(null); // "preparing", "ready", "error", null
  const [sysConfigDownloadTaskId, setSysConfigDownloadTaskId] = useState(null);
  const [sysConfigDownloadError, setSysConfigDownloadError] = useState(null);
  const [sysConfigDownloadInfo, setSysConfigDownloadInfo] = useState(null);

  // Linux User Config download states
  const [userConfigDownloadStatus, setUserConfigDownloadStatus] = useState(null); // "preparing", "ready", "error", null
  const [userConfigDownloadTaskId, setUserConfigDownloadTaskId] = useState(null);
  const [userConfigDownloadError, setUserConfigDownloadError] = useState(null);
  const [userConfigDownloadInfo, setUserConfigDownloadInfo] = useState(null);

  // Linux Autoruns download states
  const [autorunDownloadStatus, setAutorunDownloadStatus] = useState(null); // "preparing", "ready", "error", null
  const [autorunDownloadTaskId, setAutorunDownloadTaskId] = useState(null);
  const [autorunDownloadError, setAutorunDownloadError] = useState(null);
  const [autorunDownloadInfo, setAutorunDownloadInfo] = useState(null);

  // Linux System Logs download states
  const [syslogsDownloadStatus, setSyslogsDownloadStatus] = useState(null); // "preparing", "ready", "error", null
  const [syslogsDownloadTaskId, setSyslogsDownloadTaskId] = useState(null);
  const [syslogsDownloadError, setSyslogsDownloadError] = useState(null);
  const [syslogsDownloadInfo, setSyslogsDownloadInfo] = useState(null);

  // PAM Configuration pagination and sorting state
  const [pamCurrentPage, setPamCurrentPage] = useState(1);
  const [pamSortField, setPamSortField] = useState('pamFile'); // 'pamFile', 'mtime', 'type', 'control', 'module'
  const [pamSortOrder, setPamSortOrder] = useState('asc'); // 'asc' or 'desc'

  // APT History pagination state
  const [aptCurrentPage, setAptCurrentPage] = useState(1);
  const [aptSortField, setAptSortField] = useState('startDate');
  const [aptSortDirection, setAptSortDirection] = useState('desc'); // desc = newest first

  // Linux Mounts expanded options state
  const [expandedMountOptions, setExpandedMountOptions] = useState({});

  // Debian Packages pagination state
  const [debPkgCurrentPage, setDebPkgCurrentPage] = useState(1);

  // RHEL Packages pagination state
  const [rhelPkgCurrentPage, setRhelPkgCurrentPage] = useState(1);

  // SuSE Packages pagination state
  const [susePkgCurrentPage, setSusePkgCurrentPage] = useState(1);

  // Crontab pagination state
  const [crontabsCurrentPage, setCrontabsCurrentPage] = useState(1);
  const [cronscriptsCurrentPage, setCronscriptsCurrentPage] = useState(1);

  // Feature Flags states
  const [featureFlags, setFeatureFlags] = useState({
    enable_yara_glob_scan: false,
    enable_ai_analysis: false
  });

  // Save to Case states
  const [showSaveToCaseDialog, setShowSaveToCaseDialog] = useState(false);
  const [availableCases, setAvailableCases] = useState([]);
  const [isLoadingCases, setIsLoadingCases] = useState(false);
  const [isSavingToCase, setIsSavingToCase] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [newCaseName, setNewCaseName] = useState('');
  const [saveToCaseMode, setSaveToCaseMode] = useState('existing'); // 'existing' or 'new'

  // ใช้ runtime config หรือ fallback เป็น localhost:8001
  const getApiBaseUrl = () => {
    // ลองอ่านจาก window.APP_CONFIG ก่อน (runtime config)
    if (typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL) {
      return window.APP_CONFIG.VELOCIRAPTOR_API_URL;
    }

    // ลองอ่านจาก environment variable (build time)
    if (typeof process !== 'undefined' && process.env?.REACT_APP_VELOCIRAPTOR_API_URL) {
      return process.env.REACT_APP_VELOCIRAPTOR_API_URL;
    }

    // fallback เป็น default
    return '';
  };

  const API_BASE_URL = getApiBaseUrl();

  // Debug: แสดง API URL ที่ใช้
  console.log('TriageAnalysis API_BASE_URL:', API_BASE_URL);

  // รายการ Velociraptor MCP Tools ที่ใช้ได้
  const getWindowsTools = () => {
    const tools = [
      { id: 'pslist', name: 'Process List (PsList)', description: 'ตรวจสอบ process ที่กำลังทำงาน — ดู PID, path, hash, Authenticode signature เพื่อหา malware หรือ process ที่น่าสงสัย' },
      { id: 'process_tracker', name: 'Process Tracker (Custom)', description: 'ติดตาม process tree แบบละเอียด — ดูความสัมพันธ์ parent-child เพื่อหา process injection หรือ living-off-the-land' },
      { id: 'netstat', name: 'Network Statistics (NetStat)', description: 'แสดงการเชื่อมต่อเครือข่ายทั้งหมด — ดู IP/port ปลายทาง, PID ที่เชื่อมต่อ เพื่อหา C2 callback หรือ data exfiltration' },
      { id: 'scheduled_tasks', name: 'Scheduled Tasks', description: 'ตรวจสอบ Scheduled Tasks — ผู้โจมตีมักสร้าง task เพื่อรัน malware ซ้ำตามเวลาที่กำหนด (persistence)' },
      { id: 'windows_sys_programs', name: 'Installed Programs', description: 'แสดงซอฟต์แวร์ที่ติดตั้ง — ตรวจสอบว่ามี remote access tools, hacking tools หรือซอฟต์แวร์ต้องสงสัย' },
      { id: 'startup_items', name: 'Startup Items', description: 'ตรวจสอบโปรแกรมที่เริ่มทำงานอัตโนมัติ — จุดฝังตัวหลักของ malware ผ่าน Registry Run keys, Startup folder' },
      { id: 'amcache', name: 'Execution Evidence (Amcache)', description: 'พิสูจน์ว่าโปรแกรมเคยถูกรันบนเครื่อง — เก็บ SHA1 hash, path, เวลาที่รัน แม้ไฟล์จะถูกลบแล้ว' },
      { id: 'bam', name: 'Execution Evidence (BAM)', description: 'บันทึกโปรแกรมที่ทำงานเบื้องหลัง — ดูเวลาที่รันล่าสุดเพื่อตรวจจับ backdoor ที่ซ่อนตัว' },
      { id: 'userassist', name: 'Execution Evidence (UserAssist)', description: 'แสดงโปรแกรมที่ผู้ใช้เปิดใช้งานผ่าน Explorer — พร้อมจำนวนครั้งและเวลา ใช้พิสูจน์พฤติกรรมผู้ใช้' },
      { id: 'shimcache', name: 'Execution Evidence (ShimCache)', description: 'บันทึกไฟล์ที่ Windows ตรวจสอบความเข้ากันได้ — พิสูจน์ว่าไฟล์เคยอยู่บนเครื่องแม้จะถูกลบไปแล้ว' },
      { id: 'prefetch', name: 'Execution Evidence (Prefetch)', description: 'บันทึกการรันโปรแกรม 128 ตัวล่าสุด — ดูจำนวนครั้ง, เวลาที่รัน, ไฟล์ที่เข้าถึง เพื่อสร้าง timeline' },
      { id: 'windows_services', name: 'Windows Services', description: 'แสดง Windows Services ทั้งหมด — ตรวจจับ service ที่ผู้โจมตีสร้างเพื่อรัน malware ด้วยสิทธิ์ SYSTEM' },
      { id: 'windows_recentdocs', name: 'Recent Documents', description: 'แสดงเอกสารที่เปิดล่าสุด — ตรวจสอบว่าผู้โจมตีเข้าถึงไฟล์สำคัญอะไรบ้าง เช่น ไฟล์ลับ, ฐานข้อมูล' },
      { id: 'windows_shellbags', name: 'Shell Bags', description: 'บันทึกโฟลเดอร์ที่ผู้ใช้เคยเปิดใน Explorer — พิสูจน์การเข้าถึงโฟลเดอร์แม้จะถูกลบหรือ USB ถอดออกแล้ว' },
    ];

    if (featureFlags.enable_yara_glob_scan) {
      tools.push({ id: 'yara_glob', name: 'Yara Glob Scan', description: 'สแกนไฟล์ด้วย YARA rules — ตรวจจับ malware, webshell, เครื่องมือโจมตีจาก pattern ที่กำหนด' });
    }

    return tools;
  };

  const windowsTools = getWindowsTools();

  const windowsEventLogTools = [
    { id: 'windows_eventlogs_cleared', name: 'Event Logs Cleared', description: 'ตรวจจับการลบ Event Log — สัญญาณว่าผู้โจมตีพยายามลบร่องรอย (anti-forensics) ตรวจ EventID 1102, 104', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_dhcp', name: 'DHCP Events', description: 'ประวัติ DHCP — ติดตามการรับ IP address เพื่อระบุช่วงเวลาที่เครื่องเชื่อมต่อเครือข่าย', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_evtx', name: 'Event Log Files', description: 'ดึง Event Log ตาม Channel และ Event ID ที่กำหนด — ใช้สำหรับค้นหา events เฉพาะจาก Security, System, Application', supportsDateFilter: true, dateParams: ['StartDate', 'EndDate'], supportsCustomParams: true, customParams: ['ChannelRegex', 'IDRegex'] },
    { id: 'windows_eventlogs_evtxhunter', name: 'Event Log Hunter', description: 'ค้นหาข้อความหรือ IOC ข้าม Event Log ทุกไฟล์ — ใช้ regex เพื่อหา IP, domain, filename ที่เกี่ยวข้องกับเหตุการณ์', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'], supportsCustomParams: true, customParams: ['IocRegex', 'IdRegex', 'EvtxGlob', 'WhitelistRegex', 'PathRegex', 'ChannelRegex', 'ProviderRegex'] },
    { id: 'windows_eventlogs_explicit_logon', name: 'Explicit Logon', description: 'ตรวจสอบ EventID 4648 — การใช้ credential ของบัญชีอื่น (RunAs) บ่งชี้ lateral movement หรือ privilege escalation', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_kerberoasting', name: 'Kerberoasting Detection', description: 'ตรวจจับ Kerberoasting — วิเคราะห์ TGS ticket requests (EventID 4769) ที่ใช้ encryption type อ่อนเพื่อขโมย credential', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_modifications', name: 'Event Log Modifications', description: 'ตรวจจับการแก้ไข Event Log config — ผู้โจมตีอาจปิด audit policy เพื่อหยุดการบันทึก log', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_powershell_module', name: 'PowerShell Module Loading', description: 'บันทึก PowerShell module ที่ถูกโหลด (EventID 4103) — ตรวจจับ module ที่ใช้โจมตี เช่น Invoke-Mimikatz', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_powershell_scriptblock', name: 'PowerShell Script Execution', description: 'บันทึก PowerShell ScriptBlock (EventID 4104) — เปิดเผยคำสั่งที่ถูกรันแม้จะถูก obfuscate/encode', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_rdp_auth', name: 'RDP Authentication', description: 'วิเคราะห์การเชื่อมต่อ Remote Desktop — ดู IP ต้นทาง, ผู้ใช้, เวลา เพื่อตรวจสอบ lateral movement', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] },
    { id: 'windows_eventlogs_scheduled_tasks', name: 'Scheduled Task Events', description: 'บันทึกการสร้าง/แก้ไข/รัน Scheduled Tasks จาก Event Log — ตรวจจับ persistence ที่ตั้งเวลาไว้', supportsDateFilter: true, dateParams: ['DateAfter', 'DateBefore'] }
  ];

  // Tools ที่รองรับ date filtering
  const toolsWithDateSupport = windowsEventLogTools.filter(tool => tool.supportsDateFilter);

  const linuxTools = [
    // Process & System Info
    { id: 'linux_pslist', name: 'Linux Process List', description: 'ตรวจสอบ process ที่กำลังทำงาน — หา process ที่น่าสงสัย เช่น cryptominer, reverse shell, backdoor' },
    { id: 'linux_services', name: 'Linux Services', description: 'แสดง systemd services ทั้งหมด — ตรวจจับ service ที่ผู้โจมตีสร้างเพื่อฝังตัวในระบบ' },

    // Network
    { id: 'linux_netstat_enriched', name: 'Linux Network Statistics', description: 'แสดงการเชื่อมต่อเครือข่ายพร้อม process — หา C2 callback, reverse shell, การส่งข้อมูลออกทาง port ผิดปกติ' },
    { id: 'linux_network_config', name: 'Linux Network Configuration', description: 'ตรวจสอบ DNS, /etc/hosts, IP forwarding, ARP, firewall — หา DNS hijacking หรือ network config ที่ถูกแก้ไข' },

    // User & Group Management
    { id: 'linux_users', name: 'Linux Users', description: 'แสดงบัญชีผู้ใช้ทั้งหมด — ตรวจจับ user ที่ถูกสร้างโดยผู้โจมตี หรือ UID 0 ที่ซ่อนอยู่' },
    { id: 'linux_groups', name: 'Linux Groups', description: 'แสดงกลุ่มผู้ใช้ — ตรวจสอบว่า user ใดอยู่ในกลุ่ม sudo, admin, wheel, docker ที่ให้สิทธิ์สูง' },
    { id: 'linux_users_interactive', name: 'Interactive Users', description: 'แสดงเฉพาะ user ที่มี shell สามารถ login ได้ — กรองเฉพาะบัญชีที่ผู้โจมตีใช้งานได้จริง' },
    { id: 'linux_users_root', name: 'Root Users', description: 'แสดง user ที่มี UID 0 (สิทธิ์ root) — ปกติควรมีแค่ root ถ้ามีมากกว่า 1 ต้องตรวจสอบทันที' },
    { id: 'linux_last_user_login', name: 'Last User Login', description: 'ประวัติ login ล่าสุดของทุก user — ดูว่าใครเข้าระบบเมื่อไหร่ จาก IP ไหน ผ่าน TTY อะไร' },
    { id: 'linux_command_history', name: 'Command History', description: 'รวบรวม bash/zsh history ของทุก user — ตรวจจับคำสั่งโจมตี, การดาวน์โหลด malware, lateral movement' },

    // System Configuration
    { id: 'linux_collection_sysconfig', name: 'System Config', description: 'เก็บ hostname, timezone, kernel parameters — ใช้ระบุตัวตนเครื่อง และตรวจจับ kernel parameter ที่ถูกแก้' },
    { id: 'linux_collection_userconfig', name: 'User Config', description: 'เก็บ .bashrc, .profile, .ssh/authorized_keys — ตรวจจับ backdoor ที่ซ่อนใน config หรือ SSH key ที่ถูกเพิ่ม' },
    { id: 'linux_system_pam', name: 'PAM Configuration', description: 'ตรวจสอบ PAM modules — ผู้โจมตีอาจแก้ไข PAM เพื่อ bypass authentication หรือบันทึก password' },

    // Persistence & Autoruns
    { id: 'linux_collection_autoruns', name: 'Linux Autoruns', description: 'ตรวจสอบจุดฝังตัว — rc.local, init.d, systemd enabled, ld.so.preload (rootkit indicator)' },
    { id: 'linux_crontab', name: 'Crontab', description: 'แสดง cron jobs ทั้งหมด — ตรวจจับงานที่ตั้งเวลาไว้เพื่อรัน backdoor, cryptominer หรือ reverse shell' },

    // Logs & History
    { id: 'linux_collection_syslogs', name: 'System Logs', description: 'เก็บ syslog, auth.log, kern.log — ใช้สร้าง timeline เหตุการณ์, ดู login attempts, error ระบบ' },
    { id: 'linux_apt_history', name: 'APT History', description: 'ประวัติ install/upgrade/remove packages — ดูว่ามีการติดตั้งอะไรเพิ่มในช่วงที่ถูกโจมตี' },

    // Storage & Filesystem
    { id: 'linux_mounts', name: 'Linux Mounts', description: 'แสดง mounted filesystems — ตรวจจับ NFS/CIFS mounts ที่ผิดปกติ หรือ tmpfs ที่ใช้ซ่อน malware' },

    // Package Management
    { id: 'linux_debian_packages', name: 'Debian Packages', description: 'แสดง packages ที่ติดตั้ง (dpkg) — ตรวจสอบว่ามี hacking tools, backdoor packages หรือ trojanized software' },
    { id: 'linux_rhel_packages', name: 'RHEL/CentOS Packages', description: 'แสดง packages ที่ติดตั้ง (rpm) — สำหรับระบบ RHEL/CentOS/Fedora ตรวจสอบซอฟต์แวร์ที่ถูกเพิ่ม' },
    { id: 'linux_suse_packages', name: 'SuSE Packages', description: 'แสดง packages ที่ติดตั้ง (zypper) — สำหรับระบบ SuSE/openSUSE ตรวจสอบซอฟต์แวร์ที่ถูกเพิ่ม' }
  ];

  // Load feature flags on mount
  useEffect(() => {
    const loadFeatureFlags = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/feature-flags`);
        if (response.ok) {
          const data = await response.json();
          setFeatureFlags(data);
          console.log('✅ Feature flags loaded:', data);
        } else {
          console.warn('⚠️ Failed to load feature flags, using defaults');
        }
      } catch (error) {
        console.warn('⚠️ Error loading feature flags:', error);
      }
    };
    loadFeatureFlags();
  }, []);

  useEffect(() => {
    // โหลดรายการ clients ที่วิเคราะห์แล้ว
    loadAnalyzedClients();

    // โหลดรายการ online clients ทันทีเมื่อเปิดหน้า
    fetchOnlineClients();

    // Clear selected tools เมื่อเริ่มต้น component ใหม่
    setSelectedTools([]);

    // Pre-fill client from URL query params (e.g. from Import Collection)
    const qClientId = searchParams.get('client_id');
    const qHostname = searchParams.get('hostname');
    if (qClientId) {
      setClientId(qClientId);
      setHostname(qHostname || qClientId);
      setClientOSType('windows');
      setHasSearchedClient(true);
      setIsFromImport(true);
      setSuccessMessage(`Client ${qHostname || qClientId} (${qClientId}) loaded from import`);
    }
  }, []);

  // Listen for forensic triage start events
  useEffect(() => {
    const handleForensicTriageStart = (event) => {
      const { clientId, flowId, hostname } = event.detail;
      console.log('📊 Forensic Triage Progress Started:', { clientId, flowId, hostname });

      setActiveForensicFlows(prev => {
        const exists = prev.find(f => f.clientId === clientId && f.flowId === flowId);
        if (!exists) {
          return [...prev, { clientId, flowId, hostname }];
        }
        return prev;
      });
    };

    window.addEventListener('forensic-triage-start', handleForensicTriageStart);

    return () => {
      window.removeEventListener('forensic-triage-start', handleForensicTriageStart);
    };
  }, []);

  const loadAnalyzedClients = async () => {
    setIsLoadingClients(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/clients`);
      if (response.ok) {
        const data = await response.json();
        setAnalyzedClients(data.clients || []);
      }
    } catch (error) {
      console.error('Error loading analyzed clients:', error);
    } finally {
      setIsLoadingClients(false);
    }
  };

  const fetchOnlineClients = async () => {
    setIsLoadingAvailableClients(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/available-clients?online_only=true`);
      if (response.ok) {
        const data = await response.json();
        if (data.clients && Array.isArray(data.clients)) {
          // Store full client objects [{client_id, hostname, ...}]
          setAvailableClients(data.clients);
          console.log(`✅ Loaded ${data.clients.length} online clients:`, data.clients);
        } else {
          setAvailableClients([]);
        }
      } else {
        setAvailableClients([]);
      }
    } catch (error) {
      console.error('Error loading online clients:', error);
      setAvailableClients([]);
    } finally {
      setIsLoadingAvailableClients(false);
    }
  };

  const handleListAvailableClients = async () => {
    // Refresh client list without clearing current selection
    setShowAvailableClients(true);
    await fetchOnlineClients();
  };

  const handleToolSelection = (toolId) => {
    setSelectedTools(prev => {
      if (prev.includes(toolId)) {
        return prev.filter(id => id !== toolId);
      } else {
        return [...prev, toolId];
      }
    });
  };

  const handleSelectAllTools = () => {
    const allTools = [...windowsTools, ...windowsEventLogTools, ...linuxTools];
    setSelectedTools(allTools.map(tool => tool.id));
  };

  const handleSelectWindowsTools = () => {
    const currentEventLogTools = selectedTools.filter(id => windowsEventLogTools.some(tool => tool.id === id));
    const currentLinuxTools = selectedTools.filter(id => linuxTools.some(tool => tool.id === id));
    setSelectedTools([...windowsTools.map(tool => tool.id), ...currentEventLogTools, ...currentLinuxTools]);
  };

  const handleDeselectWindowsTools = () => {
    const currentEventLogTools = selectedTools.filter(id => windowsEventLogTools.some(tool => tool.id === id));
    const currentLinuxTools = selectedTools.filter(id => linuxTools.some(tool => tool.id === id));
    setSelectedTools([...currentEventLogTools, ...currentLinuxTools]);
  };

  const handleSelectLinuxTools = () => {
    const currentWindowsTools = selectedTools.filter(id => [...windowsTools, ...windowsEventLogTools].some(tool => tool.id === id));
    const applicableLinuxTools = linuxTools.filter(tool => isToolApplicable(tool.id)).map(tool => tool.id);
    setSelectedTools([...currentWindowsTools, ...applicableLinuxTools]);
  };

  const handleDeselectLinuxTools = () => {
    const currentWindowsTools = selectedTools.filter(id => [...windowsTools, ...windowsEventLogTools].some(tool => tool.id === id));
    setSelectedTools(currentWindowsTools);
  };

  const handleSelectEventLogTools = () => {
    const currentNonEventLogTools = selectedTools.filter(id =>
      !windowsEventLogTools.some(tool => tool.id === id)
    );
    setSelectedTools([...currentNonEventLogTools, ...windowsEventLogTools.map(tool => tool.id)]);
  };

  const handleDeselectEventLogTools = () => {
    const currentNonEventLogTools = selectedTools.filter(id =>
      !windowsEventLogTools.some(tool => tool.id === id)
    );
    setSelectedTools(currentNonEventLogTools);
  };

  const handleDeselectAllTools = () => {
    setSelectedTools([]);
  };

  // ฟังก์ชันสำหรับจัดการ date filters
  const handleDateFilterChange = (toolId, paramName, value) => {
    setDateFilters(prev => ({
      ...prev,
      [toolId]: {
        ...prev[toolId],
        [paramName]: value
      }
    }));
  };

  // ฟังก์ชันสำหรับ format วันที่เป็น ISO format ที่ Velociraptor ต้องการ
  const formatDateForVelociraptor = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    // Format: YYYY-MM-DDTHH:mm:ssZ
    return date.toISOString();
  };

  // ตรวจสอบว่า tool นี้มี date filters ที่เลือกไว้หรือไม่
  const hasActiveDateFilters = (toolId) => {
    const filters = dateFilters[toolId];
    if (!filters) return false;

    const tool = toolsWithDateSupport.find(t => t.id === toolId);
    if (!tool) return false;

    return tool.dateParams.some(param => filters[param]);
  };

  // Handler สำหรับ custom parameters
  const handleCustomParamChange = (toolId, paramName, value) => {
    setCustomParams(prev => ({
      ...prev,
      [toolId]: {
        ...prev[toolId],
        [paramName]: value
      }
    }));
  };

  const handleAnalyze = async () => {
    if (!clientId.trim()) {
      setError('กรุณาระบุ Client ID');
      return;
    }

    if (selectedTools.length === 0) {
      setError('กรุณาเลือกอย่างน้อย 1 Tool สำหรับการวิเคราะห์');
      return;
    }

    // Validate required date filters for Event Log Files (EVTX)
    if (selectedTools.includes('windows_eventlogs_evtx')) {
      const startDate = dateFilters['shared_startdate_enddate']?.['StartDate'] ||
        dateFilters['windows_eventlogs_evtx']?.['StartDate'];
      const endDate = dateFilters['shared_startdate_enddate']?.['EndDate'] ||
        dateFilters['windows_eventlogs_evtx']?.['EndDate'];
      if (!startDate || !endDate) {
        setError('Event Log Files: กรุณาระบุ Start Date และ End Date (บังคับ)');
        return;
      }
      // Validate required ChannelRegex
      const channelRegex = customParams['windows_eventlogs_evtx']?.['ChannelRegex'];
      if (!channelRegex || !channelRegex.trim()) {
        setError('Event Log Files: กรุณาระบุ Channels (บังคับ) เช่น Security, System, Application');
        return;
      }
    }

    // Validate required fields for Event Log Hunter (EvtxHunter)
    if (selectedTools.includes('windows_eventlogs_evtxhunter')) {
      const dateAfter = dateFilters['shared_dateafter_datebefore']?.['DateAfter'] ||
        dateFilters['windows_eventlogs_evtxhunter']?.['DateAfter'];
      const dateBefore = dateFilters['shared_dateafter_datebefore']?.['DateBefore'] ||
        dateFilters['windows_eventlogs_evtxhunter']?.['DateBefore'];
      if (!dateAfter || !dateBefore) {
        setError('Event Log Hunter: กรุณาระบุ Date After และ Date Before (บังคับ)');
        return;
      }
      const iocRegex = customParams['windows_eventlogs_evtxhunter']?.['IocRegex'];
      if (!iocRegex || !iocRegex.trim()) {
        setError('Event Log Hunter: กรุณาระบุ IOC Regex (บังคับ) เช่น malware\\.exe|suspicious\\.dll');
        return;
      }
    }

    setIsAnalyzing(true);
    setError('');
    // Clear previous analysis results but preserve windows_sys_programs (Installed Programs)
    setAnalysisResults(prev => prev?.windows_sys_programs ? { windows_sys_programs: prev.windows_sys_programs } : null);
    setToolPages({}); // Reset pagination
    setCrontabsCurrentPage(1);
    setCronscriptsCurrentPage(1);
    setActiveTab('clientInfo'); // Switch to client info tab

    // Reset all download states so new analysis starts fresh
    setNetworkConfigDownloadStatus(null);
    setNetworkConfigDownloadTaskId(null);
    setNetworkConfigDownloadError(null);
    setNetworkConfigDownloadInfo(null);
    setCommandHistoryDownloadStatus(null);
    setCommandHistoryDownloadError(null);
    setCommandHistoryDownloadInfo(null);
    setSysConfigDownloadStatus(null);
    setSysConfigDownloadTaskId(null);
    setSysConfigDownloadError(null);
    setSysConfigDownloadInfo(null);
    setUserConfigDownloadStatus(null);
    setUserConfigDownloadTaskId(null);
    setUserConfigDownloadError(null);
    setUserConfigDownloadInfo(null);
    setAutorunDownloadStatus(null);
    setAutorunDownloadTaskId(null);
    setAutorunDownloadError(null);
    setAutorunDownloadInfo(null);
    setSyslogsDownloadStatus(null);
    setSyslogsDownloadTaskId(null);
    setSyslogsDownloadError(null);
    setSyslogsDownloadInfo(null);

    // สร้าง AbortController สำหรับการหยุดการทำงาน
    const controller = new AbortController();
    setAbortController(controller);

    // ตั้ง timeout สำหรับการวิเคราะห์ (เพิ่มเป็น 2 เท่า)
    // 20 นาที: memory acquisition
    // 40 นาที: forensic triage (ใช้เวลานาน)
    // 20 นาที: Linux tools หลายตัว (>5 tools) หรือ tools > 10 ตัว
    // 10 นาที: tools อื่นๆ
    const isMemoryTool = selectedTools.includes('memory_acquisition');
    const isForensicTriage = selectedTools.includes('forensic_triage');
    const isYaraGlob = selectedTools.includes('yara_glob');
    const isMultipleLinuxTools = selectedTools.filter(t => t.startsWith('linux_')).length > 5;
    const isManyTools = selectedTools.length > 10;

    // คำนวณ timeout: memory > forensic > yara > many tools/linux > default
    let timeoutDuration;
    if (isMemoryTool) {
      timeoutDuration = 1200000; // 20 min
    } else if (isForensicTriage) {
      timeoutDuration = 2400000; // 40 min
    } else if (isYaraGlob) {
      timeoutDuration = 1200000; // 20 min for Yara scans
    } else if (isMultipleLinuxTools || isManyTools) {
      timeoutDuration = 1200000; // 20 min for many tools
    } else {
      timeoutDuration = 600000; // 10 min default
    }

    const timeoutId = setTimeout(() => {
      console.error('Analysis timeout after', timeoutDuration / 1000, 'seconds');
      setIsAnalyzing(false);
      controller.abort();
    }, timeoutDuration);

    setAnalysisTimeout(timeoutId);

    try {
      // เตรียม date filters สำหรับ tools ที่รองรับ
      const toolDateFilters = {};

      // ดึงค่า shared date filters สำหรับ Windows Event Log tools
      const sharedDateAfter = dateFilters['shared_dateafter_datebefore']?.['DateAfter'];
      const sharedDateBefore = dateFilters['shared_dateafter_datebefore']?.['DateBefore'];

      // ดึงค่า shared date filters สำหรับ EVTX tools (StartDate/EndDate)
      const sharedStartDate = dateFilters['shared_startdate_enddate']?.['StartDate'];
      const sharedEndDate = dateFilters['shared_startdate_enddate']?.['EndDate'];

      Object.keys(dateFilters).forEach(toolId => {
        if (selectedTools.includes(toolId) && hasActiveDateFilters(toolId)) {
          const tool = toolsWithDateSupport.find(t => t.id === toolId);
          if (tool) {
            toolDateFilters[toolId] = {};
            tool.dateParams.forEach(param => {
              if (dateFilters[toolId][param]) {
                toolDateFilters[toolId][param] = formatDateForVelociraptor(dateFilters[toolId][param]);
              }
            });
          }
        }
      });

      // เพิ่ม shared date filters สำหรับ Windows Event Log tools ที่ถูกเลือก
      selectedTools.forEach(toolId => {
        const tool = windowsEventLogTools.find(t => t.id === toolId);
        if (tool && tool.supportsDateFilter) {
          // ถ้า tool นี้ใช้ DateAfter/DateBefore
          if (tool.dateParams.includes('DateAfter') || tool.dateParams.includes('DateBefore')) {
            if (sharedDateAfter || sharedDateBefore) {
              if (!toolDateFilters[toolId]) {
                toolDateFilters[toolId] = {};
              }
              if (sharedDateAfter) {
                toolDateFilters[toolId]['DateAfter'] = formatDateForVelociraptor(sharedDateAfter);
              }
              if (sharedDateBefore) {
                toolDateFilters[toolId]['DateBefore'] = formatDateForVelociraptor(sharedDateBefore);
              }
            }
          }
          // ถ้า tool นี้ใช้ StartDate/EndDate (เช่น windows_eventlogs_evtx)
          else if (tool.dateParams.includes('StartDate') || tool.dateParams.includes('EndDate')) {
            if (sharedStartDate || sharedEndDate) {
              if (!toolDateFilters[toolId]) {
                toolDateFilters[toolId] = {};
              }
              if (sharedStartDate) {
                toolDateFilters[toolId]['StartDate'] = formatDateForVelociraptor(sharedStartDate);
              }
              if (sharedEndDate) {
                toolDateFilters[toolId]['EndDate'] = formatDateForVelociraptor(sharedEndDate);
              }
            }
          }
        }
      });

      // Strip display-only keys (prefixed with _) from custom params
      const cleanedParams = {};
      for (const [toolId, params] of Object.entries(customParams)) {
        cleanedParams[toolId] = {};
        for (const [k, v] of Object.entries(params || {})) {
          if (!k.startsWith('_')) cleanedParams[toolId][k] = v;
        }
      }

      const requestBody = {
        client_id: clientId.trim(),
        hostname: clientInfo?.Hostname || clientInfo?.hostname || hostname || '',
        os_type: clientOSType || clientInfo?.OSType || '',
        tools: selectedTools,
        date_filters: toolDateFilters,
        custom_params: cleanedParams
      };

      console.log('Sending triage analysis request:', requestBody);
      console.log('📅 Date filters summary:', {
        'DateAfter/DateBefore tools': Object.keys(toolDateFilters).filter(id =>
          toolDateFilters[id].DateAfter || toolDateFilters[id].DateBefore
        ).length,
        'StartDate/EndDate tools': Object.keys(toolDateFilters).filter(id =>
          toolDateFilters[id].StartDate || toolDateFilters[id].EndDate
        ).length,
        'Details': toolDateFilters
      });
      console.log('🔧 Custom parameters:', customParams);

      const response = await fetch(`${API_BASE_URL}/api/triage/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      const data = await response.json();

      console.log('API Response:', data);
      console.log('Response status:', response.status);
      console.log('Response ok:', response.ok);

      // Clear timeout immediately after receiving response
      if (analysisTimeout) {
        clearTimeout(analysisTimeout);
        setAnalysisTimeout(null);
        console.log('✅ Timeout cleared after receiving response');
      }

      if (response.ok) {
        console.log('Setting analysis results:', data.data);
        // Merge new results with existing results to preserve Installed Programs and other data
        setAnalysisResults(prevResults => ({
          ...prevResults,
          ...data.data
        }));
        setSelectedClient(clientId);

        // Debug: Check selected tools
        console.log('🔍 DEBUG: selectedTools =', selectedTools);
        console.log('🔍 DEBUG: includes forensic_triage?', selectedTools.includes('forensic_triage'));

        // Start Progress Tracking for Forensic Triage
        if (selectedTools.includes('forensic_triage')) {
          console.log('🔍 Forensic Triage tool detected, starting progress tracking...');

          const flowId = data.data?.flow_id;

          if (flowId) {
            console.log('✅ Flow ID found:', flowId);
            const hostnameForProgress = data.data?.hostname || data.data?.client_hostname || hostname || clientId;

            console.log('🚀 Starting forensic triage tracking...');
            startForensicTriageTracking(clientId, flowId, hostnameForProgress);
          } else {
            console.warn('⚠️ No flow_id in response. Cannot start progress tracking.');
            console.log('Response data:', data.data);
          }
        }

        // Log Installed Programs statistics if available
        if (data.data && data.data.windows_sys_programs) {
          const programsData = data.data.windows_sys_programs;
          let extractedPrograms = [];

          // Extract from MCP response format
          if (programsData.content && Array.isArray(programsData.content)) {
            const textContent = programsData.content.find(item => item.type === 'text');
            if (textContent && textContent.text) {
              try {
                const parsed = JSON.parse(textContent.text);
                if (Array.isArray(parsed)) {
                  extractedPrograms = parsed;
                } else if (parsed.programs && Array.isArray(parsed.programs)) {
                  extractedPrograms = parsed.programs;
                }
              } catch (e) {
                extractedPrograms = [];
              }
            }
          } else if (Array.isArray(programsData)) {
            extractedPrograms = programsData;
          }

          if (extractedPrograms.length > 0) {
            const totalItems = extractedPrograms.length;
            const itemsWithDisplayName = extractedPrograms.filter(prog => prog.DisplayName).length;
            const itemsWithoutDisplayName = totalItems - itemsWithDisplayName;

            console.log('\n📦 ========== Installed Programs Statistics ==========');
            console.log(`   Total items collected: ${totalItems}`);
            console.log(`   ✅ Items with DisplayName: ${itemsWithDisplayName}`);
            console.log(`   ❌ Items without DisplayName (filtered): ${itemsWithoutDisplayName}`);
            console.log('====================================================\n');
          }
        }

        // โหลดรายการ clients ใหม่
        await loadAnalyzedClients();

        // Auto-expand results section after analysis completes
        // Switch to first completed tool or stay on overview if there are results
        if (data.data && Object.keys(data.data).length > 0) {
          // Find the first tool that has results
          const firstToolWithResults = selectedTools.find(toolId => data.data[toolId]);
          if (firstToolWithResults) {
            setActiveTab(firstToolWithResults);
          }
        }
      } else {
        console.error('API Error:', data);
        setError(data.detail || 'เกิดข้อผิดพลาดในการวิเคราะห์');
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        console.log('Analysis was cancelled by user');
        setError(t('analysisCancelled'));
      } else {
        console.error('Error during analysis:', error);

        // ตรวจสอบว่าเป็น SSE error หรือไม่
        if (error.message && error.message.includes('sse')) {
          setError('🔴 SSE Connection Error - การเชื่อมต่อ SSE มีปัญหา กรุณาตรวจสอบ:\n1. MCP server ยังทำงานอยู่หรือไม่\n2. Network connection มีปัญหาหรือไม่\n3. Port 9001 เปิดอยู่หรือไม่');
        } else {
          setError('เกิดข้อผิดพลาดในการเชื่อมต่อกับ server: ' + error.message);
        }
      }
    } finally {
      // Clear timeout
      if (analysisTimeout) {
        clearTimeout(analysisTimeout);
        setAnalysisTimeout(null);
      }

      setIsAnalyzing(false);
      setAbortController(null);
    }
  };

  const handleStop = async () => {
    if (abortController) {
      abortController.abort();
      console.log('Stopping analysis...');

      // Clear timeout
      if (analysisTimeout) {
        clearTimeout(analysisTimeout);
        setAnalysisTimeout(null);
      }

      // เรียก API เพื่อหยุดการวิเคราะห์ที่ backend
      try {
        const response = await fetch(`${API_BASE_URL}/api/triage/stop/${clientId}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
        });

        if (response.ok) {
          const data = await response.json();
          console.log('Stop response:', data);
          setError(t('analysisCancelled'));
        } else {
          console.error('Failed to stop analysis on backend');
          setError(t('analysisCancelled') + ' (อาจยังทำงานอยู่ที่ backend)');
        }
      } catch (error) {
        console.error('Error stopping analysis:', error);
        setError(t('analysisCancelled') + ' (อาจยังทำงานอยู่ที่ backend)');
      }

      setIsAnalyzing(false);
      setAbortController(null);
    }
  };

  const handleLoadResults = async (clientId, analysisId = null) => {
    try {
      const url = analysisId
        ? `${API_BASE_URL}/api/triage/results/${clientId}?analysis_id=${analysisId}`
        : `${API_BASE_URL}/api/triage/results/${clientId}`;
      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json();
        // Replace results entirely — each analysis is independent
        const mergedResults = { ...data.data };
        setAnalysisResults(mergedResults);
        setSelectedClient(clientId);
        setClientId(clientId);
        setHasSearchedClient(true);

        // Auto-switch to first tool tab when Overview is hidden (no AI analysis)
        const hasAI = featureFlags.enable_ai_analysis && mergedResults.ai_analysis;
        if (!hasAI) {
          const nonToolKeys = new Set([
            'ai_analysis', 'client_info', 'high_risk_processes', 'process_tree',
            'analysis_info', 'timeline', 'forensic_triage_download',
            'flow_id', 'hostname', 'client_hostname', 'selected_tools',
            'status', 'started_at', 'completed_at'
          ]);
          const firstTool = Object.keys(mergedResults).find(k => !nonToolKeys.has(k) && mergedResults[k]);
          if (firstTool) {
            setActiveTab(firstTool);
          } else {
            setActiveTab('clientInfo');
          }
        }

        // Log Installed Programs statistics if available
        if (data.data && data.data.windows_sys_programs) {
          const programsData = data.data.windows_sys_programs;
          let extractedPrograms = [];

          // Extract from MCP response format
          if (programsData.content && Array.isArray(programsData.content)) {
            const textContent = programsData.content.find(item => item.type === 'text');
            if (textContent && textContent.text) {
              try {
                const parsed = JSON.parse(textContent.text);
                if (Array.isArray(parsed)) {
                  extractedPrograms = parsed;
                } else if (parsed.programs && Array.isArray(parsed.programs)) {
                  extractedPrograms = parsed.programs;
                }
              } catch (e) {
                extractedPrograms = [];
              }
            }
          } else if (Array.isArray(programsData)) {
            extractedPrograms = programsData;
          }

          if (extractedPrograms.length > 0) {
            const totalItems = extractedPrograms.length;
            const itemsWithDisplayName = extractedPrograms.filter(prog => prog.DisplayName).length;
            const itemsWithoutDisplayName = totalItems - itemsWithDisplayName;

            console.log('\n📦 ========== Installed Programs Statistics ==========');
            console.log(`   Total items collected: ${totalItems}`);
            console.log(`   ✅ Items with DisplayName: ${itemsWithDisplayName}`);
            console.log(`   ❌ Items without DisplayName (filtered): ${itemsWithoutDisplayName}`);
            console.log('====================================================\n');
          }
        }
      } else {
        setError('ไม่พบผลลัพธ์สำหรับ Client ID นี้');
      }
    } catch (error) {
      console.error('Error loading results:', error);
      setError('เกิดข้อผิดพลาดในการโหลดผลลัพธ์');
    }
  };

  const handleDeleteResults = async (clientId) => {
    if (!window.confirm(`คุณต้องการลบผลลัพธ์สำหรับ Client ID: ${clientId} ใช่หรือไม่?`)) {
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/triage/results/${clientId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        // ลบออกจากรายการ
        setAnalyzedClients(prev => prev.filter(c => c.client_id !== clientId));

        // ถ้าเป็น client ที่กำลังแสดงอยู่ ให้ล้างผลลัพธ์
        if (selectedClient === clientId) {
          setAnalysisResults(null);
          setSelectedClient('');
          setClientId('');
          setCommandHistoryDownloadStatus(null);
          setCommandHistoryDownloadError(null);
          setCommandHistoryDownloadInfo(null);
          setNetworkConfigDownloadStatus(null);
          setNetworkConfigDownloadTaskId(null);
          setNetworkConfigDownloadError(null);
          setNetworkConfigDownloadInfo(null);
        }
      }
    } catch (error) {
      console.error('Error deleting results:', error);
      setError('เกิดข้อผิดพลาดในการลบผลลัพธ์');
    }
  };

  const handleClientSelection = (selectedClientId) => {
    setClientId(selectedClientId);
  };

  const handleSearchClientByHostname = async (hostnameParam = null) => {
    const searchHostname = hostnameParam || hostname;

    if (!searchHostname || !searchHostname.trim()) {
      setError('กรุณาระบุ Hostname');
      return;
    }

    setIsSearchingClient(true);
    setError('');
    // Reset previous client data to avoid stale info
    setVelociraptorClientInfo(null);
    setGenericClientInfo(null);
    setClientOSType(''); // Clear OS type immediately when searching for new client
    setClientId(''); // Clear client ID to maintain consistent state
    setHasSearchedClient(false); // Reset search status

    try {
      console.log('Searching for client with hostname:', searchHostname);

      const response = await fetch(`${API_BASE_URL}/api/triage/search-client`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ hostname: searchHostname.trim() }),
      });

      const data = await response.json();

      if (response.ok && data.success && data.client) {
        console.log('🔍 Full API response:', data);
        console.log('📋 Client data received:', data.client);
        console.log('📊 Available client fields:', Object.keys(data.client));
        console.log('🖥️  OSType value:', data.client.OSType);
        console.log('🖥️  OSType type:', typeof data.client.OSType);
        console.log('📋 Client info full:', data.client_info_full);
        setClientId(data.client.client_id);
        setClientOSType(data.client.OSType || '');
        setClientInfo(data.client);
        setHasSearchedClient(true); // ตั้งค่าว่ามีการค้นหา client แล้ว
        setActiveTab('clientInfo'); // ตั้งค่า active tab เป็น Client Info

        // ไม่ใช้ client_info_full อีกต่อไป - จะใช้ข้อมูลจาก Generic.Client.Info แทน
        console.log('ℹ️ Skipping client_info_full - will use Generic.Client.Info instead');

        setError('');
        setSuccessMessage(t('clientSearchSuccess'));
        console.log('✅ Client info set:', data.client);
        console.log('✅ Client OS Type set to:', data.client.OSType);

        // ดึงข้อมูลเพิ่มเติมจาก find_client_info
        try {
          setIsLoadingVelociraptorInfo(true);
          console.log('🔄 Fetching client-info for:', searchHostname.trim());
          const clientInfoResponse = await fetch(`${API_BASE_URL}/api/triage/client-info/${searchHostname.trim()}`);
          console.log('🔄 client-info response status:', clientInfoResponse.status);
          if (clientInfoResponse.ok) {
            const clientInfoData = await clientInfoResponse.json();
            console.log('🔄 client-info response data:', clientInfoData);
            console.log('🔄 success:', clientInfoData.success, 'has data:', !!clientInfoData.data);
            if (clientInfoData.success && clientInfoData.data) {
              console.log('📊 Velociraptor client info:', clientInfoData.data);
              setVelociraptorClientInfo(clientInfoData.data);

              // อัปเดต clientOSType จาก client_info MCP tool
              if (clientInfoData.data.OSType) {
                console.log('🖥️  Updating OSType from client_info:', clientInfoData.data.OSType);
                setClientOSType(clientInfoData.data.OSType);
              }
            }
          }
        } catch (err) {
          console.error('Error fetching detailed client info:', err);
        } finally {
          setIsLoadingVelociraptorInfo(false);
        }

        // ล้างข้อความสำเร็จหลังจาก 3 วินาที
        setTimeout(() => {
          setSuccessMessage('');
        }, 3000);

        // เรียก Generic.Client.Info artifact ทันที
        console.log('📊 Getting Generic.Client.Info...');
        let hasLinuxPackages = false;
        try {
          const clientInfoResponse = await fetch(`${API_BASE_URL}/api/triage/generic-client-info`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ client_id: data.client.client_id }),
          });

          const clientInfoData = await clientInfoResponse.json();

          if (clientInfoResponse.ok && clientInfoData.success) {
            console.log('✅ Generic.Client.Info retrieved:', clientInfoData);
            console.log('📁 Saved to:', clientInfoData.saved_to);
            console.log('📊 Data:', clientInfoData.data);
            console.log('📊 Data type:', typeof clientInfoData.data);
            console.log('📊 Is Array:', Array.isArray(clientInfoData.data));
            if (Array.isArray(clientInfoData.data)) {
              console.log('📊 Data length:', clientInfoData.data.length);
              console.log('📊 First item:', clientInfoData.data[0]);
            }

            // ตรวจสอบว่า data มีข้อมูลจริง (ไม่ใช่แค่ error)
            const hasRealData = Array.isArray(clientInfoData.data) && clientInfoData.data.some(
              item => item && typeof item === 'object' && !item.error && Object.keys(item).length > 0
            );

            if (hasRealData) {
              // เก็บข้อมูล Generic.Client.Info สำหรับแสดงใน Client Info tab
              setGenericClientInfo(clientInfoData.data);
              console.log('💾 genericClientInfo state set to:', clientInfoData.data);
            } else {
              console.warn('⚠️ Generic.Client.Info returned error or empty data:', clientInfoData.data);
              setGenericClientInfo(null);
            }

            // แยกข้อมูล Platform (Distribution)
            if (Array.isArray(clientInfoData.data) && clientInfoData.data.length > 0) {
              const info = clientInfoData.data[0];
              let platform = '';

              if (info.DetailedInfo && Array.isArray(info.DetailedInfo)) {
                const platformEntry = info.DetailedInfo.find(item => item.Param === 'Platform');
                if (platformEntry) {
                  platform = platformEntry.Value;
                }
              }

              if (platform) {
                console.log('🖥️ Detailed Platform detected:', platform);
                setClientPlatform(platform.toLowerCase());
              }
            }

            // ถ้ามี Linux packages data ให้เก็บไว้แสดงใน Installed Programs tab
            if (clientInfoData.linux_packages && clientInfoData.linux_packages.length > 0) {
              hasLinuxPackages = true;
              console.log('📦 Linux packages detected:', clientInfoData.linux_packages.length, 'packages');
              console.log('📦 First package sample:', clientInfoData.linux_packages[0]);

              // จัดรูปแบบข้อมูลให้ตรงกับ windows_sys_programs
              // รองรับ fields จาก Debian, RHEL, และ SuSE packages
              const formattedPackages = clientInfoData.linux_packages.map(pkg => ({
                DisplayName: pkg.Package || pkg.Name || pkg.name || 'Unknown',
                DisplayVersion: pkg.Version || pkg.version || 'N/A',
                Publisher: pkg.Publisher || pkg.Maintainer || pkg.Repository || pkg.vendor || 'N/A',
                InstallDate: pkg.InstalledAt || pkg.InstallDate || pkg.installtime || 'N/A',
                Architecture: pkg.Architecture || pkg.arch || 'N/A',
                Description: pkg._Description || pkg.Description || pkg._Summary || pkg.Summary || pkg.summary || 'N/A',
                Source: pkg.Source || pkg.Repository || 'N/A',
                Type: pkg.Type || 'package'
              }));

              console.log('📦 Formatted packages sample:', formattedPackages[0]);

              // สร้าง fake analysis results สำหรับ Linux packages
              setAnalysisResults(prev => ({
                ...prev,
                windows_sys_programs: {
                  content: [{
                    text: JSON.stringify(formattedPackages)
                  }]
                },
                analysis_info: {
                  ...(prev?.analysis_info || {}),
                  selected_tools: ['windows_sys_programs']
                }
              }));

              console.log('✅ Linux packages formatted and stored as windows_sys_programs');
            }
          } else {
            console.warn('⚠️ Could not get Generic.Client.Info:', clientInfoData?.message);
          }
        } catch (error) {
          console.error('❌ Error getting Generic.Client.Info:', error);
        }

        // เรียก Installed Programs tool ทันทีหลังจากค้นหา client สำเร็จ
        // ตรวจสอบ OS: Windows → รัน windows_sys_programs, Linux → ใช้ packages ที่ดึงมาแล้ว
        if (hasLinuxPackages) {
          // Linux client: ใช้ packages ที่ดึงมาจาก Generic.Client.Info แล้ว
          console.log('✅ Linux client: packages already loaded, switching to Installed Programs tab');
          setActiveTab('windows_sys_programs');
        } else {
          // Windows client: ต้องรัน windows_sys_programs
          const osType = data.client.OSType?.toLowerCase() || '';
          console.log('🖥️  Checking OS type for auto-run:', osType);

          if (osType.includes('windows')) {
            console.log('🚀 Windows client detected: Auto-running Windows Installed Programs analysis...');

            setTimeout(async () => {
              try {
                const requestBody = {
                  client_id: data.client.client_id,
                  tools: ['windows_sys_programs'],
                  date_filters: {}
                };

                setIsAnalyzing(true);
                const controller = new AbortController();
                setAbortController(controller);

                const analysisResponse = await fetch(`${API_BASE_URL}/api/triage/analyze`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify(requestBody),
                  signal: controller.signal,
                });

                const analysisData = await analysisResponse.json();

                if (analysisResponse.ok) {
                  console.log('✅ Auto-analysis completed:', analysisData.data);
                  setAnalysisResults(prev => ({ ...(prev || {}), ...analysisData.data }));
                  setSelectedClient(data.client.client_id);

                  // ตั้งค่า activeTab เป็น windows_sys_programs
                  setActiveTab('windows_sys_programs');

                  await loadAnalyzedClients();
                } else {
                  console.error('Auto-analysis failed:', analysisData);
                  setError(analysisData.detail || 'เกิดข้อผิดพลาดในการวิเคราะห์อัตโนมัติ');
                }
              } catch (error) {
                if (error.name !== 'AbortError') {
                  console.error('Error during auto-analysis:', error);
                  setError('เกิดข้อผิดพลาดในการวิเคราะห์อัตโนมัติ');
                }
              } finally {
                setIsAnalyzing(false);
                setAbortController(null);
              }
            }, 500);
          } else {
            console.log('ℹ️  Non-Windows client without Linux packages data - skipping auto-run');
          }
        }

      } else {
        const errorMessage = data.message || t('clientSearchError');
        setError(errorMessage);
        setClientId('');
        setClientOSType('');
        setClientInfo(null);
        console.log('No client found:', errorMessage);
      }
    } catch (error) {
      console.error('Error searching client:', error);
      setError('เกิดข้อผิดพลาดในการเชื่อมต่อกับ server');
    } finally {
      setIsSearchingClient(false);
    }
  };

  const handleSubmitToAnalysis = async (process) => {
    if (!process.sha256) {
      setError(`Cannot download sample: SHA256 hash not available for ${process.name}`);
      return;
    }

    try {
      console.log('Downloading malware sample from MalwareBazaar:', {
        name: process.name,
        pid: process.pid,
        sha256: process.sha256
      });

      const requestBody = {
        sha256: process.sha256,
        process_name: process.name,
        process_pid: process.pid
      };

      const response = await fetch(`${API_BASE_URL}/api/malware/download-sample`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      const data = await response.json();

      if (response.ok) {
        if (data.success) {
          alert(`✅ Sample downloaded successfully!\n\nFile: ${data.filename}\nLocation: ${data.filepath}\nSize: ${data.file_size || 'Unknown'} bytes\n\nProcess: ${process.name} (PID: ${process.pid})`);
        } else {
          setError(data.message || 'Failed to download sample from MalwareBazaar');
        }
      } else {
        setError(data.detail || 'Failed to download malware sample');
      }

    } catch (error) {
      console.error('Error downloading malware sample:', error);
      setError('Failed to connect to server for sample download');
    }
  };

  // Save to Case handlers
  const handleOpenSaveToCaseDialog = async () => {
    setShowSaveToCaseDialog(true);
    setIsLoadingCases(true);

    try {
      // Fetch available cases
      const response = await fetch(`${API_BASE_URL}/api/cases?status=active`);
      const data = await response.json();

      if (data.cases) {
        setAvailableCases(data.cases);
      }
    } catch (err) {
      console.error('Error fetching cases:', err);
      setError('Failed to load cases');
    } finally {
      setIsLoadingCases(false);
    }
  };

  const handleSaveToCase = async () => {
    if (saveToCaseMode === 'existing' && !selectedCaseId) {
      setError('Please select a case');
      return;
    }

    if (saveToCaseMode === 'new' && !newCaseName.trim()) {
      setError('Please enter a case name');
      return;
    }

    setIsSavingToCase(true);
    setError('');

    try {
      const requestBody = {
        client_id: selectedClient,
        client_name: hostname || clientInfo?.hostname || 'Unknown',
        tool_results: analysisResults,
        selected_tools: selectedTools
      };

      if (saveToCaseMode === 'existing') {
        requestBody.case_id = selectedCaseId;
      } else {
        requestBody.case_name = newCaseName;
        requestBody.priority = 'medium';
      }

      const response = await fetch(`${API_BASE_URL}/api/cases/from-triage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setSuccessMessage(`Successfully saved analysis results to case: ${data.case.case_name}`);
        setShowSaveToCaseDialog(false);
        setSelectedCaseId('');
        setNewCaseName('');

        // Auto-clear success message after 5 seconds
        setTimeout(() => setSuccessMessage(''), 5000);
      } else {
        setError(data.message || 'Failed to save to case');
      }
    } catch (err) {
      console.error('Error saving to case:', err);
      setError('Failed to save analysis results to case');
    } finally {
      setIsSavingToCase(false);
    }
  };

  const getRiskLevelColor = (riskLevel) => {
    switch (riskLevel?.toUpperCase()) {
      case 'LOW':
        return '#28a745';
      case 'MEDIUM':
        return '#ffc107';
      case 'HIGH':
        return '#dc3545';
      case 'CRITICAL':
        return '#721c24';
      default:
        return '#6c757d';
    }
  };

  // Render NetStat data in DFIR-friendly format
  const renderNetStatData = (netstatData, toolName = 'netstat') => {
    if (!Array.isArray(netstatData) || netstatData.length === 0) {
      return null;
    }

    // Get current page for this tool
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };

    // Calculate pagination
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = netstatData.slice(startIndex, endIndex);

    // Group paginated data by connection status for better organization
    const groupedByStatus = paginatedData.reduce((acc, conn) => {
      const status = conn.Status || 'UNKNOWN';
      if (!acc[status]) acc[status] = [];
      acc[status].push(conn);
      return acc;
    }, {});

    // Sort statuses by risk level: LISTEN, ESTABLISHED, others
    const statusOrder = ['LISTEN', 'ESTABLISHED', 'CLOSE_WAIT', 'TIME_WAIT', 'SYN_SENT', 'SYN_RECEIVED'];
    const sortedStatuses = Object.keys(groupedByStatus).sort((a, b) => {
      const aIndex = statusOrder.indexOf(a);
      const bIndex = statusOrder.indexOf(b);
      if (aIndex === -1 && bIndex === -1) return a.localeCompare(b);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });

    return (
      <>
        <div className="netstat-dfir-container">
          {sortedStatuses.map((status) => {
            const connections = groupedByStatus[status];

            return (
              <div key={status} className="netstat-status-group">
                <div className="netstat-status-header">
                  <h4>
                    {status === 'LISTEN' && '🔓'}
                    {status === 'ESTABLISHED' && '🔗'}
                    {status === 'CLOSE_WAIT' && '⏳'}
                    {status === 'TIME_WAIT' && '⏱️'}
                    {!['LISTEN', 'ESTABLISHED', 'CLOSE_WAIT', 'TIME_WAIT'].includes(status) && '📡'}
                    {status}
                  </h4>
                  <span className="netstat-count-badge">{connections.length} connections (on this page)</span>
                </div>

                <div className="netstat-connections-grid">
                  {connections.map((conn, index) => (
                    <div key={index} className="netstat-connection-card">
                      {/* Header with Process Info */}
                      <div className="netstat-card-header">
                        <div className="netstat-process-info">
                          <div className="netstat-process-name">
                            <span className="process-icon">⚙️</span>
                            <strong>{conn.Name || 'Unknown'}</strong>
                            <span className="netstat-pid-badge">PID: {conn.Pid || 'N/A'}</span>
                          </div>
                          <div className="netstat-process-path">
                            📁 {conn.Path || 'N/A'}
                          </div>
                        </div>

                        {/* Trust Badge */}
                        {conn.Authenticode && (
                          <div className="netstat-trust-badge">
                            {conn.Authenticode.Trusted === 'trusted' ? (
                              <span className="trust-badge trusted">✅ Trusted</span>
                            ) : (
                              <span className="trust-badge untrusted">⚠️ Untrusted</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Network Connection Details */}
                      <div className="netstat-connection-details">
                        <div className="netstat-connection-row">
                          <div className="netstat-endpoint local">
                            <span className="endpoint-label">Local</span>
                            <div className="endpoint-value">
                              <span className="endpoint-ip">{conn.Laddr || '0.0.0.0'}</span>
                              <span className="endpoint-separator">:</span>
                              <span className="endpoint-port">{conn.Lport || 0}</span>
                            </div>
                          </div>

                          <div className="netstat-arrow">→</div>

                          <div className="netstat-endpoint remote">
                            <span className="endpoint-label">Remote</span>
                            <div className="endpoint-value">
                              <span className="endpoint-ip">{conn.Raddr || '0.0.0.0'}</span>
                              <span className="endpoint-separator">:</span>
                              <span className="endpoint-port">{conn.Rport || 0}</span>
                            </div>
                          </div>
                        </div>

                        <div className="netstat-meta-info">
                          <span className="meta-item protocol">
                            🌐 {conn.Family || 'IPv4'} / {conn.Type || 'TCP'}
                          </span>
                          {conn.Username && (
                            <span className="meta-item user">
                              👤 {conn.Username}
                            </span>
                          )}
                          {conn.Timestamp && (
                            <span className="meta-item timestamp">
                              🕒 {new Date(conn.Timestamp).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Command Line (if available) */}
                      {conn.CommandLine && (
                        <div className="netstat-command-line">
                          <span className="command-label">Command:</span>
                          <code>{conn.CommandLine}</code>
                        </div>
                      )}

                      {/* Expandable Hash Section */}
                      {conn.Hash && Object.keys(conn.Hash).length > 0 && (
                        <details className="netstat-hash-section">
                          <summary>🔐 File Hashes ({Object.keys(conn.Hash).length})</summary>
                          <div className="netstat-hash-list">
                            {conn.Hash.MD5 && (
                              <div className="hash-item">
                                <strong>MD5:</strong>
                                <code>{conn.Hash.MD5}</code>
                              </div>
                            )}
                            {conn.Hash.SHA1 && (
                              <div className="hash-item">
                                <strong>SHA1:</strong>
                                <code>{conn.Hash.SHA1}</code>
                              </div>
                            )}
                            {conn.Hash.SHA256 && (
                              <div className="hash-item">
                                <strong>SHA256:</strong>
                                <code>{conn.Hash.SHA256}</code>
                              </div>
                            )}
                          </div>
                        </details>
                      )}

                      {/* Authenticode Details */}
                      {conn.Authenticode && conn.Authenticode.ProgramName && (
                        <details className="netstat-authenticode-section">
                          <summary>📝 Code Signing Details</summary>
                          <div className="netstat-authenticode-details">
                            {conn.Authenticode.ProgramName && (
                              <div className="authenticode-item">
                                <strong>Program:</strong> {conn.Authenticode.ProgramName}
                              </div>
                            )}
                            {conn.Authenticode.SubjectName && (
                              <div className="authenticode-item">
                                <strong>Subject:</strong> {conn.Authenticode.SubjectName}
                              </div>
                            )}
                            {conn.Authenticode.IssuerName && (
                              <div className="authenticode-item">
                                <strong>Issuer:</strong> {conn.Authenticode.IssuerName}
                              </div>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {renderPaginationControls(netstatData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Helper: Create styled table wrapper for Linux tools
  const createStyledLinuxTable = (title, headerColor, children) => {
    return (
      <div style={{ padding: '20px' }}>
        <div style={{
          background: 'white',
          borderRadius: '12px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
          overflow: 'hidden'
        }}>
          <div style={{
            padding: '20px',
            background: headerColor || 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            color: 'white',
            fontSize: '18px',
            fontWeight: 'bold'
          }}>
            {title}
          </div>
          <div style={{ overflowX: 'auto' }}>
            {children}
          </div>
        </div>
      </div>
    );
  };

  // Render Linux Network Statistics with full process details and expandable rows
  const renderLinuxNetStatEnrichedData = (netstatData) => {
    if (!Array.isArray(netstatData) || netstatData.length === 0) {
      return (
        <div className="data-empty-state">
          <p>No network connection data available</p>
        </div>
      );
    }

    console.log('[Linux NetStat] Total connections:', netstatData.length);
    console.log('[Linux NetStat] First connection sample:', netstatData[0]);

    // Get current page for this tool
    const currentToolPage = toolPages['linux_netstat_enriched'] || 1;
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = netstatData.slice(startIndex, endIndex);
    const totalPages = Math.ceil(netstatData.length / itemsPerPage);

    // Helper function to format timestamp
    const formatTimestamp = (timestamp) => {
      if (!timestamp) return 'N/A';
      try {
        const date = new Date(timestamp);
        return date.toLocaleString('th-TH', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
      } catch (e) {
        return timestamp;
      }
    };

    // Toggle row expansion
    const toggleRowExpansion = (rowId) => {
      setExpandedNetstatRows(prev => {
        const newSet = new Set(prev);
        if (newSet.has(rowId)) {
          newSet.delete(rowId);
        } else {
          newSet.add(rowId);
        }
        return newSet;
      });
    };

    // Calculate statistics
    const listeningPorts = netstatData.filter(c => c.Status === 'LISTEN').length;
    const establishedConns = netstatData.filter(c => c.Status === 'ESTABLISHED' || c.Status === 'ESTAB').length;
    const uniqueProcesses = [...new Set(netstatData.map(c => c.ProcInfo?.Name || c.Name || c.Comm).filter(Boolean))].length;

    return (
      <div className="data-table-container">
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#11998e' }}>
              {netstatData.length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Connections</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#ffc107' }}>
              {listeningPorts}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Listening Ports</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>
              {establishedConns}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Established</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#6c757d' }}>
              {uniqueProcesses}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Unique Processes</div>
          </div>
        </div>

        <div className="netstat-help-text">
          <span>💡 คลิกที่แถวเพื่อดูข้อมูล Command Line, Executable และ CWD แบบเต็ม</span>
        </div>
        <table className="data-table linux-netstat-table">
          <thead>
            <tr style={{ background: '#f8f9fa' }}>
              <th style={{ width: '40px', color: '#212529', fontWeight: '600' }}>📋</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Status</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Local Address</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Remote Address</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>PID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Process Name</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>PPID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Username</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Create Time</th>
            </tr>
          </thead>
          <tbody>
            {paginatedData.map((conn, index) => {
              const rowId = `${startIndex + index}`;
              const isExpanded = expandedNetstatRows.has(rowId);
              const cmdLine = conn.ProcInfo?.CommandLine || conn.Cmdline || conn.CommandLine || 'N/A';
              const exePath = conn.ProcInfo?.Exe || conn.Exe || 'N/A';
              const cwdPath = conn.ProcInfo?.Cwd || conn.Cwd || 'N/A';

              return (
                <React.Fragment key={rowId}>
                  <tr
                    className={`netstat-row ${isExpanded ? 'expanded' : ''}`}
                    onClick={() => toggleRowExpansion(rowId)}
                    style={{ cursor: 'pointer' }}
                  >
                    <td className="expand-cell">
                      <span className="expand-icon">{isExpanded ? '▼' : '▶'}</span>
                    </td>
                    <td>
                      <span className={`status-badge status-${(conn.Status || 'UNKNOWN').toLowerCase()}`}>
                        {conn.Status || 'UNKNOWN'}
                      </span>
                    </td>
                    <td className="endpoint-cell">
                      <code>{conn.Laddr || '0.0.0.0'}:{conn.Lport || 0}</code>
                    </td>
                    <td className="endpoint-cell">
                      <code>{conn.Raddr || '0.0.0.0'}:{conn.Rport || 0}</code>
                    </td>
                    <td><span className="badge">{conn.ProcInfo?.Pid || conn.Pid || 'N/A'}</span></td>
                    <td><strong>{conn.ProcInfo?.Name || conn.Name || conn.Comm || 'N/A'}</strong></td>
                    <td><span className="badge secondary">{conn.ProcInfo?.Ppid || conn.PPid || conn.Ppid || 'N/A'}</span></td>
                    <td>{conn.ProcInfo?.Username || conn.Username || conn.User || 'N/A'}</td>
                    <td>{formatTimestamp(conn.ProcInfo?.CreateTime || conn.CreateTime || conn.create_time || conn.StartTime)}</td>
                  </tr>
                  {isExpanded && (
                    <tr className="netstat-details-row">
                      <td colSpan="9">
                        <div className="netstat-details-container">
                          <div className="detail-section">
                            <div className="detail-label">📝 Command Line:</div>
                            <div className="detail-value">
                              <code className="full-text">{cmdLine}</code>
                            </div>
                          </div>
                          <div className="detail-section">
                            <div className="detail-label">⚙️ Executable:</div>
                            <div className="detail-value">
                              <code className="full-text">{exePath}</code>
                            </div>
                          </div>
                          <div className="detail-section">
                            <div className="detail-label">📁 Working Directory:</div>
                            <div className="detail-value">
                              <code className="full-text">{cwdPath}</code>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>

        {/* Pagination controls */}
        {totalPages > 1 && (
          <div className="pagination-wrapper">
            <div className="pagination-controls">
              <button
                onClick={() => setToolPages(prev => ({ ...prev, linux_netstat_enriched: Math.max(1, currentToolPage - 1) }))}
                disabled={currentToolPage === 1}
                style={{ marginRight: '8px', padding: '8px 16px' }}
              >
                ← Previous
              </button>
              <span style={{ margin: '0 12px' }}>
                Page {currentToolPage} of {totalPages}
              </span>
              <button
                onClick={() => setToolPages(prev => ({ ...prev, linux_netstat_enriched: Math.min(totalPages, currentToolPage + 1) }))}
                disabled={currentToolPage === totalPages}
                style={{ marginLeft: '8px', padding: '8px 16px' }}
              >
                Next →
              </button>
            </div>
            <div>
              <label style={{ marginRight: '8px' }}>รายการต่อหน้า:</label>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setToolPages(prev => ({ ...prev, linux_netstat_enriched: 1 }));
                }}
                style={{ padding: '4px 8px' }}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Render Linux Network Configuration data
  const renderLinuxNetworkConfigData = (configData) => {
    if (!configData || typeof configData !== 'object') {
      return (
        <div className="data-empty-state">
          <p>No network configuration data available</p>
        </div>
      );
    }

    console.log('[Linux Network Config] Data:', configData);

    const flowId = configData.flow_id;
    const hasFlowId = flowId && flowId !== null;

    const renderResourceSection = (resourceName, resourceData, title, icon) => {
      if (!resourceData || resourceData.error) {
        return (
          <div className="network-config-section" key={resourceName}>
            <h4 className="config-section-title">{icon} {title}</h4>
            <div className="config-error">
              ⚠️ {resourceData?.error || 'No data available'}
            </div>
          </div>
        );
      }

      // Parse the data if it's in content format
      let displayData = resourceData;
      if (Array.isArray(resourceData) && resourceData.length > 0) {
        displayData = resourceData;
      }

      return (
        <div className="network-config-section" key={resourceName}>
          <h4 className="config-section-title">{icon} {title}</h4>
          {Array.isArray(displayData) && displayData.length > 0 ? (
            <div className="config-files-container">
              {displayData.map((item, idx) => (
                <div className="config-file-card" key={idx}>
                  <div className="config-file-header">
                    <span className="config-file-path">
                      📄 {item.OSPath || item.SourceFile || 'Unknown'}
                    </span>
                    {item.Mtime && (
                      <span className="config-file-mtime">
                        🕒 Modified: {new Date(item.Mtime * 1000).toLocaleString('th-TH')}
                      </span>
                    )}
                  </div>
                  {item.Upload && (
                    <div className="config-file-upload">
                      ✅ Uploaded to Velociraptor Server
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="config-no-data">
              ℹ️ No files collected for this resource
            </div>
          )}
        </div>
      );
    };

    const resourceConfig = {
      'uploadDNSResolvConfFile': {
        title: 'DNS Configuration (/etc/resolv.conf)',
        icon: '🌐'
      },
      'uploadLinuxNetworkIpForwardingState': {
        title: 'IP Forwarding Settings',
        icon: '🔀'
      },
      'uploadLinuxProcArp': {
        title: 'ARP Table (/proc/net/arp)',
        icon: '📡'
      },
      'uploadUFWConfigFiles': {
        title: 'UFW Firewall Configuration',
        icon: '🛡️'
      },
      'uploadUnixHostsFile': {
        title: 'Hosts File (/etc/hosts)',
        icon: '📋'
      }
    };

    // Download preparation handler
    const handlePrepareDownload = async () => {
      if (!hasFlowId || !selectedClient) {
        setNetworkConfigDownloadError('Missing flow ID or client ID');
        return;
      }

      try {
        setNetworkConfigDownloadStatus('preparing');
        setNetworkConfigDownloadError(null);

        const response = await fetch(`${API_BASE_URL}/api/triage/linux-network-config/prepare-download`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            client_id: selectedClient,
            flow_id: flowId
          })
        });

        const data = await response.json();

        if (data.success && data.task_id) {
          setNetworkConfigDownloadTaskId(data.task_id);
          // Start polling for status
          pollDownloadStatus(data.task_id);
        } else {
          setNetworkConfigDownloadStatus('error');
          setNetworkConfigDownloadError(data.error || 'Failed to start download preparation');
        }
      } catch (error) {
        console.error('Error preparing download:', error);
        setNetworkConfigDownloadStatus('error');
        setNetworkConfigDownloadError(error.message);
      }
    };

    // Poll download status
    const pollDownloadStatus = async (taskId) => {
      const maxAttempts = 60; // 60 attempts * 2 seconds = 2 minutes max
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(
            `${API_BASE_URL}/api/triage/linux-network-config/prepare-download/status/${taskId}`
          );
          const data = await response.json();

          if (data.status === 'completed') {
            setNetworkConfigDownloadStatus('ready');
            setNetworkConfigDownloadInfo(data.download_info);
            return;
          } else if (data.status === 'failed') {
            setNetworkConfigDownloadStatus('error');
            setNetworkConfigDownloadError(data.error || 'Download preparation failed');
            return;
          } else if (data.status === 'pending') {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000); // Poll every 2 seconds
            } else {
              setNetworkConfigDownloadStatus('error');
              setNetworkConfigDownloadError('Download preparation timeout');
            }
          }
        } catch (error) {
          console.error('Error polling download status:', error);
          setNetworkConfigDownloadStatus('error');
          setNetworkConfigDownloadError(error.message);
        }
      };

      poll();
    };

    // Handle actual download
    const handleDownload = () => {
      if (!networkConfigDownloadInfo || !networkConfigDownloadInfo.DownloadInfo) {
        setNetworkConfigDownloadError('No download information available');
        return;
      }

      const vfsPath = networkConfigDownloadInfo.DownloadInfo;
      const downloadUrl = `${API_BASE_URL}/api/vfs/download?path=${encodeURIComponent(vfsPath)}`;

      // Create a temporary link and trigger download
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `network_config_${flowId}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };

    // Count sections with data
    const sectionsWithData = Object.keys(configData).filter(key =>
      key !== 'flow_id' && configData[key] && !configData[key].error && Array.isArray(configData[key]) && configData[key].length > 0
    ).length;
    const totalFiles = Object.keys(configData).filter(key =>
      key !== 'flow_id' && Array.isArray(configData[key])
    ).reduce((sum, key) => sum + (configData[key]?.length || 0), 0);

    return (
      <div className="linux-network-config-container">
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#f5576c' }}>
              {sectionsWithData}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Config Types</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>
              {totalFiles}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Files</div>
          </div>
        </div>

        <div className="network-config-header">

          {/* Download button section */}
          {hasFlowId && (
            <div className="network-config-download-section">
              {networkConfigDownloadStatus === null && (
                <button
                  className="btn-prepare-download"
                  onClick={handlePrepareDownload}
                >
                  📥 Prepare Download
                </button>
              )}

              {networkConfigDownloadStatus === 'preparing' && (
                <div className="download-preparing">
                  <span className="spinner-small"></span>
                  Preparing download package...
                </div>
              )}

              {networkConfigDownloadStatus === 'ready' && (
                <button
                  className="btn-download-ready"
                  onClick={handleDownload}
                >
                  ⬇️ Download Files
                </button>
              )}

              {networkConfigDownloadStatus === 'error' && (
                <div className="download-error">
                  <span>❌ {networkConfigDownloadError}</span>
                  <button
                    className="btn-retry-download"
                    onClick={handlePrepareDownload}
                  >
                    🔄 Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {Object.entries(resourceConfig).map(([resourceName, config]) =>
          renderResourceSection(
            resourceName,
            configData[resourceName],
            config.title,
            config.icon
          )
        )}
      </div>
    );
  };

  // Render Linux Last User Login data
  const renderLinuxLastUserLoginData = (loginData) => {
    if (!Array.isArray(loginData) || loginData.length === 0) {
      return (
        <div className="data-empty-state">
          <p>ไม่มีประวัติการ Login</p>
        </div>
      );
    }

    // Helper function to format timestamp
    const formatTimestamp = (timestamp) => {
      if (!timestamp) return null;
      try {
        const date = new Date(timestamp);
        return date.toLocaleString('th-TH', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
      } catch (e) {
        return timestamp;
      }
    };

    // Calculate duration between login and logout
    const calculateDuration = (loginTime, logoutTime) => {
      if (!loginTime || !logoutTime) return null;
      try {
        const login = new Date(loginTime).getTime();
        const logout = new Date(logoutTime).getTime();
        const durationMs = logout - login;

        const hours = Math.floor(durationMs / (1000 * 60 * 60));
        const minutes = Math.floor((durationMs % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((durationMs % (1000 * 60)) / 1000);

        if (hours > 0) {
          return `${hours}h ${minutes}m ${seconds}s`;
        } else if (minutes > 0) {
          return `${minutes}m ${seconds}s`;
        } else {
          return `${seconds}s`;
        }
      } catch (e) {
        return null;
      }
    };

    // Determine terminal type and icon
    const getTerminalInfo = (terminal) => {
      if (!terminal) return { icon: '🖥️', type: 'Unknown', color: '#6c757d' };

      if (terminal.startsWith('pts/')) {
        return { icon: '🔐', type: 'SSH/Remote', color: '#0d6efd' };
      } else if (terminal.match(/^tty\d+$/)) {
        return { icon: '💻', type: 'Console', color: '#198754' };
      } else {
        return { icon: '🖥️', type: terminal, color: '#6c757d' };
      }
    };

    return (
      <div style={{ padding: '20px' }}>
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '15px',
          marginBottom: '25px'
        }}>
          <div style={{
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            padding: '20px',
            borderRadius: '12px',
            color: 'white',
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', opacity: 0.9, marginBottom: '5px' }}>📊 Total Login Sessions</div>
            <div style={{ fontSize: '32px', fontWeight: 'bold' }}>{loginData.length}</div>
          </div>

          <div style={{
            background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
            padding: '20px',
            borderRadius: '12px',
            color: 'white',
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', opacity: 0.9, marginBottom: '5px' }}>👥 Unique Users</div>
            <div style={{ fontSize: '32px', fontWeight: 'bold' }}>
              {new Set(loginData.map(l => l.login_User)).size}
            </div>
          </div>

          <div style={{
            background: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
            padding: '20px',
            borderRadius: '12px',
            color: 'white',
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', opacity: 0.9, marginBottom: '5px' }}>🔐 SSH Sessions</div>
            <div style={{ fontSize: '32px', fontWeight: 'bold' }}>
              {loginData.filter(l => l.login_Terminal?.startsWith('pts/')).length}
            </div>
          </div>

          <div style={{
            background: 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
            padding: '20px',
            borderRadius: '12px',
            color: 'white',
            boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', opacity: 0.9, marginBottom: '5px' }}>💻 Console Logins</div>
            <div style={{ fontSize: '32px', fontWeight: 'bold' }}>
              {loginData.filter(l => l.login_Terminal?.match(/^tty\d+$/)).length}
            </div>
          </div>
        </div>

        {/* Login Sessions Table */}
        <div style={{
          background: 'white',
          borderRadius: '12px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
          overflow: 'hidden'
        }}>
          <div style={{
            padding: '20px',
            background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
            color: 'white',
            fontSize: '18px',
            fontWeight: 'bold'
          }}>
            📜 Login History Details
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', marginBottom: 0 }}>
              <thead>
                <tr style={{ background: '#f8f9fa' }}>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    👤 User
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    🖥️ Terminal
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    🌐 Login From
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    🔑 Type
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    🆔 PID
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    🕐 Login Time
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    🕑 Logout Time
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>
                    ⏱️ Duration
                  </th>
                </tr>
              </thead>
              <tbody>
                {loginData.map((login, idx) => {
                  const terminalInfo = getTerminalInfo(login.login_Terminal);
                  const duration = calculateDuration(login.login_time, login.logout_time);
                  const loginTimeFormatted = formatTimestamp(login.login_time);
                  const logoutTimeFormatted = formatTimestamp(login.logout_time);

                  return (
                    <tr key={idx} style={{
                      borderBottom: '1px solid #dee2e6',
                      transition: 'background 0.2s',
                      cursor: 'default'
                    }}
                      onMouseEnter={(e) => e.currentTarget.style.background = '#f8f9fa'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'white'}
                    >
                      <td style={{ padding: '12px' }}>
                        <strong style={{ color: '#495057' }}>{login.login_User || 'N/A'}</strong>
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '4px 10px',
                          background: `${terminalInfo.color}20`,
                          borderRadius: '6px',
                          fontSize: '13px',
                          fontWeight: '500',
                          color: terminalInfo.color
                        }}>
                          {terminalInfo.icon} {login.login_Terminal || 'N/A'}
                        </span>
                      </td>
                      <td style={{ padding: '12px', fontSize: '13px', color: '#6c757d' }}>
                        {login.login_Host || login.login_uidAddr || 'N/A'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          fontWeight: '500',
                          background: `${terminalInfo.color}15`,
                          color: terminalInfo.color
                        }}>
                          {login.login_Type || 'N/A'}
                        </span>
                      </td>
                      <td style={{ padding: '12px', fontSize: '13px', color: '#6c757d', fontFamily: 'monospace' }}>
                        {login.login_PID || 'N/A'}
                      </td>
                      <td style={{ padding: '12px', fontSize: '13px', whiteSpace: 'nowrap' }}>
                        {loginTimeFormatted || 'N/A'}
                      </td>
                      <td style={{ padding: '12px', fontSize: '13px', whiteSpace: 'nowrap' }}>
                        {logoutTimeFormatted || 'N/A'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        {duration ? (
                          <span style={{
                            display: 'inline-block',
                            padding: '4px 10px',
                            background: '#e7f5ff',
                            color: '#0c63e4',
                            borderRadius: '6px',
                            fontSize: '13px',
                            fontWeight: '500'
                          }}>
                            ⏱️ {duration}
                          </span>
                        ) : (
                          <span style={{ color: '#adb5bd', fontSize: '13px' }}>N/A</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Terminal Type Legend */}
        <div style={{
          marginTop: '20px',
          padding: '15px',
          background: '#f8f9fa',
          borderRadius: '8px',
          fontSize: '13px'
        }}>
          <div style={{ fontWeight: 'bold', marginBottom: '10px', color: '#495057' }}>
            ℹ️ Terminal Type Information:
          </div>
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ color: '#0d6efd' }}>🔐</span>
              <span><strong>pts/X</strong> - SSH/Remote session (Pseudo-terminal)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <span style={{ color: '#198754' }}>💻</span>
              <span><strong>ttyX</strong> - Direct console login (Physical terminal)</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Render Linux Command History data
  const renderLinuxCommandHistoryData = (commandData) => {
    console.log('[Command History] Raw data:', commandData);

    // Unwrap array — extractToolData wraps single objects in an array
    let data = commandData;
    if (Array.isArray(data) && data.length > 0 && data[0]?.flow_id) {
      data = data[0];
    }

    if (!data || typeof data !== 'object') {
      return (
        <div className="data-empty-state">
          <p>No command history data available</p>
        </div>
      );
    }

    // Check if this is a download-type result (artifact uploads files)
    const flowId = data.flow_id;
    const hasFlowId = flowId && flowId !== null;
    const artifactName = data.artifact || 'Exchange.Linux.Collection.History';
    const isDownloadType = data.type === 'download' || hasFlowId;

    console.log('[Command History] Parsed:', { flowId, artifactName, isDownloadType });

    if (!isDownloadType) {
      return (
        <div className="data-empty-state">
          <p>No command history data available</p>
          <details>
            <summary style={{ cursor: 'pointer', fontSize: '12px', color: '#666' }}>Debug info</summary>
            <pre style={{ fontSize: '11px', maxHeight: '200px', overflow: 'auto' }}>
              {JSON.stringify(commandData, null, 2)}
            </pre>
          </details>
        </div>
      );
    }

    // Download preparation handler
    const handlePrepareDownload = async () => {
      if (!hasFlowId || !selectedClient) {
        setCommandHistoryDownloadError('Missing flow ID or client ID');
        return;
      }

      try {
        setCommandHistoryDownloadStatus('preparing');
        setCommandHistoryDownloadError(null);

        const response = await fetch(`${API_BASE_URL}/api/triage/linux-command-history/prepare-download`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            client_id: selectedClient,
            flow_id: flowId
          })
        });

        const data = await response.json();

        if (data.success && data.task_id) {
          // Start polling for status
          pollCommandHistoryDownloadStatus(data.task_id);
        } else {
          setCommandHistoryDownloadStatus('error');
          setCommandHistoryDownloadError(data.error || 'Failed to start download preparation');
        }
      } catch (error) {
        console.error('Error preparing command history download:', error);
        setCommandHistoryDownloadStatus('error');
        setCommandHistoryDownloadError(error.message);
      }
    };

    // Poll download status
    const pollCommandHistoryDownloadStatus = async (taskId) => {
      const maxAttempts = 60;
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(
            `${API_BASE_URL}/api/triage/linux-command-history/prepare-download/status/${taskId}`
          );
          const data = await response.json();

          if (data.status === 'completed') {
            setCommandHistoryDownloadStatus('ready');
            setCommandHistoryDownloadInfo(data.download_info);
            return;
          } else if (data.status === 'failed') {
            setCommandHistoryDownloadStatus('error');
            setCommandHistoryDownloadError(data.error || 'Download preparation failed');
            return;
          } else if (data.status === 'pending') {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setCommandHistoryDownloadStatus('error');
              setCommandHistoryDownloadError('Download preparation timeout');
            }
          }
        } catch (error) {
          console.error('Error polling command history download status:', error);
          setCommandHistoryDownloadStatus('error');
          setCommandHistoryDownloadError(error.message);
        }
      };

      poll();
    };

    // Handle actual download
    const handleDownload = () => {
      if (!commandHistoryDownloadInfo || !commandHistoryDownloadInfo.DownloadInfo) {
        setCommandHistoryDownloadError('No download information available');
        return;
      }

      // DownloadInfo format: fs:/downloads/C.xxx/F.xxx/hostname-C.xxx-F.xxx.zip
      const vfsPath = commandHistoryDownloadInfo.DownloadInfo;
      // Remove 'fs:/' prefix and split into components
      const cleanPath = vfsPath.replace(/^fs:\//, '');
      const components = cleanPath.split('/');

      // Build Velociraptor GUI download URL (same pattern as SysConfig/UserConfig/DiskCollection)
      const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
      const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
      const downloadUrl = `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;

      // Open in new tab for download
      window.open(downloadUrl, '_blank');
    };

    return (
      <div className="linux-network-config-container">
        {/* Info Card */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f46b45', marginBottom: '4px' }}>
              Artifact
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{artifactName}</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#28a745', marginBottom: '4px' }}>
              Status
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Collection Completed</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#667eea', marginBottom: '4px' }}>
              Flow ID
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{flowId}</div>
          </div>
        </div>

        {/* Collected files info */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          padding: '15px',
          marginBottom: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
        }}>
          <h4 style={{ margin: '0 0 10px 0', color: '#333' }}>Collected Files</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {['.bash_history', '.zsh_history', '.lesshst'].map(file => (
              <span key={file} style={{
                padding: '6px 12px',
                background: '#e7f5ff',
                color: '#0c63e4',
                borderRadius: '20px',
                fontSize: '13px',
                fontFamily: 'monospace'
              }}>
                {file}
              </span>
            ))}
          </div>
          <p style={{ fontSize: '12px', color: '#6c757d', marginTop: '10px', marginBottom: 0 }}>
            This artifact uploads shell history files from the endpoint. Use the download button below to retrieve them as a ZIP package.
          </p>
        </div>

        {/* Download section */}
        <div className="network-config-header">
          {hasFlowId && (
            <div className="network-config-download-section">
              {commandHistoryDownloadStatus === null && (
                <button
                  className="btn-prepare-download"
                  onClick={handlePrepareDownload}
                >
                  Prepare Download
                </button>
              )}

              {commandHistoryDownloadStatus === 'preparing' && (
                <div className="download-preparing">
                  <span className="spinner-small"></span>
                  Preparing download package...
                </div>
              )}

              {commandHistoryDownloadStatus === 'ready' && (
                <button
                  className="btn-download-ready"
                  onClick={handleDownload}
                >
                  Download Files
                </button>
              )}

              {commandHistoryDownloadStatus === 'error' && (
                <div className="download-error">
                  <span>{commandHistoryDownloadError}</span>
                  <button
                    className="btn-retry-download"
                    onClick={handlePrepareDownload}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux System Config data with download functionality
  const renderLinuxSysConfigData = (sysConfigData) => {
    console.log('[SysConfig] Raw data:', sysConfigData);

    // Unwrap array — extractToolData wraps single objects in an array
    let data = sysConfigData;
    if (Array.isArray(data) && data.length > 0 && data[0]?.flow_id) {
      data = data[0];
    }

    // Extract flow_id from data
    let flowId = null;

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      flowId = data.flow_id || data.FlowId || data.flowId;
    } else if (Array.isArray(data)) {
      const itemWithFlowId = data.find(item => item.flow_id || item.FlowId || item.flowId);
      if (itemWithFlowId) {
        flowId = itemWithFlowId.flow_id || itemWithFlowId.FlowId || itemWithFlowId.flowId;
      }
    }

    const hasFlowId = !!flowId;
    console.log('[SysConfig] Flow ID:', flowId, 'Has flow_id:', hasFlowId);

    // Handle Prepare Download
    const handlePrepareDownload = async () => {
      if (!flowId) {
        setSysConfigDownloadError('No flow ID available');
        return;
      }

      setSysConfigDownloadStatus('preparing');
      setSysConfigDownloadError(null);

      try {
        const response = await fetch(`${API_BASE_URL}/api/triage/linux-network-config/prepare-download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: selectedClient,
            flow_id: flowId,
          }),
        });

        const data = await response.json();

        if (data.success && data.task_id) {
          setSysConfigDownloadTaskId(data.task_id);
          // Start polling for status
          pollSysConfigDownloadStatus(data.task_id);
        } else {
          setSysConfigDownloadStatus('error');
          setSysConfigDownloadError(data.error || 'Failed to start download preparation');
        }
      } catch (error) {
        console.error('Error preparing download:', error);
        setSysConfigDownloadStatus('error');
        setSysConfigDownloadError(error.message);
      }
    };

    // Poll download status
    const pollSysConfigDownloadStatus = async (taskId) => {
      const maxAttempts = 60;
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(
            `${API_BASE_URL}/api/triage/linux-network-config/prepare-download/status/${taskId}`
          );
          const data = await response.json();

          if (data.status === 'completed') {
            setSysConfigDownloadStatus('ready');
            setSysConfigDownloadInfo(data.download_info);
            return;
          } else if (data.status === 'failed') {
            setSysConfigDownloadStatus('error');
            setSysConfigDownloadError(data.error || 'Download preparation failed');
            return;
          } else if (data.status === 'pending') {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setSysConfigDownloadStatus('error');
              setSysConfigDownloadError('Download preparation timeout');
            }
          }
        } catch (error) {
          console.error('Error polling download status:', error);
          setSysConfigDownloadStatus('error');
          setSysConfigDownloadError(error.message);
        }
      };

      poll();
    };

    // Handle actual download - use Velociraptor GUI URL directly like DiskCollection
    const handleDownload = () => {
      if (!sysConfigDownloadInfo || !sysConfigDownloadInfo.DownloadInfo) {
        setSysConfigDownloadError('No download information available');
        return;
      }

      // DownloadInfo format: fs:/downloads/C.xxx/F.xxx/hostname-C.xxx-F.xxx.zip
      const vfsPath = sysConfigDownloadInfo.DownloadInfo;
      // Remove 'fs:/' prefix and split into components
      const cleanPath = vfsPath.replace(/^fs:\//, '');
      const components = cleanPath.split('/');

      // Build Velociraptor GUI download URL (same as DiskCollection)
      const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
      const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
      const downloadUrl = `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;

      // Open in new tab for download
      window.open(downloadUrl, '_blank');
    };

    const artifactName = (data && data.artifact) || 'Exchange.Linux.Collection.SysConfig';

    return (
      <div className="linux-network-config-container">
        {/* Info Card */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#667eea', marginBottom: '4px' }}>
              Artifact
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{artifactName}</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#28a745', marginBottom: '4px' }}>
              Status
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Collection Completed</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#764ba2', marginBottom: '4px' }}>
              Flow ID
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{flowId}</div>
          </div>
        </div>

        {/* Collected files info */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          padding: '15px',
          marginBottom: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
        }}>
          <h4 style={{ margin: '0 0 10px 0', color: '#333' }}>Collected Files</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {['APT Sources & Keys', 'Kernel Modules', 'CA Certificates', 'Debian Packages Status', 'ASLR Configuration', 'Fstab & Mount Points', 'DSDT Table', 'Group Configurations'].map(file => (
              <span key={file} style={{
                padding: '6px 12px',
                background: '#e7f5ff',
                color: '#0c63e4',
                borderRadius: '20px',
                fontSize: '13px'
              }}>
                {file}
              </span>
            ))}
          </div>
          <p style={{ fontSize: '12px', color: '#6c757d', marginTop: '10px', marginBottom: 0 }}>
            This artifact uploads system configuration files from the endpoint. Use the download button below to retrieve them as a ZIP package.
          </p>
        </div>

        {/* Download section */}
        <div className="network-config-header">
          {hasFlowId && (
            <div className="network-config-download-section">
              {sysConfigDownloadStatus === null && (
                <button
                  className="btn-prepare-download"
                  onClick={handlePrepareDownload}
                >
                  Prepare Download
                </button>
              )}

              {sysConfigDownloadStatus === 'preparing' && (
                <div className="download-preparing">
                  <span className="spinner-small"></span>
                  Preparing download package...
                </div>
              )}

              {sysConfigDownloadStatus === 'ready' && (
                <button
                  className="btn-download-ready"
                  onClick={handleDownload}
                >
                  Download Files
                </button>
              )}

              {sysConfigDownloadStatus === 'error' && (
                <div className="download-error">
                  <span>{sysConfigDownloadError}</span>
                  <button
                    className="btn-retry-download"
                    onClick={() => {
                      setSysConfigDownloadStatus(null);
                      setSysConfigDownloadError(null);
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux User Config data with download functionality
  const renderLinuxUserConfigData = (userConfigData) => {
    console.log('[UserConfig] Raw data:', userConfigData);

    // Unwrap array — extractToolData wraps single objects in an array
    let data = userConfigData;
    if (Array.isArray(data) && data.length > 0 && data[0]?.flow_id) {
      data = data[0];
    }

    // Extract flow_id from data
    let flowId = null;

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      flowId = data.flow_id || data.FlowId || data.flowId;
    } else if (Array.isArray(data)) {
      const itemWithFlowId = data.find(item => item.flow_id || item.FlowId || item.flowId);
      if (itemWithFlowId) {
        flowId = itemWithFlowId.flow_id || itemWithFlowId.FlowId || itemWithFlowId.flowId;
      }
    }

    const hasFlowId = !!flowId;
    const artifactName = (data && data.artifact) || 'Exchange.Linux.Collection.UserConfig';
    console.log('[UserConfig] Flow ID:', flowId, 'Has flow_id:', hasFlowId);

    // Handle Prepare Download
    const handlePrepareDownload = async () => {
      if (!flowId) {
        setUserConfigDownloadError('No flow ID available');
        return;
      }

      setUserConfigDownloadStatus('preparing');
      setUserConfigDownloadError(null);

      try {
        const response = await fetch(`${API_BASE_URL}/api/triage/linux-network-config/prepare-download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: selectedClient,
            flow_id: flowId,
          }),
        });

        const data = await response.json();

        if (data.success && data.task_id) {
          setUserConfigDownloadTaskId(data.task_id);
          pollUserConfigDownloadStatus(data.task_id);
        } else {
          setUserConfigDownloadStatus('error');
          setUserConfigDownloadError(data.error || 'Failed to start download preparation');
        }
      } catch (error) {
        console.error('Error preparing download:', error);
        setUserConfigDownloadStatus('error');
        setUserConfigDownloadError(error.message);
      }
    };

    // Poll download status
    const pollUserConfigDownloadStatus = async (taskId) => {
      const maxAttempts = 60;
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(
            `${API_BASE_URL}/api/triage/linux-network-config/prepare-download/status/${taskId}`
          );
          const data = await response.json();

          if (data.status === 'completed') {
            setUserConfigDownloadStatus('ready');
            setUserConfigDownloadInfo(data.download_info);
            return;
          } else if (data.status === 'failed') {
            setUserConfigDownloadStatus('error');
            setUserConfigDownloadError(data.error || 'Download preparation failed');
            return;
          } else if (data.status === 'pending') {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setUserConfigDownloadStatus('error');
              setUserConfigDownloadError('Download preparation timeout');
            }
          }
        } catch (error) {
          console.error('Error polling download status:', error);
          setUserConfigDownloadStatus('error');
          setUserConfigDownloadError(error.message);
        }
      };

      poll();
    };

    // Handle actual download
    const handleDownload = () => {
      if (!userConfigDownloadInfo || !userConfigDownloadInfo.DownloadInfo) {
        setUserConfigDownloadError('No download information available');
        return;
      }

      const vfsPath = userConfigDownloadInfo.DownloadInfo;
      const cleanPath = vfsPath.replace(/^fs:\//, '');
      const components = cleanPath.split('/');

      const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
      const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
      const downloadUrl = `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;

      window.open(downloadUrl, '_blank');
    };

    return (
      <div className="linux-network-config-container">
        {/* Info Card */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f5576c', marginBottom: '4px' }}>
              Artifact
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{artifactName}</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#28a745', marginBottom: '4px' }}>
              Status
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Collection Completed</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#764ba2', marginBottom: '4px' }}>
              Flow ID
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{flowId}</div>
          </div>
        </div>

        {/* Collected files info */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          padding: '15px',
          marginBottom: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
        }}>
          <h4 style={{ margin: '0 0 10px 0', color: '#333' }}>Collected Files</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {['.bashrc / .zshrc', '.profile / .bash_profile', '.ssh/authorized_keys', '.ssh/known_hosts', '.gitconfig', 'Crontab entries'].map(file => (
              <span key={file} style={{
                padding: '6px 12px',
                background: '#e7f5ff',
                color: '#0c63e4',
                borderRadius: '20px',
                fontSize: '13px',
                fontFamily: 'monospace'
              }}>
                {file}
              </span>
            ))}
          </div>
          <p style={{ fontSize: '12px', color: '#6c757d', marginTop: '10px', marginBottom: 0 }}>
            This artifact uploads user configuration files from the endpoint. Use the download button below to retrieve them as a ZIP package.
          </p>
        </div>

        {/* Download section */}
        <div className="network-config-header">
          {hasFlowId && (
            <div className="network-config-download-section">
              {userConfigDownloadStatus === null && (
                <button
                  className="btn-prepare-download"
                  onClick={handlePrepareDownload}
                >
                  Prepare Download
                </button>
              )}

              {userConfigDownloadStatus === 'preparing' && (
                <div className="download-preparing">
                  <span className="spinner-small"></span>
                  Preparing download package...
                </div>
              )}

              {userConfigDownloadStatus === 'ready' && (
                <button
                  className="btn-download-ready"
                  onClick={handleDownload}
                >
                  Download Files
                </button>
              )}

              {userConfigDownloadStatus === 'error' && (
                <div className="download-error">
                  <span>{userConfigDownloadError}</span>
                  <button
                    className="btn-retry-download"
                    onClick={() => {
                      setUserConfigDownloadStatus(null);
                      setUserConfigDownloadError(null);
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux Autoruns data (styled like System/User Config)
  const renderLinuxAutorunData = (autorunData) => {
    console.log('[Autoruns] Raw data:', autorunData);

    // Unwrap array — extractToolData wraps single objects in an array
    let data = autorunData;
    if (Array.isArray(data) && data.length > 0 && data[0]?.flow_id) {
      data = data[0];
    }

    // Extract flow_id from data
    let flowId = null;

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      flowId = data.flow_id || data.FlowId || data.flowId;
    } else if (Array.isArray(data)) {
      const itemWithFlowId = data.find(item => item.flow_id || item.FlowId || item.flowId);
      if (itemWithFlowId) {
        flowId = itemWithFlowId.flow_id || itemWithFlowId.FlowId || itemWithFlowId.flowId;
      }
    }

    const hasFlowId = !!flowId;
    const artifactName = (data && data.artifact) || 'Exchange.Linux.Collection.Autoruns';
    console.log('[Autoruns] Flow ID:', flowId, 'Has flow_id:', hasFlowId);

    // Handle Prepare Download
    const handlePrepareDownload = async () => {
      if (!flowId) {
        setAutorunDownloadError('No flow ID available');
        return;
      }

      setAutorunDownloadStatus('preparing');
      setAutorunDownloadError(null);

      try {
        const response = await fetch(`${API_BASE_URL}/api/triage/linux-network-config/prepare-download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: selectedClient,
            flow_id: flowId,
          }),
        });

        const data = await response.json();

        if (data.success && data.task_id) {
          setAutorunDownloadTaskId(data.task_id);
          pollAutorunDownloadStatus(data.task_id);
        } else {
          setAutorunDownloadStatus('error');
          setAutorunDownloadError(data.error || 'Failed to start download preparation');
        }
      } catch (error) {
        console.error('Error preparing download:', error);
        setAutorunDownloadStatus('error');
        setAutorunDownloadError(error.message);
      }
    };

    // Poll download status
    const pollAutorunDownloadStatus = async (taskId) => {
      const maxAttempts = 60;
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(
            `${API_BASE_URL}/api/triage/linux-network-config/prepare-download/status/${taskId}`
          );
          const data = await response.json();

          if (data.status === 'completed') {
            setAutorunDownloadStatus('ready');
            setAutorunDownloadInfo(data.download_info);
            return;
          } else if (data.status === 'failed') {
            setAutorunDownloadStatus('error');
            setAutorunDownloadError(data.error || 'Download preparation failed');
            return;
          } else if (data.status === 'pending') {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setAutorunDownloadStatus('error');
              setAutorunDownloadError('Download preparation timeout');
            }
          }
        } catch (error) {
          console.error('Error polling download status:', error);
          setAutorunDownloadStatus('error');
          setAutorunDownloadError(error.message);
        }
      };

      poll();
    };

    // Handle actual download
    const handleDownload = () => {
      if (!autorunDownloadInfo || !autorunDownloadInfo.DownloadInfo) {
        setAutorunDownloadError('No download information available');
        return;
      }

      const vfsPath = autorunDownloadInfo.DownloadInfo;
      const cleanPath = vfsPath.replace(/^fs:\//, '');
      const components = cleanPath.split('/');

      const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
      const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
      const downloadUrl = `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;

      window.open(downloadUrl, '_blank');
    };

    return (
      <div className="linux-network-config-container">
        {/* Info Card */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f5576c', marginBottom: '4px' }}>
              Artifact
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{artifactName}</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#28a745', marginBottom: '4px' }}>
              Status
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Collection Completed</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#764ba2', marginBottom: '4px' }}>
              Flow ID
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{flowId}</div>
          </div>
        </div>

        {/* Collected files info */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          padding: '15px',
          marginBottom: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
        }}>
          <h4 style={{ margin: '0 0 10px 0', color: '#333' }}>Collected Files</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {['/etc/rc.local', '/etc/init.d/*', 'systemd services', '/etc/xdg/autostart/*', '~/.config/autostart/*', '/etc/profile.d/*', 'cron.d / cron.daily', 'at jobs'].map(file => (
              <span key={file} style={{
                padding: '6px 12px',
                background: '#e7f5ff',
                color: '#0c63e4',
                borderRadius: '20px',
                fontSize: '13px',
                fontFamily: 'monospace'
              }}>
                {file}
              </span>
            ))}
          </div>
          <p style={{ fontSize: '12px', color: '#6c757d', marginTop: '10px', marginBottom: 0 }}>
            This artifact uploads autorun/autostart configuration files from the endpoint. Use the download button below to retrieve them as a ZIP package.
          </p>
        </div>

        {/* Download section */}
        <div className="network-config-header">
          {hasFlowId && (
            <div className="network-config-download-section">
              {autorunDownloadStatus === null && (
                <button
                  className="btn-prepare-download"
                  onClick={handlePrepareDownload}
                >
                  Prepare Download
                </button>
              )}

              {autorunDownloadStatus === 'preparing' && (
                <div className="download-preparing">
                  <span className="spinner-small"></span>
                  Preparing download package...
                </div>
              )}

              {autorunDownloadStatus === 'ready' && (
                <button
                  className="btn-download-ready"
                  onClick={handleDownload}
                >
                  Download Files
                </button>
              )}

              {autorunDownloadStatus === 'error' && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: '#dc3545', fontSize: '13px' }}>
                    {autorunDownloadError}
                  </span>
                  <button
                    className="btn-prepare-download"
                    onClick={() => {
                      setAutorunDownloadStatus(null);
                      setAutorunDownloadError(null);
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux Crontab data (CronTabs + CronScripts)
  const renderLinuxCrontabData = (crontabData) => {
    console.log('[Crontab] Raw data:', crontabData);

    // Extract crontabs and cronscripts from new format {crontabs: [...], cronscripts: [...]}
    // Also handle legacy format (plain array) and extractToolData wrapping [{crontabs, cronscripts}]
    let crontabs = [];
    let cronscripts = [];

    if (Array.isArray(crontabData)) {
      // extractToolData wraps object in array → [{crontabs, cronscripts}]
      if (crontabData.length > 0 && (crontabData[0]?.crontabs || crontabData[0]?.cronscripts)) {
        crontabs = crontabData[0].crontabs || [];
        cronscripts = crontabData[0].cronscripts || [];
      } else {
        // Legacy: plain array of crontab rows
        crontabs = crontabData;
      }
    } else if (crontabData && typeof crontabData === 'object') {
      crontabs = crontabData.crontabs || [];
      cronscripts = crontabData.cronscripts || [];
    }

    const hasCrontabs = Array.isArray(crontabs) && crontabs.length > 0;
    const hasCronscripts = Array.isArray(cronscripts) && cronscripts.length > 0;

    // Handle empty data
    if (!hasCrontabs && !hasCronscripts) {
      return (
        <div className="data-empty-state" style={{ textAlign: 'center', padding: '40px' }}>
          <div style={{ fontSize: '60px', marginBottom: '15px', opacity: 0.5 }}>📭</div>
          <h4 style={{ color: '#495057', margin: '0 0 10px 0' }}>ไม่พบ Crontab Jobs</h4>
          <p style={{ color: '#6c757d', margin: 0, fontSize: '14px' }}>
            ไม่พบรายการ scheduled tasks ใน crontab ของระบบนี้
          </p>
        </div>
      );
    }

    // Parse crontab data
    const parsedCrontabs = (hasCrontabs ? crontabs : []).map(item => ({
      minute: item.Minute || '*',
      hour: item.Hour || '*',
      dayOfMonth: item.DayOfMonth || '*',
      month: item.Month || '*',
      dayOfWeek: item.DayOfWeek || '*',
      user: item.User || '-',
      command: item.Command || item.Cmd || '-',
      path: item.Path || item.OSPath || '-'
    }));

    // Parse cronscripts data
    const parsedCronscripts = (hasCronscripts ? cronscripts : []).map(item => ({
      path: item.OSPath || item.Path || '-',
      mtime: item.Mtime || item.MTime || '-',
      content: item.Content || item.Data || ''
    }));

    // Group crontabs by user
    const userGroups = {};
    parsedCrontabs.forEach(item => {
      const user = item.user || 'system';
      if (!userGroups[user]) userGroups[user] = [];
      userGroups[user].push(item);
    });

    // Risk assessment
    const getRiskLevel = (command) => {
      const cmd = (command || '').toLowerCase();
      const highRiskPatterns = [
        /curl.*\|.*sh/, /wget.*\|.*sh/, /bash\s+-i/, /nc\s+-e/, /ncat/,
        /reverse.*shell/, /\/dev\/tcp/, /base64.*decode/, /eval\s*\(/,
        /python.*-c.*import/, /perl.*-e/, /ruby.*-e/
      ];
      const mediumRiskPatterns = [
        /rm\s+-rf/, /chmod\s+777/, /curl/, /wget/, /scp\s+/, /ssh\s+/
      ];
      for (const pattern of highRiskPatterns) {
        if (pattern.test(cmd)) return 'high';
      }
      for (const pattern of mediumRiskPatterns) {
        if (pattern.test(cmd)) return 'medium';
      }
      return 'low';
    };

    const getRiskBadge = (risk) => {
      const styles = {
        high: { background: '#dc3545', color: 'white' },
        medium: { background: '#fd7e14', color: 'white' },
        low: { background: '#28a745', color: 'white' }
      };
      return (
        <span style={{
          ...styles[risk],
          padding: '2px 8px',
          borderRadius: '4px',
          fontSize: '11px',
          fontWeight: 'bold',
          textTransform: 'uppercase'
        }}>
          {risk}
        </span>
      );
    };

    const formatSchedule = (item) => {
      return `${item.minute} ${item.hour} ${item.dayOfMonth} ${item.month} ${item.dayOfWeek}`;
    };

    const formatTimestamp = (ts) => {
      if (!ts || ts === '-') return '-';
      try {
        const d = new Date(typeof ts === 'number' ? ts * 1000 : ts);
        return d.toLocaleString();
      } catch { return String(ts); }
    };

    return (
      <div>
        {/* Stats */}
        <div style={{
          background: '#f8f9fa',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '20px',
          display: 'flex',
          gap: '20px',
          justifyContent: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{
            background: 'white',
            padding: '15px 25px',
            borderRadius: '10px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#6366f1' }}>
              {parsedCrontabs.length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Cron Jobs</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px 25px',
            borderRadius: '10px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#8b5cf6' }}>
              {Object.keys(userGroups).length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Users</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px 25px',
            borderRadius: '10px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#0d6efd' }}>
              {parsedCronscripts.length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Cron Scripts</div>
          </div>
          <div style={{
            background: parsedCrontabs.filter(item => getRiskLevel(item.command) === 'high').length > 0 ? '#fff5f5' : 'white',
            padding: '15px 25px',
            borderRadius: '10px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#dc3545' }}>
              {parsedCrontabs.filter(item => getRiskLevel(item.command) === 'high').length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>High Risk</div>
          </div>
        </div>

        {/* ===== CronTabs Section ===== */}
        {hasCrontabs && (() => {
          const crontabsStartIdx = (crontabsCurrentPage - 1) * itemsPerPage;
          const crontabsEndIdx = crontabsStartIdx + itemsPerPage;
          const paginatedCrontabs = parsedCrontabs.slice(crontabsStartIdx, crontabsEndIdx);

          return (
            <div style={{ marginBottom: '25px' }}>
              <h4 style={{
                margin: '0 0 12px 0',
                padding: '10px 15px',
                background: '#6366f1',
                color: 'white',
                borderRadius: '8px 8px 0 0',
                fontSize: '15px',
                fontWeight: '600'
              }}>
                CronTabs ({parsedCrontabs.length})
              </h4>
              <div style={{
                background: 'white',
                borderRadius: '0 0 8px 8px',
                border: '1px solid #e9ecef',
                borderTop: 'none',
                overflow: 'hidden'
              }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '13px'
                  }}>
                    <thead>
                      <tr style={{ background: '#f8f9fa' }}>
                        <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Schedule</th>
                        <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>User</th>
                        <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Command</th>
                        <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Path</th>
                        <th style={{ padding: '12px 15px', textAlign: 'center', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Risk</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedCrontabs.map((item, index) => {
                        const risk = getRiskLevel(item.command);
                        return (
                          <tr
                            key={crontabsStartIdx + index}
                            style={{
                              background: risk === 'high' ? '#fff5f5' : (index % 2 === 0 ? 'white' : '#fafafa'),
                              borderLeft: risk === 'high' ? '3px solid #dc3545' : 'none'
                            }}
                          >
                            <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                              <code style={{
                                background: '#e9ecef',
                                padding: '3px 8px',
                                borderRadius: '4px',
                                fontSize: '12px',
                                fontFamily: 'monospace'
                              }}>
                                {formatSchedule(item)}
                              </code>
                            </td>
                            <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                              <span style={{
                                background: item.user === 'root' ? '#dc3545' : '#6366f1',
                                color: 'white',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px'
                              }}>
                                {item.user}
                              </span>
                            </td>
                            <td style={{
                              padding: '10px 15px',
                              borderBottom: '1px solid #eee',
                              maxWidth: '400px',
                              wordBreak: 'break-all'
                            }}>
                              <code style={{
                                fontSize: '12px',
                                color: risk === 'high' ? '#dc3545' : '#212529'
                              }}>
                                {item.command.length > 100 ? item.command.substring(0, 100) + '...' : item.command}
                              </code>
                            </td>
                            <td style={{
                              padding: '10px 15px',
                              borderBottom: '1px solid #eee',
                              fontSize: '12px',
                              color: '#6c757d',
                              maxWidth: '200px',
                              wordBreak: 'break-all'
                            }}>
                              {item.path}
                            </td>
                            <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee', textAlign: 'center' }}>
                              {getRiskBadge(risk)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {renderPaginationControls(parsedCrontabs.length, crontabsCurrentPage, setCrontabsCurrentPage)}
              </div>
            </div>
          );
        })()}

        {/* ===== CronScripts Section ===== */}
        {hasCronscripts && (() => {
          const scriptsStartIdx = (cronscriptsCurrentPage - 1) * itemsPerPage;
          const scriptsEndIdx = scriptsStartIdx + itemsPerPage;
          const paginatedCronscripts = parsedCronscripts.slice(scriptsStartIdx, scriptsEndIdx);

          return (
            <div style={{ marginBottom: '25px' }}>
              <h4 style={{
                margin: '0 0 12px 0',
                padding: '10px 15px',
                background: '#0d6efd',
                color: 'white',
                borderRadius: '8px 8px 0 0',
                fontSize: '15px',
                fontWeight: '600'
              }}>
                CronScripts ({parsedCronscripts.length})
              </h4>
              <div style={{
                background: 'white',
                borderRadius: '0 0 8px 8px',
                border: '1px solid #e9ecef',
                borderTop: 'none',
                overflow: 'hidden'
              }}>
                {paginatedCronscripts.map((script, index) => (
                  <div
                    key={scriptsStartIdx + index}
                    style={{
                      borderBottom: index < paginatedCronscripts.length - 1 ? '1px solid #e9ecef' : 'none',
                      padding: '15px'
                    }}
                  >
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '8px'
                    }}>
                      <code style={{
                        fontSize: '13px',
                        fontWeight: '600',
                        color: '#0d6efd',
                        background: '#e7f1ff',
                        padding: '4px 10px',
                        borderRadius: '4px'
                      }}>
                        {script.path}
                      </code>
                      <span style={{ fontSize: '11px', color: '#6c757d' }}>
                        {formatTimestamp(script.mtime)}
                      </span>
                    </div>
                    {script.content && (
                      <pre style={{
                        background: '#1e1e1e',
                        color: '#d4d4d4',
                        padding: '12px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        fontFamily: 'monospace',
                        margin: 0,
                        overflowX: 'auto',
                        maxHeight: '200px',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all'
                      }}>
                        {script.content}
                      </pre>
                    )}
                  </div>
                ))}
                {renderPaginationControls(parsedCronscripts.length, cronscriptsCurrentPage, setCronscriptsCurrentPage)}
              </div>
            </div>
          );
        })()}

        {/* Legend */}
        <div style={{
          marginTop: '15px',
          padding: '15px',
          background: '#f8f9fa',
          borderRadius: '8px',
          fontSize: '12px',
          color: '#6c757d'
        }}>
          <strong>Schedule Format:</strong> minute hour day-of-month month day-of-week (cron syntax)
          <br />
          <strong>Risk Assessment:</strong> Commands are analyzed for potentially malicious patterns (reverse shells, encoded commands, dangerous operations)
        </div>
      </div>
    );
  };

  // Render Linux System Logs data (download-based)
  const renderLinuxSyslogsData = (syslogsData) => {
    console.log('[SysLogs] Raw data:', syslogsData);

    // Unwrap array — extractToolData wraps single objects in an array
    let data = syslogsData;
    if (Array.isArray(data) && data.length > 0 && data[0]?.flow_id) {
      data = data[0];
    }

    // Extract flow_id from data
    let flowId = null;

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      flowId = data.flow_id || data.FlowId || data.flowId;
    } else if (Array.isArray(data)) {
      const itemWithFlowId = data.find(item => item.flow_id || item.FlowId || item.flowId);
      if (itemWithFlowId) {
        flowId = itemWithFlowId.flow_id || itemWithFlowId.FlowId || itemWithFlowId.flowId;
      }
    }

    const hasFlowId = !!flowId;
    const artifactName = (data && data.artifact) || 'Exchange.Linux.Collection.SysLogs';
    console.log('[SysLogs] Flow ID:', flowId, 'Has flow_id:', hasFlowId);

    // Handle Prepare Download
    const handlePrepareDownload = async () => {
      if (!flowId) {
        setSyslogsDownloadError('No flow ID available');
        return;
      }

      setSyslogsDownloadStatus('preparing');
      setSyslogsDownloadError(null);

      try {
        const response = await fetch(`${API_BASE_URL}/api/triage/linux-network-config/prepare-download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: selectedClient,
            flow_id: flowId,
          }),
        });

        const data = await response.json();

        if (data.success && data.task_id) {
          setSyslogsDownloadTaskId(data.task_id);
          pollSyslogsDownloadStatus(data.task_id);
        } else {
          setSyslogsDownloadStatus('error');
          setSyslogsDownloadError(data.error || 'Failed to start download preparation');
        }
      } catch (error) {
        console.error('Error preparing download:', error);
        setSyslogsDownloadStatus('error');
        setSyslogsDownloadError(error.message);
      }
    };

    // Poll download status
    const pollSyslogsDownloadStatus = async (taskId) => {
      const maxAttempts = 60;
      let attempts = 0;

      const poll = async () => {
        try {
          const response = await fetch(
            `${API_BASE_URL}/api/triage/linux-network-config/prepare-download/status/${taskId}`
          );
          const data = await response.json();

          if (data.status === 'completed') {
            setSyslogsDownloadStatus('ready');
            setSyslogsDownloadInfo(data.download_info);
            return;
          } else if (data.status === 'failed') {
            setSyslogsDownloadStatus('error');
            setSyslogsDownloadError(data.error || 'Download preparation failed');
            return;
          } else if (data.status === 'pending') {
            attempts++;
            if (attempts < maxAttempts) {
              setTimeout(poll, 2000);
            } else {
              setSyslogsDownloadStatus('error');
              setSyslogsDownloadError('Download preparation timeout');
            }
          }
        } catch (error) {
          console.error('Error polling download status:', error);
          setSyslogsDownloadStatus('error');
          setSyslogsDownloadError(error.message);
        }
      };

      poll();
    };

    // Handle actual download
    const handleDownload = () => {
      if (!syslogsDownloadInfo || !syslogsDownloadInfo.DownloadInfo) {
        setSyslogsDownloadError('No download information available');
        return;
      }

      const vfsPath = syslogsDownloadInfo.DownloadInfo;
      const cleanPath = vfsPath.replace(/^fs:\//, '');
      const components = cleanPath.split('/');

      const baseUrl = `${window.APP_CONFIG?.VELOCIRAPTOR_GUI_URL || 'https://veloc-dfir.xyz'}/api/v1/DownloadVFSFile`;
      const params = components.map(p => `fs_components=${encodeURIComponent(p)}`).join('&');
      const downloadUrl = `${baseUrl}?${params}&vfs_path=${encodeURIComponent(cleanPath)}&org_id=root`;

      window.open(downloadUrl, '_blank');
    };

    return (
      <div className="linux-network-config-container">
        {/* Info Card */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f5576c', marginBottom: '4px' }}>
              Artifact
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{artifactName}</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#28a745', marginBottom: '4px' }}>
              Status
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Collection Completed</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#764ba2', marginBottom: '4px' }}>
              Flow ID
            </div>
            <div style={{ fontSize: '11px', color: '#6c757d', wordBreak: 'break-all' }}>{flowId}</div>
          </div>
        </div>

        {/* Collected files info */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          padding: '15px',
          marginBottom: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
        }}>
          <h4 style={{ margin: '0 0 10px 0', color: '#333' }}>Collected Files</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {['/var/log/syslog', '/var/log/auth.log', '/var/log/kern.log', '/var/log/dpkg.log', '/var/log/apt/history.log', '/var/log/secure', '/var/log/messages', '/var/log/boot.log'].map(file => (
              <span key={file} style={{
                padding: '6px 12px',
                background: '#e7f5ff',
                color: '#0c63e4',
                borderRadius: '20px',
                fontSize: '13px',
                fontFamily: 'monospace'
              }}>
                {file}
              </span>
            ))}
          </div>
          <p style={{ fontSize: '12px', color: '#6c757d', marginTop: '10px', marginBottom: 0 }}>
            This artifact uploads system log files from the endpoint. Use the download button below to retrieve them as a ZIP package.
          </p>
        </div>

        {/* Download section */}
        <div className="network-config-header">
          {hasFlowId && (
            <div className="network-config-download-section">
              {syslogsDownloadStatus === null && (
                <button
                  className="btn-prepare-download"
                  onClick={handlePrepareDownload}
                >
                  Prepare Download
                </button>
              )}

              {syslogsDownloadStatus === 'preparing' && (
                <div className="download-preparing">
                  <span className="spinner-small"></span>
                  Preparing download package...
                </div>
              )}

              {syslogsDownloadStatus === 'ready' && (
                <button
                  className="btn-download-ready"
                  onClick={handleDownload}
                >
                  Download Files
                </button>
              )}

              {syslogsDownloadStatus === 'error' && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                  <span style={{ color: '#dc3545', fontSize: '13px' }}>
                    {syslogsDownloadError}
                  </span>
                  <button
                    className="btn-prepare-download"
                    onClick={() => {
                      setSyslogsDownloadStatus(null);
                      setSyslogsDownloadError(null);
                    }}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux APT History data
  const renderLinuxAPTHistoryData = (aptData) => {
    if (!Array.isArray(aptData) || aptData.length === 0) {
      return (
        <div className="data-empty-state" style={{ textAlign: 'center', padding: '40px' }}>
          <div style={{ fontSize: '60px', marginBottom: '15px', opacity: 0.5 }}>📭</div>
          <h4 style={{ color: '#495057', margin: '0 0 10px 0' }}>ไม่พบข้อมูล APT History</h4>
          <p style={{ color: '#6c757d', margin: 0, fontSize: '14px' }}>
            ไม่พบประวัติการติดตั้งหรือถอนการติดตั้ง packages ในระบบนี้
          </p>
        </div>
      );
    }

    // Parse APT data - data comes as { OSPath, Event } where Event contains the actual data
    // Event has: StartDate, CommandLine, Upgrade, Install, Remove, Purge, EndDate, Requested-By
    const parsedData = aptData.map(item => {
      // Check if data is nested in Event field
      const event = item.Event || item;
      return {
        osPath: item.OSPath || '-',
        startDate: event.StartDate || event['Start-Date'] || item.StartDate || '-',
        endDate: event.EndDate || event['End-Date'] || '-',
        commandline: event.CommandLine || event.Commandline || event.Command || '-',
        requestedBy: event['Requested-By'] || event.RequestedBy || '-',
        error: event.Error || null,
        install: event.Install || '',
        upgrade: event.Upgrade || '',
        remove: event.Remove || '',
        purge: event.Purge || ''
      };
    });

    // Get action type and packages (data is string, not array)
    // For entries without Install/Upgrade/Remove/Purge, try to detect from CommandLine
    const getActionInfo = (item) => {
      if (item.install && item.install.trim()) return { type: 'Install', packages: item.install, color: '#28a745' };
      if (item.upgrade && item.upgrade.trim()) return { type: 'Upgrade', packages: item.upgrade, color: '#17a2b8' };
      if (item.remove && item.remove.trim()) return { type: 'Remove', packages: item.remove, color: '#dc3545' };
      if (item.purge && item.purge.trim()) return { type: 'Purge', packages: item.purge, color: '#6f42c1' };

      // Try to detect action from commandline if no standard fields
      const cmd = (item.commandline || '').toLowerCase();
      if (cmd.includes('autoremove') || cmd.includes('remove')) {
        return { type: 'Remove', packages: item.commandline, color: '#dc3545' };
      }
      if (cmd.includes('purge')) {
        return { type: 'Purge', packages: item.commandline, color: '#6f42c1' };
      }
      if (cmd.includes('install')) {
        return { type: 'Install', packages: item.commandline, color: '#28a745' };
      }
      if (cmd.includes('upgrade')) {
        return { type: 'Upgrade', packages: item.commandline, color: '#17a2b8' };
      }

      // Last resort: show commandline as info
      return { type: 'Command', packages: item.commandline || '-', color: '#6c757d' };
    };

    // Sort data - default by startDate (newest first)
    const sortedData = [...parsedData].sort((a, b) => {
      if (aptSortField === 'startDate') {
        const dateA = a.startDate === '-' ? '' : a.startDate;
        const dateB = b.startDate === '-' ? '' : b.startDate;
        const comparison = dateA.localeCompare(dateB);
        return aptSortDirection === 'asc' ? comparison : -comparison;
      } else if (aptSortField === 'action') {
        const actionA = getActionInfo(a).type;
        const actionB = getActionInfo(b).type;
        const comparison = actionA.localeCompare(actionB);
        return aptSortDirection === 'asc' ? comparison : -comparison;
      } else if (aptSortField === 'packages') {
        const pkgA = getActionInfo(a).packages.toLowerCase();
        const pkgB = getActionInfo(b).packages.toLowerCase();
        const comparison = pkgA.localeCompare(pkgB);
        return aptSortDirection === 'asc' ? comparison : -comparison;
      } else if (aptSortField === 'user') {
        const userA = a.requestedBy.toLowerCase();
        const userB = b.requestedBy.toLowerCase();
        const comparison = userA.localeCompare(userB);
        return aptSortDirection === 'asc' ? comparison : -comparison;
      }
      return 0;
    });

    // Stats
    const totalInstalls = parsedData.filter(d => d.install && d.install.trim()).length;
    const totalUpgrades = parsedData.filter(d => d.upgrade && d.upgrade.trim()).length;
    const totalRemoves = parsedData.filter(d => d.remove && d.remove.trim()).length;

    return (
      <div>
        {/* Stats */}
        <div style={{
          background: '#f8f9fa',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '20px',
          display: 'flex',
          gap: '15px',
          justifyContent: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ background: '#e8f5e9', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{totalInstalls}</div>
            <div style={{ fontSize: '11px', color: '#2e7d32' }}>Installs</div>
          </div>
          <div style={{ background: '#e3f2fd', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#17a2b8' }}>{totalUpgrades}</div>
            <div style={{ fontSize: '11px', color: '#0277bd' }}>Upgrades</div>
          </div>
          <div style={{ background: '#ffebee', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#dc3545' }}>{totalRemoves}</div>
            <div style={{ fontSize: '11px', color: '#c62828' }}>Removes</div>
          </div>
          <div style={{ background: '#f3e5f5', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#e65c00' }}>{parsedData.length}</div>
            <div style={{ fontSize: '11px', color: '#7b1fa2' }}>Total Events</div>
          </div>
        </div>

        {/* Table with Pagination */}
        {(() => {
          const itemsPerPage = 50;
          const totalPages = Math.ceil(sortedData.length / itemsPerPage);
          const startIndex = (aptCurrentPage - 1) * itemsPerPage;
          const endIndex = startIndex + itemsPerPage;
          const currentData = sortedData.slice(startIndex, endIndex);

          // Helper to render sort indicator
          const renderSortIndicator = (field) => {
            if (aptSortField !== field) return <span style={{ color: '#cbd5e0', marginLeft: '4px' }}>⇅</span>;
            return aptSortDirection === 'asc'
              ? <span style={{ color: '#667eea', marginLeft: '4px' }}>↑</span>
              : <span style={{ color: '#667eea', marginLeft: '4px' }}>↓</span>;
          };

          return (
            <div style={{
              background: 'white',
              borderRadius: '0 0 16px 16px',
              border: '1px solid #e9ecef',
              borderTop: 'none',
              overflow: 'hidden'
            }}>
              <div style={{ overflowX: 'auto', maxHeight: '500px', overflowY: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '13px'
                }}>
                  <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                    <tr>
                      <th
                        onClick={() => {
                          if (aptSortField === 'startDate') {
                            setAptSortDirection(aptSortDirection === 'asc' ? 'desc' : 'asc');
                          } else {
                            setAptSortField('startDate');
                            setAptSortDirection('desc'); // Default to desc (newest first) for date
                          }
                          setAptCurrentPage(1);
                        }}
                        style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Date {renderSortIndicator('startDate')}
                      </th>
                      <th
                        onClick={() => {
                          if (aptSortField === 'action') {
                            setAptSortDirection(aptSortDirection === 'asc' ? 'desc' : 'asc');
                          } else {
                            setAptSortField('action');
                            setAptSortDirection('asc');
                          }
                          setAptCurrentPage(1);
                        }}
                        style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Action {renderSortIndicator('action')}
                      </th>
                      <th
                        onClick={() => {
                          if (aptSortField === 'packages') {
                            setAptSortDirection(aptSortDirection === 'asc' ? 'desc' : 'asc');
                          } else {
                            setAptSortField('packages');
                            setAptSortDirection('asc');
                          }
                          setAptCurrentPage(1);
                        }}
                        style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Packages {renderSortIndicator('packages')}
                      </th>
                      <th
                        onClick={() => {
                          if (aptSortField === 'user') {
                            setAptSortDirection(aptSortDirection === 'asc' ? 'desc' : 'asc');
                          } else {
                            setAptSortField('user');
                            setAptSortDirection('asc');
                          }
                          setAptCurrentPage(1);
                        }}
                        style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        User {renderSortIndicator('user')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentData.map((item, index) => {
                      const actionInfo = getActionInfo(item);

                      return (
                        <tr
                          key={startIndex + index}
                          style={{
                            background: index % 2 === 0 ? 'white' : '#fafafa',
                            borderLeft: actionInfo.type === 'Remove' || actionInfo.type === 'Purge' ? `3px solid ${actionInfo.color}` : 'none'
                          }}
                        >
                          <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee', whiteSpace: 'nowrap' }}>
                            {item.startDate}
                          </td>
                          <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                            <span style={{
                              background: actionInfo.color,
                              color: 'white',
                              padding: '3px 10px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: 'bold'
                            }}>
                              {actionInfo.type}
                            </span>
                          </td>
                          <td style={{
                            padding: '10px 15px',
                            borderBottom: '1px solid #eee',
                            maxWidth: '400px',
                            wordBreak: 'break-word'
                          }}>
                            <span style={{ fontSize: '12px', color: '#495057' }}>
                              {actionInfo.packages ? (
                                actionInfo.packages.length > 80
                                  ? actionInfo.packages.substring(0, 80) + '...'
                                  : actionInfo.packages
                              ) : '-'}
                            </span>
                          </td>
                          <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee', fontSize: '12px', color: '#6c757d' }}>
                            {item.requestedBy || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div style={{
                  padding: '12px 15px',
                  background: '#f8f9fa',
                  borderTop: '1px solid #e9ecef',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px'
                }}>
                  <div style={{ fontSize: '12px', color: '#6c757d' }}>
                    แสดง {startIndex + 1} - {Math.min(endIndex, sortedData.length)} จากทั้งหมด {sortedData.length} รายการ
                  </div>
                  <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                    <button
                      onClick={() => setAptCurrentPage(1)}
                      disabled={aptCurrentPage === 1}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: aptCurrentPage === 1 ? '#e9ecef' : 'white',
                        cursor: aptCurrentPage === 1 ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      ««
                    </button>
                    <button
                      onClick={() => setAptCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={aptCurrentPage === 1}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: aptCurrentPage === 1 ? '#e9ecef' : 'white',
                        cursor: aptCurrentPage === 1 ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      «
                    </button>
                    <span style={{
                      padding: '6px 12px',
                      background: '#e65c00',
                      color: 'white',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 'bold'
                    }}>
                      {aptCurrentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setAptCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={aptCurrentPage === totalPages}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: aptCurrentPage === totalPages ? '#e9ecef' : 'white',
                        cursor: aptCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      »
                    </button>
                    <button
                      onClick={() => setAptCurrentPage(totalPages)}
                      disabled={aptCurrentPage === totalPages}
                      style={{
                        padding: '6px 10px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: aptCurrentPage === totalPages ? '#e9ecef' : 'white',
                        cursor: aptCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      »»
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  // Render Linux Mounts data
  const renderLinuxMountsData = (mountsData) => {
    if (!Array.isArray(mountsData) || mountsData.length === 0) {
      return (
        <div className="data-empty-state" style={{ textAlign: 'center', padding: '40px' }}>
          <div style={{ fontSize: '60px', marginBottom: '15px', opacity: 0.5 }}>📭</div>
          <h4 style={{ color: '#495057', margin: '0 0 10px 0' }}>ไม่พบข้อมูล Mount Points</h4>
          <p style={{ color: '#6c757d', margin: 0, fontSize: '14px' }}>
            ไม่พบข้อมูลระบบไฟล์ที่ mount ในระบบนี้
          </p>
        </div>
      );
    }

    // Parse mount data
    const parsedData = mountsData.map(item => {
      if (typeof item === 'string') {
        try {
          return JSON.parse(item);
        } catch {
          return { Device: item, Mount: '-', FSType: '-', Options: [] };
        }
      }
      return item;
    });

    // Categorize mounts
    const realDisks = parsedData.filter(m => m.Device && m.Device.startsWith('/dev/'));
    const tmpMounts = parsedData.filter(m => m.FSType === 'tmpfs');
    const virtualFS = parsedData.filter(m => !m.Device?.startsWith('/dev/') && m.FSType !== 'tmpfs');

    // Count filesystem types
    const fsTypeCounts = {};
    parsedData.forEach(m => {
      const fsType = m.FSType || 'unknown';
      fsTypeCounts[fsType] = (fsTypeCounts[fsType] || 0) + 1;
    });

    // Security check - look for suspicious options
    const checkSecurityOptions = (options) => {
      const riskyOptions = [];
      const opts = options || [];
      if (opts.includes('rw') && opts.includes('exec')) riskyOptions.push('writable+executable');
      if (opts.includes('noexec')) return { safe: true, label: 'noexec' };
      if (opts.includes('nosuid')) return { safe: true, label: 'nosuid' };
      return { safe: riskyOptions.length === 0, label: riskyOptions.join(', ') };
    };

    return (
      <div>
        {/* Stats */}
        <div style={{
          background: '#f8f9fa',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '20px',
          display: 'flex',
          gap: '15px',
          justifyContent: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ background: '#e8f5e9', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{realDisks.length}</div>
            <div style={{ fontSize: '11px', color: '#2e7d32' }}>Real Disks</div>
          </div>
          <div style={{ background: '#e3f2fd', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#17a2b8' }}>{tmpMounts.length}</div>
            <div style={{ fontSize: '11px', color: '#0277bd' }}>Tmpfs</div>
          </div>
          <div style={{ background: '#f3e5f5', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#7b1fa2' }}>{virtualFS.length}</div>
            <div style={{ fontSize: '11px', color: '#6a1b9a' }}>Virtual FS</div>
          </div>
          <div style={{ background: '#fff3e0', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#e65100' }}>{parsedData.length}</div>
            <div style={{ fontSize: '11px', color: '#bf360c' }}>Total Mounts</div>
          </div>
        </div>

        {/* Table */}
        <div style={{
          background: 'white',
          borderRadius: '0 0 16px 16px',
          border: '1px solid #e9ecef',
          borderTop: 'none',
          overflow: 'hidden'
        }}>
          <div style={{ overflowX: 'auto', maxHeight: '500px', overflowY: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px'
            }}>
              <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                <tr>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Device</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Mount Point</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Type</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Options</th>
                </tr>
              </thead>
              <tbody>
                {parsedData.map((mount, index) => {
                  const isRealDisk = mount.Device && mount.Device.startsWith('/dev/');
                  const security = checkSecurityOptions(mount.Options);

                  return (
                    <tr
                      key={index}
                      style={{
                        background: index % 2 === 0 ? 'white' : '#fafafa',
                        borderLeft: isRealDisk ? '3px solid #28a745' : 'none'
                      }}
                    >
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <code style={{
                          background: isRealDisk ? '#e8f5e9' : '#f5f5f5',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          color: isRealDisk ? '#2e7d32' : '#666'
                        }}>
                          {mount.Device || '-'}
                        </code>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{ fontFamily: 'monospace', fontSize: '12px', color: '#495057' }}>
                          {mount.Mount || '-'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{
                          background: mount.FSType === 'ext4' || mount.FSType === 'xfs' ? '#667eea' :
                            mount.FSType === 'tmpfs' ? '#17a2b8' :
                              mount.FSType === 'proc' || mount.FSType === 'sysfs' ? '#6c757d' : '#764ba2',
                          color: 'white',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: 'bold'
                        }}>
                          {mount.FSType || 'unknown'}
                        </span>
                      </td>
                      <td style={{
                        padding: '10px 15px',
                        borderBottom: '1px solid #eee',
                        maxWidth: '300px'
                      }}>
                        {(() => {
                          const options = mount.Options || [];
                          const isExpanded = expandedMountOptions[index];
                          const displayOptions = isExpanded ? options : options.slice(0, 5);
                          const hasMore = options.length > 5;

                          return (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                              {displayOptions.map((opt, i) => (
                                <span key={i} style={{
                                  background: opt === 'rw' ? '#fff3cd' :
                                    opt === 'ro' ? '#d4edda' :
                                      opt === 'noexec' || opt === 'nosuid' ? '#d4edda' :
                                        opt === 'exec' ? '#f8d7da' : '#e9ecef',
                                  color: opt === 'rw' ? '#856404' :
                                    opt === 'ro' ? '#155724' :
                                      opt === 'noexec' || opt === 'nosuid' ? '#155724' :
                                        opt === 'exec' ? '#721c24' : '#495057',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                  fontSize: '10px'
                                }}>
                                  {opt}
                                </span>
                              ))}
                              {hasMore && (
                                <button
                                  onClick={() => setExpandedMountOptions(prev => ({
                                    ...prev,
                                    [index]: !prev[index]
                                  }))}
                                  style={{
                                    background: isExpanded ? '#667eea' : '#e9ecef',
                                    color: isExpanded ? 'white' : '#6c757d',
                                    padding: '1px 6px',
                                    borderRadius: '3px',
                                    fontSize: '10px',
                                    border: 'none',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s'
                                  }}
                                  title={isExpanded ? 'Click to collapse' : 'Click to show all options'}
                                >
                                  {isExpanded ? '− collapse' : `+${options.length - 5} more`}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // Render Linux Debian Packages data
  const renderLinuxDebianPackagesData = (packagesData) => {
    if (!Array.isArray(packagesData) || packagesData.length === 0) {
      return (
        <div style={{ padding: '20px' }}>
          {/* Header */}
          <div style={{
            background: 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)',
            borderRadius: '16px 16px 0 0',
            padding: '25px',
            color: 'white',
            textAlign: 'center'
          }}>
            <div style={{ fontSize: '40px', marginBottom: '10px' }}>📦</div>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '22px', fontWeight: 'bold' }}>
              Debian Packages
            </h3>
            <p style={{ margin: 0, opacity: 0.9, fontSize: '14px' }}>
              รายการ packages ที่ติดตั้งในระบบ Debian/Ubuntu
            </p>
          </div>

          {/* Empty State */}
          <div style={{
            background: 'white',
            borderRadius: '0 0 16px 16px',
            border: '1px solid #e9ecef',
            borderTop: 'none',
            padding: '40px',
            textAlign: 'center'
          }}>
            <div style={{ fontSize: '60px', marginBottom: '15px', opacity: 0.5 }}>📭</div>
            <h4 style={{ color: '#495057', margin: '0 0 10px 0' }}>ไม่พบข้อมูล Packages</h4>
            <p style={{ color: '#6c757d', margin: 0, fontSize: '14px' }}>
              ไม่พบรายการ packages ที่ติดตั้งในระบบนี้
            </p>
          </div>
        </div>
      );
    }

    // Parse packages data - handles both deb and snap packages
    const parsedData = packagesData.map(item => {
      if (typeof item === 'string') {
        try {
          return JSON.parse(item);
        } catch {
          return { Package: item, Name: item };
        }
      }
      return item;
    });

    console.log('🔍 Debian Packages Debug:');
    console.log('  packagesData type:', typeof packagesData);
    console.log('  packagesData length:', packagesData?.length);
    console.log('  parsedData length:', parsedData?.length);
    console.log('  Sample item:', parsedData[0]);

    // Separate deb and snap packages
    // Snap packages have Channel or Publisher fields
    const snapPackages = parsedData.filter(p => p.Channel || p.Publisher);
    // Everything else is considered DEB packages
    const debPackages = parsedData.filter(p => !p.Channel && !p.Publisher);

    console.log('  debPackages length:', debPackages.length);
    console.log('  snapPackages length:', snapPackages.length);

    // Calculate stats
    const totalSize = parsedData.reduce((sum, p) => {
      const size = parseInt(p.InstalledSize) || 0;
      return sum + size;
    }, 0);

    // Format size
    const formatSize = (sizeKB) => {
      if (!sizeKB) return '-';
      if (sizeKB < 1024) return `${sizeKB} KB`;
      if (sizeKB < 1024 * 1024) return `${(sizeKB / 1024).toFixed(1)} MB`;
      return `${(sizeKB / (1024 * 1024)).toFixed(2)} GB`;
    };

    // Pagination - use component-level state
    const itemsPerPage = 50;
    const totalPages = Math.ceil(parsedData.length / itemsPerPage);
    const startIndex = (debPkgCurrentPage - 1) * itemsPerPage;
    const currentData = parsedData.slice(startIndex, startIndex + itemsPerPage);

    return (
      <div>
        {/* Stats */}
        <div style={{
          background: '#f8f9fa',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '20px',
          display: 'flex',
          gap: '15px',
          justifyContent: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ background: '#e8f5e9', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#11998e' }}>{debPackages.length}</div>
            <div style={{ fontSize: '11px', color: '#2e7d32' }}>DEB Packages</div>
          </div>
          <div style={{ background: '#fff3e0', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#e65100' }}>{snapPackages.length}</div>
            <div style={{ fontSize: '11px', color: '#bf360c' }}>Snap Packages</div>
          </div>
          <div style={{ background: '#e3f2fd', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#1565c0' }}>{formatSize(totalSize)}</div>
            <div style={{ fontSize: '11px', color: '#0277bd' }}>Total Size</div>
          </div>
          <div style={{ background: '#f3e5f5', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#7b1fa2' }}>{parsedData.length}</div>
            <div style={{ fontSize: '11px', color: '#6a1b9a' }}>Total Packages</div>
          </div>
        </div>

        {/* Table */}
        <div style={{
          background: 'white',
          borderRadius: '0 0 16px 16px',
          border: '1px solid #e9ecef',
          borderTop: 'none',
          overflow: 'hidden'
        }}>
          <div style={{ overflowX: 'auto', maxHeight: '500px', overflowY: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px'
            }}>
              <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                <tr>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Package</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Version</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Architecture</th>
                  <th style={{ padding: '12px 15px', textAlign: 'right', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Size</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Type</th>
                </tr>
              </thead>
              <tbody>
                {currentData.map((pkg, index) => {
                  const isSnap = pkg.Channel || pkg.Publisher;
                  const packageName = pkg.Package || pkg.Name || '-';
                  const version = pkg.Version || '-';
                  const arch = pkg.Architecture || (isSnap ? 'snap' : '-');
                  const size = pkg.InstalledSize ? formatSize(parseInt(pkg.InstalledSize)) : '-';

                  return (
                    <tr
                      key={startIndex + index}
                      style={{
                        background: index % 2 === 0 ? 'white' : '#fafafa',
                        borderLeft: isSnap ? '3px solid #e65100' : 'none'
                      }}
                    >
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <code style={{
                          background: '#f5f5f5',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          color: '#333'
                        }}>
                          {packageName}
                        </code>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#666' }}>
                          {version.length > 30 ? version.substring(0, 30) + '...' : version}
                        </span>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{
                          background: arch === 'amd64' ? '#e3f2fd' :
                            arch === 'i386' ? '#fff3e0' :
                              arch === 'all' ? '#e8f5e9' :
                                arch === 'snap' ? '#fff3e0' : '#f5f5f5',
                          color: arch === 'amd64' ? '#1565c0' :
                            arch === 'i386' ? '#e65100' :
                              arch === 'all' ? '#2e7d32' :
                                arch === 'snap' ? '#e65100' : '#666',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '10px'
                        }}>
                          {arch}
                        </span>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee', textAlign: 'right', fontSize: '12px', color: '#666' }}>
                        {size}
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{
                          background: isSnap ? '#e65100' : '#11998e',
                          color: 'white',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 'bold'
                        }}>
                          {isSnap ? 'snap' : 'deb'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div style={{
              padding: '12px 15px',
              background: '#f8f9fa',
              borderTop: '1px solid #e9ecef',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              <div style={{ fontSize: '12px', color: '#6c757d' }}>
                แสดง {startIndex + 1} - {Math.min(startIndex + itemsPerPage, parsedData.length)} จากทั้งหมด {parsedData.length} packages
              </div>
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                <button
                  onClick={() => setDebPkgCurrentPage(1)}
                  disabled={debPkgCurrentPage === 1}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: debPkgCurrentPage === 1 ? '#e9ecef' : 'white',
                    cursor: debPkgCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  ««
                </button>
                <button
                  onClick={() => setDebPkgCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={debPkgCurrentPage === 1}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: debPkgCurrentPage === 1 ? '#e9ecef' : 'white',
                    cursor: debPkgCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  «
                </button>
                <span style={{
                  padding: '6px 12px',
                  background: '#11998e',
                  color: 'white',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 'bold'
                }}>
                  {debPkgCurrentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setDebPkgCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={debPkgCurrentPage === totalPages}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: debPkgCurrentPage === totalPages ? '#e9ecef' : 'white',
                    cursor: debPkgCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  »
                </button>
                <button
                  onClick={() => setDebPkgCurrentPage(totalPages)}
                  disabled={debPkgCurrentPage === totalPages}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: debPkgCurrentPage === totalPages ? '#e9ecef' : 'white',
                    cursor: debPkgCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  »»
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux RHEL Packages data
  const renderLinuxRHELPackagesData = (packagesData) => {
    if (!Array.isArray(packagesData) || packagesData.length === 0) {
      return (
        <div className="data-empty-state" style={{ textAlign: 'center', padding: '40px' }}>
          <div style={{ fontSize: '60px', marginBottom: '15px', opacity: 0.5 }}>📭</div>
          <h4 style={{ color: '#495057', margin: '0 0 10px 0' }}>ไม่พบข้อมูล Packages</h4>
          <p style={{ color: '#6c757d', margin: 0, fontSize: '14px' }}>
            ไม่พบรายการ packages ที่ติดตั้งในระบบนี้ (อาจไม่ใช่ระบบ RHEL-based)
          </p>
        </div>
      );
    }

    // Parse packages data
    const parsedData = packagesData.map(item => {
      if (typeof item === 'string') {
        try {
          return JSON.parse(item);
        } catch {
          return { Package: item, Name: item };
        }
      }
      return item;
    });

    // Group by repository
    const repoGroups = {};
    parsedData.forEach(pkg => {
      const repo = pkg.Repository || 'unknown';
      if (!repoGroups[repo]) repoGroups[repo] = 0;
      repoGroups[repo]++;
    });

    // Top repositories
    const topRepos = Object.entries(repoGroups)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    // Pagination
    const itemsPerPage = 50;
    const totalPages = Math.ceil(parsedData.length / itemsPerPage);
    const startIndex = (rhelPkgCurrentPage - 1) * itemsPerPage;
    const currentData = parsedData.slice(startIndex, startIndex + itemsPerPage);

    return (
      <div>
        {/* Stats */}
        <div style={{
          background: '#f8f9fa',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '20px',
          display: 'flex',
          gap: '15px',
          justifyContent: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ background: '#ffebee', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#c0392b' }}>{parsedData.length}</div>
            <div style={{ fontSize: '11px', color: '#b71c1c' }}>Total Packages</div>
          </div>
          <div style={{ background: '#e3f2fd', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#1565c0' }}>{Object.keys(repoGroups).length}</div>
            <div style={{ fontSize: '11px', color: '#0277bd' }}>Repositories</div>
          </div>
          {topRepos.slice(0, 2).map(([repo, count], idx) => (
            <div key={idx} style={{ background: idx === 0 ? '#e8f5e9' : '#fff3e0', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: idx === 0 ? '#2e7d32' : '#e65100' }}>{count}</div>
              <div style={{ fontSize: '11px', color: idx === 0 ? '#1b5e20' : '#bf360c', maxWidth: '100px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {repo.length > 15 ? repo.substring(0, 15) + '...' : repo}
              </div>
            </div>
          ))}
        </div>

        {/* Table */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          border: '1px solid #e9ecef',
          overflow: 'hidden'
        }}>
          <div style={{ overflowX: 'auto', maxHeight: '500px', overflowY: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px'
            }}>
              <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                <tr>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Package</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Version</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Repository</th>
                </tr>
              </thead>
              <tbody>
                {currentData.map((pkg, index) => {
                  const packageName = pkg.Package || pkg.Name || '-';
                  const version = pkg.Version || '-';
                  const repo = pkg.Repository || '-';

                  return (
                    <tr
                      key={startIndex + index}
                      style={{
                        background: index % 2 === 0 ? 'white' : '#fafafa'
                      }}
                    >
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <code style={{
                          background: '#f5f5f5',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          color: '#333'
                        }}>
                          {packageName}
                        </code>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#666' }}>
                          {version.length > 40 ? version.substring(0, 40) + '...' : version}
                        </span>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{
                          background: repo.includes('base') || repo.includes('updates') ? '#e8f5e9' :
                            repo.includes('epel') ? '#e3f2fd' :
                              repo.includes('extras') ? '#fff3e0' : '#f5f5f5',
                          color: repo.includes('base') || repo.includes('updates') ? '#2e7d32' :
                            repo.includes('epel') ? '#1565c0' :
                              repo.includes('extras') ? '#e65100' : '#666',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '10px'
                        }}>
                          {repo}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div style={{
              padding: '12px 15px',
              background: '#f8f9fa',
              borderTop: '1px solid #e9ecef',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              <div style={{ fontSize: '12px', color: '#6c757d' }}>
                แสดง {startIndex + 1} - {Math.min(startIndex + itemsPerPage, parsedData.length)} จากทั้งหมด {parsedData.length} packages
              </div>
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                <button
                  onClick={() => setRhelPkgCurrentPage(1)}
                  disabled={rhelPkgCurrentPage === 1}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: rhelPkgCurrentPage === 1 ? '#e9ecef' : 'white',
                    cursor: rhelPkgCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  ««
                </button>
                <button
                  onClick={() => setRhelPkgCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={rhelPkgCurrentPage === 1}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: rhelPkgCurrentPage === 1 ? '#e9ecef' : 'white',
                    cursor: rhelPkgCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  «
                </button>
                <span style={{
                  padding: '6px 12px',
                  background: '#c0392b',
                  color: 'white',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 'bold'
                }}>
                  {rhelPkgCurrentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setRhelPkgCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={rhelPkgCurrentPage === totalPages}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: rhelPkgCurrentPage === totalPages ? '#e9ecef' : 'white',
                    cursor: rhelPkgCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  »
                </button>
                <button
                  onClick={() => setRhelPkgCurrentPage(totalPages)}
                  disabled={rhelPkgCurrentPage === totalPages}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: rhelPkgCurrentPage === totalPages ? '#e9ecef' : 'white',
                    cursor: rhelPkgCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  »»
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux SuSE Packages data
  const renderLinuxSUSEPackagesData = (packagesData) => {
    if (!Array.isArray(packagesData) || packagesData.length === 0) {
      return (
        <div className="data-empty-state" style={{ textAlign: 'center', padding: '40px' }}>
          <div style={{ fontSize: '60px', marginBottom: '15px', opacity: 0.5 }}>📭</div>
          <h4 style={{ color: '#495057', margin: '0 0 10px 0' }}>ไม่พบข้อมูล Packages</h4>
          <p style={{ color: '#6c757d', margin: 0, fontSize: '14px' }}>
            ไม่พบรายการ packages ที่ติดตั้งในระบบนี้ (อาจไม่ใช่ระบบ SuSE-based)
          </p>
        </div>
      );
    }

    // Parse packages data
    const parsedData = packagesData.map(item => {
      if (typeof item === 'string') {
        try {
          return JSON.parse(item);
        } catch {
          return { Package: item, Name: item };
        }
      }
      return item;
    });

    // Group by repository
    const repoGroups = {};
    parsedData.forEach(pkg => {
      const repo = pkg.Repository || 'unknown';
      if (!repoGroups[repo]) repoGroups[repo] = 0;
      repoGroups[repo]++;
    });

    // Top repositories
    const topRepos = Object.entries(repoGroups)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    // Pagination
    const itemsPerPage = 50;
    const totalPages = Math.ceil(parsedData.length / itemsPerPage);
    const startIndex = (susePkgCurrentPage - 1) * itemsPerPage;
    const currentData = parsedData.slice(startIndex, startIndex + itemsPerPage);

    return (
      <div>
        {/* Stats */}
        <div style={{
          background: '#f8f9fa',
          padding: '20px',
          borderRadius: '8px',
          marginBottom: '20px',
          display: 'flex',
          gap: '15px',
          justifyContent: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ background: '#e8f5e9', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#73ba25' }}>{parsedData.length}</div>
            <div style={{ fontSize: '11px', color: '#5a9a1c' }}>Total Packages</div>
          </div>
          <div style={{ background: '#e3f2fd', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#1565c0' }}>{Object.keys(repoGroups).length}</div>
            <div style={{ fontSize: '11px', color: '#0277bd' }}>Repositories</div>
          </div>
          {topRepos.slice(0, 2).map(([repo, count], idx) => (
            <div key={idx} style={{ background: idx === 0 ? '#fff3e0' : '#f3e5f5', padding: '12px 20px', borderRadius: '10px', textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: idx === 0 ? '#e65100' : '#7b1fa2' }}>{count}</div>
              <div style={{ fontSize: '11px', color: idx === 0 ? '#bf360c' : '#6a1b9a', maxWidth: '100px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {repo.length > 15 ? repo.substring(0, 15) + '...' : repo}
              </div>
            </div>
          ))}
        </div>

        {/* Table */}
        <div style={{
          background: 'white',
          borderRadius: '8px',
          border: '1px solid #e9ecef',
          overflow: 'hidden'
        }}>
          <div style={{ overflowX: 'auto', maxHeight: '500px', overflowY: 'auto' }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px'
            }}>
              <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                <tr>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Package</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Version</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Architecture</th>
                  <th style={{ padding: '12px 15px', textAlign: 'left', borderBottom: '2px solid #dee2e6', fontWeight: '600' }}>Repository</th>
                </tr>
              </thead>
              <tbody>
                {currentData.map((pkg, index) => {
                  const packageName = pkg.Package || pkg.Name || '-';
                  const version = pkg.Version || '-';
                  const arch = pkg.Architecture || '-';
                  const repo = pkg.Repository || '-';

                  return (
                    <tr
                      key={startIndex + index}
                      style={{
                        background: index % 2 === 0 ? 'white' : '#fafafa'
                      }}
                    >
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <code style={{
                          background: '#f5f5f5',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          color: '#333'
                        }}>
                          {packageName}
                        </code>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#666' }}>
                          {version.length > 40 ? version.substring(0, 40) + '...' : version}
                        </span>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{
                          background: arch === 'x86_64' ? '#e8f5e9' :
                            arch === 'noarch' ? '#fff3e0' : '#f5f5f5',
                          color: arch === 'x86_64' ? '#2e7d32' :
                            arch === 'noarch' ? '#e65100' : '#666',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '10px'
                        }}>
                          {arch}
                        </span>
                      </td>
                      <td style={{ padding: '10px 15px', borderBottom: '1px solid #eee' }}>
                        <span style={{
                          background: repo.includes('oss') || repo.includes('update') ? '#e8f5e9' :
                            repo.includes('non-oss') ? '#ffebee' :
                              repo.includes('repo') ? '#e3f2fd' : '#f5f5f5',
                          color: repo.includes('oss') || repo.includes('update') ? '#2e7d32' :
                            repo.includes('non-oss') ? '#c62828' :
                              repo.includes('repo') ? '#1565c0' : '#666',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '10px'
                        }}>
                          {repo}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div style={{
              padding: '12px 15px',
              background: '#f8f9fa',
              borderTop: '1px solid #e9ecef',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              <div style={{ fontSize: '12px', color: '#6c757d' }}>
                แสดง {startIndex + 1} - {Math.min(startIndex + itemsPerPage, parsedData.length)} จากทั้งหมด {parsedData.length} packages
              </div>
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                <button
                  onClick={() => setSusePkgCurrentPage(1)}
                  disabled={susePkgCurrentPage === 1}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: susePkgCurrentPage === 1 ? '#e9ecef' : 'white',
                    cursor: susePkgCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  ««
                </button>
                <button
                  onClick={() => setSusePkgCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={susePkgCurrentPage === 1}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: susePkgCurrentPage === 1 ? '#e9ecef' : 'white',
                    cursor: susePkgCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  «
                </button>
                <span style={{
                  padding: '6px 12px',
                  background: '#73ba25',
                  color: 'white',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 'bold'
                }}>
                  {susePkgCurrentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setSusePkgCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={susePkgCurrentPage === totalPages}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: susePkgCurrentPage === totalPages ? '#e9ecef' : 'white',
                    cursor: susePkgCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  »
                </button>
                <button
                  onClick={() => setSusePkgCurrentPage(totalPages)}
                  disabled={susePkgCurrentPage === totalPages}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #dee2e6',
                    borderRadius: '4px',
                    background: susePkgCurrentPage === totalPages ? '#e9ecef' : 'white',
                    cursor: susePkgCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    fontSize: '12px'
                  }}
                >
                  »»
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Render Linux PAM Configuration data
  const renderLinuxPAMData = (pamData) => {
    if (!Array.isArray(pamData) || pamData.length === 0) {
      return (
        <div style={{ padding: '20px', textAlign: 'center', color: '#6c757d' }}>
          <p>ไม่พบข้อมูล PAM Configuration</p>
        </div>
      );
    }

    // Parse PAM data - format is { OSPath, Record, Mtime }
    // Record format: "type\t\tcontrol\tmodule [arguments]" or "@include filename"
    const parsedData = pamData.map(item => {
      const osPath = item.OSPath || '';
      const record = item.Record || '';
      const mtime = item.Mtime || '';

      // Extract filename from OSPath (e.g., /etc/pam.d/chfn -> chfn)
      const pamFile = osPath.split('/').pop() || osPath;

      // Check if it's an @include directive
      if (record.startsWith('@include') || record.startsWith('-')) {
        return {
          pamFile,
          osPath,
          type: 'include',
          control: '-',
          module: record,
          arguments: '',
          mtime,
          isInclude: true
        };
      }

      // Parse PAM record: type control module [arguments]
      // Split by tabs/spaces
      const parts = record.split(/\s+/).filter(p => p);
      const type = parts[0] || '';
      const control = parts[1] || '';
      const module = parts[2] || '';
      const args = parts.slice(3).join(' ') || '';

      return {
        pamFile,
        osPath,
        type,
        control,
        module,
        arguments: args,
        mtime,
        isInclude: false
      };
    });

    // Group by PAM file
    const groupedByFile = {};
    parsedData.forEach(item => {
      if (!groupedByFile[item.pamFile]) {
        groupedByFile[item.pamFile] = [];
      }
      groupedByFile[item.pamFile].push(item);
    });

    // Count risky configurations
    const riskyCount = parsedData.filter(item =>
      (item.control === 'sufficient' && item.module?.includes('pam_permit')) ||
      item.module?.includes('pam_rootok') ||
      (item.control === 'sufficient' && item.module?.includes('pam_rootok'))
    ).length;

    return (
      <div>
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#4a90d9' }}>
              {Object.keys(groupedByFile).length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>PAM Files</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>
              {parsedData.length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Rules</div>
          </div>
          {riskyCount > 0 && (
            <div style={{
              background: 'white',
              padding: '15px',
              borderRadius: '8px',
              textAlign: 'center',
              boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
              border: '2px solid #ffc107'
            }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#ffc107' }}>
                {riskyCount}
              </div>
              <div style={{ fontSize: '12px', color: '#6c757d' }}>Risky Rules</div>
            </div>
          )}
        </div>

        {/* PAM Files Table with Pagination and Sorting */}
        {(() => {
          const itemsPerPage = 20;

          // Sort data
          const sortedData = [...parsedData].sort((a, b) => {
            let aVal, bVal;

            if (pamSortField === 'mtime') {
              aVal = a.mtime ? new Date(a.mtime).getTime() : 0;
              bVal = b.mtime ? new Date(b.mtime).getTime() : 0;
            } else {
              aVal = (a[pamSortField] || '').toLowerCase();
              bVal = (b[pamSortField] || '').toLowerCase();
            }

            if (aVal < bVal) return pamSortOrder === 'asc' ? -1 : 1;
            if (aVal > bVal) return pamSortOrder === 'asc' ? 1 : -1;
            return 0;
          });

          const totalPages = Math.ceil(sortedData.length / itemsPerPage);
          const startIndex = (pamCurrentPage - 1) * itemsPerPage;
          const endIndex = startIndex + itemsPerPage;
          const currentData = sortedData.slice(startIndex, endIndex);

          // Format timestamp in CE (ค.ศ.)
          const formatTimestamp = (ts) => {
            if (!ts) return '-';
            try {
              const date = new Date(ts);
              return date.toLocaleString('en-GB', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
              });
            } catch {
              return ts;
            }
          };

          // Handle sort click
          const handleSort = (field) => {
            if (pamSortField === field) {
              setPamSortOrder(pamSortOrder === 'asc' ? 'desc' : 'asc');
            } else {
              setPamSortField(field);
              setPamSortOrder('asc');
            }
            setPamCurrentPage(1); // Reset to first page when sorting
          };

          // Sort indicator
          const SortIndicator = ({ field }) => {
            if (pamSortField !== field) return <span style={{ opacity: 0.3, marginLeft: '5px' }}>⇅</span>;
            return <span style={{ marginLeft: '5px' }}>{pamSortOrder === 'asc' ? '↑' : '↓'}</span>;
          };

          return (
            <>
              {/* Pagination Controls - Top */}
              {totalPages > 1 && (
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '15px',
                  padding: '10px 15px',
                  background: '#f8f9fa',
                  borderRadius: '8px'
                }}>
                  <span style={{ fontSize: '13px', color: '#6c757d' }}>
                    แสดง {startIndex + 1} - {Math.min(endIndex, parsedData.length)} จาก {parsedData.length} รายการ
                  </span>
                  <div style={{ display: 'flex', gap: '5px' }}>
                    <button
                      onClick={() => setPamCurrentPage(1)}
                      disabled={pamCurrentPage === 1}
                      style={{
                        padding: '6px 12px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: pamCurrentPage === 1 ? '#e9ecef' : 'white',
                        cursor: pamCurrentPage === 1 ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      ⏮ First
                    </button>
                    <button
                      onClick={() => setPamCurrentPage(p => Math.max(1, p - 1))}
                      disabled={pamCurrentPage === 1}
                      style={{
                        padding: '6px 12px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: pamCurrentPage === 1 ? '#e9ecef' : 'white',
                        cursor: pamCurrentPage === 1 ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      ◀ Prev
                    </button>
                    <span style={{
                      padding: '6px 15px',
                      background: '#4a90d9',
                      color: 'white',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: '500'
                    }}>
                      {pamCurrentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setPamCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={pamCurrentPage === totalPages}
                      style={{
                        padding: '6px 12px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: pamCurrentPage === totalPages ? '#e9ecef' : 'white',
                        cursor: pamCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      Next ▶
                    </button>
                    <button
                      onClick={() => setPamCurrentPage(totalPages)}
                      disabled={pamCurrentPage === totalPages}
                      style={{
                        padding: '6px 12px',
                        border: '1px solid #dee2e6',
                        borderRadius: '4px',
                        background: pamCurrentPage === totalPages ? '#e9ecef' : 'white',
                        cursor: pamCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                        fontSize: '12px'
                      }}
                    >
                      Last ⏭
                    </button>
                  </div>
                </div>
              )}

              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '13px',
                  background: 'white',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                }}>
                  <thead>
                    <tr style={{ background: '#4a90d9', color: 'white' }}>
                      <th
                        onClick={() => handleSort('pamFile')}
                        style={{ padding: '12px', textAlign: 'left', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        PAM File <SortIndicator field="pamFile" />
                      </th>
                      <th
                        onClick={() => handleSort('mtime')}
                        style={{ padding: '12px', textAlign: 'left', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Timestamp <SortIndicator field="mtime" />
                      </th>
                      <th
                        onClick={() => handleSort('type')}
                        style={{ padding: '12px', textAlign: 'left', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Type <SortIndicator field="type" />
                      </th>
                      <th
                        onClick={() => handleSort('control')}
                        style={{ padding: '12px', textAlign: 'left', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Control <SortIndicator field="control" />
                      </th>
                      <th
                        onClick={() => handleSort('module')}
                        style={{ padding: '12px', textAlign: 'left', fontWeight: '600', cursor: 'pointer', userSelect: 'none' }}
                      >
                        Module <SortIndicator field="module" />
                      </th>
                      <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600' }}>Arguments</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentData.map((item, index) => {
                      // Determine if this is a potentially risky configuration
                      const isRisky = (item.control === 'sufficient' && item.module?.includes('pam_permit')) ||
                        item.module?.includes('pam_rootok') ||
                        (item.control === 'sufficient' && item.module?.includes('pam_rootok'));

                      return (
                        <tr key={startIndex + index} style={{
                          background: isRisky ? 'rgba(255, 193, 7, 0.15)' :
                            item.isInclude ? 'rgba(108, 117, 125, 0.05)' :
                              ((startIndex + index) % 2 === 0 ? '#f8f9fa' : 'white'),
                          borderBottom: '1px solid #e9ecef'
                        }}>
                          <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px' }}>
                            {item.pamFile || '-'}
                          </td>
                          <td style={{ padding: '10px 12px', fontSize: '11px', whiteSpace: 'nowrap' }}>
                            {formatTimestamp(item.mtime)}
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            {item.isInclude ? (
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '500',
                                background: '#e0e0e0',
                                color: '#616161'
                              }}>
                                include
                              </span>
                            ) : (
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '500',
                                background: item.type === 'auth' ? '#e3f2fd' :
                                  item.type === 'account' ? '#e8f5e9' :
                                    item.type === 'password' ? '#fff3e0' :
                                      item.type === 'session' ? '#f3e5f5' : '#f5f5f5',
                                color: item.type === 'auth' ? '#1565c0' :
                                  item.type === 'account' ? '#2e7d32' :
                                    item.type === 'password' ? '#ef6c00' :
                                      item.type === 'session' ? '#7b1fa2' : '#616161'
                              }}>
                                {item.type || '-'}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            {!item.isInclude && (
                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '500',
                                background: item.control === 'required' ? '#c8e6c9' :
                                  item.control === 'requisite' ? '#ffcdd2' :
                                    item.control === 'sufficient' ? '#fff9c4' :
                                      item.control === 'optional' ? '#e1f5fe' : '#f5f5f5',
                                color: item.control === 'required' ? '#2e7d32' :
                                  item.control === 'requisite' ? '#c62828' :
                                    item.control === 'sufficient' ? '#f57f17' :
                                      item.control === 'optional' ? '#0277bd' : '#616161'
                              }}>
                                {item.control || '-'}
                              </span>
                            )}
                            {item.isInclude && <span style={{ color: '#9e9e9e' }}>-</span>}
                          </td>
                          <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px' }}>
                            {isRisky && <span style={{ marginRight: '5px' }}>⚠️</span>}
                            {item.module || '-'}
                          </td>
                          <td style={{
                            padding: '10px 12px',
                            fontFamily: 'monospace',
                            fontSize: '11px',
                            maxWidth: '300px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }} title={item.arguments || ''}>
                            {item.arguments || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls - Bottom */}
              {totalPages > 1 && (
                <div style={{
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginTop: '15px',
                  padding: '10px',
                  gap: '5px'
                }}>
                  <button
                    onClick={() => setPamCurrentPage(1)}
                    disabled={pamCurrentPage === 1}
                    style={{
                      padding: '6px 12px',
                      border: '1px solid #dee2e6',
                      borderRadius: '4px',
                      background: pamCurrentPage === 1 ? '#e9ecef' : 'white',
                      cursor: pamCurrentPage === 1 ? 'not-allowed' : 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    ⏮
                  </button>
                  <button
                    onClick={() => setPamCurrentPage(p => Math.max(1, p - 1))}
                    disabled={pamCurrentPage === 1}
                    style={{
                      padding: '6px 12px',
                      border: '1px solid #dee2e6',
                      borderRadius: '4px',
                      background: pamCurrentPage === 1 ? '#e9ecef' : 'white',
                      cursor: pamCurrentPage === 1 ? 'not-allowed' : 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    ◀
                  </button>
                  <span style={{
                    padding: '6px 15px',
                    background: '#4a90d9',
                    color: 'white',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontWeight: '500'
                  }}>
                    {pamCurrentPage} / {totalPages}
                  </span>
                  <button
                    onClick={() => setPamCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={pamCurrentPage === totalPages}
                    style={{
                      padding: '6px 12px',
                      border: '1px solid #dee2e6',
                      borderRadius: '4px',
                      background: pamCurrentPage === totalPages ? '#e9ecef' : 'white',
                      cursor: pamCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    ▶
                  </button>
                  <button
                    onClick={() => setPamCurrentPage(totalPages)}
                    disabled={pamCurrentPage === totalPages}
                    style={{
                      padding: '6px 12px',
                      border: '1px solid #dee2e6',
                      borderRadius: '4px',
                      background: pamCurrentPage === totalPages ? '#e9ecef' : 'white',
                      cursor: pamCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    ⏭
                  </button>
                </div>
              )}
            </>
          );
        })()}

        {/* Security Note */}
        <div style={{
          marginTop: '20px',
          padding: '15px',
          background: 'linear-gradient(135deg, #fff3e0 0%, #ffe0b2 100%)',
          borderRadius: '8px',
          border: '1px solid #ffcc80'
        }}>
          <h4 style={{ margin: '0 0 10px 0', color: '#e65100', fontSize: '14px' }}>
            🔍 จุดที่ควรตรวจสอบ
          </h4>
          <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', color: '#5d4037', lineHeight: '1.6' }}>
            <li><strong>pam_permit.so:</strong> อนุญาตทุก request - ตรวจสอบว่าใช้อย่างเหมาะสม</li>
            <li><strong>pam_rootok.so:</strong> อนุญาต root โดยไม่ต้องใส่รหัสผ่าน</li>
            <li><strong>sufficient:</strong> หาก module นี้ผ่าน จะข้าม module ถัดไป</li>
            <li><strong>optional:</strong> ไม่บังคับ - ตรวจสอบว่าไม่ถูกใช้เพื่อ bypass</li>
          </ul>
        </div>
      </div>
    );
  };

  // Render Process List (PsList) in table format
  const renderProcessListData = (pslistData, toolName) => {
    if (!Array.isArray(pslistData) || pslistData.length === 0) {
      return null;
    }

    // Debug: Log processes with trusted info
    if (pslistData.length > 0) {
      console.log('[PSList Debug] ==========================================');
      console.log('[PSList Debug] Total processes:', pslistData.length);

      // Find processes with Authenticode.Trusted not null
      const withTrusted = pslistData.filter(p => p.Authenticode?.Trusted !== null && p.Authenticode?.Trusted !== undefined);
      console.log('[PSList Debug] Processes with Authenticode.Trusted:', withTrusted.length);
      if (withTrusted.length > 0) {
        console.log('[PSList Debug] Sample process with trusted:', {
          Name: withTrusted[0].Name,
          Pid: withTrusted[0].Pid,
          'Authenticode.Trusted': withTrusted[0].Authenticode?.Trusted
        });
      }

      console.log('[PSList Debug] First process:', {
        Name: pslistData[0].Name,
        Pid: pslistData[0].Pid,
        'Authenticode.Trusted': pslistData[0].Authenticode?.Trusted,
        'All Authenticode': pslistData[0].Authenticode
      });
      console.log('[PSList Debug] ==========================================');
    }

    // Get current page for this tool
    const currentToolPage = toolPages[toolName] || 1;
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = pslistData.slice(startIndex, endIndex);
    const totalPages = Math.ceil(pslistData.length / itemsPerPage);

    return (
      <div className="data-table-container">
        <table className="data-table">
          <thead>
            <tr style={{ background: '#f8f9fa' }}>
              <th style={{ color: '#212529', fontWeight: '600' }}>PID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>PPID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Process Name</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Executable Path</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Command Line</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Username</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Trusted</th>
            </tr>
          </thead>
          <tbody>
            {paginatedData.map((proc, index) => (
              <tr key={startIndex + index}>
                <td><span className="badge">{proc.Pid}</span></td>
                <td><span className="badge secondary">{proc.Ppid}</span></td>
                <td><strong>{proc.Name}</strong></td>
                <td><code className="path-code">{proc.Exe || 'N/A'}</code></td>
                <td className="command-line-cell">
                  <code>{proc.CommandLine || 'N/A'}</code>
                </td>
                <td>{proc.Username || 'N/A'}</td>
                <td>
                  {(() => {
                    // Check both possible field formats (like in tree-content)
                    const trusted = proc.authenticode_trusted || proc.Authenticode?.Trusted;

                    // If Authenticode data exists but is explicitly null/undefined, show N/A
                    // This handles cases where Authenticode field exists but has no value
                    if (proc.Authenticode !== undefined || proc.authenticode_trusted !== undefined) {
                      if (trusted === 'trusted') {
                        return <span className="trust-badge trusted">✅ Trusted</span>;
                      } else if (trusted === 'untrusted') {
                        return <span className="trust-badge untrusted">⚠️ Untrusted</span>;
                      } else {
                        return <span className="trust-badge unknown">❓ Unknown</span>;
                      }
                    } else {
                      // No Authenticode data at all
                      return <span className="trust-badge na">- N/A -</span>;
                    }
                  })()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination controls */}
        {pslistData.length > itemsPerPage && (
          <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="pagination-info">
              แสดง {startIndex + 1}-{Math.min(endIndex, pslistData.length)} จาก {pslistData.length} processes
            </div>
            <div className="pagination-controls">
              <button
                onClick={() => setToolPages(prev => ({ ...prev, [toolName]: Math.max(1, currentToolPage - 1) }))}
                disabled={currentToolPage === 1}
                style={{ marginRight: '8px', padding: '8px 16px' }}
              >
                ← Previous
              </button>
              <span style={{ margin: '0 12px' }}>
                Page {currentToolPage} of {totalPages}
              </span>
              <button
                onClick={() => setToolPages(prev => ({ ...prev, [toolName]: Math.min(totalPages, currentToolPage + 1) }))}
                disabled={currentToolPage === totalPages}
                style={{ marginLeft: '8px', padding: '8px 16px' }}
              >
                Next →
              </button>
            </div>
            <div>
              <label style={{ marginRight: '8px' }}>รายการต่อหน้า:</label>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setToolPages(prev => ({ ...prev, [toolName]: 1 })); // รีเซ็ตไปหน้าแรก
                }}
                style={{ padding: '4px 8px' }}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Render Linux Groups data with header
  const renderLinuxGroupsData = (groupsData) => {
    if (!Array.isArray(groupsData) || groupsData.length === 0) {
      return (
        <div className="data-empty-state">
          <p>No groups data available</p>
        </div>
      );
    }

    const systemGroups = groupsData.filter(g => (g.Gid || g.GID || 0) < 1000).length;
    const userGroups = groupsData.filter(g => (g.Gid || g.GID || 0) >= 1000).length;

    return (
      <div className="data-table-container">
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#a18cd1' }}>{groupsData.length}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Groups</div>
          </div>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#6c757d' }}>{systemGroups}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>System Groups</div>
          </div>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{userGroups}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>User Groups</div>
          </div>
        </div>

        <table className="data-table">
          <thead>
            <tr style={{ background: '#f8f9fa' }}>
              <th style={{ color: '#212529', fontWeight: '600' }}>GID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Group Name</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Members</th>
            </tr>
          </thead>
          <tbody>
            {groupsData.map((group, index) => (
              <tr key={index}>
                <td><span className="badge">{group.Gid || group.GID || group.gid || 'N/A'}</span></td>
                <td><strong>{group.Group || group.Name || group.name || 'N/A'}</strong></td>
                <td>{group.Members || group.members || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  // Render Linux Users data with header
  const renderLinuxUsersData = (usersData, isRootOnly = false) => {
    if (!Array.isArray(usersData) || usersData.length === 0) {
      return (
        <div className="data-empty-state">
          <p>No users data available</p>
        </div>
      );
    }

    const rootUsers = usersData.filter(u => (u.Uid || u.UID || u.uid || 9999) === 0).length;
    const shellUsers = usersData.filter(u => {
      const shell = u.Shell || u.shell || '';
      return shell && !shell.includes('nologin') && !shell.includes('false');
    }).length;

    return (
      <div className="data-table-container">
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: isRootOnly ? '#ff416c' : '#4facfe' }}>{usersData.length}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Users</div>
          </div>
          {!isRootOnly && (
            <>
              <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#dc3545' }}>{rootUsers}</div>
                <div style={{ fontSize: '12px', color: '#6c757d' }}>Root (UID 0)</div>
              </div>
              <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{shellUsers}</div>
                <div style={{ fontSize: '12px', color: '#6c757d' }}>Shell Users</div>
              </div>
            </>
          )}
        </div>

        <table className="data-table">
          <thead>
            <tr style={{ background: '#f8f9fa' }}>
              <th style={{ color: '#212529', fontWeight: '600' }}>UID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Username</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>GID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Home Directory</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Shell</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Description</th>
            </tr>
          </thead>
          <tbody>
            {usersData.map((user, index) => (
              <tr key={index} style={(user.Uid || user.UID || user.uid) === 0 ? { background: '#fff3cd' } : {}}>
                <td><span className="badge" style={(user.Uid || user.UID || user.uid) === 0 ? { background: '#dc3545', color: 'white' } : {}}>{user.Uid || user.UID || user.uid || 'N/A'}</span></td>
                <td><strong>{user.User || user.Username || user.name || 'N/A'}</strong></td>
                <td><span className="badge secondary">{user.Gid || user.GID || user.gid || 'N/A'}</span></td>
                <td><code>{user.Homedir || user.HomeDir || user.home || 'N/A'}</code></td>
                <td><code>{user.Shell || user.shell || 'N/A'}</code></td>
                <td>{user.Description || user.Gecos || user.description || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  // Render Linux Services data with header
  const renderLinuxServicesData = (servicesData) => {
    if (!Array.isArray(servicesData) || servicesData.length === 0) {
      return (
        <div className="data-empty-state">
          <p>No services data available</p>
        </div>
      );
    }

    const runningServices = servicesData.filter(s => s.Sub === 'running' || s.SubState === 'running' || s.Status === 'running').length;
    const activeServices = servicesData.filter(s => s.Active === 'active' || s.ActiveState === 'active').length;
    const failedServices = servicesData.filter(s => s.Active === 'failed' || s.ActiveState === 'failed' || s.Status === 'failed').length;

    return (
      <div className="data-table-container">
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#fa709a' }}>{servicesData.length}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Services</div>
          </div>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{runningServices}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Running</div>
          </div>
          <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#17a2b8' }}>{activeServices}</div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Active</div>
          </div>
          {failedServices > 0 && (
            <div style={{ background: 'white', padding: '15px', borderRadius: '8px', textAlign: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', border: '2px solid #dc3545' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#dc3545' }}>{failedServices}</div>
              <div style={{ fontSize: '12px', color: '#6c757d' }}>Failed</div>
            </div>
          )}
        </div>

        <table className="data-table">
          <thead>
            <tr style={{ background: '#f8f9fa' }}>
              <th style={{ color: '#212529', fontWeight: '600' }}>Unit</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Active</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Sub</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Load</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Description</th>
            </tr>
          </thead>
          <tbody>
            {servicesData.map((service, index) => {
              const activeState = service.Active || service.ActiveState || '';
              const subState = service.Sub || service.SubState || '';
              const isRunning = subState === 'running' || activeState === 'active';
              const isFailed = activeState === 'failed';
              const getActiveBadgeClass = (state) => {
                switch (state) {
                  case 'active': return 'linux-service-enabled-badge';
                  case 'inactive': return 'linux-service-disabled-badge';
                  case 'failed': return 'linux-service-masked-badge';
                  default: return 'linux-service-unknown-badge';
                }
              };
              const getSubBadgeClass = (state) => {
                switch (state) {
                  case 'running': return 'linux-service-enabled-badge';
                  case 'exited': return 'linux-service-static-badge';
                  case 'dead': return 'linux-service-disabled-badge';
                  case 'failed': return 'linux-service-masked-badge';
                  default: return 'linux-service-unknown-badge';
                }
              };
              return (
                <tr key={index} style={isFailed ? { background: '#fef2f2' } : {}}>
                  <td><strong>{service.Unit || service.Name || service.name || 'N/A'}</strong></td>
                  <td>
                    <span className={getActiveBadgeClass(activeState)}>
                      {activeState || 'unknown'}
                    </span>
                  </td>
                  <td>
                    <span className={getSubBadgeClass(subState)}>
                      {subState || '-'}
                    </span>
                  </td>
                  <td>{service.Load || service.LoadState || '-'}</td>
                  <td>{service.Description || service.description || '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  // Render Linux Process List in table format
  const renderLinuxProcessListData = (pslistData) => {
    if (!Array.isArray(pslistData) || pslistData.length === 0) {
      return (
        <div className="data-empty-state">
          <p>No process data available</p>
        </div>
      );
    }

    console.log('[Linux PSList] Total processes:', pslistData.length);
    console.log('[Linux PSList] First process sample:', pslistData[0]);

    // Get current page for this tool
    const currentToolPage = toolPages['linux_pslist'] || 1;
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = pslistData.slice(startIndex, endIndex);
    const totalPages = Math.ceil(pslistData.length / itemsPerPage);

    // Calculate statistics
    const rootProcesses = pslistData.filter(p => p.User === 'root' || p.Username === 'root' || p.user === 'root').length;
    const uniqueUsers = [...new Set(pslistData.map(p => p.User || p.Username || p.user).filter(Boolean))].length;

    return (
      <div className="data-table-container">
        {/* Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: '15px',
          padding: '20px',
          background: '#f8f9fa',
          borderRadius: '8px',
          marginBottom: '20px'
        }}>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#667eea' }}>
              {pslistData.length}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Total Processes</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#dc3545' }}>
              {rootProcesses}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Root Processes</div>
          </div>
          <div style={{
            background: 'white',
            padding: '15px',
            borderRadius: '8px',
            textAlign: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
          }}>
            <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>
              {uniqueUsers}
            </div>
            <div style={{ fontSize: '12px', color: '#6c757d' }}>Unique Users</div>
          </div>
        </div>

        <table className="data-table">
          <thead>
            <tr style={{ background: '#f8f9fa' }}>
              <th style={{ color: '#212529', fontWeight: '600' }}>PID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>PPID</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Process Name</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Command Line</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Username</th>
              <th style={{ color: '#212529', fontWeight: '600' }}>Start Time</th>
            </tr>
          </thead>
          <tbody>
            {paginatedData.map((proc, index) => (
              <tr key={startIndex + index}>
                <td><span className="badge">{proc.Pid || proc.pid || 'N/A'}</span></td>
                <td><span className="badge secondary">{proc.PPid || proc.Ppid || proc.ppid || 'N/A'}</span></td>
                <td><strong>{proc.Name || proc.Comm || proc.name || 'N/A'}</strong></td>
                <td className="command-line-cell">
                  <code>{proc.Cmdline || proc.cmdline || proc.Exe || proc.exe || 'N/A'}</code>
                </td>
                <td>{proc.User || proc.Username || proc.username || proc.user || 'N/A'}</td>
                <td>{proc.CreateTime || proc.StartTime || proc.start_time || proc.create_time || 'N/A'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Pagination controls */}
        {totalPages > 1 && (
          <div className="pagination-wrapper">
            <div className="pagination-controls">
              <button
                onClick={() => setToolPages(prev => ({ ...prev, linux_pslist: Math.max(1, currentToolPage - 1) }))}
                disabled={currentToolPage === 1}
                style={{ marginRight: '8px', padding: '8px 16px' }}
              >
                ← Previous
              </button>
              <span style={{ margin: '0 12px' }}>
                Page {currentToolPage} of {totalPages}
              </span>
              <button
                onClick={() => setToolPages(prev => ({ ...prev, linux_pslist: Math.min(totalPages, currentToolPage + 1) }))}
                disabled={currentToolPage === totalPages}
                style={{ marginLeft: '8px', padding: '8px 16px' }}
              >
                Next →
              </button>
            </div>
            <div>
              <label style={{ marginRight: '8px' }}>รายการต่อหน้า:</label>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setToolPages(prev => ({ ...prev, linux_pslist: 1 }));
                }}
                style={{ padding: '4px 8px' }}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Render Scheduled Tasks in card format
  const renderScheduledTasksData = (tasksData) => {
    if (!Array.isArray(tasksData) || tasksData.length === 0) {
      return null;
    }

    // Get current page for this tool
    const currentToolPage = toolPages['scheduled_tasks'] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, 'scheduled_tasks': typeof newPage === 'function' ? newPage(prev['scheduled_tasks'] || 1) : newPage }));
    };

    // Calculate pagination
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedTasks = tasksData.slice(startIndex, endIndex);

    return (
      <>
        <div className="tasks-grid">
          {paginatedTasks.map((task, index) => (
            <div key={index} className="task-card">
              <div className="task-header">
                <h4>⏰ {task.TaskName || task.Name || task.TaskPath || task.OSPath?.split('\\').pop() || 'Unnamed Task'}</h4>
                {task.State && (
                  <span className={`task-state-badge ${task.State.toLowerCase()}`}>
                    {task.State}
                  </span>
                )}
              </div>

              <div className="task-details">
                {task.OSPath && (
                  <div className="task-detail-row">
                    <span className="detail-label">📁 Path:</span>
                    <code>{task.OSPath}</code>
                  </div>
                )}

                {task.Command && (
                  <div className="task-detail-row">
                    <span className="detail-label">⚙️ Command:</span>
                    <code>{task.Command}</code>
                  </div>
                )}

                {task.ExpandedCommand && task.ExpandedCommand !== task.Command && (
                  <div className="task-detail-row">
                    <span className="detail-label">📝 Expanded:</span>
                    <code>{task.ExpandedCommand}</code>
                  </div>
                )}

                {task.Arguments && (
                  <div className="task-detail-row">
                    <span className="detail-label">🔧 Arguments:</span>
                    <code>{task.Arguments}</code>
                  </div>
                )}

                {task.UserId && (
                  <div className="task-detail-row">
                    <span className="detail-label">👤 User:</span>
                    <span>{task.UserId}</span>
                  </div>
                )}

                {task.StartBoundary && (
                  <div className="task-detail-row">
                    <span className="detail-label">🕒 Start Time:</span>
                    <span>{new Date(task.StartBoundary).toLocaleString()}</span>
                  </div>
                )}

                {task.Mtime && (
                  <div className="task-detail-row">
                    <span className="detail-label">📅 Modified:</span>
                    <span>{new Date(task.Mtime).toLocaleString()}</span>
                  </div>
                )}

                {task.Authenticode && (
                  <div className="task-detail-row">
                    <span className="detail-label">🔐 Trust:</span>
                    {task.Authenticode.Trusted === 'trusted' ? (
                      <span className="trust-badge trusted">✅ Trusted</span>
                    ) : (
                      <span className="trust-badge untrusted">⚠️ Untrusted</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        {renderPaginationControls(tasksData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Pagination Controls Component
  const renderPaginationControls = (totalItems, currentPageState, setCurrentPageState) => {
    const totalPages = Math.ceil(totalItems / itemsPerPage);

    if (totalPages <= 1) return null;

    return (
      <div className="pagination-controls">
        <button
          className="pagination-btn"
          onClick={() => setCurrentPageState(prev => Math.max(1, prev - 1))}
          disabled={currentPageState === 1}
        >
          ← Previous
        </button>

        <div className="pagination-info">
          <span>Page {currentPageState} of {totalPages}</span>
          <span className="items-info">({totalItems} รายการทั้งหมด)</span>
        </div>

        <button
          className="pagination-btn"
          onClick={() => setCurrentPageState(prev => Math.min(totalPages, prev + 1))}
          disabled={currentPageState === totalPages}
        >
          Next →
        </button>
      </div>
    );
  };

  // Items Per Page Selector
  const renderItemsPerPageSelector = () => {
    const options = [10, 20, 30, 40, 50, 100, 200];

    return (
      <div className="items-per-page-selector">
        <label htmlFor="items-per-page">แสดง:</label>
        <select
          id="items-per-page"
          value={itemsPerPage}
          onChange={(e) => {
            setItemsPerPage(Number(e.target.value));
            setCurrentPage(1); // รีเซ็ตไปหน้าแรกเมื่อเปลี่ยนจำนวนรายการ
          }}
          className="items-per-page-dropdown"
        >
          {options.map(option => (
            <option key={option} value={option}>{option} รายการ/หน้า</option>
          ))}
        </select>
      </div>
    );
  };

  // Format InstallDate from YYYYMMDD to readable date
  const formatInstallDate = (dateString) => {
    if (!dateString) return 'N/A';

    // Convert to string in case it's a number
    const dateStr = String(dateString);

    // Check if it's in YYYYMMDD format (8 digits)
    if (/^\d{8}$/.test(dateStr)) {
      const year = dateStr.substring(0, 4);
      const month = dateStr.substring(4, 6);
      const day = dateStr.substring(6, 8);

      // Return in YYYY-MM-DD format
      return `${year}-${month}-${day}`;
    }

    // If it's already in ISO format or other format, try to parse it
    try {
      const date = new Date(dateString);
      if (!isNaN(date.getTime())) {
        return date.toLocaleDateString('en-CA'); // en-CA gives YYYY-MM-DD format
      }
    } catch (e) {
      // If parsing fails, return original string
    }

    return dateString;
  };

  // Render Installed Programs in table format
  const renderProgramsData = (programsData) => {
    if (!Array.isArray(programsData) || programsData.length === 0) {
      return null;
    }

    // กรองเฉพาะรายการที่มี DisplayName หรือ KeyName (fallback)
    const filteredPrograms = programsData
      .map(prog => ({
        ...prog,
        DisplayName: prog.DisplayName || prog.KeyName || prog.Name || prog.Package || null
      }))
      .filter(prog => prog.DisplayName);

    if (filteredPrograms.length === 0) {
      return (
        <div className="no-data-message">
          <p>ไม่มีรายการโปรแกรม</p>
        </div>
      );
    }

    // คำนวณรายการที่จะแสดงตาม pagination
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedPrograms = filteredPrograms.slice(startIndex, endIndex);

    // Helper function to get publisher icon
    const getPublisherIcon = (publisher) => {
      if (!publisher) return '📦';
      const pubLower = publisher.toLowerCase();
      if (pubLower.includes('microsoft')) return '🪟';
      if (pubLower.includes('google')) return '🔍';
      if (pubLower.includes('adobe')) return '🎨';
      if (pubLower.includes('oracle') || pubLower.includes('java')) return '☕';
      if (pubLower.includes('mozilla') || pubLower.includes('firefox')) return '🦊';
      if (pubLower.includes('apple')) return '🍎';
      if (pubLower.includes('valve') || pubLower.includes('steam')) return '🎮';
      if (pubLower.includes('blizzard')) return '⚔️';
      if (pubLower.includes('epic')) return '🎯';
      if (pubLower.includes('spotify')) return '🎵';
      if (pubLower.includes('discord')) return '💬';
      if (pubLower.includes('teamviewer') || pubLower.includes('anydesk')) return '🖥️';
      if (pubLower.includes('vmware') || pubLower.includes('virtualbox')) return '💿';
      if (pubLower.includes('python')) return '🐍';
      if (pubLower.includes('node') || pubLower.includes('npm')) return '💚';
      if (pubLower.includes('git')) return '📦';
      return '🏢';
    };

    // Helper function to check if program is suspicious
    const isSuspiciousProgram = (prog) => {
      const nameLower = (prog.DisplayName || '').toLowerCase();
      const suspiciousKeywords = [
        'crack', 'patch', 'keygen', 'loader', 'hack', 'cheat',
        'bot', 'exploit', 'injector', 'bypass', 'spoofer'
      ];
      return suspiciousKeywords.some(keyword => nameLower.includes(keyword));
    };

    // Helper function to get program icon
    const getProgramIcon = (name) => {
      if (!name) return '📦';
      const nameLower = name.toLowerCase();
      if (nameLower.includes('chrome')) return '🌐';
      if (nameLower.includes('firefox')) return '🦊';
      if (nameLower.includes('edge')) return '🔷';
      if (nameLower.includes('safari')) return '🧭';
      if (nameLower.includes('opera')) return '🎭';
      if (nameLower.includes('visual studio') || nameLower.includes('vscode')) return '💻';
      if (nameLower.includes('python')) return '🐍';
      if (nameLower.includes('java')) return '☕';
      if (nameLower.includes('node')) return '💚';
      if (nameLower.includes('docker')) return '🐳';
      if (nameLower.includes('git')) return '📦';
      if (nameLower.includes('steam')) return '🎮';
      if (nameLower.includes('spotify')) return '🎵';
      if (nameLower.includes('discord')) return '💬';
      if (nameLower.includes('teamviewer')) return '🖥️';
      if (nameLower.includes('vpn')) return '🔒';
      if (nameLower.includes('antivirus') || nameLower.includes('security')) return '🛡️';
      if (nameLower.includes('office') || nameLower.includes('word') || nameLower.includes('excel')) return '📄';
      if (nameLower.includes('adobe') || nameLower.includes('photoshop') || nameLower.includes('pdf')) return '🎨';
      if (nameLower.includes('player') || nameLower.includes('media')) return '🎬';
      return '📦';
    };

    return (
      <div className="installed-programs-container">
        {renderItemsPerPageSelector()}

        <table className="programs-table">
          <thead>
            <tr>
              <th>
                <span className="th-icon">📦</span>
                Program Name
              </th>
              <th>
                <span className="th-icon">🔢</span>
                Version
              </th>
              <th>
                <span className="th-icon">🏢</span>
                Publisher
              </th>
              <th>
                <span className="th-icon">📅</span>
                Install Date
              </th>
              <th>
                <span className="th-icon">📁</span>
                Location
              </th>
            </tr>
          </thead>
          <tbody>
            {paginatedPrograms.map((prog, index) => {
              const suspicious = isSuspiciousProgram(prog);
              return (
                <tr
                  key={startIndex + index}
                  className={suspicious ? 'suspicious-program' : ''}
                >
                  <td>
                    <div className="program-name-cell">
                      <span className="program-icon">{getProgramIcon(prog.DisplayName)}</span>
                      <div className="program-name-content">
                        <span className="program-name">{prog.DisplayName}</span>
                        {suspicious && (
                          <span className="suspicious-badge">⚠️ Suspicious</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="version-badge">
                      {prog.DisplayVersion || prog.Version || 'N/A'}
                    </span>
                  </td>
                  <td>
                    <div className="publisher-cell">
                      <span className="publisher-icon">{getPublisherIcon(prog.Publisher)}</span>
                      <span className="publisher-name">{prog.Publisher || 'Unknown'}</span>
                    </div>
                  </td>
                  <td>
                    <span className="install-date">
                      {formatInstallDate(prog.InstallDate)}
                    </span>
                  </td>
                  <td>
                    <code className="install-path">
                      {prog.InstallLocation || prog.InstallPath || 'N/A'}
                    </code>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {renderPaginationControls(filteredPrograms.length, currentPage, setCurrentPage)}
      </div>
    );
  };

  // Render AMCache data with dedicated forensic-style table
  // Shared style constants for evidence tables
  const evidenceCellStyle = { fontSize: '0.88em', color: '#212529', lineHeight: '1.5', wordBreak: 'break-word', overflowWrap: 'anywhere' };
  const evidenceSubTextStyle = { fontSize: '0.78em', color: '#868e96', display: 'block', marginTop: '2px' };
  const evidenceMonoStyle = { fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace", fontSize: '0.82em', color: '#495057', background: '#f1f3f5', padding: '3px 7px', borderRadius: '4px', wordBreak: 'break-all' };
  const evidenceBadgeStyle = (bg) => ({ display: 'inline-block', background: bg, color: 'white', padding: '3px 10px', borderRadius: '12px', fontSize: '0.8em', fontWeight: '600', textAlign: 'center', minWidth: '28px' });

  const renderAmcacheData = (amcacheData) => {
    if (!Array.isArray(amcacheData) || amcacheData.length === 0) return null;

    const toolName = 'amcache';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = amcacheData.slice(startIndex, startIndex + itemsPerPage);

    const handleCopyHash = (hash) => {
      navigator.clipboard.writeText(hash).then(() => toast.success('SHA1 copied')).catch(() => toast.error('Failed to copy'));
    };

    return (
      <>
        <div className="evidence-table-container">
          {renderItemsPerPageSelector()}
          <table className="data-table" style={{ tableLayout: 'fixed', width: '100%' }}>
            <colgroup>
              <col style={{ width: '18%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '22%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '17%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>PROGRAM</th>
                <th>PATH</th>
                <th>SHA1</th>
                <th>PUBLISHER</th>
                <th>MODIFIED</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => (
                <tr key={startIndex + index}>
                  <td style={evidenceCellStyle}>
                    <strong>{item.EntryName || 'N/A'}</strong>
                    {item.OriginalFileName && item.OriginalFileName !== item.EntryName && (
                      <span style={evidenceSubTextStyle}>orig: {item.OriginalFileName}</span>
                    )}
                  </td>
                  <td style={evidenceCellStyle}>
                    <span style={evidenceMonoStyle}>{item.EntryPath || 'N/A'}</span>
                  </td>
                  <td style={evidenceCellStyle}>
                    {item.SHA1 ? (
                      <span
                        style={{ ...evidenceMonoStyle, cursor: 'pointer', transition: 'background 0.15s' }}
                        title="Click to copy full SHA1"
                        onClick={() => handleCopyHash(item.SHA1)}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#dee2e6'}
                        onMouseLeave={(e) => e.currentTarget.style.background = '#f1f3f5'}
                      >
                        {item.SHA1}
                      </span>
                    ) : <span style={{ color: '#adb5bd' }}>—</span>}
                  </td>
                  <td style={evidenceCellStyle}>{item.Publisher || <span style={{ color: '#adb5bd' }}>—</span>}</td>
                  <td style={{ ...evidenceCellStyle, whiteSpace: 'nowrap' }}>
                    {item.KeyMTime ? (
                      <>
                        <span>{new Date(item.KeyMTime).toLocaleDateString()}</span>
                        <span style={evidenceSubTextStyle}>{new Date(item.KeyMTime).toLocaleTimeString()}</span>
                      </>
                    ) : <span style={{ color: '#adb5bd' }}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(amcacheData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Render UserAssist data with dedicated table
  const renderUserAssistData = (userAssistData) => {
    if (!Array.isArray(userAssistData) || userAssistData.length === 0) return null;

    const toolName = 'userassist';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = userAssistData.slice(startIndex, startIndex + itemsPerPage);

    const getLastExec = (item) => {
      if (item.LastExecution && item.LastExecution !== 'None') return new Date(item.LastExecution);
      if (item.LastExecutionTS && item.LastExecutionTS !== 'None') return new Date(item.LastExecutionTS);
      return null;
    };

    return (
      <>
        <div className="evidence-table-container">
          {renderItemsPerPageSelector()}
          <table className="data-table" style={{ tableLayout: 'fixed', width: '100%' }}>
            <colgroup>
              <col style={{ width: '30%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '33%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>PROGRAM / ENTRY</th>
                <th>USER</th>
                <th>RUNS</th>
                <th>LAST EXECUTION</th>
                <th>REGISTRY KEY</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                const lastExec = getLastExec(item);
                const execCount = item.NumberOfExecutions || 0;
                return (
                  <tr key={startIndex + index}>
                    <td style={{ ...evidenceCellStyle, wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                      <strong>{item.Name || 'N/A'}</strong>
                    </td>
                    <td style={evidenceCellStyle}>
                      <span style={evidenceBadgeStyle('#667eea')}>{item.User || 'N/A'}</span>
                    </td>
                    <td style={evidenceCellStyle}>
                      <span style={evidenceBadgeStyle(execCount > 0 ? '#198754' : '#adb5bd')}>{execCount}</span>
                    </td>
                    <td style={{ ...evidenceCellStyle, whiteSpace: 'nowrap' }}>
                      {lastExec ? (
                        <>
                          <span>{lastExec.toLocaleDateString()}</span>
                          <span style={evidenceSubTextStyle}>{lastExec.toLocaleTimeString()}</span>
                        </>
                      ) : <span style={{ color: '#adb5bd' }}>—</span>}
                    </td>
                    <td style={evidenceCellStyle}>
                      <span style={evidenceMonoStyle}>{item._KeyPath || 'N/A'}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(userAssistData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Render Startup Items data with dedicated table
  const renderStartupItemsData = (startupData) => {
    if (!Array.isArray(startupData) || startupData.length === 0) return null;

    const toolName = 'startup_items';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = startupData.slice(startIndex, startIndex + itemsPerPage);

    // Helper function to format status
    const formatStartupStatus = (enabled) => {
      const status = String(enabled || '').toLowerCase().trim();
      if (status === 'enabled' || status === 'true' || status === 'yes') {
        return { text: 'ON', class: 'status-enabled', short: '✓', title: 'Enabled' };
      }
      if (status === 'disabled' || status === 'false' || status === 'no') {
        return { text: 'OFF', class: 'status-disabled', short: '✗', title: 'Disabled' };
      }
      return { text: '?', class: 'status-unknown', short: '?', title: 'Unknown' };
    };

    // Helper function to get startup icon
    const getStartupIcon = (name, path) => {
      if (!name && !path) return '📁';
      const combined = `${name || ''} ${path || ''}`.toLowerCase();

      if (combined.includes('explorer.exe')) return '🖥️';
      if (combined.includes('chrome')) return '🌐';
      if (combined.includes('firefox')) return '🦊';
      if (combined.includes('edge')) return '🔷';
      if (combined.includes('spotify')) return '🎵';
      if (combined.includes('discord')) return '💬';
      if (combined.includes('steam')) return '🎮';
      if (combined.includes('teams') || combined.includes('zoom') || combined.includes('slack')) return '💼';
      if (combined.includes('onedrive') || combined.includes('dropbox') || combined.includes('google drive')) return '☁️';
      if (combined.includes('office') || combined.includes('word') || combined.includes('excel')) return '📄';
      if (combined.includes('adobe') || combined.includes('reader')) return '🎨';
      if (combined.includes('java') || combined.includes('jdk') || combined.includes('jre')) return '☕';
      if (combined.includes('python')) return '🐍';
      if (combined.includes('node')) return '💚';
      if (combined.includes('docker') || combined.includes('vmware') || combined.includes('virtualbox')) return '💿';
      if (combined.includes('vpn')) return '🔒';
      if (combined.includes('antivirus') || combined.includes('security') || combined.includes('defender')) return '🛡️';
      if (combined.includes('update') || combined.includes('updater')) return '🔄';
      if (combined.includes('driver')) return '⚙️';
      if (combined.includes('service')) return '🔧';
      if (combined.includes('taskmgr') || combined.includes('taskmanager')) return '📊';

      return '🚀';
    };

    // Check for suspicious startup items
    const isSuspiciousStartup = (item) => {
      const name = (item.Name || '').toLowerCase();
      const path = (item.OSPath || '').toLowerCase();
      const combined = name + path;

      const suspiciousPatterns = [
        'temp', 'tmp', 'appdata', 'roaming',
        'public', 'downloads', 'desktop',
        '\\users\\', 'programdata',
        'powershell', 'cmd.exe', 'bat', 'vbs',
        'wscript', 'cscript', 'rundll32'
      ];

      return suspiciousPatterns.some(pattern => combined.includes(pattern));
    };

    return (
      <>
        <div className="startup-items-container">
          {renderItemsPerPageSelector()}
          <table className="startup-table">
            <colgroup>
              <col style={{ width: '22%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '36%' }} />
              <col style={{ width: '30%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className="th-icon">📦</span>
                  NAME
                </th>
                <th>
                  <span className="th-icon">⚡</span>
                  STATUS
                </th>
                <th>
                  <span className="th-icon">🔧</span>
                  COMMAND / DETAILS
                </th>
                <th>
                  <span className="th-icon">📍</span>
                  REGISTRY PATH
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                const status = formatStartupStatus(item.Enabled);
                const suspicious = isSuspiciousStartup(item);
                return (
                  <tr key={startIndex + index} className={suspicious ? 'suspicious-startup' : ''}>
                    <td className="startup-name-cell">
                      <div className="startup-name-content">
                        <span className="startup-icon">{getStartupIcon(item.Name, item.OSPath)}</span>
                        <strong>{item.Name || 'N/A'}</strong>
                        {suspicious && (
                          <span className="suspicious-indicator" title="Suspicious location">⚠️</span>
                        )}
                      </div>
                    </td>
                    <td className="startup-status-cell">
                      <span
                        className={`startup-status-badge ${status.class}`}
                        title={status.title}
                      >
                        <span className="status-icon">{status.short}</span>
                        <span className="status-text">{status.text}</span>
                      </span>
                    </td>
                    <td className="startup-command-cell">
                      <code className="startup-command">
                        {item.Details || <span className="no-data">—</span>}
                      </code>
                    </td>
                    <td className="startup-path-cell">
                      <code className="startup-path">
                        {item.OSPath || <span className="no-data">—</span>}
                      </code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(startupData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // ── Render Windows Services ──
  const renderWindowsServicesData = (servicesData) => {
    if (!Array.isArray(servicesData) || servicesData.length === 0) return null;

    const toolName = 'windows_services';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = servicesData.slice(startIndex, startIndex + itemsPerPage);

    const getStateInfo = (state) => {
      const s = String(state || '').toLowerCase();
      if (s === 'running') return { label: 'Running', cls: 'svc-state-running', icon: '🟢' };
      if (s === 'stopped') return { label: 'Stopped', cls: 'svc-state-stopped', icon: '🔴' };
      if (s === 'paused') return { label: 'Paused', cls: 'svc-state-paused', icon: '🟡' };
      return { label: state || 'Unknown', cls: 'svc-state-unknown', icon: '⚪' };
    };

    const getStartTypeInfo = (startType) => {
      const s = String(startType || '').toLowerCase();
      if (s.includes('auto')) return { label: 'Auto', cls: 'svc-start-auto' };
      if (s.includes('manual')) return { label: 'Manual', cls: 'svc-start-manual' };
      if (s.includes('disabled')) return { label: 'Disabled', cls: 'svc-start-disabled' };
      if (s.includes('boot') || s.includes('system')) return { label: startType, cls: 'svc-start-system' };
      return { label: startType || '—', cls: 'svc-start-default' };
    };

    const isSuspiciousService = (item) => {
      const path = String(item.PathName || item.BinaryPathName || item.ImagePath || '').toLowerCase();
      const name = String(item.Name || item.DisplayName || '').toLowerCase();
      const combined = name + ' ' + path;
      return combined.includes('temp') || combined.includes('appdata') ||
             combined.includes('public') || combined.includes('downloads') ||
             path.includes('powershell') || path.includes('cmd.exe /c') ||
             path.includes('mshta') || path.includes('rundll32');
    };

    return (
      <>
        <div className="services-container">
          {renderItemsPerPageSelector()}
          <table className="services-table">
            <colgroup>
              <col style={{ width: '20%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '35%' }} />
              <col style={{ width: '25%' }} />
            </colgroup>
            <thead>
              <tr>
                <th><span className="th-icon">⚙️</span> SERVICE NAME</th>
                <th><span className="th-icon">⚡</span> STATE</th>
                <th><span className="th-icon">🔄</span> START TYPE</th>
                <th><span className="th-icon">📁</span> BINARY PATH</th>
                <th><span className="th-icon">📝</span> DISPLAY NAME</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                const stateInfo = getStateInfo(item.State || item.Status);
                const startInfo = getStartTypeInfo(item.StartType || item.StartMode || item.Start);
                const suspicious = isSuspiciousService(item);
                const binaryPath = item.PathName || item.BinaryPathName || item.ImagePath || '';
                return (
                  <tr key={startIndex + index} className={suspicious ? 'svc-suspicious' : ''}>
                    <td className="svc-name-cell">
                      <div className="svc-name-content">
                        <strong>{item.Name || 'N/A'}</strong>
                        {suspicious && <span className="suspicious-indicator" title="Suspicious path">⚠️</span>}
                      </div>
                    </td>
                    <td className="svc-state-cell">
                      <span className={`svc-state-badge ${stateInfo.cls}`}>
                        {stateInfo.icon} {stateInfo.label}
                      </span>
                    </td>
                    <td className="svc-start-cell">
                      <span className={`svc-start-badge ${startInfo.cls}`}>{startInfo.label}</span>
                    </td>
                    <td className="svc-path-cell">
                      <code className="svc-binary-path">{binaryPath || <span className="no-data">—</span>}</code>
                    </td>
                    <td className="svc-display-cell">
                      {item.DisplayName || item.Description || <span className="no-data">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(servicesData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // ── Render Windows Recent Documents ──
  const renderWindowsRecentDocsData = (docsData) => {
    if (!Array.isArray(docsData) || docsData.length === 0) return null;

    // Flatten MruEntries: expand each entry into its own row
    const flattenedDocs = [];
    for (const item of docsData) {
      const mruEntries = item.MruEntries;
      if (Array.isArray(mruEntries) && mruEntries.length > 0) {
        for (const entry of mruEntries) {
          // Parse "43 := reports" format
          const match = String(entry).match(/^\d+\s*:=\s*(.+)$/);
          const docName = match ? match[1].trim() : String(entry);
          flattenedDocs.push({
            Username: item.Username || '',
            DocumentName: docName,
            Type: item.Type || '',
            LastWriteTime: item.LastWriteTime || '',
            Key: item.Key || '',
            HiveName: item.HiveName || '',
          });
        }
      } else if (item.Value || item.DocumentName || item.FileName) {
        // Fallback for non-MruEntries format
        flattenedDocs.push({
          Username: item.Username || item.User || '',
          DocumentName: item.Value || item.DocumentName || item.FileName || '',
          Type: item.Type || '',
          LastWriteTime: item.LastWriteTime || item.Mtime || '',
          Key: item.Key || '',
          HiveName: item.HiveName || '',
        });
      }
    }

    const toolName = 'windows_recentdocs';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = flattenedDocs.slice(startIndex, startIndex + itemsPerPage);

    const getFileIcon = (value) => {
      const v = String(value || '').toLowerCase();
      if (v.match(/\.(docx?|rtf|odt)$/)) return '📝';
      if (v.match(/\.(xlsx?|csv|ods)$/)) return '📊';
      if (v.match(/\.(pptx?|odp)$/)) return '📽️';
      if (v.match(/\.(pdf)$/)) return '📕';
      if (v.match(/\.(jpe?g|png|gif|bmp|svg|webp)$/)) return '🖼️';
      if (v.match(/\.(mp4|avi|mkv|mov|wmv)$/)) return '🎬';
      if (v.match(/\.(mp3|wav|flac|aac)$/)) return '🎵';
      if (v.match(/\.(zip|rar|7z|tar|gz)$/)) return '📦';
      if (v.match(/\.(exe|msi|bat|cmd|ps1)$/)) return '⚠️';
      if (v.match(/\.(dll|sys)$/)) return '🔧';
      if (v.match(/\.(txt|log|ini|cfg)$/)) return '📄';
      if (v.match(/\.(html?|xml|json)$/)) return '🌐';
      if (v.match(/\.(lnk)$/)) return '🔗';
      return '📄';
    };

    const formatTime = (ts) => {
      if (!ts) return null;
      try { return new Date(ts).toLocaleString(); } catch { return String(ts); }
    };

    return (
      <>
        <div className="recentdocs-container">
          {renderItemsPerPageSelector()}
          <table className="recentdocs-table">
            <colgroup>
              <col style={{ width: '15%' }} />
              <col style={{ width: '35%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '22%' }} />
            </colgroup>
            <thead>
              <tr>
                <th><span className="th-icon">👤</span> USER</th>
                <th><span className="th-icon">📄</span> DOCUMENT</th>
                <th><span className="th-icon">📂</span> TYPE</th>
                <th><span className="th-icon">🕒</span> LAST WRITE TIME</th>
                <th><span className="th-icon">🗝️</span> REGISTRY KEY</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                const docValue = item.DocumentName || '';
                const isExecutable = String(docValue).toLowerCase().match(/\.(exe|msi|bat|cmd|ps1|vbs|js|hta)$/);
                return (
                  <tr key={startIndex + index} className={isExecutable ? 'recentdoc-executable' : ''}>
                    <td className="recentdoc-user-cell">
                      <span className="recentdoc-user-badge">
                        👤 {item.Username || <span className="no-data">—</span>}
                      </span>
                    </td>
                    <td className="recentdoc-value-cell">
                      <div className="recentdoc-value-content">
                        <span className="recentdoc-file-icon">{getFileIcon(docValue)}</span>
                        <span className={isExecutable ? 'recentdoc-exe-highlight' : ''}>{docValue || <span className="no-data">—</span>}</span>
                      </div>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.85em', color: '#6b7280', background: '#f3f4f6', padding: '2px 8px', borderRadius: 4 }}>
                        {item.Type || '—'}
                      </span>
                    </td>
                    <td className="recentdoc-time-cell">
                      {formatTime(item.LastWriteTime) || <span className="no-data">—</span>}
                    </td>
                    <td className="recentdoc-key-cell">
                      <code className="recentdoc-regkey">
                        {item.Key || <span className="no-data">—</span>}
                      </code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(flattenedDocs.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // ── Render Windows Shellbags ──
  const renderWindowsShellbagsData = (shellbagsData) => {
    if (!Array.isArray(shellbagsData) || shellbagsData.length === 0) return null;

    const toolName = 'windows_shellbags';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = shellbagsData.slice(startIndex, startIndex + itemsPerPage);

    const getPathIcon = (path) => {
      const p = String(path || '').toLowerCase();
      if (p.includes('desktop')) return '🖥️';
      if (p.includes('documents') || p.includes('my documents')) return '📁';
      if (p.includes('downloads')) return '📥';
      if (p.includes('recycle') || p.includes('trash')) return '🗑️';
      if (p.includes('program files') || p.includes('appdata')) return '📦';
      if (p.includes('windows') || p.includes('system32')) return '🪟';
      if (p.includes('users')) return '👤';
      if (p.includes('network') || p.includes('\\\\')) return '🌐';
      if (p.includes('temp') || p.includes('tmp')) return '⚠️';
      if (p.match(/^[a-z]:\\/)) return '💾';
      return '📂';
    };

    const isSuspiciousPath = (item) => {
      const path = String(item.Path || item.FullPath || item.Name || '').toLowerCase();
      return path.includes('temp') || path.includes('appdata\\local\\temp') ||
             path.includes('public') || path.includes('recycle') ||
             path.includes('\\\\') || path.includes('programdata');
    };

    const formatTime = (ts) => {
      if (!ts) return null;
      try { return new Date(ts).toLocaleString(); } catch { return String(ts); }
    };

    return (
      <>
        <div className="shellbags-container">
          {renderItemsPerPageSelector()}
          <table className="shellbags-table">
            <colgroup>
              <col style={{ width: '30%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '37%' }} />
            </colgroup>
            <thead>
              <tr>
                <th><span className="th-icon">📂</span> PATH / NAME</th>
                <th><span className="th-icon">🕒</span> MODIFIED TIME</th>
                <th><span className="th-icon">📋</span> DESCRIPTION</th>
                <th><span className="th-icon">🗝️</span> REGISTRY LOCATION</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                const pathValue = item.Path || item.FullPath || item.Name || '';
                const suspicious = isSuspiciousPath(item);
                return (
                  <tr key={startIndex + index} className={suspicious ? 'shellbag-suspicious' : ''}>
                    <td className="shellbag-path-cell">
                      <div className="shellbag-path-content">
                        <span className="shellbag-path-icon">{getPathIcon(pathValue)}</span>
                        <span className="shellbag-path-text">{pathValue || <span className="no-data">—</span>}</span>
                        {suspicious && <span className="suspicious-indicator" title="Suspicious location">⚠️</span>}
                      </div>
                    </td>
                    <td className="shellbag-time-cell">
                      {formatTime(item.ModTime || item.ModifiedTime || item.LastWriteTime || item.Mtime) || <span className="no-data">—</span>}
                    </td>
                    <td className="shellbag-desc-cell">
                      {typeof item.Description === 'object' && item.Description !== null
                        ? (item.Description.LongName || item.Description.ShortName || item.Description.Type || JSON.stringify(item.Description))
                        : (item.Description || item.Type || <span className="no-data">—</span>)}
                    </td>
                    <td className="shellbag-reg-cell">
                      <code className="shellbag-regpath">
                        {item._OSPath || item.Hive || item.KeyPath || <span className="no-data">—</span>}
                      </code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(shellbagsData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Render ShimCache data with dedicated table
  const renderShimcacheData = (shimData) => {
    if (!Array.isArray(shimData) || shimData.length === 0) return null;

    const toolName = 'shimcache';
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = shimData.slice(startIndex, startIndex + itemsPerPage);

    return (
      <>
        <div className="evidence-table-container">
          {renderItemsPerPageSelector()}
          <table className="data-table" style={{ tableLayout: 'fixed', width: '100%' }}>
            <colgroup>
              <col style={{ width: '6%' }} />
              <col style={{ width: '38%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '33%' }} />
            </colgroup>
            <thead>
              <tr>
                <th>#</th>
                <th>PATH</th>
                <th>EXEC</th>
                <th>MODIFIED</th>
                <th>REGISTRY KEY</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                const execFlag = item.ExecutionFlag;
                const executed = execFlag === 1 || execFlag === '1' || execFlag === true;
                return (
                  <tr key={startIndex + index}>
                    <td style={{ ...evidenceCellStyle, textAlign: 'center', color: '#868e96' }}>
                      {item.Position != null ? item.Position : startIndex + index}
                    </td>
                    <td style={evidenceCellStyle}>
                      <span style={evidenceMonoStyle}>{item.Path || 'N/A'}</span>
                    </td>
                    <td style={{ ...evidenceCellStyle, textAlign: 'center' }}>
                      <span style={evidenceBadgeStyle(executed ? '#198754' : '#adb5bd')}>
                        {executed ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td style={{ ...evidenceCellStyle, whiteSpace: 'nowrap' }}>
                      {item.ModificationTime ? (
                        <>
                          <span>{new Date(item.ModificationTime).toLocaleDateString()}</span>
                          <span style={evidenceSubTextStyle}>{new Date(item.ModificationTime).toLocaleTimeString()}</span>
                        </>
                      ) : <span style={{ color: '#adb5bd' }}>—</span>}
                    </td>
                    <td style={evidenceCellStyle}>
                      <span style={evidenceMonoStyle}>{item.Key || 'N/A'}</span>
                      {item.ControlSet && (
                        <span style={evidenceSubTextStyle}>{item.ControlSet}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(shimData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Render Execution Evidence (BAM, Prefetch)
  const renderExecutionEvidenceData = (evidenceData, toolName) => {
    if (!Array.isArray(evidenceData) || evidenceData.length === 0) {
      return null;
    }

    // Get current page for this tool
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };

    // Calculate pagination
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = evidenceData.slice(startIndex, endIndex);

    return (
      <>
        <div className="evidence-table-container">
          <table className="data-table">
            <thead>
              <tr style={{ background: '#f8f9fa' }}>
                <th style={{ color: '#212529', fontWeight: '600' }}>Program/File</th>
                {toolName === 'prefetch' && <><th style={{ color: '#212529', fontWeight: '600' }}>Run Count</th><th style={{ color: '#212529', fontWeight: '600' }}>Hash</th></>}
                <th style={{ color: '#212529', fontWeight: '600' }}>Last Run / Modified</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>Path</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => (
                <tr key={index}>
                  <td><strong>{item.EntryName || item.FullPath || item.Name || item.Binary || item.Path || 'N/A'}</strong></td>

                  {toolName === 'prefetch' && (
                    <>
                      <td><span className="badge">{item.RunCount || 0}</span></td>
                      <td><code className="hash-code">{item.Hash || 'N/A'}</code></td>
                    </>
                  )}

                  <td>
                    {item.KeyMTime || item.LastRunTime || item.LastRunTimes || item.LastModified || item.ModificationTime || (item.LastExecution && item.LastExecution !== 'None') || (item.LastExecutionTS && item.LastExecutionTS !== 'None')
                      ? new Date(item.KeyMTime || item.LastRunTime || item.LastRunTimes || item.LastModified || item.ModificationTime || item.LastExecution || item.LastExecutionTS).toLocaleString()
                      : 'N/A'}
                  </td>
                  <td><code className="path-code">{item.EntryPath || item.FullPath || item.Path || item.Binary || item._KeyPath || 'N/A'}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(evidenceData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Render Event Logs data
  const renderEventLogsData = (eventsData, toolName = 'event_logs') => {
    if (!Array.isArray(eventsData) || eventsData.length === 0) {
      return null;
    }

    // Get current page for this tool
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };

    // Filters for this tool
    const filters = eventLogFilters[toolName] || { eventId: '', source: '', keyword: '' };
    const updateFilter = (field, value) => {
      setEventLogFilters(prev => ({
        ...prev,
        [toolName]: { ...{ eventId: '', source: '', keyword: '' }, ...prev[toolName], [field]: value }
      }));
      setToolPages(prev => ({ ...prev, [toolName]: 1 }));
    };

    // Sort by time descending (newest first)
    const sortedData = [...eventsData].sort((a, b) => {
      const timeA = new Date(a.EventTime || a.Timestamp || a.TimeCreated || 0).getTime();
      const timeB = new Date(b.EventTime || b.Timestamp || b.TimeCreated || 0).getTime();
      return timeB - timeA;
    });

    // Apply filters
    const filteredData = sortedData.filter(event => {
      const eid = String(event.EventID || event.EventId || '').toLowerCase();
      const src = (event.Provider || event.Channel || event.Source || event.ProviderName || '').toLowerCase();

      if (filters.eventId && !eid.includes(filters.eventId.toLowerCase())) return false;
      if (filters.source && !src.includes(filters.source.toLowerCase())) return false;
      if (filters.keyword) {
        const allText = Object.values(event).map(v => String(v ?? '')).join(' ').toLowerCase();
        if (!allText.includes(filters.keyword.toLowerCase())) return false;
      }
      return true;
    });

    // Calculate pagination
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const paginatedData = filteredData.slice(startIndex, startIndex + itemsPerPage);

    // Fields to skip in dynamic rendering (already shown in header/time)
    const skipFields = new Set([
      'EventID', 'EventId', 'EventTime', 'Timestamp', 'TimeCreated', 'Level'
    ]);

    // Friendly label mapping for common fields
    const fieldLabels = {
      Provider: 'Source', ProviderName: 'Source', Channel: 'Channel',
      Source: 'Source', Message: 'Message', Description: 'Description',
      Username: 'Username', UserName: 'Username', User: 'Username',
      TargetUserName: 'Target User', SubjectUserName: 'Subject User',
      Computer: 'Computer', ComputerName: 'Computer',
      LogonType: 'Logon Type', IpAddress: 'IP Address',
      ProcessName: 'Process', TaskName: 'Task Name',
      EventData: 'Event Data', Title: 'Title',
    };

    // Emoji mapping for common fields
    const fieldIcons = {
      Provider: '📡', ProviderName: '📡', Channel: '📺',
      Source: '📡', Message: '💬', Description: '💬',
      Username: '👤', UserName: '👤', User: '👤',
      TargetUserName: '🎯', SubjectUserName: '👤',
      Computer: '💻', ComputerName: '💻',
      LogonType: '🔑', IpAddress: '🌐',
      ProcessName: '⚙️', TaskName: '📋',
      EventData: '📦', Title: '📌',
    };

    return (
      <>
        {renderItemsPerPageSelector()}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Filter Event ID..."
            value={filters.eventId}
            onChange={e => updateFilter('eventId', e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #dee2e6', fontSize: '13px', minWidth: '140px' }}
          />
          <input
            type="text"
            placeholder="Filter Source..."
            value={filters.source}
            onChange={e => updateFilter('source', e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #dee2e6', fontSize: '13px', minWidth: '140px' }}
          />
          <input
            type="text"
            placeholder="Search all fields..."
            value={filters.keyword}
            onChange={e => updateFilter('keyword', e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #dee2e6', fontSize: '13px', minWidth: '180px', flex: 1 }}
          />
          <span style={{ alignSelf: 'center', fontSize: '12px', color: '#6c757d' }}>
            {filteredData.length} / {eventsData.length} events
          </span>
        </div>
        <div className="tasks-grid">
          {paginatedData.map((event, index) => {
            const eventId = event.EventID || event.EventId || null;
            const eventTime = event.EventTime || event.Timestamp || event.TimeCreated;
            const level = String(event.Level || 'Info');
            // For artifacts without EventID (e.g. Modifications), use Channel or _Source as header
            const headerLabel = eventId
              ? `Event ID: ${eventId}`
              : event.Channel || event._Source || `#${startIndex + index + 1}`;

            return (
              <div className="task-card" key={startIndex + index}>
                <div className="task-header">
                  <h4>📋 {headerLabel}</h4>
                  <span className={`level-badge ${level.toLowerCase()}`}>
                    {event._Source || level}
                  </span>
                </div>

                <div className="task-details">
                  {eventTime && (
                    <div className="task-detail-row">
                      <span className="detail-label">🕒 Time:</span>
                      <span>{new Date(eventTime).toLocaleString()}</span>
                    </div>
                  )}

                  {Object.entries(event)
                    .filter(([key, value]) => !skipFields.has(key) && value != null && value !== '')
                    .map(([key, value]) => {
                      const strValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
                      const expandableFields = new Set(['Message', 'ScriptBlockText', 'Payload', 'ContextInfo', 'CommandLine', 'Description', 'Detail']);
                      const isLong = expandableFields.has(key) ? strValue.length > 80 : strValue.length > 200;

                      return (
                        <div className="task-detail-row" key={key}>
                          <span className="detail-label">{fieldIcons[key] || '📄'} {fieldLabels[key] || key}:</span>
                          {isLong ? (
                            <details className="field-collapsible">
                              <summary className="field-collapsible-summary">
                                <code>{strValue.slice(0, 150)}...</code>
                                <span className="field-expand-hint">({strValue.length} chars)</span>
                              </summary>
                              <code className="field-collapsible-content">{strValue}</code>
                            </details>
                          ) : strValue.length > 80 ? (
                            <code>{strValue}</code>
                          ) : (
                            <span>{strValue}</span>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            );
          })}
        </div>
        {renderPaginationControls(filteredData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // Render EVTX grouped data (Channel → Event ID accordion)
  const renderEvtxGroupedData = (eventsData, toolName = 'windows_eventlogs_evtx') => {
    if (!Array.isArray(eventsData) || eventsData.length === 0) {
      return null;
    }

    // Filters for this tool
    const filters = eventLogFilters[toolName] || { eventId: '', source: '', keyword: '' };
    const updateFilter = (field, value) => {
      setEventLogFilters(prev => ({
        ...prev,
        [toolName]: { ...{ eventId: '', source: '', keyword: '' }, ...prev[toolName], [field]: value }
      }));
    };

    // Sort by time descending
    const sortedData = [...eventsData].sort((a, b) => {
      const timeA = new Date(a.EventTime || a.Timestamp || a.TimeCreated || 0).getTime();
      const timeB = new Date(b.EventTime || b.Timestamp || b.TimeCreated || 0).getTime();
      return timeB - timeA;
    });

    // Apply filters
    const filteredData = sortedData.filter(event => {
      const eid = String(event.EventID || event.EventId || '').toLowerCase();
      const src = (event.Provider || event.Channel || event.Source || event.ProviderName || '').toLowerCase();

      if (filters.eventId && !eid.includes(filters.eventId.toLowerCase())) return false;
      if (filters.source && !src.includes(filters.source.toLowerCase())) return false;
      if (filters.keyword) {
        const allText = Object.values(event).map(v => String(v ?? '')).join(' ').toLowerCase();
        if (!allText.includes(filters.keyword.toLowerCase())) return false;
      }
      return true;
    });

    // Group by Channel → Event ID
    const grouped = new Map();
    filteredData.forEach(event => {
      const channel = event.Channel || event.Provider || event.ProviderName || 'Unknown';
      const eid = String(event.EventID || event.EventId || 'Unknown');
      if (!grouped.has(channel)) grouped.set(channel, new Map());
      const channelMap = grouped.get(channel);
      if (!channelMap.has(eid)) channelMap.set(eid, []);
      channelMap.get(eid).push(event);
    });

    // Fields config (same as renderEventLogsData)
    const skipFields = new Set([
      'EventID', 'EventId', 'EventTime', 'Timestamp', 'TimeCreated', 'Level'
    ]);
    const fieldLabels = {
      Provider: 'Source', ProviderName: 'Source', Channel: 'Channel',
      Source: 'Source', Message: 'Message', Description: 'Description',
      Username: 'Username', UserName: 'Username', User: 'Username',
      TargetUserName: 'Target User', SubjectUserName: 'Subject User',
      Computer: 'Computer', ComputerName: 'Computer',
      LogonType: 'Logon Type', IpAddress: 'IP Address',
      ProcessName: 'Process', TaskName: 'Task Name',
      EventData: 'Event Data', Title: 'Title',
    };
    const fieldIcons = {
      Provider: '📡', ProviderName: '📡', Channel: '📺',
      Source: '📡', Message: '💬', Description: '💬',
      Username: '👤', UserName: '👤', User: '👤',
      TargetUserName: '🎯', SubjectUserName: '👤',
      Computer: '💻', ComputerName: '💻',
      LogonType: '🔑', IpAddress: '🌐',
      ProcessName: '⚙️', TaskName: '📋',
      EventData: '📦', Title: '📌',
    };

    const toggleChannel = (channel) => {
      setExpandedEvtxChannels(prev => {
        const next = new Set(prev);
        if (next.has(channel)) next.delete(channel); else next.add(channel);
        return next;
      });
    };

    const toggleEventId = (key) => {
      setExpandedEvtxEventIds(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
      });
    };

    // Sort channels alphabetically
    const sortedChannels = [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    return (
      <>
        {renderItemsPerPageSelector()}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Filter Event ID..."
            value={filters.eventId}
            onChange={e => updateFilter('eventId', e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #dee2e6', fontSize: '13px', minWidth: '140px' }}
          />
          <input
            type="text"
            placeholder="Filter Source/Channel..."
            value={filters.source}
            onChange={e => updateFilter('source', e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #dee2e6', fontSize: '13px', minWidth: '140px' }}
          />
          <input
            type="text"
            placeholder="Search all fields..."
            value={filters.keyword}
            onChange={e => updateFilter('keyword', e.target.value)}
            style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #dee2e6', fontSize: '13px', minWidth: '180px', flex: 1 }}
          />
          <span style={{ alignSelf: 'center', fontSize: '12px', color: '#6c757d' }}>
            {filteredData.length} / {eventsData.length} events
          </span>
        </div>

        <div className="evtx-grouped-container">
          {sortedChannels.map(([channel, eventIdMap]) => {
            const channelExpanded = expandedEvtxChannels.has(channel);
            const channelEventCount = [...eventIdMap.values()].reduce((sum, arr) => sum + arr.length, 0);
            const sortedEventIds = [...eventIdMap.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));

            return (
              <div className="evtx-channel-group" key={channel}>
                <div
                  className={`evtx-channel-header ${channelExpanded ? 'expanded' : ''}`}
                  onClick={() => toggleChannel(channel)}
                >
                  <span className="expand-arrow">{channelExpanded ? '▼' : '▶'}</span>
                  <span className="evtx-channel-name">{channel}</span>
                  <span className="evtx-channel-count">{channelEventCount} events</span>
                </div>

                {channelExpanded && (
                  <div className="evtx-channel-body">
                    {sortedEventIds.map(([eid, events]) => {
                      const eidKey = `${channel}::${eid}`;
                      const eidExpanded = expandedEvtxEventIds.has(eidKey);

                      return (
                        <div className="evtx-eventid-group" key={eidKey}>
                          <div
                            className={`evtx-eventid-header ${eidExpanded ? 'expanded' : ''}`}
                            onClick={() => toggleEventId(eidKey)}
                          >
                            <span className="expand-arrow">{eidExpanded ? '▼' : '▶'}</span>
                            <span>Event ID: <strong>{eid}</strong></span>
                            <span className="evtx-eventid-count">{events.length} events</span>
                          </div>

                          {eidExpanded && (() => {
                            const eidPage = evtxEventIdPages[eidKey] || 1;
                            const eidTotalPages = Math.ceil(events.length / itemsPerPage);
                            const eidStartIndex = (eidPage - 1) * itemsPerPage;
                            const paginatedEvents = events.slice(eidStartIndex, eidStartIndex + itemsPerPage);

                            return (
                              <div className="evtx-eventid-body">
                                <div className="tasks-grid">
                                  {paginatedEvents.map((event, index) => {
                                    const eventTime = event.EventTime || event.Timestamp || event.TimeCreated;
                                    const level = String(event.Level || 'Info');

                                    return (
                                      <div className="task-card" key={eidStartIndex + index}>
                                        <div className="task-header">
                                          <h4>📋 Event ID: {eid}</h4>
                                          <span className={`level-badge ${level.toLowerCase()}`}>{level}</span>
                                        </div>
                                        <div className="task-details">
                                          {eventTime && (
                                            <div className="task-detail-row">
                                              <span className="detail-label">🕒 Time:</span>
                                              <span>{new Date(eventTime).toLocaleString()}</span>
                                            </div>
                                          )}
                                          {Object.entries(event)
                                            .filter(([key, value]) => !skipFields.has(key) && value != null && value !== '')
                                            .map(([key, value]) => {
                                              const strValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
                                              const isLong = strValue.length > 200;

                                              return (
                                                <div className="task-detail-row" key={key}>
                                                  <span className="detail-label">{fieldIcons[key] || '📄'} {fieldLabels[key] || key}:</span>
                                                  {isLong ? (
                                                    <details className="field-collapsible">
                                                      <summary className="field-collapsible-summary">
                                                        <code>{strValue.slice(0, 150)}...</code>
                                                        <span className="field-expand-hint">({strValue.length} chars)</span>
                                                      </summary>
                                                      <code className="field-collapsible-content">{strValue}</code>
                                                    </details>
                                                  ) : strValue.length > 80 ? (
                                                    <code>{strValue}</code>
                                                  ) : (
                                                    <span>{strValue}</span>
                                                  )}
                                                </div>
                                              );
                                            })}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                {eidTotalPages > 1 && (
                                  <div className="pagination-controls" style={{ marginTop: '10px' }}>
                                    <button
                                      className="pagination-btn"
                                      onClick={(e) => { e.stopPropagation(); setEvtxEventIdPages(prev => ({ ...prev, [eidKey]: Math.max(1, eidPage - 1) })); }}
                                      disabled={eidPage === 1}
                                    >
                                      ← Previous
                                    </button>
                                    <div className="pagination-info">
                                      <span>Page {eidPage} of {eidTotalPages}</span>
                                      <span className="items-info">({events.length} events)</span>
                                    </div>
                                    <button
                                      className="pagination-btn"
                                      onClick={(e) => { e.stopPropagation(); setEvtxEventIdPages(prev => ({ ...prev, [eidKey]: Math.min(eidTotalPages, eidPage + 1) })); }}
                                      disabled={eidPage === eidTotalPages}
                                    >
                                      Next →
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  };

  // DHCP Events renderer
  const renderDhcpData = (eventsData, toolName = 'windows_eventlogs_dhcp') => {
    if (!Array.isArray(eventsData) || eventsData.length === 0) {
      return null;
    }

    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };

    const sortedData = [...eventsData].sort((a, b) => {
      const timeA = new Date(a.Timestamp || 0).getTime();
      const timeB = new Date(b.Timestamp || 0).getTime();
      return timeB - timeA;
    });

    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = sortedData.slice(startIndex, endIndex);

    return (
      <>
        <div className="events-table-container">
          <table className="data-table">
            <thead>
              <tr style={{ background: '#f8f9fa' }}>
                <th style={{ color: '#212529', fontWeight: '600' }}>Timestamp</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>Computer</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>MAC</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>Client IP</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>DHCP Server</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>Type</th>
                <th style={{ color: '#212529', fontWeight: '600' }}>Source</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((event, index) => (
                <tr key={startIndex + index}>
                  <td>{event.Timestamp ? new Date(event.Timestamp).toLocaleString() : 'N/A'}</td>
                  <td>{event.Computer || 'N/A'}</td>
                  <td><code>{event.MAC || 'N/A'}</code></td>
                  <td>{event.ClientIP || 'N/A'}</td>
                  <td>{event.DHCPServer || 'N/A'}</td>
                  <td>
                    <span className={`level-badge ${(event.Type || '').toLowerCase().includes('reject') ? 'warning' : 'info'}`}>
                      {event.Type || 'N/A'}
                    </span>
                  </td>
                  <td>{event._Source || 'N/A'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(eventsData.length, currentToolPage, setCurrentToolPage)}
      </>
    );
  };

  // VirusTotal Analysis custom renderer
  const renderVirusTotalAnalysisData = (data) => {
    if (!Array.isArray(data) || data.length === 0) return null;

    return (
      <div className="vt-analysis-table-wrapper">
        {data.map((item, idx) => {
          const isMalicious = (item.positives || 0) > 0;
          const ratio = item.total > 0 ? (item.positives / item.total) * 100 : 0;
          const processInfo = item.process_info || {};

          return (
            <div key={idx} className={`vt-card ${isMalicious ? 'vt-card-malicious' : 'vt-card-clean'}`}>
              {/* Header: process + verdict */}
              <div className="vt-card-header">
                <div className="vt-card-process">
                  <span className="vt-card-process-name">
                    <i className="fas fa-cog"></i>
                    {processInfo.name || 'Unknown'}
                  </span>
                  {processInfo.pid && (
                    <span className="vt-card-pid">PID {processInfo.pid}</span>
                  )}
                </div>
                <div className={`vt-card-verdict-badge ${isMalicious ? 'malicious' : 'clean'}`}>
                  <span className="vt-card-verdict-icon">{isMalicious ? '\u26A0' : '\u2713'}</span>
                  <span className="vt-card-detection-num">{item.positives || 0}</span>
                  <span className="vt-card-detection-sep">/</span>
                  <span className="vt-card-detection-den">{item.total || 0}</span>
                </div>
              </div>

              {/* Detection bar */}
              <div className="vt-card-bar-row">
                <div className="vt-card-bar">
                  <div
                    className={`vt-card-bar-fill ${isMalicious ? 'malicious' : 'clean'}`}
                    style={{ width: `${Math.max(ratio, ratio > 0 ? 2 : 0)}%` }}
                  ></div>
                </div>
                <span className={`vt-card-verdict-label ${isMalicious ? 'malicious' : 'clean'}`}>
                  {isMalicious ? 'Malicious' : 'Clean'}
                </span>
              </div>

              {/* Details grid */}
              <div className="vt-card-details">
                <div className="vt-card-detail-item">
                  <span className="vt-card-detail-label">SHA1</span>
                  <code className="vt-card-hash">{item.sha1 || 'N/A'}</code>
                </div>
                {processInfo.exe && (
                  <div className="vt-card-detail-item">
                    <span className="vt-card-detail-label">Executable</span>
                    <code className="vt-card-exe">{processInfo.exe}</code>
                  </div>
                )}
                {item.scan_date && (
                  <div className="vt-card-detail-item">
                    <span className="vt-card-detail-label">Scan Date</span>
                    <span>{new Date(item.scan_date).toLocaleString('th-TH', {
                      year: 'numeric', month: 'short', day: 'numeric',
                      hour: '2-digit', minute: '2-digit'
                    })}</span>
                  </div>
                )}
              </div>

              {/* Footer link */}
              {item.permalink && (
                <div className="vt-card-footer">
                  <a
                    href={item.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vt-card-report-link"
                  >
                    <i className="fas fa-external-link-alt"></i>
                    View Full Report on VirusTotal
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Generic table renderer for other tools
  const renderGenericTableData = (data, toolName) => {
    if (!Array.isArray(data) || data.length === 0) {
      return null;
    }

    // Get current page for this tool
    const currentToolPage = toolPages[toolName] || 1;
    const setCurrentToolPage = (newPage) => {
      setToolPages(prev => ({ ...prev, [toolName]: typeof newPage === 'function' ? newPage(prev[toolName] || 1) : newPage }));
    };

    // Calculate pagination
    const startIndex = (currentToolPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedData = data.slice(startIndex, endIndex);

    // Get all unique keys from the data
    const allKeys = Array.from(new Set(data.flatMap(item => Object.keys(item))));

    // Prioritize certain columns based on tool type
    const priorityKeys = [];
    const columnOrder = [];

    // Process Tracker specific column ordering
    if (toolName === 'process_tracker') {
      // Define column order for Process Tracker
      const processTrackerOrder = [
        'Pid', 'pid', 'ProcessId',
        'Ppid', 'ppid', 'ParentPid',
        'Name', 'name', 'ProcessName',
        'Cmdline', 'cmdline', 'CommandLine', 'command_line',
        'Exe', 'exe', 'ExecutablePath', 'executable_path',
        'Username', 'username', 'user',
        'TokenIsElevated', 'token_elevated', 'elevated',
        'Hash.MD5', 'md5',
        'Hash.SHA1', 'sha1',
        'Hash.SHA256', 'sha256',
        'Authenticode.Trusted', 'authenticode_trusted',
        'Timestamp', 'timestamp', 'time'
      ];

      // Add columns in the defined order if they exist
      processTrackerOrder.forEach(key => {
        if (allKeys.includes(key)) {
          columnOrder.push(key);
        }
      });

      // Add remaining columns
      allKeys.forEach(key => {
        if (!columnOrder.includes(key)) {
          columnOrder.push(key);
        }
      });
    } else {
      // Original logic for other tools
      // Check for timestamp fields
      const timestampKey = allKeys.find(key =>
        key.toLowerCase() === 'timestamp' ||
        key.toLowerCase() === 'time' ||
        key === 'Timestamp' ||
        key === 'Time'
      );
      if (timestampKey) priorityKeys.push(timestampKey);

      // Check for title/source fields
      const titleKey = allKeys.find(key =>
        key.toLowerCase() === 'title' ||
        key.toLowerCase() === 'source' ||
        key === 'Title' ||
        key === 'Source'
      );
      if (titleKey) priorityKeys.push(titleKey);

      // Add remaining keys
      const remainingKeys = allKeys.filter(key => !priorityKeys.includes(key));
      columnOrder.push(...priorityKeys, ...remainingKeys);
    }

    const displayKeys = columnOrder.slice(0, 10); // Show first 10 columns

    // Format cell value based on key and value type
    const formatCellValue = (key, value, item) => {
      if (value === null || value === undefined) {
        return <span className="text-muted">N/A</span>;
      }

      // Process ID formatting
      if (key.toLowerCase().includes('pid') && !key.toLowerCase().includes('ppid')) {
        return (
          <span className="process-id-badge">
            <span>🔢</span> {value}
          </span>
        );
      }

      // Parent PID formatting
      if (key.toLowerCase().includes('ppid')) {
        return (
          <span className="parent-pid-badge">
            PPID: {value}
          </span>
        );
      }

      // Process Name formatting
      if (key.toLowerCase().includes('name') && key.toLowerCase().includes('proc')) {
        return (
          <span className={`process-name-badge ${value.toLowerCase().includes('system') || value.toLowerCase().includes('svchost') ? 'system' : ''}`}>
            {value}
          </span>
        );
      }

      // Command Line formatting
      if (key.toLowerCase().includes('cmdline') || key.toLowerCase().includes('command')) {
        return (
          <code className="command-line-display">
            {String(value).substring(0, 200)}{String(value).length > 200 ? '...' : ''}
          </code>
        );
      }

      // Executable Path formatting
      if (key.toLowerCase().includes('exe') || key.toLowerCase().includes('path')) {
        return (
          <span className="exe-path-display">
            {String(value).substring(0, 100)}{String(value).length > 100 ? '...' : ''}
          </span>
        );
      }

      // Username formatting
      if (key.toLowerCase().includes('user') || key.toLowerCase().includes('username')) {
        const userStr = String(value).toUpperCase();
        let badgeClass = 'username-badge';
        if (userStr.includes('ADMIN') || userStr.includes('ROOT')) {
          badgeClass += ' admin';
        } else if (userStr.includes('SYSTEM')) {
          badgeClass += ' system';
        }
        return (
          <span className={badgeClass}>
            <span>👤</span> {value}
          </span>
        );
      }

      // Elevated Token formatting
      if (key.toLowerCase().includes('elevated') || key.toLowerCase().includes('token')) {
        if (value === true || value === 'true' || value === 'True') {
          return (
            <span className="elevated-token-badge">
              <span>🔴</span> ELEVATED
            </span>
          );
        }
        return <span className="text-muted">No</span>;
      }

      // Hash formatting
      if (key.toLowerCase().includes('hash') || key.toLowerCase().includes('md5') || key.toLowerCase().includes('sha')) {
        return (
          <span className="hash-item">
            <span className="hash-label">{key.split('.').pop().toUpperCase()}:</span>
            {String(value).substring(0, 16)}...
          </span>
        );
      }

      // Authenticode Trusted formatting
      if (key.toLowerCase().includes('trusted') || key.toLowerCase().includes('authenticode')) {
        const trustClass = value === 'trusted' ? 'trusted' : value === 'untrusted' ? 'untrusted' : 'unknown';
        return (
          <span className={`trust-badge ${trustClass}`}>
            {value === 'trusted' ? '🛡️' : value === 'untrusted' ? '⚠️' : '❓'} {String(value).toUpperCase()}
          </span>
        );
      }

      // Object/Array formatting
      if (typeof value === 'object') {
        return (
          <pre className="json-display">
            {JSON.stringify(value, null, 2).substring(0, 200)}...
          </pre>
        );
      }

      // Default string formatting
      return String(value);
    };

    const containerClass = toolName === 'process_tracker' ? 'process-tracker-container' : '';
    const tableClass = toolName === 'process_tracker' ? 'process-table' : 'data-table';

    return (
      <div className={containerClass}>
        <div className="data-table-container">
          <table className={tableClass}>
            <thead>
              <tr>
                {displayKeys.map(key => (
                  <th key={key}>
                    {key === 'Timestamp' || key === 'timestamp' ? '⏰ Time' :
                      key === 'Pid' || key === 'pid' ? '🔢 PID' :
                        key === 'Ppid' || key === 'ppid' ? '🔗 PPID' :
                          key === 'Name' || key === 'name' ? '📝 Name' :
                            key === 'Cmdline' || key === 'cmdline' ? '⚡ Command' :
                              key === 'Exe' || key === 'exe' ? '📁 Executable' :
                                key === 'Username' || key === 'username' ? '👤 User' :
                                  key === 'TokenIsElevated' || key === 'token_elevated' ? '🔴 Elevated' :
                                    key.includes('Hash') || key.includes('hash') ? '🔐 Hash' :
                                      key.includes('Trust') || key.includes('trust') ? '🛡️ Trust' :
                                        key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((item, index) => {
                // Check if row is high risk
                const isHighRisk = item.TokenIsElevated === true ||
                  item.token_elevated === true ||
                  item['Authenticode.Trusted'] === 'untrusted';

                return (
                  <tr key={startIndex + index} className={isHighRisk ? 'high-risk' : ''}>
                    {displayKeys.map(key => (
                      <td key={key}>
                        {formatCellValue(key, item[key], item)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {renderPaginationControls(data.length, currentToolPage, setCurrentToolPage)}
      </div>
    );
  };

  const renderToolAnalysis = (toolAnalysis) => {
    if (!toolAnalysis || !Array.isArray(toolAnalysis)) {
      return <p>ไม่มีข้อมูลการวิเคราะห์ AI</p>;
    }

    return toolAnalysis.map((analysis, index) => {
      // หาข้อมูลดิบของ tool นี้ใน analysisResults
      // พยายามจับคู่ชื่อ tool ในหลายรูปแบบ
      let toolRawData = null;

      if (analysisResults) {
        // ลองหาโดยใช้ชื่อตรงๆ
        toolRawData = analysisResults[analysis.tool_name];

        // ถ้าไม่เจอ ลองหาโดยใช้ key ที่มีใน analysisResults
        if (!toolRawData) {
          // ลองหาโดยเปรียบเทียบชื่อ tool ที่คล้ายกัน
          const availableKeys = Object.keys(analysisResults).filter(key =>
            key !== 'ai_analysis' &&
            key !== 'client_info' &&
            key !== 'high_risk_processes' &&
            key !== 'process_tree' &&
            key !== 'analysis_info'
          );

          // กำหนดการจับคู่ที่เฉพาะเจาะจงสำหรับแต่ละ tool
          // จับคู่ชื่อจาก AI Analysis กับ Raw Data Key
          const toolMapping = {
            // Windows Tools
            'process list (pslist)': 'pslist',
            'process tracker': 'process_tracker',
            'windows process tracker': 'process_tracker',
            'network statistics (netstat)': 'netstat',
            'scheduled tasks': 'scheduled_tasks',
            'installed programs': 'windows_sys_programs',
            'startup items': 'startup_items',
            'execution evidence (amcache)': 'amcache',
            'execution evidence (bam)': 'bam',
            'execution evidence (userassist)': 'userassist',
            'execution evidence (shimcache)': 'shimcache',
            'execution evidence (prefetch)': 'prefetch',
            'forensic triage collection': 'forensic_triage',
            'memory acquisition': 'memory_acquisition',
            'windows memory acquisition': 'memory_acquisition',
            'yara glob scan': 'yara_glob',

            // Linux Tools
            'linux process list': 'linux_pslist',
            'linux network connections': 'linux_netstat',
            'linux users': 'linux_users',
            'linux groups': 'linux_groups',
            'linux mounts': 'linux_mounts',
            // Windows Event Log Tools
            'event logs cleared': 'windows_eventlogs_cleared',
            'dhcp events': 'windows_eventlogs_dhcp',
            'event log files': 'windows_eventlogs_evtx',
            'event log hunter': 'windows_eventlogs_evtxhunter',
            'explicit logon': 'windows_eventlogs_explicit_logon',
            'kerberoasting detection': 'windows_eventlogs_kerberoasting',
            'event log modifications': 'windows_eventlogs_modifications',
            'powershell module loading': 'windows_eventlogs_powershell_module',
            'powershell script execution': 'windows_eventlogs_powershell_scriptblock',
            'rdp authentication': 'windows_eventlogs_rdp_auth',
            'scheduled task events': 'windows_eventlogs_scheduled_tasks',

            // Alternative forms (backward compatibility)
            'pslist': 'pslist',
            'process_tracker': 'process_tracker',
            'netstat': 'netstat',
            'scheduled_tasks': 'scheduled_tasks',
            'windows_sys_programs': 'windows_sys_programs',
            'startup_items': 'startup_items',
            'amcache': 'amcache',
            'bam': 'bam',
            'userassist': 'userassist',
            'shimcache': 'shimcache',
            'prefetch': 'prefetch',
            'forensic_triage': 'forensic_triage',
            'memory_acquisition': 'memory_acquisition',
            'yara_glob': 'yara_glob',
            'linux_pslist': 'linux_pslist',
            'linux_services': 'linux_services',
            'linux_netstat': 'linux_netstat',
            'linux_netstat_enriched': 'linux_netstat_enriched',
            'linux_users': 'linux_users',
            'linux_groups': 'linux_groups',
            'linux_users_interactive': 'linux_users_interactive',
            'linux_users_root': 'linux_users_root',
            'linux_last_user_login': 'linux_last_user_login',
            'linux_collection_sysconfig': 'linux_collection_sysconfig',
            'linux_collection_userconfig': 'linux_collection_userconfig',
            'linux_system_pam': 'linux_system_pam',
            'linux_collection_autoruns': 'linux_collection_autoruns',
            'linux_crontab': 'linux_crontab',
            'linux_collection_syslogs': 'linux_collection_syslogs',
            'linux_collection_history': 'linux_collection_history',
            'linux_apt_history': 'linux_apt_history',
            'linux_mounts': 'linux_mounts',
            'linux_debian_packages': 'linux_debian_packages',
            'linux_rhel_packages': 'linux_rhel_packages',
            'linux_suse_packages': 'linux_suse_packages'
          };

          // ลองหาโดยใช้ mapping table
          const toolNameLower = analysis.tool_name.toLowerCase();
          let matchingKey = null;

          // หาจาก mapping table ก่อน
          if (toolMapping[toolNameLower]) {
            const mappedKey = toolMapping[toolNameLower];
            if (availableKeys.includes(mappedKey)) {
              matchingKey = mappedKey;
            }
          }

          // ถ้าไม่เจอจาก mapping ลองหาด้วยวิธีอื่น
          if (!matchingKey) {
            matchingKey = availableKeys.find(key => {
              const keyNormalized = key.replace(/_/g, ' ').toLowerCase();
              const toolNameNormalized = analysis.tool_name.replace(/\s+/g, ' ').toLowerCase();
              const keyUnderscored = key.toLowerCase();
              const toolNameUnderscored = analysis.tool_name.replace(/\s+/g, '_').toLowerCase();

              return (
                key.toLowerCase().includes(toolNameUnderscored) ||
                keyNormalized.includes(toolNameNormalized) ||
                keyUnderscored === toolNameUnderscored ||
                keyNormalized === toolNameNormalized ||
                key.toLowerCase() === toolNameUnderscored
              );
            });
          }

          if (matchingKey) {
            toolRawData = analysisResults[matchingKey];
          }
        }
      }

      console.log(`🔍 Tool: "${analysis.tool_name}", Raw Data Found:`, !!toolRawData, toolRawData ? `(${Array.isArray(toolRawData) ? toolRawData.length + ' items' : 'object'})` : '(none)');

      // Debug: แสดง available keys
      if (index === 0 && analysisResults) {
        console.log('📋 Available analysis result keys:', Object.keys(analysisResults));
      }

      // Debug: แสดงการจับคู่ที่ละเอียด
      const availableDataKeys = Object.keys(analysisResults || {}).filter(key =>
        key !== 'ai_analysis' &&
        key !== 'client_info' &&
        key !== 'high_risk_processes' &&
        key !== 'process_tree' &&
        key !== 'analysis_info'
      );

      console.log(`🔗 Matching for "${analysis.tool_name}":`, {
        toolName: analysis.tool_name,
        toolNameLower: analysis.tool_name.toLowerCase(),
        foundMatch: !!toolRawData,
        matchedKey: toolRawData ? 'found' : 'none',
        availableDataKeys: availableDataKeys
      });

      if (!toolRawData && analysisResults && availableDataKeys.length > 0) {
        console.log(`❌ No match found for "${analysis.tool_name}". Available data keys:`, availableDataKeys);
      }

      return (
        <div key={index} className="tool-analysis-card">
          <div className="tool-header">
            <div className="tool-header-left">
              <h4>{analysis.tool_name}</h4>
              <span
                className="risk-badge"
                style={{ backgroundColor: getRiskLevelColor(analysis.risk_level) }}
              >
                {analysis.risk_level}
              </span>
            </div>

            {/* ปุ่ม download data */}
            <div className="tool-header-actions">
              {toolRawData ? (
                <>
                  <span className="data-count">
                    {Array.isArray(toolRawData) ? `${toolRawData.length} รายการ` : 'ข้อมูลพร้อมใช้งาน'}
                  </span>
                  <button
                    className="download-btn"
                    onClick={() => downloadData(toolRawData, clientId || selectedClient, analysis.tool_name)}
                    title={`ดาวน์โหลดข้อมูล ${analysis.tool_name}`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M12 15L8 11H11V3H13V11H16L12 15Z" fill="currentColor" />
                      <path d="M19 15V19C19 19.5523 18.5523 20 18 20H6C5.44772 20 5 19.5523 5 19V15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    Download
                  </button>
                </>
              ) : (
                <>
                  <span className="data-count no-data">
                    ไม่พบข้อมูล raw data
                  </span>
                  <button
                    className="download-btn disabled"
                    disabled
                    title={`ไม่พบข้อมูล raw data สำหรับ ${analysis.tool_name}`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M12 15L8 11H11V3H13V11H16L12 15Z" fill="currentColor" />
                      <path d="M19 15V19C19 19.5523 18.5523 20 18 20H6C5.44772 20 5 19.5523 5 19V15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    No Data
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="tool-content">
            <div className="analysis-section">
              <h5>สิ่งผิดปกติที่พบ:</h5>
              <ul>
                {analysis.anomalies?.map((anomaly, i) => (
                  <li key={i}>{anomaly}</li>
                )) || <li>ไม่พบสิ่งผิดปกติ</li>}
              </ul>
            </div>

            <div className="analysis-section">
              <h5>สัญญาณมัลแวร์:</h5>
              <ul>
                {analysis.malware_indicators?.map((indicator, i) => (
                  <li key={i}>{indicator}</li>
                )) || <li>ไม่พบสัญญาณมัลแวร์</li>}
              </ul>
            </div>

            <div className="analysis-section">
              <h5>คำอธิบาย:</h5>
              <p>{analysis.explanation}</p>
              {/* แสดง raw JSON หรือข้อความดิบ ถ้ามี */}
              {analysis.explanation && (
                <pre style={{ background: '#f8f9fa', color: '#333', padding: 10, borderRadius: 6, marginTop: 8, fontSize: '0.95em', overflowX: 'auto' }}>{analysis.explanation}</pre>
              )}
            </div>

            <div className="confidence">
              <span>ความเชื่อมั่น: {(analysis.confidence * 100).toFixed(1)}%</span>
            </div>
          </div>
        </div>
      );
    });
  };

  const renderFinalSummary = (finalSummary) => {
    if (!finalSummary) {
      return <p>ไม่มีข้อมูลสรุปผล</p>;
    }

    return (
      <div className="final-summary-card">
        <div className="summary-header">
          <h3>สรุปผลการวิเคราะห์</h3>
          <span
            className="overall-risk-badge"
            style={{ backgroundColor: getRiskLevelColor(finalSummary.overall_risk) }}
          >
            {finalSummary.overall_risk}
          </span>
        </div>

        <div className="summary-content">
          <div className="summary-section">
            <h4>สิ่งที่พบสำคัญ:</h4>
            <ul>
              {finalSummary.key_findings?.map((finding, i) => (
                <li key={i}>{finding}</li>
              )) || <li>ไม่มีข้อมูล</li>}
            </ul>
          </div>

          <div className="summary-section">
            <h4>ภัยคุกคามที่พบ:</h4>
            <ul>
              {finalSummary.security_threats?.map((threat, i) => (
                <li key={i}>{threat}</li>
              )) || <li>ไม่พบภัยคุกคาม</li>}
            </ul>
          </div>

          <div className="summary-section">
            <h4>คำแนะนำ:</h4>
            <ul>
              {finalSummary.recommendations?.map((rec, i) => (
                <li key={i}>{rec}</li>
              )) || <li>ไม่มีคำแนะนำ</li>}
            </ul>
          </div>

          <div className="summary-section">
            <h4>รายละเอียดทางเทคนิค:</h4>
            <p>{finalSummary.technical_details}</p>
          </div>

          <div className="summary-section">
            <h4>สรุป:</h4>
            <p>{finalSummary.summary}</p>
          </div>

          <div className="confidence">
            <span>ความเชื่อมั่น: {(finalSummary.confidence * 100).toFixed(1)}%</span>
          </div>
        </div>
      </div>
    );
  };

  // Dashboard View - Aggregate all key information from all tools
  const renderDashboardView = () => {
    // Keys that are not user-facing tool results
    const nonToolKeys = new Set([
      'ai_analysis', 'client_info', 'high_risk_processes', 'process_tree',
      'analysis_info', 'timeline', 'forensic_triage_download',
      'flow_id', 'hostname', 'client_hostname', 'selected_tools',
      'status', 'started_at', 'completed_at'
    ]);

    // Check if we have any analysis results
    const toolKeys = Object.keys(analysisResults || {}).filter(k => !nonToolKeys.has(k));
    const hasResults = toolKeys.length > 0;

    if (!hasResults) {
      return (
        <div style={{ padding: '40px', textAlign: 'center', color: '#6c757d' }}>
          <div style={{ fontSize: '60px', marginBottom: '15px' }}>📊</div>
          <h3>ไม่มีข้อมูลสำหรับ Dashboard</h3>
          <p>กรุณารันการวิเคราะห์ก่อนแสดง Dashboard</p>
        </div>
      );
    }

    // Normalize tool data: handles direct arrays, JSON strings, and MCP
    // response format ({content:[{text:"[...]"}]}). Mirrors extractToolData()
    // used by the tabs view, so counts here match what the tabs show.
    const normalize = (data) => {
      if (data == null) return [];
      if (Array.isArray(data)) return data;
      if (typeof data === 'string') {
        const trimmed = data.trim();
        if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && typeof parsed === 'object') return [parsed];
          } catch { /* ignore */ }
        }
        return [];
      }
      if (typeof data === 'object') {
        // MCP response: { content: [{ text: "...JSON..." }, ...] }
        if (Array.isArray(data.content)) {
          const items = [];
          data.content.forEach(c => {
            if (c && typeof c === 'object' && typeof c.text === 'string') {
              try {
                const parsed = JSON.parse(c.text);
                if (Array.isArray(parsed)) items.push(...parsed);
                else items.push(parsed);
              } catch {
                items.push({ raw_text: c.text });
              }
            } else if (c) {
              items.push(c);
            }
          });
          return items;
        }
        // Some tools return a single object
        return [data];
      }
      return [];
    };

    // Detect OS type (from client info or state)
    const osRaw = (clientOSType || '').toLowerCase();
    const isWindows = osRaw.includes('windows') || toolKeys.some(k =>
      ['pslist', 'netstat', 'scheduled_tasks', 'windows_sys_programs', 'startup_items',
       'amcache', 'bam', 'userassist', 'shimcache', 'prefetch', 'process_tracker',
       'windows_services', 'windows_recentdocs', 'windows_shellbags'].includes(k) ||
      k.startsWith('windows_eventlogs_')
    );
    const isLinux = osRaw.includes('linux') || toolKeys.some(k => k.startsWith('linux_'));

    // ── System info ──
    const sysHostname =
      genericClientInfo?.[0]?.DetailedInfo?.find(d => d.Param === 'Hostname')?.Value || hostname || '-';
    const sysOS =
      genericClientInfo?.[0]?.DetailedInfo?.find(d => d.Param === 'OS')?.Value ||
      clientOSType || (isWindows ? 'Windows' : (isLinux ? 'Linux' : '-'));

    // ── Normalized data per tool ──
    const data = {};
    toolKeys.forEach(k => { data[k] = normalize(analysisResults[k]); });

    // ── Windows metrics ──
    const winProcs = data.pslist?.length ? data.pslist : (data.process_tracker || []);
    const winSuspiciousProcs = winProcs.filter(p => {
      const cmd = String(p?.CommandLine || p?.Name || '').toLowerCase();
      return (
        (cmd.includes('powershell') && (cmd.includes(' -e ') || cmd.includes('-enc') || cmd.includes('encodedcommand') || cmd.includes('-nop') || cmd.includes('-w hidden'))) ||
        (cmd.includes('cmd.exe') && (cmd.includes('downloadstring') || cmd.includes('certutil') || cmd.includes('bitsadmin'))) ||
        cmd.includes('mshta.exe') ||
        cmd.includes('regsvr32') ||
        cmd.includes('rundll32.exe javascript') ||
        cmd.includes('wscript') || cmd.includes('cscript')
      );
    }).length;
    const winUnsignedProcs = winProcs.filter(p =>
      p?.Authenticode && p.Authenticode.Trusted && String(p.Authenticode.Trusted).toLowerCase() !== 'trusted'
    ).length;

    const winNet = data.netstat || [];
    const winListening = winNet.filter(n => String(n?.State || '').toUpperCase().startsWith('LISTEN')).length;
    const winEstablished = winNet.filter(n => String(n?.State || '').toUpperCase() === 'ESTABLISHED').length;

    const winTasks = data.scheduled_tasks || [];
    const winUntrustedTasks = winTasks.filter(t => {
      const trusted = t?.Trusted ?? t?.Authenticode?.Trusted;
      if (trusted === undefined || trusted === null) return false;
      return String(trusted).toLowerCase() !== 'trusted' && trusted !== true;
    }).length;

    const winPrograms = (data.windows_sys_programs || []).filter(p => p?.DisplayName);
    const winStartup = data.startup_items || [];

    const winExec = {
      amcache: (data.amcache || []).length,
      bam: (data.bam || []).length,
      userassist: (data.userassist || []).length,
      shimcache: (data.shimcache || []).length,
      prefetch: (data.prefetch || []).length,
    };
    const winExecTotal = Object.values(winExec).reduce((a, b) => a + b, 0);
    const winExecSources = Object.entries(winExec).filter(([, v]) => v > 0).length;

    // Windows Event Logs aggregate
    const winEventLogKeys = toolKeys.filter(k => k.startsWith('windows_eventlogs_'));
    const winEventLogs = winEventLogKeys.map(k => ({
      key: k,
      label: k.replace('windows_eventlogs_', '').replace(/_/g, ' '),
      count: (data[k] || []).length
    })).filter(x => x.count > 0);
    const winEventLogsTotal = winEventLogs.reduce((a, b) => a + b.count, 0);

    // ── Linux metrics ──
    const lxProcs = data.linux_pslist || [];
    const lxSuspiciousProcs = lxProcs.filter(p => {
      const cmd = String(p?.CommandLine || p?.Cmd || p?.Name || '').toLowerCase();
      return cmd.includes('nc -') || cmd.includes('ncat ') ||
             cmd.includes('/dev/tcp/') || cmd.includes('bash -i') ||
             cmd.includes('wget http') || cmd.includes('curl http') && cmd.includes('| sh');
    }).length;
    const lxRootProcs = lxProcs.filter(p =>
      p?.User === 'root' || p?.Username === 'root' || p?.user === 'root' || p?.Uid === 0 || p?.UID === 0
    ).length;

    const lxNet = data.linux_netstat_enriched || [];
    const lxListening = lxNet.filter(n => String(n?.State || '').toUpperCase() === 'LISTEN').length;
    const lxEstablished = lxNet.filter(n => String(n?.State || '').toUpperCase() === 'ESTABLISHED').length;

    const lxServices = data.linux_services || [];
    const lxRunningServices = lxServices.filter(s =>
      s?.Status === 'running' || s?.ActiveState === 'active' || s?.State === 'running'
    ).length;

    const lxPackages =
      (data.linux_debian_packages || []).length +
      (data.linux_rhel_packages || []).length +
      (data.linux_suse_packages || []).length;

    const lxMounts = data.linux_mounts || [];
    const lxRealDisks = lxMounts.filter(m => String(m?.Device || '').startsWith('/dev/')).length;

    const parseAptEntry = (d) => {
      try { return typeof d === 'string' ? JSON.parse(d) : d; } catch { return null; }
    };
    const lxApt = (data.linux_apt_history || []).map(parseAptEntry).filter(Boolean);
    const lxAptInstalls = lxApt.filter(e => e?.Event?.Install).length;
    const lxAptUpgrades = lxApt.filter(e => e?.Event?.Upgrade).length;
    const lxAptRemoves = lxApt.filter(e => e?.Event?.Remove || e?.Event?.Purge).length;

    // ── AI Analysis Summary ──
    const aiAnalysis = analysisResults.ai_analysis;
    const overallRisk = aiAnalysis?.final_summary?.overall_risk || 'UNKNOWN';
    const riskColors = {
      'HIGH': '#dc3545',
      'MEDIUM': '#ffc107',
      'LOW': '#28a745',
      'UNKNOWN': '#6c757d'
    };

    // Card helper – only render when at least one value is non-zero
    const Card = ({ color, icon, title, primaryValue, primaryLabel, badges, alert }) => (
      <div style={{
        background: 'white',
        borderRadius: '12px',
        padding: '20px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
        borderLeft: `4px solid ${color}`
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, color: '#495057', fontSize: '16px' }}>{icon} {title}</h3>
          <span style={{ fontSize: '28px', fontWeight: 'bold', color }}>{primaryValue}</span>
        </div>
        {primaryLabel && (
          <div style={{ fontSize: '12px', color: '#6c757d', marginBottom: badges ? '10px' : 0 }}>{primaryLabel}</div>
        )}
        {badges && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '12px', color: '#6c757d' }}>
            {badges.filter(Boolean).map((b, i) => (
              <span key={i}>{b}</span>
            ))}
          </div>
        )}
        {alert && (
          <div style={{ marginTop: '10px', padding: '8px 10px', background: '#ffebee', borderRadius: '6px', fontSize: '12px', color: '#c62828' }}>
            {alert}
          </div>
        )}
      </div>
    );

    // Cards to show (only when tool has data)
    const cards = [];
    if (isWindows || (!isLinux && winProcs.length > 0)) {
      // ── Windows Cards ──
      if (winProcs.length > 0) {
        const alerts = [];
        if (winSuspiciousProcs > 0) alerts.push(`⚠️ ${winSuspiciousProcs} suspicious command-line patterns`);
        cards.push(
          <Card key="win-procs" color="#667eea" icon="📋" title="Processes"
            primaryValue={winProcs.length} primaryLabel="Running processes"
            badges={[winUnsignedProcs > 0 ? `🔴 Unsigned: ${winUnsignedProcs}` : null]}
            alert={alerts.join(' • ') || null} />
        );
      }
      if (winNet.length > 0) {
        cards.push(
          <Card key="win-net" color="#4facfe" icon="🌐" title="Network"
            primaryValue={winNet.length} primaryLabel="Total connections"
            badges={[`🟢 Listen: ${winListening}`, `🔗 Established: ${winEstablished}`]} />
        );
      }
      if (winTasks.length > 0) {
        cards.push(
          <Card key="win-tasks" color="#fa709a" icon="⏰" title="Scheduled Tasks"
            primaryValue={winTasks.length} primaryLabel="Total tasks"
            alert={winUntrustedTasks > 0 ? `⚠️ ${winUntrustedTasks} untrusted task(s)` : null} />
        );
      }
      if (winStartup.length > 0) {
        cards.push(
          <Card key="win-startup" color="#f093fb" icon="🚀" title="Startup Items"
            primaryValue={winStartup.length} primaryLabel="Auto-start entries" />
        );
      }
      if (winPrograms.length > 0) {
        cards.push(
          <Card key="win-programs" color="#30cfd0" icon="📦" title="Installed Programs"
            primaryValue={winPrograms.length} primaryLabel="Programs with DisplayName" />
        );
      }
      if ((data.windows_services || []).length > 0) {
        const svcData = data.windows_services;
        const svcRunning = svcData.filter(s =>
          String(s?.State || s?.Status || '').toLowerCase() === 'running'
        ).length;
        cards.push(
          <Card key="win-services" color="#7c4dff" icon="⚙️" title="Windows Services"
            primaryValue={svcData.length} primaryLabel="Total services"
            badges={[svcRunning > 0 ? `🟢 Running: ${svcRunning}` : null]} />
        );
      }
      if ((data.windows_recentdocs || []).length > 0) {
        cards.push(
          <Card key="win-recentdocs" color="#ff6e40" icon="📂" title="Recent Documents"
            primaryValue={data.windows_recentdocs.length} primaryLabel="MRU entries" />
        );
      }
      if ((data.windows_shellbags || []).length > 0) {
        cards.push(
          <Card key="win-shellbags" color="#26a69a" icon="🗂️" title="Shell Bags"
            primaryValue={data.windows_shellbags.length} primaryLabel="Navigation history entries" />
        );
      }
      if (winExecTotal > 0) {
        cards.push(
          <Card key="win-exec" color="#ffa751" icon="🎯" title="Execution Evidence"
            primaryValue={winExecTotal} primaryLabel={`${winExecSources} source(s) collected`}
            badges={[
              winExec.amcache > 0 ? `Amcache: ${winExec.amcache}` : null,
              winExec.prefetch > 0 ? `Prefetch: ${winExec.prefetch}` : null,
              winExec.shimcache > 0 ? `ShimCache: ${winExec.shimcache}` : null,
              winExec.userassist > 0 ? `UserAssist: ${winExec.userassist}` : null,
              winExec.bam > 0 ? `BAM: ${winExec.bam}` : null,
            ]} />
        );
      }
      if (winEventLogsTotal > 0) {
        cards.push(
          <Card key="win-evtx" color="#ef5350" icon="📜" title="Event Log Findings"
            primaryValue={winEventLogsTotal} primaryLabel={`${winEventLogs.length} event source(s)`} />
        );
      }
    }

    if (isLinux || (!isWindows && lxProcs.length > 0)) {
      // ── Linux Cards ──
      if (lxProcs.length > 0) {
        cards.push(
          <Card key="lx-procs" color="#667eea" icon="📋" title="Processes"
            primaryValue={lxProcs.length} primaryLabel="Running processes"
            badges={[`👑 Root: ${lxRootProcs}`]}
            alert={lxSuspiciousProcs > 0 ? `⚠️ ${lxSuspiciousProcs} reverse-shell pattern(s)` : null} />
        );
      }
      if ((data.linux_users || []).length > 0) {
        cards.push(
          <Card key="lx-users" color="#f093fb" icon="👥" title="Users"
            primaryValue={(data.linux_users || []).length} primaryLabel="Total users"
            badges={[
              (data.linux_users_root || []).length > 0 ? `👑 Root: ${(data.linux_users_root || []).length}` : null,
              (data.linux_users_interactive || []).length > 0 ? `👤 Shell: ${(data.linux_users_interactive || []).length}` : null,
            ]} />
        );
      }
      if (lxNet.length > 0) {
        cards.push(
          <Card key="lx-net" color="#4facfe" icon="🌐" title="Network"
            primaryValue={lxNet.length} primaryLabel="Total connections"
            badges={[`🟢 Listen: ${lxListening}`, `🔗 Established: ${lxEstablished}`]} />
        );
      }
      if (lxServices.length > 0) {
        cards.push(
          <Card key="lx-svcs" color="#43e97b" icon="⚙️" title="Services"
            primaryValue={`${lxRunningServices}/${lxServices.length}`} primaryLabel="Running / Total" />
        );
      }
      const persistenceTotal = (data.linux_crontab || []).length + (data.linux_collection_autoruns || []).length;
      if (persistenceTotal > 0) {
        cards.push(
          <Card key="lx-persist" color="#fa709a" icon="🚀" title="Persistence"
            primaryValue={persistenceTotal} primaryLabel="Persistence entries"
            badges={[
              (data.linux_crontab || []).length > 0 ? `⏰ Crontab: ${(data.linux_crontab || []).length}` : null,
              (data.linux_collection_autoruns || []).length > 0 ? `🔧 Autoruns: ${(data.linux_collection_autoruns || []).length}` : null,
            ]} />
        );
      }
      if (lxPackages > 0) {
        cards.push(
          <Card key="lx-pkgs" color="#30cfd0" icon="📦" title="Packages"
            primaryValue={lxPackages} primaryLabel="Installed packages" />
        );
      }
    }

    // Fallback: no OS detected and no standard cards → show per-tool counts
    if (cards.length === 0) {
      toolKeys.forEach(k => {
        const count = (data[k] || []).length;
        if (count > 0) {
          cards.push(
            <Card key={`raw-${k}`} color="#667eea" icon="📊" title={k}
              primaryValue={count} primaryLabel="items" />
          );
        }
      });
    }

    return (
      <div style={{ padding: '20px', background: '#f8f9fa' }}>
        {/* Header - System Overview */}
        <div style={{
          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
          borderRadius: '16px',
          padding: '30px',
          marginBottom: '20px',
          color: 'white',
          boxShadow: '0 4px 20px rgba(102, 126, 234, 0.3)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '20px' }}>
            <div>
              <h1 style={{ margin: '0 0 10px 0', fontSize: '32px', fontWeight: 'bold' }}>
                🔍 Forensic Triage Dashboard
              </h1>
              <p style={{ margin: 0, opacity: 0.9, fontSize: '16px' }}>
                Client: <strong>{sysHostname}</strong> | OS: <strong>{sysOS}</strong> | Tools run: <strong>{toolKeys.length}</strong>
              </p>
            </div>
            {featureFlags.enable_ai_analysis && aiAnalysis && (
              <div style={{
                background: 'rgba(255,255,255,0.2)',
                borderRadius: '12px',
                padding: '15px 25px',
                backdropFilter: 'blur(10px)'
              }}>
                <div style={{ fontSize: '14px', opacity: 0.9, marginBottom: '5px' }}>Overall Risk Level</div>
                <div style={{
                  fontSize: '28px',
                  fontWeight: 'bold',
                  color: riskColors[overallRisk] || '#fff'
                }}>
                  {overallRisk}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Key Metrics Grid */}
        {cards.length > 0 ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '15px',
            marginBottom: '20px'
          }}>
            {cards}
          </div>
        ) : (
          <div style={{
            background: 'white', borderRadius: '12px', padding: '24px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)', textAlign: 'center', color: '#6c757d', marginBottom: '20px'
          }}>
            <div style={{ fontSize: '32px', marginBottom: '8px' }}>📭</div>
            <div>Analysis completed but no items were returned by the selected tools.</div>
          </div>
        )}

        {/* Two Column Layout for Detailed Info (Linux-only details) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '15px', marginBottom: '20px' }}>
          {/* APT History Summary (Linux) */}
          {(lxAptInstalls + lxAptUpgrades + lxAptRemoves) > 0 && (
            <div style={{
              background: 'white',
              borderRadius: '12px',
              padding: '20px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
            }}>
              <h3 style={{ margin: '0 0 15px 0', color: '#495057', fontSize: '16px' }}>📦 Package Activity</h3>
              <div style={{ display: 'flex', gap: '15px' }}>
                <div style={{ flex: 1, textAlign: 'center', padding: '15px', background: '#e8f5e9', borderRadius: '8px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{lxAptInstalls}</div>
                  <div style={{ fontSize: '12px', color: '#2e7d32' }}>Install</div>
                </div>
                <div style={{ flex: 1, textAlign: 'center', padding: '15px', background: '#e3f2fd', borderRadius: '8px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#17a2b8' }}>{lxAptUpgrades}</div>
                  <div style={{ fontSize: '12px', color: '#0277bd' }}>Upgrade</div>
                </div>
                <div style={{ flex: 1, textAlign: 'center', padding: '15px', background: '#ffebee', borderRadius: '8px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#dc3545' }}>{lxAptRemoves}</div>
                  <div style={{ fontSize: '12px', color: '#c62828' }}>Remove</div>
                </div>
              </div>
            </div>
          )}

          {/* Storage Summary (Linux) */}
          {lxMounts.length > 0 && (
            <div style={{
              background: 'white',
              borderRadius: '12px',
              padding: '20px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
            }}>
              <h3 style={{ margin: '0 0 15px 0', color: '#495057', fontSize: '16px' }}>💾 Storage</h3>
              <div style={{ display: 'flex', gap: '15px' }}>
                <div style={{ flex: 1, textAlign: 'center', padding: '15px', background: '#e8f5e9', borderRadius: '8px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#28a745' }}>{lxRealDisks}</div>
                  <div style={{ fontSize: '12px', color: '#2e7d32' }}>Real Disks</div>
                </div>
                <div style={{ flex: 1, textAlign: 'center', padding: '15px', background: '#f3e5f5', borderRadius: '8px' }}>
                  <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#7b1fa2' }}>{lxMounts.length}</div>
                  <div style={{ fontSize: '12px', color: '#6a1b9a' }}>Total Mounts</div>
                </div>
              </div>
            </div>
          )}

          {/* Event Log Breakdown (Windows) */}
          {winEventLogs.length > 0 && (
            <div style={{
              background: 'white', borderRadius: '12px', padding: '20px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
            }}>
              <h3 style={{ margin: '0 0 15px 0', color: '#495057', fontSize: '16px' }}>📜 Event Log Breakdown</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                {winEventLogs.slice(0, 8).map(e => (
                  <div key={e.key} style={{
                    display: 'flex', justifyContent: 'space-between',
                    padding: '8px 12px', background: '#f8f9fa', borderRadius: '6px'
                  }}>
                    <span style={{ color: '#495057', textTransform: 'capitalize' }}>{e.label}</span>
                    <strong style={{ color: '#ef5350' }}>{e.count}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* AI Analysis Summary */}
        {featureFlags.enable_ai_analysis && aiAnalysis && (
          <div style={{
            background: 'white',
            borderRadius: '12px',
            padding: '20px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
          }}>
            <h3 style={{ margin: '0 0 15px 0', color: '#495057', fontSize: '16px' }}>🤖 AI Analysis Summary</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '15px', marginBottom: '15px' }}>
              {aiAnalysis.tool_analysis?.map((analysis, idx) => (
                <div key={idx} style={{
                  padding: '15px',
                  background: '#f8f9fa',
                  borderRadius: '8px',
                  borderLeft: `4px solid ${riskColors[analysis.risk_level] || '#6c757d'}`
                }}>
                  <div style={{ fontWeight: 'bold', color: '#495057', marginBottom: '8px' }}>
                    {analysis.tool_name}
                  </div>
                  <div style={{ fontSize: '13px', color: '#6c757d' }}>
                    Risk: <strong style={{ color: riskColors[analysis.risk_level] }}>{analysis.risk_level}</strong>
                  </div>
                  {analysis.anomalies?.length > 0 && (
                    <div style={{ marginTop: '8px', fontSize: '12px', color: '#495057' }}>
                      {analysis.anomalies[0]}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {aiAnalysis.final_summary?.key_findings && (
              <div style={{ background: '#e3f2fd', padding: '15px', borderRadius: '8px', marginTop: '10px' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#1565c0' }}>Key Findings:</h4>
                <ul style={{ margin: 0, paddingLeft: '20px', fontSize: '13px', color: '#495057' }}>
                  {aiAnalysis.final_summary.key_findings.map((finding, idx) => (
                    <li key={idx}>{finding}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="triage-analysis">
      <div className="triage-header">
        <h1>{t('triage')}</h1>
        <p>{t('triageAnalysisDesc')}</p>
      </div>

      <div className="triage-container">
        {/* Input Section */}
        <div className="input-section">
          {/* Hostname Search Section */}
          {isFromImport ? (
            <div className="form-group">
              <label>Imported Client:</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', background: '#eef2ff', borderRadius: 10, border: '1px solid #c7d2fe' }}>
                <i className="fas fa-file-import" style={{ color: '#6366f1', fontSize: '1.2rem' }}></i>
                <div>
                  <strong style={{ color: '#1e293b' }}>{hostname || clientId}</strong>
                  <div style={{ fontSize: '0.85rem', color: '#6366f1', fontFamily: 'monospace' }}>{clientId}</div>
                </div>
                <button
                  onClick={() => { setIsFromImport(false); setClientId(''); setHostname(''); setHasSearchedClient(false); }}
                  style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '1rem' }}
                  title="Change client"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>
          ) : (
          <div className="form-group">
            <label htmlFor="hostname">{t('hostname')}:</label>
            <div className="hostname-search-group">
              {showAvailableClients && availableClients.length > 0 ? (
                <select
                  id="availableClients"
                  value={hostname}
                  onChange={e => {
                    const selectedHostname = e.target.value;
                    setHostname(selectedHostname);
                    // Clear previous results, date filters, and tool selections when switching hostname
                    setAnalysisResults(null);
                    setDateFilters({});
                    setSelectedTools([]);
                    setCustomParams({});
                    setEventLogFilters({});
                    setExpandedEvtxChannels(new Set());
                    setExpandedEvtxEventIds(new Set());
                    setEvtxEventIdPages({});
                    setToolPages({});
                    setCurrentPage(1);
                    setCrontabsCurrentPage(1);
                    setCronscriptsCurrentPage(1);
                    setError('');
                    setSuccessMessage('');
                    // Auto-search when a hostname is selected from dropdown
                    if (selectedHostname && selectedHostname.trim()) {
                      handleSearchClientByHostname(selectedHostname);
                    }
                  }}
                  disabled={isAnalyzing || isLoadingAvailableClients}
                  className="client-selector"
                  style={{ flex: 1 }}
                >
                  <option value="">--- Select Client ---</option>
                  {availableClients.map((client) => (
                    <option key={client.client_id || client} value={client.hostname || client}>
                      {client.hostname || client}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  id="hostname"
                  value={hostname}
                  onChange={(e) => setHostname(e.target.value)}
                  placeholder="ระบุ Hostname ที่ต้องการวิเคราะห์ (เช่น DESKTOP-ABC123)"
                  disabled={isAnalyzing || isSearchingClient}
                />
              )}
              {/* แสดงปุ่ม Search Client ID เมื่อไม่ได้ใช้ dropdown */}
              {!showAvailableClients && hostname && (
                <button
                  onClick={handleSearchClientByHostname}
                  disabled={isAnalyzing || isSearchingClient || !hostname.trim()}
                  className="search-client-btn"
                >
                  {isSearchingClient ? t('searching') : t('searchClient')}
                </button>
              )}

              <button
                onClick={handleListAvailableClients}
                disabled={isAnalyzing || isLoadingAvailableClients}
                className="search-client-btn"
                style={{ marginLeft: 8, display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ marginRight: 6 }}>
                  <circle cx="6" cy="7" r="3" fill="#fff" />
                  <circle cx="14" cy="7" r="3" fill="#fff" />
                  <rect x="2" y="13" width="12" height="3" rx="1.5" fill="#fff" />
                  <rect x="10" y="13" width="8" height="3" rx="1.5" fill="#fff" />
                </svg>
                {isLoadingAvailableClients ? t('loading') : 'Refresh Clients'}
              </button>
            </div>
            {/* แสดง Client ID เมื่อค้นหาเจอ */}
            {clientId && (
              <div style={{ marginTop: 8 }}>
                <label htmlFor="clientId" style={{ fontWeight: 600, color: '#333', marginBottom: 4, display: 'block' }}>Client ID:</label>
                <input
                  type="text"
                  id="clientId"
                  value={clientId}
                  readOnly
                  style={{ width: '100%', padding: '12px 15px', border: '2px solid #e1e5e9', borderRadius: 6, fontSize: '1em', background: '#f8f9fa', color: '#764ba2', fontWeight: 700, marginBottom: 0 }}
                />
              </div>
            )}

            {/* แสดงข้อมูล Client Info เพิ่มเติม - แสดงเฉพาะเมื่อมี genericClientInfo */}
            {console.log('🔍 Grid render - hasSearchedClient:', hasSearchedClient, 'isSearchingClient:', isSearchingClient, 'genericClientInfo:', genericClientInfo)}
            {!isSearchingClient && hasValidGenericClientInfo && (
              <div style={{ marginTop: 12, padding: '16px', background: 'linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%)', borderRadius: 8, border: '1px solid #dee2e6', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                <h4 style={{ margin: '0 0 16px 0', color: '#495057', fontSize: '1em', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="3" y="4" width="18" height="12" rx="2" stroke="#495057" strokeWidth="2" />
                    <path d="M7 8h10M7 12h6" stroke="#495057" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                  Client Information
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', fontSize: '0.9em' }}>
                  {/* ข้อมูลจาก Generic.Client.Info */}
                  {hasValidGenericClientInfo && (() => {
                    const firstItem = genericClientInfo[0];
                    if (!firstItem) return null;

                    // แปลง DetailedInfo array เป็น object
                    let detailedInfo = {};
                    if (firstItem.DetailedInfo && Array.isArray(firstItem.DetailedInfo)) {
                      firstItem.DetailedInfo.forEach(item => {
                        if (item.Param && item.Value !== undefined) {
                          detailedInfo[item.Param] = item.Value;
                        }
                      });
                    }

                    // ดึง Network Info (may be array of adapters or single object)
                    let networkInfo = null;
                    const rawNetInfo1 = (firstItem.WindowsInfo && firstItem.WindowsInfo['Network Info'])
                      || (firstItem.LinuxInfo && firstItem.LinuxInfo['Network Info'])
                      || (firstItem.LinuxInfo && firstItem.LinuxInfo.IPAddresses && { IPAddresses: firstItem.LinuxInfo.IPAddresses });
                    if (rawNetInfo1) {
                      if (Array.isArray(rawNetInfo1) && rawNetInfo1.length > 0) {
                        const virtualPrefixes = ['docker', 'br-', 'veth', 'lo', 'virbr'];
                        const physicalAdapters = rawNetInfo1.filter(a => {
                          const name = (a.Name || a.Caption || '').toLowerCase();
                          return !virtualPrefixes.some(p => name.startsWith(p));
                        });
                        const adapters = physicalAdapters.length > 0 ? physicalAdapters : rawNetInfo1;
                        networkInfo = {
                          IPAddresses: adapters.map(a => a.IPAddresses).filter(Boolean)
                            .flatMap(s => Array.isArray(s) ? s : String(s).split(/,\s*/))
                            .map(ip => ip.replace(/\/\d+$/, ''))
                            .filter(ip => ip && !ip.includes(':')).join(', '),
                        };
                      } else if (typeof rawNetInfo1 === 'object' && !Array.isArray(rawNetInfo1)) {
                        networkInfo = rawNetInfo1;
                      }
                    }
                    // Filter out IPv6 from IPAddresses (for single-object case)
                    if (networkInfo && networkInfo.IPAddresses && typeof networkInfo.IPAddresses === 'string') {
                      networkInfo = { ...networkInfo, IPAddresses: networkInfo.IPAddresses.split(/[,;]\s*/).map(ip => ip.replace(/\/\d+$/, '')).filter(ip => ip && !ip.includes(':')).join(', ') };
                    }

                    // สร้าง array ของข้อมูลที่จะแสดง
                    const fieldsToShow = [];

                    // จาก DetailedInfo
                    if (detailedInfo.Hostname) {
                      fieldsToShow.push({ key: 'Hostname', value: detailedInfo.Hostname, color: '#007bff', icon: 'server' });
                    }
                    if (detailedInfo.OS) {
                      fieldsToShow.push({ key: 'OS', value: detailedInfo.OS, color: '#28a745', icon: 'os' });
                    }
                    if (detailedInfo.Platform) {
                      fieldsToShow.push({ key: 'Platform', value: detailedInfo.Platform, color: '#6f42c1', icon: 'platform' });
                    }

                    // Linux specific fields
                    if (detailedInfo.OS && detailedInfo.OS.toLowerCase() === 'linux') {
                      if (detailedInfo.PlatformFamily) {
                        fieldsToShow.push({ key: 'Platform Family', value: detailedInfo.PlatformFamily, color: '#e83e8c', icon: 'info' });
                      }
                      if (detailedInfo.PlatformVersion) {
                        fieldsToShow.push({ key: 'Platform Version', value: detailedInfo.PlatformVersion, color: '#20c997', icon: 'info' });
                      }
                    }

                    if (detailedInfo.KernelVersion) {
                      fieldsToShow.push({ key: 'Kernel Version', value: detailedInfo.KernelVersion, color: '#17a2b8', icon: 'info' });
                    }
                    if (detailedInfo.ClientStart) {
                      fieldsToShow.push({
                        key: 'Client Start',
                        value: new Date(detailedInfo.ClientStart).toLocaleString(),
                        color: '#dc3545',
                        icon: 'time'
                      });
                    }
                    if (detailedInfo.LocalTZ) {
                      fieldsToShow.push({ key: 'Local TZ', value: detailedInfo.LocalTZ, color: '#6c757d', icon: 'info' });
                    }
                    if (detailedInfo.Architecture) {
                      fieldsToShow.push({ key: 'Architecture', value: detailedInfo.Architecture, color: '#fd7e14', icon: 'info' });
                    }

                    // จาก Network Info
                    if (networkInfo && networkInfo.IPAddresses) {
                      fieldsToShow.push({ key: 'IP Addresses', value: networkInfo.IPAddresses, color: '#20c997', icon: 'network' });
                    }

                    return fieldsToShow.map((field, idx) => {
                      let icon = null;
                      if (field.icon === 'server') {
                        icon = <path d="M12 2L2 7v10c0 5.55 3.84 9.74 9 11 5.16-1.26 9-5.45 9-11V7l-10-5z" stroke={field.color} strokeWidth="2" fill="none" />;
                      } else if (field.icon === 'os') {
                        icon = <><rect x="3" y="3" width="18" height="18" rx="2" stroke={field.color} strokeWidth="2" /><path d="M9 9h6v6H9z" fill={field.color} /></>;
                      } else if (field.icon === 'platform') {
                        icon = <><rect x="4" y="4" width="16" height="12" rx="1" stroke={field.color} strokeWidth="2" /><path d="M8 20h8" stroke={field.color} strokeWidth="2" strokeLinecap="round" /><path d="M12 16v4" stroke={field.color} strokeWidth="2" strokeLinecap="round" /></>;
                      } else if (field.icon === 'time') {
                        icon = <><circle cx="12" cy="12" r="10" stroke={field.color} strokeWidth="2" /><path d="M12 6v6l4 2" stroke={field.color} strokeWidth="2" strokeLinecap="round" /></>;
                      } else if (field.icon === 'network') {
                        icon = <><circle cx="12" cy="12" r="10" stroke={field.color} strokeWidth="2" /><path d="M8 12h8M12 8v8" stroke={field.color} strokeWidth="2" strokeLinecap="round" /></>;
                      } else {
                        icon = <circle cx="12" cy="12" r="10" stroke={field.color} strokeWidth="2" />;
                      }

                      return (
                        <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ marginTop: '2px', flexShrink: 0 }}>
                            {icon}
                          </svg>
                          <div>
                            <strong style={{ color: '#495057' }}>{field.key}:</strong>
                            <div style={{ color: field.color, marginTop: '2px', fontWeight: 500 }}>{field.value}</div>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            )}
            {showAvailableClients && !isLoadingAvailableClients && availableClients.length === 0 && (
              <div style={{ marginTop: 8, color: '#888' }}>{t('noAvailableClients')}</div>
            )}
          </div>
          )}

          {/* Tools Selection */}
          <div className="form-group">
            <label>{t('selectTools')}:</label>
            <div className="tools-selection">
              {/* Windows Tools Section */}
              <div className="tools-section">
                <h4 className="tools-section-header">Windows Analysis Tools</h4>
                <div className="tools-buttons">
                  <button
                    type="button"
                    onClick={handleSelectWindowsTools}
                    className="select-all-btn"
                    disabled={isAnalyzing || !clientId.trim() || (clientOSType && !clientOSType.toLowerCase().includes('windows'))}
                  >
                    Select All Windows Tools
                  </button>
                  <button
                    type="button"
                    onClick={handleDeselectWindowsTools}
                    className="deselect-all-btn"
                    disabled={isAnalyzing || !clientId.trim() || (clientOSType && !clientOSType.toLowerCase().includes('windows'))}
                  >
                    Deselect All Windows Tools
                  </button>
                </div>
                <div className="tools-grid">
                  {windowsTools.map((tool) => (
                    <div key={tool.id} className="tool-checkbox">
                      <input
                        type="checkbox"
                        id={tool.id}
                        checked={selectedTools.includes(tool.id)}
                        onChange={() => handleToolSelection(tool.id)}
                        disabled={isAnalyzing || !clientId.trim() || (clientOSType && !clientOSType.toLowerCase().includes('windows'))}
                      />
                      <label htmlFor={tool.id}>
                        <strong>{tool.name}</strong>
                        <span className="tool-info-tip" data-tooltip={tool.description}><i className="fas fa-info-circle"></i></span>
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {/* Windows Event Log Tools Section */}
              <div className="tools-section eventlog-tools-section">
                <h4 className="tools-section-header eventlog-header">📊 Windows Event Log Analysis</h4>
                <div className="tools-buttons">
                  <button
                    type="button"
                    onClick={handleSelectEventLogTools}
                    className="select-all-btn eventlog-btn"
                    disabled={isAnalyzing || !clientId.trim() || (clientOSType && !clientOSType.toLowerCase().includes('windows'))}
                  >
                    Select All Event Log Tools
                  </button>
                  <button
                    type="button"
                    onClick={handleDeselectEventLogTools}
                    className="deselect-all-btn eventlog-deselect-btn"
                    disabled={isAnalyzing || !clientId.trim() || (clientOSType && !clientOSType.toLowerCase().includes('windows'))}
                  >
                    Deselect All Event Log Tools
                  </button>
                </div>
                <div className="tools-grid">
                  {windowsEventLogTools.map((tool) => (
                    <div key={tool.id} className="tool-checkbox eventlog-tool">
                      <input
                        type="checkbox"
                        id={tool.id}
                        checked={selectedTools.includes(tool.id)}
                        onChange={() => handleToolSelection(tool.id)}
                        disabled={isAnalyzing || !clientId.trim() || (clientOSType && !clientOSType.toLowerCase().includes('windows'))}
                      />
                      <label htmlFor={tool.id}>
                        <strong>{tool.name}</strong>
                        <span className="tool-info-tip" data-tooltip={tool.description}><i className="fas fa-info-circle"></i></span>
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {/* Linux Tools Section */}
              <div className="tools-section linux-tools-section">
                <h4 className="tools-section-header linux-header">🐧 Linux Analysis Tools</h4>
                {clientOSType && (
                  <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>
                    Current OS: {clientOSType} {clientOSType.toLowerCase() === 'linux' ? '✅ (Linux tools enabled)' : '❌ (Linux tools disabled)'}
                  </div>
                )}
                <div className="tools-buttons">
                  <button
                    type="button"
                    onClick={handleSelectLinuxTools}
                    className="select-all-btn linux-btn"
                    disabled={isAnalyzing || !clientId.trim() || clientOSType.toLowerCase() !== 'linux'}
                  >
                    Select All Linux Tools
                  </button>
                </div>
                <div className="tools-grid">
                  {linuxTools.map((tool) => {
                    const isApplicable = isToolApplicable(tool.id);
                    return (
                      <div
                        key={tool.id}
                        className={`tool-checkbox linux-tool ${!isApplicable ? 'disabled-tool' : ''}`}
                        style={{ opacity: isApplicable ? 1 : 0.5, cursor: isApplicable ? 'pointer' : 'not-allowed' }}
                      >
                        <input
                          type="checkbox"
                          id={tool.id}
                          checked={selectedTools.includes(tool.id)}
                          onChange={() => handleToolSelection(tool.id)}
                          disabled={isAnalyzing || !clientId.trim() || clientOSType.toLowerCase() !== 'linux' || !isApplicable}
                        />
                        <label
                          htmlFor={tool.id}
                          style={{ cursor: isApplicable ? 'pointer' : 'not-allowed' }}
                        >
                          <strong>{tool.name}</strong>
                          <span className="tool-info-tip" data-tooltip={tool.description}><i className="fas fa-info-circle"></i></span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="tools-buttons">
                <button
                  type="button"
                  onClick={handleDeselectAllTools}
                  className="deselect-all-btn"
                  disabled={isAnalyzing}
                >
                  {t('deselectAllTools')}
                </button>
              </div>
              {selectedTools.length > 0 && (
                <div className="selected-tools-info">
                  {t('selected')}: {selectedTools.length} tools
                </div>
              )}
            </div>
          </div>

          {/* Date Filters Section - แสดงเมื่อเลือก tools ที่รองรับ date filtering */}
          {selectedTools.some(toolId => toolsWithDateSupport.some(tool => tool.id === toolId)) && (
            <div className="form-group">
              <label>📅 Date Filters (Optional):</label>
              <div className="date-filters-section">
                <p className="date-filters-desc">
                  กำหนดช่วงเวลาสำหรับ tools ที่รองรับการกรองตามวันที่
                </p>

                {(() => {
                  const selectedToolsWithDateSupport = selectedTools.filter(toolId =>
                    toolsWithDateSupport.some(tool => tool.id === toolId)
                  );

                  // แยก tools ตาม date parameter types
                  const evtxTools = selectedToolsWithDateSupport.filter(toolId => {
                    const tool = toolsWithDateSupport.find(t => t.id === toolId);
                    return tool && tool.dateParams.includes('StartDate');
                  });

                  const dateAfterBeforeTools = selectedToolsWithDateSupport.filter(toolId => {
                    const tool = toolsWithDateSupport.find(t => t.id === toolId);
                    return tool && tool.dateParams.includes('DateAfter');
                  });

                  return (
                    <>
                      {/* Merged Event Log Date Range - shared across all date-supporting tools */}
                      {(evtxTools.length > 0 || dateAfterBeforeTools.length > 0) && (
                        <div className="date-filter-tool">
                          <h5>🔧 Event Log Date Range ({evtxTools.length + dateAfterBeforeTools.length} tool{evtxTools.length + dateAfterBeforeTools.length > 1 ? 's' : ''})</h5>
                          <div className="selected-tools-list">
                            <p>Applied to: {[...evtxTools, ...dateAfterBeforeTools].map(toolId => {
                              const tool = toolsWithDateSupport.find(t => t.id === toolId);
                              return tool ? tool.name : toolId;
                            }).join(', ')}</p>
                          </div>
                          <div className="date-inputs-row">
                            <div className="date-input-group">
                              <label htmlFor="shared_start_date">📅 Start Date: {(selectedTools.includes('windows_eventlogs_evtx') || selectedTools.includes('windows_eventlogs_evtxhunter')) && <span style={{ color: '#ef4444' }}>*</span>}</label>
                              <input
                                type="datetime-local"
                                id="shared_start_date"
                                value={dateFilters['shared_startdate_enddate']?.['StartDate'] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  // อัปเดต evtx tools (StartDate)
                                  evtxTools.forEach(toolId => {
                                    handleDateFilterChange(toolId, 'StartDate', val);
                                  });
                                  handleDateFilterChange('shared_startdate_enddate', 'StartDate', val);
                                  // อัปเดต dateAfterBefore tools (DateAfter)
                                  dateAfterBeforeTools.forEach(toolId => {
                                    handleDateFilterChange(toolId, 'DateAfter', val);
                                  });
                                  handleDateFilterChange('shared_dateafter_datebefore', 'DateAfter', val);
                                }}
                                disabled={isAnalyzing}
                                className="date-input"
                                required={selectedTools.includes('windows_eventlogs_evtx') || selectedTools.includes('windows_eventlogs_evtxhunter')}
                              />
                            </div>
                            <div className="date-input-group">
                              <label htmlFor="shared_end_date">📅 End Date: {(selectedTools.includes('windows_eventlogs_evtx') || selectedTools.includes('windows_eventlogs_evtxhunter')) && <span style={{ color: '#ef4444' }}>*</span>}</label>
                              <input
                                type="datetime-local"
                                id="shared_end_date"
                                value={dateFilters['shared_startdate_enddate']?.['EndDate'] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  // อัปเดต evtx tools (EndDate)
                                  evtxTools.forEach(toolId => {
                                    handleDateFilterChange(toolId, 'EndDate', val);
                                  });
                                  handleDateFilterChange('shared_startdate_enddate', 'EndDate', val);
                                  // อัปเดต dateAfterBefore tools (DateBefore)
                                  dateAfterBeforeTools.forEach(toolId => {
                                    handleDateFilterChange(toolId, 'DateBefore', val);
                                  });
                                  handleDateFilterChange('shared_dateafter_datebefore', 'DateBefore', val);
                                }}
                                disabled={isAnalyzing}
                                className="date-input"
                                required={selectedTools.includes('windows_eventlogs_evtx') || selectedTools.includes('windows_eventlogs_evtxhunter')}
                              />
                            </div>
                          </div>
                          {(dateFilters['shared_startdate_enddate']?.['StartDate'] ||
                            dateFilters['shared_startdate_enddate']?.['EndDate']) && (
                              <div className="active-filters-indicator">
                                ✅ Date filters applied to {evtxTools.length + dateAfterBeforeTools.length} tool{evtxTools.length + dateAfterBeforeTools.length > 1 ? 's' : ''}
                              </div>
                            )}
                        </div>
                      )}

                      {/* Custom Parameters Section - EVTX */}
                      {selectedTools.includes('windows_eventlogs_evtx') && (
                        <div className="date-filter-tool">
                          <h5>🔍 Event Log Files - Custom Parameters</h5>
                          <div className="custom-params-grid">
                            <div className="param-input-group">
                              <label htmlFor="evtx_channelregex">📺 Channels: <span style={{ color: '#dc3545' }}>*</span></label>
                              <input
                                type="text"
                                id="evtx_channelregex"
                                placeholder="e.g., Security, System, Application"
                                value={customParams['windows_eventlogs_evtx']?.['_ChannelRegexDisplay'] || ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  handleCustomParamChange('windows_eventlogs_evtx', '_ChannelRegexDisplay', raw);
                                  const channels = raw.split(',').map(s => s.trim()).filter(Boolean);
                                  const regex = channels.length > 0 ? `^(${channels.join('|')})$` : '';
                                  handleCustomParamChange('windows_eventlogs_evtx', 'ChannelRegex', regex);
                                }}
                                disabled={isAnalyzing}
                                className="text-input"
                                required
                              />
                              <small>
                                <strong style={{ color: '#dc3545' }}>(บังคับ)</strong> คั่นด้วย , เช่น Security, System, Application
                              </small>
                            </div>

                            <div className="param-input-group">
                              <label htmlFor="evtx_idregex">🔢 Event IDs:</label>
                              <input
                                type="text"
                                id="evtx_idregex"
                                placeholder="e.g., 4624, 4625, 4648"
                                value={customParams['windows_eventlogs_evtx']?.['_IDRegexDisplay'] || ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  handleCustomParamChange('windows_eventlogs_evtx', '_IDRegexDisplay', raw);
                                  const ids = raw.split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
                                  const regex = ids.length > 0 ? `^(${ids.join('|')})$` : '';
                                  handleCustomParamChange('windows_eventlogs_evtx', 'IDRegex', regex);
                                }}
                                disabled={isAnalyzing}
                                className="text-input"
                              />
                              <small>คั่นด้วย , เช่น 4624, 4625 (Logon, Failed Logon)</small>
                            </div>
                          </div>
                          {Object.keys(customParams['windows_eventlogs_evtx'] || {}).some(key => customParams['windows_eventlogs_evtx'][key]) && (
                            <div className="active-filters-indicator">
                              ✅ Custom parameters configured
                            </div>
                          )}
                        </div>
                      )}


                      {/* Custom Parameters Section - EvtxHunter */}
                      {selectedTools.includes('windows_eventlogs_evtxhunter') && (
                        <div className="date-filter-tool">
                          <h5>🔍 Event Log Hunter - Custom Parameters</h5>
                          <div className="custom-params-grid">
                            <div className="param-input-group">
                              <label htmlFor="evtxhunter_iocregex">🎯 IOC Regex: <span style={{ color: '#dc3545' }}>*</span></label>
                              <input
                                type="text"
                                id="evtxhunter_iocregex"
                                placeholder="e.g., malware\.exe|suspicious\.dll"
                                value={customParams['windows_eventlogs_evtxhunter']?.['IocRegex'] || ''}
                                onChange={(e) => handleCustomParamChange('windows_eventlogs_evtxhunter', 'IocRegex', e.target.value)}
                                disabled={isAnalyzing}
                                className="text-input"
                                required
                              />
                              <small><strong style={{ color: '#dc3545' }}>(บังคับ)</strong> Regex pattern to search for IOCs in event logs</small>
                            </div>

                            <div className="param-input-group">
                              <label htmlFor="evtxhunter_idregex">🔢 Event IDs:</label>
                              <input
                                type="text"
                                id="evtxhunter_idregex"
                                placeholder="e.g., 4624, 4625, 4648"
                                value={customParams['windows_eventlogs_evtxhunter']?.['_IdRegexDisplay'] || ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  handleCustomParamChange('windows_eventlogs_evtxhunter', '_IdRegexDisplay', raw);
                                  const ids = raw.split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
                                  const regex = ids.length > 0 ? `^(${ids.join('|')})$` : '';
                                  handleCustomParamChange('windows_eventlogs_evtxhunter', 'IdRegex', regex);
                                }}
                                disabled={isAnalyzing}
                                className="text-input"
                              />
                              <small>คั่นด้วย , เช่น 4624, 4625, 4648</small>
                            </div>

                            <div className="param-input-group">
                              <label htmlFor="evtxhunter_evtxglob">📁 Event Log Path:</label>
                              <input
                                type="text"
                                id="evtxhunter_evtxglob"
                                placeholder="Default: %SystemRoot%\System32\Winevt\Logs\*.evtx"
                                value={customParams['windows_eventlogs_evtxhunter']?.['EvtxGlob'] || ''}
                                onChange={(e) => handleCustomParamChange('windows_eventlogs_evtxhunter', 'EvtxGlob', e.target.value)}
                                disabled={isAnalyzing}
                                className="text-input"
                              />
                              <small>Glob pattern of event logs to target</small>
                            </div>

                            <div className="param-input-group">
                              <label htmlFor="evtxhunter_channelregex">📺 Channels:</label>
                              <input
                                type="text"
                                id="evtxhunter_channelregex"
                                placeholder="e.g., Security, System"
                                value={customParams['windows_eventlogs_evtxhunter']?.['_ChannelRegexDisplay'] || ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  handleCustomParamChange('windows_eventlogs_evtxhunter', '_ChannelRegexDisplay', raw);
                                  const channels = raw.split(',').map(s => s.trim()).filter(Boolean);
                                  const regex = channels.length > 0 ? `^(${channels.join('|')})$` : '';
                                  handleCustomParamChange('windows_eventlogs_evtxhunter', 'ChannelRegex', regex);
                                }}
                                disabled={isAnalyzing}
                                className="text-input"
                              />
                              <small>คั่นด้วย , เช่น Security, System</small>
                            </div>

                            <div className="param-input-group">
                              <label htmlFor="evtxhunter_providerregex">🏢 Provider Regex:</label>
                              <input
                                type="text"
                                id="evtxhunter_providerregex"
                                placeholder="e.g., Microsoft-Windows-.*"
                                value={customParams['windows_eventlogs_evtxhunter']?.['ProviderRegex'] || ''}
                                onChange={(e) => handleCustomParamChange('windows_eventlogs_evtxhunter', 'ProviderRegex', e.target.value)}
                                disabled={isAnalyzing}
                                className="text-input"
                              />
                              <small>Filter by provider name</small>
                            </div>
                          </div>
                          {Object.keys(customParams['windows_eventlogs_evtxhunter'] || {}).some(key => customParams['windows_eventlogs_evtxhunter'][key]) && (
                            <div className="active-filters-indicator">
                              ✅ Custom parameters configured
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          <div className="button-group">
            <button
              onClick={handleAnalyze}
              disabled={isAnalyzing || !clientId.trim() || selectedTools.length === 0}
              className="analyze-btn"
            >
              {isAnalyzing ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ animation: 'spin 1s linear infinite' }}>
                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="none" strokeDasharray="31.416" strokeDashoffset="31.416">
                      <animate attributeName="stroke-dasharray" dur="2s" values="0 31.416;15.708 15.708;0 31.416" repeatCount="indefinite" />
                      <animate attributeName="stroke-dashoffset" dur="2s" values="0;-15.708;-31.416" repeatCount="indefinite" />
                    </circle>
                  </svg>
                  {t('analyzing')}
                </>
              ) : (
                t('startAnalysis')
              )}
            </button>
            {isAnalyzing && (
              <button
                onClick={handleStop}
                className="stop-btn"
                title={t('stopAnalysis')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect x="6" y="6" width="12" height="12" fill="currentColor" />
                </svg>
                {t('stopAnalysis')}
              </button>
            )}
          </div>

          {error && (
            <div className="error-message">
              <p>{error}</p>
            </div>
          )}

          {successMessage && (
            <div className="success-message">
              <p>{successMessage}</p>
            </div>
          )}
        </div>

        {/* Forensic Triage Progress Bars */}
        <div className="forensic-progress-section" style={{ marginTop: '20px', marginBottom: '20px' }}>
          <ForensicTriageProgressContainer apiBaseUrl={API_BASE_URL} />
        </div>

        {/* Analyzed Client Section — show up to 3 latest analyses for the selected client */}
        {clientId && analyzedClients.some(c => c.client_id === clientId) && (() => {
          const clientEntries = analyzedClients.filter(c => c.client_id === clientId);
          return (
            <div className="analyzed-clients-section">
              <h3>
                {t('analyzedClients')}
                {clientEntries.length > 1 && (
                  <span style={{ fontSize: '0.75em', color: '#64748b', fontWeight: '400', marginLeft: '8px' }}>
                    ({clientEntries.length} records)
                  </span>
                )}
              </h3>
              <div className="clients-list">
                {clientEntries.map((clientData, idx) => (
                  <div className="client-item" key={clientData.analysis_id || idx}>
                    <div className="client-item-header">
                      <span className="client-id">
                        {clientData.hostname ? `${clientData.hostname} (${clientId})` : clientId}
                      </span>
                      <span className="client-status">
                        {idx === 0 ? 'Latest' : `#${idx + 1}`}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b', padding: '4px 0' }}>
                      {clientData.analyzed_at && (
                        <span>
                          <i className="fas fa-clock" style={{ marginRight: '4px' }}></i>
                          {new Date(clientData.analyzed_at).toLocaleString('th-TH', {
                            year: 'numeric', month: 'short', day: 'numeric',
                            hour: '2-digit', minute: '2-digit'
                          })}
                        </span>
                      )}
                      {clientData.tools_count > 0 && (
                        <span style={{ marginLeft: '12px' }}>
                          <i className="fas fa-tools" style={{ marginRight: '4px' }}></i>
                          {clientData.tools_count} tools
                        </span>
                      )}
                      {clientData.os_type && (
                        <span style={{ marginLeft: '12px' }}>
                          <i className="fas fa-desktop" style={{ marginRight: '4px' }}></i>
                          {clientData.os_type}
                        </span>
                      )}
                    </div>
                    <div className="client-actions">
                      <button
                        onClick={() => handleLoadResults(clientId, clientData.analysis_id)}
                        className="load-btn"
                      >
                        {t('loadResults')}
                      </button>
                      <button
                        onClick={() => handleDeleteResults(clientId)}
                        className="delete-btn"
                      >
                        {t('deleteResults')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Results Section */}
        {console.log('Rendering results section, analysisResults:', analysisResults)}
        {(analysisResults || hasSearchedClient) && (
          <div className="results-section">
            <div className="results-header">
              <div>
                <h2>{t('analysisResults')}</h2>
                <span className="client-info">{t('clientId')}: {selectedClient}</span>
              </div>
              {/* Save to Case button - Temporarily hidden
              <button
                onClick={handleOpenSaveToCaseDialog}
                className="save-to-case-btn"
                style={{
                  padding: '12px 24px',
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '15px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 4px 12px rgba(102, 126, 234, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.transform = 'translateY(-2px)';
                  e.currentTarget.style.boxShadow = '0 6px 20px rgba(102, 126, 234, 0.4)';
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(102, 126, 234, 0.3)';
                }}
              >
                <span>💾</span>
                Save to Case
              </button>
              */}
            </div>

            {/* Tab Navigation */}
            {analysisResults && (
              <div className="tabs-container">
                <div className="tabs-navigation">
                  {/* Overview Tab - ซ่อนเมื่อเลือก Process Tracker หรือไม่มี AI Analysis */}
                  {analysisResults && !selectedTools.includes('process_tracker') &&
                    featureFlags.enable_ai_analysis && analysisResults.ai_analysis && (
                    <button
                      className={`tab-button ${activeTab === 'overview' ? 'active' : ''}`}
                      onClick={() => setActiveTab('overview')}
                    >
                      📊 Overview
                    </button>
                  )}

                  {/* Client Info Tab - แสดงเมื่อมีการค้นหา client */}
                  {hasSearchedClient && (
                    <button
                      className={`tab-button ${activeTab === 'clientInfo' ? 'active' : ''}`}
                      onClick={() => setActiveTab('clientInfo')}
                    >
                      💻 Client Info
                    </button>
                  )}

                  {/* Activity Timeline Tab - แสดงเมื่อมีผลลัพธ์การวิเคราะห์และมี timeline data */}
                  {analysisResults && analysisResults.timeline &&
                    ((analysisResults.timeline.events && analysisResults.timeline.events.length > 0) ||
                      (Array.isArray(analysisResults.timeline) && analysisResults.timeline.length > 0)) && (
                      <button
                        className={`tab-button ${activeTab === 'activityTimeline' ? 'active' : ''}`}
                        onClick={() => setActiveTab('activityTimeline')}
                      >
                        📊 Activity Timeline
                      </button>
                    )}

                  {/* Tool Result Tabs - สร้าง tab สำหรับแต่ละ tool ที่มีข้อมูล */}
                  {analysisResults && Object.keys(analysisResults).map((toolName) => {
                    // กรองเฉพาะ tool results (ไม่รวม metadata)
                    const excludedKeys = ['ai_analysis', 'client_info', 'high_risk_processes',
                      'process_tree', 'analysis_info', 'timeline'];

                    if (excludedKeys.includes(toolName)) return null;

                    const toolData = analysisResults[toolName];

                    // แสดง Installed Programs tab เมื่อมีการค้นหา client (แสดงตลอดเวลา)
                    // แสดง tabs อื่นๆ เฉพาะเมื่อ tool นั้นถูกเลือกอยู่ในปัจจุบัน
                    if (toolName === 'windows_sys_programs') {
                      // แสดง Installed Programs เมื่อมีการค้นหา client แล้ว
                      // ยังคงแสดงแม้จะรัน analysis tools อื่นๆ
                      if (!hasSearchedClient || !toolData) return null;
                    } else {
                      // tabs อื่นๆ แสดงเมื่อมีข้อมูลผลลัพธ์ของ tool นั้น
                      if (!toolData || !analysisResults) return null;
                    }

                    // Helper function to count items (same logic as extractToolData)
                    const countItems = (data, toolName) => {
                      if (Array.isArray(data)) {
                        // For installed programs, filter out items without DisplayName
                        if (toolName === 'windows_sys_programs') {
                          return data.filter(prog => prog.DisplayName).length;
                        }
                        return data.length;
                      }

                      if (data && typeof data === 'object' && data.content) {
                        if (Array.isArray(data.content)) {
                          let count = 0;
                          data.content.forEach((contentItem) => {
                            if (contentItem && typeof contentItem === 'object' && contentItem.text) {
                              try {
                                const text = contentItem.text;
                                if (typeof text === 'string') {
                                  const parsed = JSON.parse(text);
                                  if (Array.isArray(parsed)) {
                                    // For installed programs, filter out items without DisplayName
                                    if (toolName === 'windows_sys_programs') {
                                      count += parsed.filter(prog => prog.DisplayName).length;
                                    } else {
                                      count += parsed.length;
                                    }
                                  } else {
                                    // For installed programs, check if item has DisplayName
                                    if (toolName === 'windows_sys_programs') {
                                      if (parsed.DisplayName) {
                                        count += 1;
                                      }
                                    } else {
                                      count += 1;
                                    }
                                  }
                                } else {
                                  count += 1;
                                }
                              } catch (e) {
                                count += 1;
                              }
                            } else if (contentItem) {
                              count += 1;
                            }
                          });
                          return count > 0 ? count : null;
                        } else {
                          return 1;
                        }
                      }

                      if (data && typeof data === 'object') {
                        return 1;
                      }

                      return null;
                    };

                    const itemCount = countItems(toolData, toolName) || '✓';

                    return (
                      <button
                        key={toolName}
                        className={`tab-button ${activeTab === toolName ? 'active' : ''}`}
                        onClick={() => setActiveTab(toolName)}
                      >
                        {getToolIcon(toolName)} {getToolDisplayName(toolName)}
                        {itemCount && <span className="tab-count">({itemCount})</span>}
                      </button>
                    );
                  })}
                </div>

                {/* Tab Content */}
                <div className="tab-content">
                  {/* Overview Tab Content */}
                  {activeTab === 'overview' && analysisResults && (
                    <div className="tab-panel">
                      {/* Forensic Triage Download Section */}
                      {analysisResults.forensic_triage_download && (() => {
                        let downloadData = analysisResults.forensic_triage_download;
                        if (typeof downloadData === 'string') {
                          try {
                            downloadData = JSON.parse(downloadData);
                          } catch (e) {
                            console.error('Failed to parse download data:', e);
                          }
                        }
                        let packInfo = downloadData;
                        if (Array.isArray(downloadData) && downloadData.length > 0) {
                          packInfo = downloadData[0];
                        }
                        const vfsPath = packInfo?.vfs_path || packInfo?.VFSPath || packInfo?.vfsPath;
                        const size = packInfo?.size || packInfo?.Size || packInfo?.file_size;

                        return (
                          <div className="forensic-download-section" style={{
                            backgroundColor: '#f0f7ff',
                            border: '2px solid #4a90e2',
                            borderRadius: '8px',
                            padding: '20px',
                            marginBottom: '20px'
                          }}>
                            <h3 style={{ color: '#2c5aa0', marginBottom: '15px' }}>
                              📦 Forensic Triage Collection Download Ready
                            </h3>
                            {vfsPath && (
                              <div style={{ marginBottom: '15px' }}>
                                <p style={{ marginBottom: '10px', color: '#333', fontWeight: 'bold' }}>
                                  Download Pack Location:
                                </p>
                                <div style={{
                                  backgroundColor: '#f8f9fa',
                                  padding: '12px',
                                  borderRadius: '6px',
                                  border: '1px solid #4a90e2',
                                  fontFamily: 'monospace',
                                  fontSize: '13px',
                                  wordBreak: 'break-all'
                                }}>
                                  {vfsPath}
                                </div>
                                {size && (
                                  <p style={{ marginTop: '8px', color: '#666', fontSize: '13px' }}>
                                    Size: {(size / (1024 * 1024)).toFixed(2)} MB
                                  </p>
                                )}
                              </div>
                            )}
                            <p style={{ marginBottom: '15px', color: '#555', fontSize: '14px' }}>
                              To download: Access Velociraptor web UI → Navigate to VFS path above → Download ZIP file
                            </p>
                            <div style={{ display: 'flex', gap: '10px', marginTop: '15px' }}>
                              {vfsPath && (
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(vfsPath);
                                    alert('VFS path copied to clipboard!');
                                  }}
                                  style={{
                                    padding: '10px 20px',
                                    backgroundColor: '#4a90e2',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontSize: '14px',
                                    fontWeight: '600'
                                  }}
                                >
                                  📋 Copy VFS Path
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(JSON.stringify(downloadData, null, 2));
                                  alert('Full download information copied!');
                                }}
                                style={{
                                  padding: '10px 20px',
                                  backgroundColor: '#2c5aa0',
                                  color: 'white',
                                  border: 'none',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  fontSize: '14px',
                                  fontWeight: '600'
                                }}
                              >
                                📄 Copy Full Info
                              </button>
                            </div>
                            <details style={{ marginTop: '15px' }}>
                              <summary style={{ cursor: 'pointer', color: '#2c5aa0', fontWeight: 'bold' }}>
                                Show Raw Data
                              </summary>
                              <div style={{
                                backgroundColor: 'white',
                                padding: '15px',
                                borderRadius: '6px',
                                border: '1px solid #d0e4f7',
                                fontFamily: 'monospace',
                                fontSize: '12px',
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                marginTop: '10px'
                              }}>
                                {JSON.stringify(downloadData, null, 2)}
                              </div>
                            </details>
                          </div>
                        );
                      })()}

                      {/* Memory Acquisition Download Section */}
                      {(() => {
                        console.log('🔍🔍🔍 Checking memory_acquisition in analysisResults');
                        console.log('🔍 analysisResults:', analysisResults);
                        console.log('🔍 Has memory_acquisition?', !!analysisResults?.memory_acquisition);
                        if (analysisResults?.memory_acquisition) {
                          console.log('🔍 memory_acquisition object:', analysisResults.memory_acquisition);
                          console.log('🔍 Has content?', !!analysisResults.memory_acquisition.content);
                          console.log('🔍 Content length:', analysisResults.memory_acquisition.content?.length);
                        }
                        return null;
                      })()}
                      {analysisResults.memory_acquisition && analysisResults.memory_acquisition.content &&
                        analysisResults.memory_acquisition.content.length > 0 && (() => {
                          try {
                            console.log('🔍 Memory Acquisition Raw Data:', analysisResults.memory_acquisition);
                            console.log('🔍 Memory Acquisition Content:', analysisResults.memory_acquisition.content);

                            const memData = analysisResults.memory_acquisition.content[0];
                            console.log('🔍 First content item (memData):', memData);
                            console.log('🔍 memData.text type:', typeof memData?.text);

                            const dataObj = typeof memData?.text === 'string' ? JSON.parse(memData.text) : memData;
                            console.log('🔍 Parsed dataObj:', dataObj);

                            const resultArray = Array.isArray(dataObj) ? dataObj : [dataObj];
                            console.log('🔍 Result Array:', resultArray);

                            if (resultArray.length > 0) {
                              const result = resultArray[0];
                              console.log('🔍 First result item:', result);
                              const flowId = result.flow_id;
                              const upload = result.Upload;
                              console.log('🔍 Flow ID:', flowId);
                              console.log('🔍 Upload object:', upload);

                              if (flowId && upload) {
                                const vfsPath = `clients/${clientId}/collections/${flowId}/uploads/${upload.Path}`;

                                return (
                                  <div style={{
                                    backgroundColor: '#fff0f7',
                                    border: '2px solid #e24a90',
                                    borderRadius: '8px',
                                    padding: '20px',
                                    marginBottom: '20px'
                                  }}>
                                    <h3 style={{ color: '#a02c5a', marginBottom: '15px' }}>
                                      💾 Memory Dump Ready for Download
                                    </h3>

                                    <div style={{
                                      backgroundColor: '#ffe4e4',
                                      padding: '15px',
                                      borderRadius: '6px',
                                      marginBottom: '15px',
                                      border: '1px solid #ffb3b3'
                                    }}>
                                      <p style={{ fontWeight: 'bold', marginBottom: '10px', color: '#c00' }}>
                                        📁 File Information:
                                      </p>
                                      <table style={{ width: '100%', fontSize: '13px' }}>
                                        <tbody>
                                          <tr>
                                            <td style={{ padding: '5px', fontWeight: 'bold', width: '150px' }}>Stored Name:</td>
                                            <td style={{ padding: '5px', fontFamily: 'monospace' }}>{upload.StoredName}</td>
                                          </tr>
                                          <tr>
                                            <td style={{ padding: '5px', fontWeight: 'bold' }}>Size:</td>
                                            <td style={{ padding: '5px', fontFamily: 'monospace' }}>
                                              {(upload.Size / (1024 * 1024 * 1024)).toFixed(2)} GB ({upload.Size.toLocaleString()} bytes)
                                            </td>
                                          </tr>
                                          <tr>
                                            <td style={{ padding: '5px', fontWeight: 'bold' }}>SHA256:</td>
                                            <td style={{ padding: '5px', fontFamily: 'monospace', fontSize: '11px', wordBreak: 'break-all' }}>
                                              {upload.sha256}
                                            </td>
                                          </tr>
                                          <tr>
                                            <td style={{ padding: '5px', fontWeight: 'bold' }}>MD5:</td>
                                            <td style={{ padding: '5px', fontFamily: 'monospace' }}>{upload.md5}</td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>

                                    <div style={{
                                      backgroundColor: '#f8f9fa',
                                      padding: '15px',
                                      borderRadius: '6px',
                                      marginBottom: '15px',
                                      border: '1px solid #e24a90'
                                    }}>
                                      <p style={{ fontWeight: 'bold', marginBottom: '10px' }}>
                                        🗂️ VFS Path in Velociraptor:
                                      </p>
                                      <div style={{
                                        backgroundColor: 'white',
                                        padding: '12px',
                                        borderRadius: '4px',
                                        fontFamily: 'monospace',
                                        fontSize: '12px',
                                        wordBreak: 'break-all',
                                        border: '1px solid #ddd'
                                      }}>
                                        {vfsPath}
                                      </div>
                                    </div>

                                    <div style={{
                                      backgroundColor: '#fffbf0',
                                      padding: '15px',
                                      borderRadius: '6px',
                                      marginBottom: '15px',
                                      border: '1px solid #ffd966'
                                    }}>
                                      <p style={{ fontWeight: 'bold', marginBottom: '10px', color: '#996600' }}>
                                        📋 How to Download:
                                      </p>
                                      <ol style={{ marginLeft: '20px', lineHeight: '1.8' }}>
                                        <li>Open <strong>Velociraptor Web UI</strong></li>
                                        <li>Navigate to: <strong>Virtual Filesystem (VFS)</strong></li>
                                        <li>Browse to: <code style={{ backgroundColor: '#fff', padding: '2px 6px', borderRadius: '3px' }}>{vfsPath}</code></li>
                                        <li>Click the file <strong>{upload.StoredName}</strong></li>
                                        <li>Click the <strong>Download</strong> button</li>
                                      </ol>
                                      <p style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
                                        💡 <strong>Tip:</strong> Use the "Copy VFS Path" button below to quickly paste in Velociraptor's VFS browser
                                      </p>
                                    </div>

                                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                      <MemoryDownloadButton clientId={clientId} flowId={flowId} upload={upload} />

                                      <button
                                        onClick={() => {
                                          navigator.clipboard.writeText(vfsPath);
                                          alert('✓ VFS path copied to clipboard!\n\nPaste this in Velociraptor VFS browser.');
                                        }}
                                        style={{
                                          padding: '12px 24px',
                                          backgroundColor: '#e24a90',
                                          color: 'white',
                                          border: 'none',
                                          borderRadius: '6px',
                                          cursor: 'pointer',
                                          fontSize: '14px',
                                          fontWeight: '600',
                                          boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                                        }}
                                      >
                                        📋 Copy VFS Path
                                      </button>

                                      <button
                                        onClick={() => {
                                          const info = `Memory Dump Download Information\n${'='.repeat(50)}\n\nFile: ${upload.StoredName}\nSize: ${(upload.Size / (1024 * 1024 * 1024)).toFixed(2)} GB\nSHA256: ${upload.sha256}\nMD5: ${upload.md5}\n\nVFS Path:\n${vfsPath}\n\nClient ID: ${clientId}\nFlow ID: ${flowId}`;
                                          navigator.clipboard.writeText(info);
                                          alert('✓ Complete information copied to clipboard!');
                                        }}
                                        style={{
                                          padding: '12px 24px',
                                          backgroundColor: '#9b5678',
                                          color: 'white',
                                          border: 'none',
                                          borderRadius: '6px',
                                          cursor: 'pointer',
                                          fontSize: '14px',
                                          fontWeight: '600'
                                        }}
                                      >
                                        📄 Copy All Info
                                      </button>

                                      <button
                                        onClick={() => {
                                          navigator.clipboard.writeText(upload.sha256);
                                          alert('✓ SHA256 hash copied!');
                                        }}
                                        style={{
                                          padding: '12px 24px',
                                          backgroundColor: '#6c757d',
                                          color: 'white',
                                          border: 'none',
                                          borderRadius: '6px',
                                          cursor: 'pointer',
                                          fontSize: '14px',
                                          fontWeight: '600'
                                        }}
                                      >
                                        🔐 Copy SHA256
                                      </button>
                                    </div>
                                  </div>
                                );
                              }
                            }
                          } catch (e) {
                            console.error('Error parsing memory acquisition data:', e);
                            return null;
                          }
                          return null;
                        })()}

                      {/* Old memory_acquisition_download section - keep for other tools */}
                      {analysisResults.memory_acquisition_download && (() => {
                        let downloadData = analysisResults.memory_acquisition_download;

                        console.log('Memory download data:', downloadData);
                        console.log('Memory download data type:', typeof downloadData);

                        // Parse if it's a string
                        if (typeof downloadData === 'string') {
                          try {
                            downloadData = JSON.parse(downloadData);
                            console.log('Parsed download data:', downloadData);
                          } catch (e) {
                            console.error('Failed to parse download data:', e);
                          }
                        }

                        // Extract download pack info from array if needed
                        let packInfo = downloadData;
                        if (Array.isArray(downloadData) && downloadData.length > 0) {
                          packInfo = downloadData[0];
                          console.log('Extracted from array:', packInfo);
                        }

                        console.log('Pack info:', packInfo);
                        console.log('Pack info keys:', packInfo ? Object.keys(packInfo) : 'null');

                        const vfsPath = packInfo?.vfs_path || packInfo?.VFSPath || packInfo?.vfsPath;
                        const size = packInfo?.size || packInfo?.Size || packInfo?.file_size;

                        console.log('Extracted vfsPath:', vfsPath);
                        console.log('Extracted size:', size);
                        const password = packInfo?.password;

                        return (
                          <div className="forensic-download-section" style={{
                            backgroundColor: '#fff0f7',
                            border: '2px solid #e24a90',
                            borderRadius: '8px',
                            padding: '20px',
                            marginBottom: '20px'
                          }}>
                            <h3 style={{ color: '#a02c5a', marginBottom: '15px' }}>
                              💾 Memory Acquisition Download {vfsPath ? 'Ready' : '(Debug Mode)'}
                            </h3>

                            {/* Debug info - remove after fixing */}
                            {!vfsPath && (
                              <div style={{ backgroundColor: '#ffe4e4', padding: '10px', marginBottom: '15px', borderRadius: '4px' }}>
                                <p style={{ fontWeight: 'bold', color: '#c00' }}>DEBUG INFO:</p>
                                <p style={{ fontSize: '12px', fontFamily: 'monospace' }}>
                                  Download data type: {typeof downloadData}<br />
                                  Pack info keys: {packInfo ? JSON.stringify(Object.keys(packInfo)) : 'null'}<br />
                                  vfs_path: {packInfo?.vfs_path || 'undefined'}<br />
                                  file_size: {packInfo?.file_size || 'undefined'}
                                </p>
                              </div>
                            )}

                            {vfsPath && (
                              <div style={{ marginBottom: '15px' }}>
                                <p style={{ marginBottom: '10px', color: '#333', fontWeight: 'bold' }}>
                                  Download Pack Location:
                                </p>
                                <div style={{
                                  backgroundColor: '#f8f9fa',
                                  padding: '12px',
                                  borderRadius: '6px',
                                  border: '1px solid #e24a90',
                                  fontFamily: 'monospace',
                                  fontSize: '13px',
                                  wordBreak: 'break-all'
                                }}>
                                  {vfsPath}
                                </div>
                                {size && (
                                  <p style={{ marginTop: '8px', color: '#666', fontSize: '13px' }}>
                                    Size: {(size / (1024 * 1024)).toFixed(2)} MB
                                  </p>
                                )}
                                {password && (
                                  <p style={{ marginTop: '8px', color: '#d9534f', fontSize: '13px', fontWeight: 'bold' }}>
                                    ⚠️ Password protected: {password}
                                  </p>
                                )}
                              </div>
                            )}

                            <p style={{ marginBottom: '15px', color: '#555', fontSize: '14px' }}>
                              To download this memory dump:
                              <br />
                              1. Access your Velociraptor server web UI
                              <br />
                              2. Navigate to the VFS path shown above
                              <br />
                              3. Download the ZIP file from the VFS browser
                            </p>

                            <div style={{ display: 'flex', gap: '10px', marginTop: '15px' }}>
                              {vfsPath && (
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(vfsPath);
                                    alert('VFS path copied to clipboard!');
                                  }}
                                  style={{
                                    padding: '10px 20px',
                                    backgroundColor: '#e24a90',
                                    color: 'white',
                                    border: 'none',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontSize: '14px',
                                    fontWeight: '600'
                                  }}
                                >
                                  📋 Copy VFS Path
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(JSON.stringify(downloadData, null, 2));
                                  alert('Full download information copied to clipboard!');
                                }}
                                style={{
                                  padding: '10px 20px',
                                  backgroundColor: '#9b5678',
                                  color: 'white',
                                  border: 'none',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  fontSize: '14px',
                                  fontWeight: '600'
                                }}
                              >
                                📄 Copy Full Info
                              </button>
                            </div>

                            <details style={{ marginTop: '15px' }}>
                              <summary style={{ cursor: 'pointer', color: '#a02c5a', fontWeight: 'bold' }}>
                                Show Raw Data
                              </summary>
                              <div style={{
                                backgroundColor: 'white',
                                padding: '15px',
                                borderRadius: '6px',
                                border: '1px solid #f7d0e4',
                                fontFamily: 'monospace',
                                fontSize: '12px',
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                                marginTop: '10px'
                              }}>
                                {JSON.stringify(downloadData, null, 2)}
                              </div>
                            </details>
                          </div>
                        );
                      })()}

                      {/* AI Analysis Results */}
                      {featureFlags.enable_ai_analysis && analysisResults.ai_analysis && (
                        <div className="ai-analysis-section">
                          <h3>{t('aiAnalysis')}</h3>

                          {/* Tool Analysis */}
                          {analysisResults.ai_analysis.tool_analysis && (
                            <div className="tool-analysis-section">
                              <h4>{t('toolResults')}:</h4>
                              {renderToolAnalysis(analysisResults.ai_analysis.tool_analysis)}
                            </div>
                          )}

                          {/* Final Summary */}
                          {analysisResults.ai_analysis.final_summary && (
                            <div className="final-summary-section">
                              {renderFinalSummary(analysisResults.ai_analysis.final_summary)}
                            </div>
                          )}
                        </div>
                      )}


                      {/* High Risk Processes Section - แสดงเฉพาะเมื่อเลือก pslist */}
                      {analysisResults.high_risk_processes && analysisResults.high_risk_processes.length > 0 &&
                        selectedTools.includes('pslist') && (
                          <div className="high-risk-processes-section">
                            <h3>🚨 High Risk Processes</h3>
                            <div className="high-risk-processes-grid">
                              {analysisResults.high_risk_processes.map((process, index) => (
                                <div key={index} className="high-risk-process-card">
                                  <div className="process-header">
                                    <div className="process-title">
                                      <h4>🔴 {process.name}</h4>
                                      <span className="process-pid">PID: {process.pid}</span>
                                    </div>
                                    <button
                                      className="submit-analysis-btn-header"
                                      onClick={() => handleSubmitToAnalysis(process)}
                                      title="Submit this process for detailed analysis"
                                    >
                                      🔬 Submit to Analysis
                                    </button>
                                  </div>

                                  <div className="process-details">
                                    <div className="detail-row">
                                      <strong>👤 User:</strong> {process.username}
                                    </div>
                                    <div className="detail-row">
                                      <strong>📁 Executable:</strong>
                                      <code>{process.exe}</code>
                                    </div>
                                    <div className="detail-row">
                                      <strong>💻 Command:</strong>
                                      <code className="command-line">
                                        {process.command_line ?
                                          (process.command_line.length > 80 ?
                                            `${process.command_line.substring(0, 80)}...` :
                                            process.command_line
                                          ) : 'N/A'
                                        }
                                      </code>
                                    </div>

                                    <div className="process-risk-info">
                                      <div className="risk-badges">
                                        {process.token_elevated && (
                                          <span className="risk-badge elevated">🔐 ELEVATED</span>
                                        )}
                                        <span className={`risk-badge ${process.authenticode_trusted === 'trusted' ? 'trusted' : 'untrusted'}`}>
                                          {process.authenticode_trusted === 'trusted' ? '✅ TRUSTED' : '❌ UNTRUSTED'}
                                        </span>
                                      </div>

                                      {/* Risk Reason Tags */}
                                      {process.risk_tags && process.risk_tags.length > 0 && (
                                        <div className="risk-reason-tags">
                                          <strong>⚠️ Risk Reasons:</strong>
                                          <div className="risk-tags">
                                            {process.risk_tags.map((tag, tagIndex) => (
                                              <span key={tagIndex} className={`risk-tag ${tag.toLowerCase().replace('_', '-')}`}>
                                                🏷️ {tag.replace('_', ' ')}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    {/* VirusTotal Results */}
                                    {process.virustotal && (
                                      <div className={`virustotal-section ${process.virustotal.checked ? (process.virustotal.is_malicious ? 'vt-border-malicious' : 'vt-border-clean') : 'vt-border-unknown'}`}>
                                        <div className="vt-header">
                                          <div className="vt-logo-title">
                                            <img src="https://www.virustotal.com/gui/images/favicon.png" alt="VT" className="vt-logo" onError={(e) => { e.target.style.display = 'none'; }} />
                                            <h5>VirusTotal Analysis</h5>
                                          </div>
                                          {process.virustotal.checked && (
                                            <div className={`vt-detection-badge ${process.virustotal.is_malicious ? 'malicious' : 'clean'}`}>
                                              <span className="vt-detection-count">{process.virustotal.positives}</span>
                                              <span className="vt-detection-separator">/</span>
                                              <span className="vt-detection-total">{process.virustotal.total}</span>
                                            </div>
                                          )}
                                        </div>

                                        {process.virustotal.checked ? (
                                          <div className="virustotal-results">
                                            <div className="vt-detection-bar-wrapper">
                                              <div className="vt-detection-bar">
                                                <div
                                                  className={`vt-detection-fill ${process.virustotal.is_malicious ? 'malicious' : 'clean'}`}
                                                  style={{ width: `${process.virustotal.total > 0 ? (process.virustotal.positives / process.virustotal.total) * 100 : 0}%` }}
                                                ></div>
                                              </div>
                                              <span className={`vt-verdict ${process.virustotal.is_malicious ? 'malicious' : 'clean'}`}>
                                                {process.virustotal.is_malicious ? 'Malicious' : 'Clean'}
                                              </span>
                                            </div>

                                            <div className="vt-meta-row">
                                              {process.virustotal.scan_date && (
                                                <span className="vt-meta-item">
                                                  <i className="fas fa-calendar-alt"></i>
                                                  {new Date(process.virustotal.scan_date).toLocaleDateString()}
                                                </span>
                                              )}
                                              {process.virustotal.permalink && (
                                                <a
                                                  href={process.virustotal.permalink}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="vt-report-link"
                                                >
                                                  <i className="fas fa-external-link-alt"></i>
                                                  View Full Report
                                                </a>
                                              )}
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="vt-not-checked">
                                            <span className="vt-status not-checked">
                                              <i className="fas fa-question-circle"></i>
                                              Not Checked
                                            </span>
                                            {process.virustotal.error && (
                                              <div className="vt-error">
                                                <i className="fas fa-exclamation-triangle"></i>
                                                {process.virustotal.error}
                                              </div>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* Hash Information */}
                                    <div className="hash-section">
                                      <h5>🔢 File Hashes</h5>
                                      <div className="hash-info">
                                        {process.sha1 && (
                                          <div className="hash-row">
                                            <strong>SHA1:</strong> <code>{process.sha1}</code>
                                          </div>
                                        )}
                                        {process.md5 && (
                                          <div className="hash-row">
                                            <strong>MD5:</strong> <code>{process.md5}</code>
                                          </div>
                                        )}
                                        {process.sha256 && (
                                          <div className="hash-row">
                                            <strong>SHA256:</strong> <code>{process.sha256}</code>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {/* Untrusted Scheduled Tasks Section - แสดงเมื่อเลือก scheduled_tasks */}
                      {analysisResults.scheduled_tasks && Array.isArray(analysisResults.scheduled_tasks) &&
                        selectedTools.includes('scheduled_tasks') && (() => {
                          // Filter untrusted tasks
                          const untrustedTasks = analysisResults.scheduled_tasks.filter(task =>
                            task.Authenticode && task.Authenticode.Trusted !== 'trusted'
                          );

                          if (untrustedTasks.length === 0) return null;

                          return (
                            <div className="untrusted-tasks-section" style={{
                              backgroundColor: '#fff8e1',
                              border: '2px solid #ff9800',
                              borderRadius: '8px',
                              padding: '20px',
                              marginBottom: '20px',
                              marginTop: '20px'
                            }}>
                              <h3 style={{ color: '#e65100', marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span>⚠️</span>
                                Untrusted Scheduled Tasks
                                <span style={{
                                  backgroundColor: '#ff5722',
                                  color: 'white',
                                  padding: '4px 12px',
                                  borderRadius: '20px',
                                  fontSize: '14px',
                                  fontWeight: 'bold'
                                }}>
                                  {untrustedTasks.length} task{untrustedTasks.length > 1 ? 's' : ''}
                                </span>
                              </h3>

                              <p style={{ color: '#666', marginBottom: '15px', fontSize: '14px' }}>
                                พบ Scheduled Tasks ที่ไม่ได้รับการรับรองจาก Authenticode - ควรตรวจสอบเพิ่มเติม
                              </p>

                              <div className="untrusted-tasks-grid" style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))',
                                gap: '15px'
                              }}>
                                {untrustedTasks.slice(0, 10).map((task, index) => (
                                  <div key={index} className="untrusted-task-card" style={{
                                    backgroundColor: 'white',
                                    border: '1px solid #ffcc80',
                                    borderRadius: '6px',
                                    padding: '15px',
                                    boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                                  }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                                      <h4 style={{ margin: 0, color: '#e65100', fontSize: '14px', wordBreak: 'break-word' }}>
                                        ⏰ {task.TaskName || task.Name || task.TaskPath || task.OSPath?.split('\\').pop() || 'Unnamed Task'}
                                      </h4>
                                      <span style={{
                                        backgroundColor: '#ff5722',
                                        color: 'white',
                                        padding: '2px 8px',
                                        borderRadius: '4px',
                                        fontSize: '11px',
                                        fontWeight: 'bold',
                                        whiteSpace: 'nowrap'
                                      }}>
                                        ⚠️ UNTRUSTED
                                      </span>
                                    </div>

                                    {task.Command && (
                                      <div style={{ marginBottom: '8px' }}>
                                        <span style={{ fontWeight: 'bold', color: '#666', fontSize: '12px' }}>Command: </span>
                                        <code style={{
                                          backgroundColor: '#f5f5f5',
                                          padding: '2px 6px',
                                          borderRadius: '3px',
                                          fontSize: '11px',
                                          wordBreak: 'break-all'
                                        }}>
                                          {task.Command.length > 100 ? task.Command.substring(0, 100) + '...' : task.Command}
                                        </code>
                                      </div>
                                    )}

                                    {task.Arguments && (
                                      <div style={{ marginBottom: '8px' }}>
                                        <span style={{ fontWeight: 'bold', color: '#666', fontSize: '12px' }}>Arguments: </span>
                                        <code style={{
                                          backgroundColor: '#f5f5f5',
                                          padding: '2px 6px',
                                          borderRadius: '3px',
                                          fontSize: '11px',
                                          wordBreak: 'break-all'
                                        }}>
                                          {task.Arguments.length > 80 ? task.Arguments.substring(0, 80) + '...' : task.Arguments}
                                        </code>
                                      </div>
                                    )}

                                    {task.UserId && (
                                      <div style={{ marginBottom: '8px' }}>
                                        <span style={{ fontWeight: 'bold', color: '#666', fontSize: '12px' }}>User: </span>
                                        <span style={{ fontSize: '12px' }}>{task.UserId}</span>
                                      </div>
                                    )}

                                    {task.State && (
                                      <div style={{ marginBottom: '8px' }}>
                                        <span style={{ fontWeight: 'bold', color: '#666', fontSize: '12px' }}>State: </span>
                                        <span style={{
                                          backgroundColor: task.State.toLowerCase() === 'ready' ? '#4caf50' : '#9e9e9e',
                                          color: 'white',
                                          padding: '1px 6px',
                                          borderRadius: '3px',
                                          fontSize: '11px'
                                        }}>
                                          {task.State}
                                        </span>
                                      </div>
                                    )}

                                    {task.OSPath && (
                                      <div style={{ marginTop: '8px' }}>
                                        <span style={{ fontWeight: 'bold', color: '#666', fontSize: '12px' }}>Path: </span>
                                        <code style={{
                                          backgroundColor: '#fff3e0',
                                          padding: '2px 6px',
                                          borderRadius: '3px',
                                          fontSize: '10px',
                                          wordBreak: 'break-all',
                                          color: '#bf360c'
                                        }}>
                                          {task.OSPath}
                                        </code>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>

                              {untrustedTasks.length > 10 && (
                                <p style={{
                                  marginTop: '15px',
                                  color: '#e65100',
                                  fontStyle: 'italic',
                                  fontSize: '13px'
                                }}>
                                  ... และอีก {untrustedTasks.length - 10} รายการ (ดูรายละเอียดทั้งหมดได้ในแท็บ Raw Data)
                                </p>
                              )}
                            </div>
                          );
                        })()}

                      {/* Linux Analysis Section */}
                      {analysisResults.analysis_info && analysisResults.analysis_info.selected_tools &&
                        (analysisResults.analysis_info.selected_tools.includes('linux_pslist') ||
                          analysisResults.analysis_info.selected_tools.includes('linux_netstat') ||
                          analysisResults.analysis_info.selected_tools.includes('linux_users') ||
                          analysisResults.analysis_info.selected_tools.includes('linux_groups') ||
                          analysisResults.analysis_info.selected_tools.includes('linux_mounts')) && (
                          <div className="linux-analysis-section">
                            <h3>🐧 Linux Analysis Results</h3>

                            {analysisResults.linux_pslist && (
                              <div className="linux-result-item">
                                <h4>📋 Linux Process List</h4>
                                <div className="result-summary">
                                  รายการ processes ที่กำลังทำงานในระบบ Linux
                                  {Array.isArray(analysisResults.linux_pslist) && (
                                    <span className="count-badge"> ({analysisResults.linux_pslist.length} processes)</span>
                                  )}
                                </div>
                                {renderLinuxProcessListData(analysisResults.linux_pslist)}
                              </div>
                            )}

                            {analysisResults.linux_netstat && (
                              <div className="linux-result-item">
                                <h4>🌐 Linux Network Connections</h4>
                                <div className="result-summary">
                                  Network connections and listening ports on Linux
                                </div>
                              </div>
                            )}

                            {analysisResults.linux_users && (
                              <div className="linux-result-item">
                                <h4>👥 Linux Users</h4>
                                <div className="result-summary">
                                  User accounts configured on the Linux system
                                </div>
                              </div>
                            )}

                            {analysisResults.linux_groups && (
                              <div className="linux-result-item">
                                <h4>🏢 Linux Groups</h4>
                                <div className="result-summary">
                                  User groups configured on the Linux system
                                </div>
                              </div>
                            )}

                            {analysisResults.linux_mounts && (
                              <div className="linux-result-item">
                                <h4>💾 Linux Mounted Filesystems</h4>
                                <div className="result-summary">
                                  Currently mounted filesystems on the Linux system
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                      {/* Individual Tool Results Display */}
                      {analysisResults.analysis_info && analysisResults.analysis_info.selected_tools &&
                        (analysisResults.analysis_info.selected_tools.includes('scheduled_tasks') ||
                          analysisResults.analysis_info.selected_tools.includes('amcache') ||
                          analysisResults.analysis_info.selected_tools.includes('bam') ||
                          analysisResults.analysis_info.selected_tools.includes('userassist') ||
                          analysisResults.analysis_info.selected_tools.includes('shimcache') ||
                          analysisResults.analysis_info.selected_tools.includes('prefetch')) && (
                          <div className="individual-tools-section">
                            <h3>🔍 Tool Analysis Results</h3>
                            <div className="individual-tools-list">
                              {Object.entries(analysisResults).map(([key, value]) => {
                                // Only show specific Windows execution evidence tools
                                const allowedTools = ['scheduled_tasks', 'startup_items', 'amcache', 'bam', 'userassist', 'shimcache', 'prefetch'];

                                if (allowedTools.includes(key) && value) {
                                  return (
                                    <div key={key} className="individual-tool-list-item">
                                      <div className="tool-info">
                                        <div className="tool-title">
                                          <span className="tool-icon">{getToolIcon(key)}</span>
                                          <h4>{getToolDisplayName(key)}</h4>
                                        </div>
                                        <p className="tool-description">{getToolDescription(key)}</p>
                                        <span className="data-count">
                                          {Array.isArray(value) ? `${value.length} รายการ` : 'ข้อมูลพร้อมใช้งาน'}
                                        </span>
                                      </div>
                                      <button
                                        className="download-btn"
                                        onClick={() => downloadData(value, clientId || selectedClient, key)}
                                        title={`ดาวน์โหลดข้อมูล ${getToolDisplayName(key)}`}
                                      >
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                          <path d="M12 15L8 11H11V3H13V11H16L12 15Z" fill="currentColor" />
                                          <path d="M19 15V19C19 19.5523 18.5523 20 18 20H6C5.44772 20 5 19.5523 5 19V15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                                        </svg>
                                        Download
                                      </button>
                                    </div>
                                  );
                                }
                                return null;
                              })}
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  {/* Client Info Tab Panel */}
                  {activeTab === 'clientInfo' && (
                    <div className="tab-panel">
                      <div className="client-info-panel">
                        <div className="client-info-header">
                          <h2>💻 Client Information</h2>
                          <p className="client-info-subtitle">Detailed information from Velociraptor Server</p>
                        </div>

                        {isLoadingVelociraptorInfo && (
                          <div className="loading-indicator">
                            <div className="spinner"></div>
                            <p>Loading client information from Velociraptor...</p>
                          </div>
                        )}

                        {!velociraptorClientInfo && !isLoadingVelociraptorInfo && (
                          <div className="client-info-empty">
                            <div className="empty-icon">📋</div>
                            <h3>No Client Information Available</h3>
                            <p>Search for a client using hostname to view detailed information</p>
                          </div>
                        )}

                        {velociraptorClientInfo && (
                          <div className="client-info-data">
                            {/* Client ID */}
                            <div className="info-section">
                              <h3 className="section-header">
                                <span className="section-icon">🔍</span>
                                Client ID
                              </h3>
                              <table className="info-table">
                                <tbody>
                                  <tr>
                                    <td className="info-label">Client ID</td>
                                    <td className="info-value"><code>{selectedClient}</code></td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>

                            {/* ข้อมูลจาก Generic.Client.Info */}
                            {console.log('🔍 Rendering Client Info - genericClientInfo:', genericClientInfo)}
                            {console.log('🔍 Is Array?:', Array.isArray(genericClientInfo))}
                            {console.log('🔍 Length:', genericClientInfo?.length)}
                            {hasValidGenericClientInfo && (() => {
                              console.log('🔍 Inside IIFE - Processing genericClientInfo');

                              // ข้อมูลจาก Generic.Client.Info มีโครงสร้างเป็น array ที่มี 1 object
                              // object นั้นมี DetailedInfo (array), WindowsInfo.Network Info (object), Users (array)
                              const firstItem = genericClientInfo[0];
                              console.log('🔍 First item:', firstItem);

                              let detailedInfo = null;
                              let networkInfo = null;
                              let users = null;

                              if (firstItem) {
                                // DetailedInfo เป็น array ของ {Param, Value} - แปลงเป็น object
                                if (firstItem.DetailedInfo && Array.isArray(firstItem.DetailedInfo)) {
                                  detailedInfo = {};
                                  firstItem.DetailedInfo.forEach(item => {
                                    if (item.Param && item.Value !== undefined) {
                                      detailedInfo[item.Param] = item.Value;
                                    }
                                  });
                                }

                                // Network Info อยู่ใน WindowsInfo หรือ LinuxInfo (may be array)
                                const rawNetInfo2 = (firstItem.WindowsInfo && firstItem.WindowsInfo['Network Info'])
                                  || (firstItem.LinuxInfo && firstItem.LinuxInfo['Network Info'])
                                  || (firstItem.LinuxInfo && firstItem.LinuxInfo.IPAddresses && { IPAddresses: firstItem.LinuxInfo.IPAddresses });
                                if (rawNetInfo2) {
                                  if (Array.isArray(rawNetInfo2) && rawNetInfo2.length > 0) {
                                    const virtualPrefixes = ['docker', 'br-', 'veth', 'lo', 'virbr'];
                                    const physicalAdapters = rawNetInfo2.filter(a => {
                                      const name = (a.Name || a.Caption || '').toLowerCase();
                                      return !virtualPrefixes.some(p => name.startsWith(p));
                                    });
                                    const adapters = physicalAdapters.length > 0 ? physicalAdapters : rawNetInfo2;
                                    const extractIPs = (list) => list.map(a => a.IPAddresses).filter(Boolean)
                                      .flatMap(s => Array.isArray(s) ? s : String(s).split(/,\s*/))
                                      .map(ip => ip.replace(/\/\d+$/, ''))
                                      .filter(ip => ip && !ip.includes(':'));
                                    networkInfo = {
                                      IPAddresses: extractIPs(adapters),
                                      MACAddresses: adapters.map(a => a.MACAddress).filter(Boolean),
                                      DNSServers: adapters.map(a => a.DNSServerSearchOrder).filter(a => a && a !== 'Null'),
                                      Gateway: adapters.map(a => a.DefaultIPGateway).filter(a => a && a !== 'Null'),
                                    };
                                  } else if (typeof rawNetInfo2 === 'object' && !Array.isArray(rawNetInfo2)) {
                                    networkInfo = rawNetInfo2;
                                  }
                                }
                                // Filter out IPv6 from IPAddresses (for single-object case)
                                if (networkInfo && networkInfo.IPAddresses && !Array.isArray(networkInfo.IPAddresses)) {
                                  const rawIPs = String(networkInfo.IPAddresses).split(/[,;]\s*/);
                                  networkInfo = { ...networkInfo, IPAddresses: rawIPs.map(ip => ip.replace(/\/\d+$/, '')).filter(ip => ip && !ip.includes(':')) };
                                }

                                // Users เป็น array
                                if (firstItem.Users && Array.isArray(firstItem.Users)) {
                                  users = firstItem.Users;
                                }
                              }

                              console.log('🔍 Processed detailedInfo:', detailedInfo);
                              console.log('🔍 Processed networkInfo:', networkInfo);
                              console.log('🔍 Processed users:', users);

                              return (
                                <>
                                  {/* DetailedInfo Section */}
                                  {detailedInfo && (
                                    <div className="info-section">
                                      <h3 className="section-header">
                                        <span className="section-icon">💻</span>
                                        Detailed Information
                                      </h3>
                                      <table className="info-table">
                                        <tbody>
                                          {detailedInfo.Hostname && (
                                            <tr>
                                              <td className="info-label">Hostname</td>
                                              <td className="info-value">{detailedInfo.Hostname}</td>
                                            </tr>
                                          )}
                                          {detailedInfo.OS && (
                                            <tr>
                                              <td className="info-label">OS</td>
                                              <td className="info-value">{detailedInfo.OS}</td>
                                            </tr>
                                          )}
                                          {detailedInfo.Platform && (
                                            <tr>
                                              <td className="info-label">Platform</td>
                                              <td className="info-value">{detailedInfo.Platform}</td>
                                            </tr>
                                          )}
                                          {detailedInfo.KernelVersion && (
                                            <tr>
                                              <td className="info-label">Kernel Version</td>
                                              <td className="info-value">{detailedInfo.KernelVersion}</td>
                                            </tr>
                                          )}
                                          {detailedInfo.ClientStart && (
                                            <tr>
                                              <td className="info-label">Client Start</td>
                                              <td className="info-value">{new Date(detailedInfo.ClientStart).toLocaleString()}</td>
                                            </tr>
                                          )}
                                          {detailedInfo.LocalTZ && (
                                            <tr>
                                              <td className="info-label">Local Timezone</td>
                                              <td className="info-value">{detailedInfo.LocalTZ}</td>
                                            </tr>
                                          )}
                                          {detailedInfo.Architecture && (
                                            <tr>
                                              <td className="info-label">Architecture</td>
                                              <td className="info-value">{detailedInfo.Architecture}</td>
                                            </tr>
                                          )}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}

                                  {/* Network Info Section */}
                                  {networkInfo && (
                                    <div className="info-section">
                                      <h3 className="section-header">
                                        <span className="section-icon">🌐</span>
                                        Network Information
                                      </h3>
                                      <table className="info-table">
                                        <tbody>
                                          {networkInfo.IPAddresses && (
                                            <tr>
                                              <td className="info-label">IP Addresses</td>
                                              <td className="info-value">
                                                {Array.isArray(networkInfo.IPAddresses) ? (
                                                  <ul style={{ margin: 0, paddingLeft: '20px' }}>
                                                    {networkInfo.IPAddresses.map((ip, i) => (
                                                      <li key={i}>{ip}</li>
                                                    ))}
                                                  </ul>
                                                ) : (
                                                  networkInfo.IPAddresses
                                                )}
                                              </td>
                                            </tr>
                                          )}
                                          {networkInfo.IPSubnet && (
                                            <tr>
                                              <td className="info-label">IP Subnet</td>
                                              <td className="info-value">
                                                {Array.isArray(networkInfo.IPSubnet) ? (
                                                  <ul style={{ margin: 0, paddingLeft: '20px' }}>
                                                    {networkInfo.IPSubnet.map((subnet, i) => (
                                                      <li key={i}>{subnet}</li>
                                                    ))}
                                                  </ul>
                                                ) : (
                                                  networkInfo.IPSubnet
                                                )}
                                              </td>
                                            </tr>
                                          )}
                                          {networkInfo.DefaultIPGateway && (
                                            <tr>
                                              <td className="info-label">Default Gateway</td>
                                              <td className="info-value">
                                                {Array.isArray(networkInfo.DefaultIPGateway) ? (
                                                  <ul style={{ margin: 0, paddingLeft: '20px' }}>
                                                    {networkInfo.DefaultIPGateway.map((gw, i) => (
                                                      <li key={i}>{gw}</li>
                                                    ))}
                                                  </ul>
                                                ) : (
                                                  networkInfo.DefaultIPGateway
                                                )}
                                              </td>
                                            </tr>
                                          )}
                                          {networkInfo.DNSServerSearchOrder && (
                                            <tr>
                                              <td className="info-label">DNS Servers</td>
                                              <td className="info-value">
                                                {Array.isArray(networkInfo.DNSServerSearchOrder) ? (
                                                  <ul style={{ margin: 0, paddingLeft: '20px' }}>
                                                    {networkInfo.DNSServerSearchOrder.map((dns, i) => (
                                                      <li key={i}>{dns}</li>
                                                    ))}
                                                  </ul>
                                                ) : (
                                                  networkInfo.DNSServerSearchOrder
                                                )}
                                              </td>
                                            </tr>
                                          )}
                                          {networkInfo.MACAddress && (
                                            <tr>
                                              <td className="info-label">MAC Address</td>
                                              <td className="info-value">
                                                {Array.isArray(networkInfo.MACAddress) ? (
                                                  <ul style={{ margin: 0, paddingLeft: '20px' }}>
                                                    {networkInfo.MACAddress.map((mac, i) => (
                                                      <li key={i}>{mac}</li>
                                                    ))}
                                                  </ul>
                                                ) : (
                                                  networkInfo.MACAddress
                                                )}
                                              </td>
                                            </tr>
                                          )}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}

                                  {/* Users Section */}
                                  {users && Array.isArray(users) && users.length > 0 && (
                                    <div className="info-section">
                                      <h3 className="section-header">
                                        <span className="section-icon">👥</span>
                                        Users ({users.length})
                                      </h3>
                                      <table className="info-table">
                                        <thead>
                                          <tr style={{ background: '#f8f9fa' }}>
                                            <th style={{ textAlign: 'left', padding: '8px', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>Name</th>
                                            <th style={{ textAlign: 'left', padding: '8px', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>Last Login</th>
                                            <th style={{ textAlign: 'left', padding: '8px', borderBottom: '2px solid #dee2e6', color: '#212529', fontWeight: '600' }}>Description</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {users.map((user, idx) => (
                                            <tr key={idx}>
                                              <td className="info-label" style={{ fontWeight: 600 }}>{user.Name || '-'}</td>
                                              <td className="info-value">
                                                {user.LastLogin ? new Date(user.LastLogin).toLocaleString() : '-'}
                                              </td>
                                              <td className="info-value" style={{ fontSize: '0.85em', color: '#6c757d' }}>
                                                {user.Description || '-'}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        )}

                        {/* Fallback: แสดงข้อมูลจาก velociraptorClientInfo ถ้าไม่มี genericClientInfo */}
                        {velociraptorClientInfo && !hasValidGenericClientInfo && (
                          <div className="client-info-data">
                            {/* Basic Information */}
                            <div className="info-section">
                              <h3 className="section-header">
                                <span className="section-icon">🔍</span>
                                Basic Information
                              </h3>
                              <table className="info-table">
                                <tbody>
                                  {velociraptorClientInfo.Hostname && (
                                    <tr>
                                      <td className="info-label">Hostname</td>
                                      <td className="info-value">{velociraptorClientInfo.Hostname}</td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.Fqdn && (
                                    <tr>
                                      <td className="info-label">FQDN</td>
                                      <td className="info-value">{velociraptorClientInfo.Fqdn}</td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.Status !== undefined && (
                                    <tr>
                                      <td className="info-label">Status</td>
                                      <td className="info-value">
                                        <span className={`status-badge ${velociraptorClientInfo.Status ? 'online' : 'offline'}`}>
                                          {velociraptorClientInfo.Status ? '🟢 Online' : '🔴 Offline'}
                                        </span>
                                      </td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {/* System Information */}
                            <div className="info-section">
                              <h3 className="section-header">
                                <span className="section-icon">💻</span>
                                System Information
                              </h3>
                              <table className="info-table">
                                <tbody>
                                  {velociraptorClientInfo.OS && (
                                    <tr>
                                      <td className="info-label">Operating System</td>
                                      <td className="info-value">{velociraptorClientInfo.OS}</td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.OSType && (
                                    <tr>
                                      <td className="info-label">OS Type</td>
                                      <td className="info-value">{velociraptorClientInfo.OSType}</td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.Machine && (
                                    <tr>
                                      <td className="info-label">Machine Type</td>
                                      <td className="info-value">{velociraptorClientInfo.Machine}</td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.AgentVersion && (
                                    <tr>
                                      <td className="info-label">Agent Version</td>
                                      <td className="info-value">{velociraptorClientInfo.AgentVersion}</td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.SPversion && (
                                    <tr>
                                      <td className="info-label">Service Pack</td>
                                      <td className="info-value">{velociraptorClientInfo.SPversion}</td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {/* Network Information */}
                            <div className="info-section">
                              <h3 className="section-header">
                                <span className="section-icon">🌐</span>
                                Network Information
                              </h3>
                              <table className="info-table">
                                <tbody>
                                  {velociraptorClientInfo.LastIP && (
                                    <tr>
                                      <td className="info-label">Last IP Address</td>
                                      <td className="info-value"><code>{velociraptorClientInfo.LastIP.split(':')[0]}</code></td>
                                    </tr>
                                  )}
                                  {velociraptorClientInfo.TimeZone && (
                                    <tr>
                                      <td className="info-label">Time Zone</td>
                                      <td className="info-value">{velociraptorClientInfo.TimeZone}</td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {/* User Accounts */}
                            {velociraptorClientInfo.Users && velociraptorClientInfo.Users.length > 0 && (
                              <div className="info-section">
                                <h3 className="section-header">
                                  <span className="section-icon">👥</span>
                                  User Accounts
                                </h3>
                                <div className="users-chips">
                                  {velociraptorClientInfo.Users.map((user, idx) => (
                                    <span key={idx} className="user-chip">
                                      <span className="user-chip-icon">👤</span>
                                      {user}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Activity Timeline Tab Panel */}
                  {activeTab === 'activityTimeline' && analysisResults && analysisResults.timeline && (
                    <div className="tab-panel">
                      {/* Timeline Section - แสดงภาพรวมกิจกรรมทั้งหมด */}
                      <div className="timeline-section">
                        <Timeline analysisResults={analysisResults} />
                      </div>
                    </div>
                  )}

                  {/* Individual Tool Tab Panels */}
                  {analysisResults && Object.keys(analysisResults).map((toolName) => {
                    const excludedKeys = ['ai_analysis', 'client_info', 'high_risk_processes',
                      'process_tree', 'analysis_info', 'timeline'];

                    if (excludedKeys.includes(toolName)) return null;

                    let toolData = analysisResults[toolName];
                    if (!toolData) return null;

                    // Helper function to extract data from MCP Response or direct array
                    const extractToolData = (data) => {
                      console.log(`📦 Extracting data for ${toolName}:`, data);

                      // Case 1: Already an array
                      if (Array.isArray(data)) {
                        console.log(`  ✅ Already array with ${data.length} items`);
                        return data;
                      }

                      // Case 1.5: JSON string that needs parsing
                      if (typeof data === 'string' && data.trim().startsWith('[')) {
                        try {
                          const parsed = JSON.parse(data);
                          if (Array.isArray(parsed)) {
                            console.log(`  ✅ Parsed JSON string array with ${parsed.length} items`);
                            return parsed;
                          }
                        } catch (e) {
                          console.log(`  ⚠️ Failed to parse JSON string:`, e);
                        }
                      }

                      // Case 2: MCP Response object with .content
                      if (data && typeof data === 'object' && data.content) {
                        console.log(`  📋 MCP Response detected, content type:`, typeof data.content);

                        if (Array.isArray(data.content)) {
                          console.log(`  📋 Content is array with ${data.content.length} items`);

                          const parsedItems = [];
                          data.content.forEach((contentItem, idx) => {
                            // Check for TextContent objects
                            if (contentItem && typeof contentItem === 'object' && contentItem.text) {
                              try {
                                const text = contentItem.text;
                                if (typeof text === 'string') {
                                  // Try to parse as JSON
                                  const parsed = JSON.parse(text);
                                  if (Array.isArray(parsed)) {
                                    parsedItems.push(...parsed);
                                    console.log(`  ✅ Item ${idx}: Parsed ${parsed.length} items from JSON string`);
                                  } else {
                                    parsedItems.push(parsed);
                                    console.log(`  ✅ Item ${idx}: Parsed 1 item from JSON string`);
                                  }
                                } else {
                                  parsedItems.push(text);
                                  console.log(`  ✅ Item ${idx}: Added non-string text directly`);
                                }
                              } catch (e) {
                                // Not JSON, treat as plain text
                                parsedItems.push({ raw_text: contentItem.text });
                                console.log(`  ⚠️ Item ${idx}: Not JSON, added as raw text`);
                              }
                            } else if (contentItem) {
                              // Direct object without .text
                              parsedItems.push(contentItem);
                              console.log(`  ✅ Item ${idx}: Added direct object`);
                            }
                          });

                          console.log(`  📊 Total parsed: ${parsedItems.length} items`);
                          return parsedItems.length > 0 ? parsedItems : null;
                        } else {
                          // Content is not an array, return as is
                          console.log(`  ⚠️ Content is not array, returning as single item`);
                          return [data.content];
                        }
                      }

                      // Case 3: Single object - wrap in array
                      if (data && typeof data === 'object') {
                        console.log(`  📦 Single object, wrapping in array`);
                        return [data];
                      }

                      console.log(`  ❌ Could not extract data`);
                      return null;
                    };

                    const extractedData = extractToolData(toolData);
                    const displayData = extractedData;

                    console.log(`🎯 Final display data for ${toolName}:`, displayData ? `${displayData.length} items` : 'null');

                    // Special logging for windows_sys_programs to show filtering stats
                    if (toolName === 'windows_sys_programs' && displayData && Array.isArray(displayData)) {
                      const totalItems = displayData.length;
                      const itemsWithDisplayName = displayData.filter(prog => prog.DisplayName).length;
                      const itemsWithoutDisplayName = totalItems - itemsWithDisplayName;

                      console.log(`📦 Installed Programs Statistics:`);
                      console.log(`   Total items: ${totalItems}`);
                      console.log(`   Items with DisplayName: ${itemsWithDisplayName}`);
                      console.log(`   Items without DisplayName (filtered out): ${itemsWithoutDisplayName}`);
                    }

                    // Define gradient colors for different tool categories
                    const getToolGradient = (name) => {
                      // Linux Process & System
                      if (name.startsWith('linux_pslist')) return 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
                      if (name.startsWith('linux_netstat')) return 'linear-gradient(135deg, #11998e 0%, #38ef7d 100%)';
                      if (name.startsWith('linux_network')) return 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)';
                      if (name.startsWith('linux_users') || name === 'linux_users_root') return 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)';
                      if (name === 'linux_groups') return 'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)';
                      if (name === 'linux_services') return 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)';
                      if (name === 'linux_system_pam') return 'linear-gradient(135deg, #4a90d9 0%, #88c0d0 100%)';
                      // Linux Packages & APT
                      if (name === 'linux_apt_history') return 'linear-gradient(135deg, #e65c00 0%, #f9d423 100%)';
                      if (name === 'linux_debian_packages') return 'linear-gradient(135deg, #c94b4b 0%, #4b134f 100%)';
                      if (name === 'linux_rhel_packages') return 'linear-gradient(135deg, #ee0979 0%, #ff6a00 100%)';
                      if (name === 'linux_suse_packages') return 'linear-gradient(135deg, #56ab2f 0%, #a8e063 100%)';
                      // Linux Config & Logs
                      if (name === 'linux_crontab') return 'linear-gradient(135deg, #f857a6 0%, #ff5858 100%)';
                      if (name === 'linux_mounts') return 'linear-gradient(135deg, #3a7bd5 0%, #3a6073 100%)';
                      if (name === 'linux_command_history') return 'linear-gradient(135deg, #f46b45 0%, #eea849 100%)';
                      if (name === 'linux_last_user_login') return 'linear-gradient(135deg, #f2994a 0%, #f2c94c 100%)';
                      if (name.startsWith('linux_collection')) return 'linear-gradient(135deg, #834d9b 0%, #d04ed6 100%)';
                      // Default Linux
                      if (name.startsWith('linux_')) return 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
                      // Windows
                      if (name.startsWith('windows_eventlogs')) return 'linear-gradient(135deg, #f5af19 0%, #f12711 100%)';
                      if (name === 'windows_sys_programs') return 'linear-gradient(135deg, #1e3c72 0%, #2a5298 100%)';
                      if (name === 'scheduled_tasks') return 'linear-gradient(135deg, #ff9a56 0%, #ff6a00 100%)';
                      if (name === 'netstat') return 'linear-gradient(135deg, #00c6fb 0%, #005bea 100%)';
                      if (name === 'pslist') return 'linear-gradient(135deg, #6a11cb 0%, #2575fc 100%)';
                      // Execution Evidence
                      if (['amcache', 'bam', 'userassist', 'shimcache', 'prefetch'].includes(name)) return 'linear-gradient(135deg, #fc4a1a 0%, #f7b733 100%)';
                      // VirusTotal
                      if (name === 'virustotal_analysis') return 'linear-gradient(135deg, #394eff 0%, #6c63ff 100%)';
                      // Default
                      return 'linear-gradient(135deg, #4a90d9 0%, #88c0d0 100%)';
                    };

                    return activeTab === toolName && (
                      <div key={toolName} className="tab-panel">
                        {/* Styled Tool Panel Header - เหมือน PAM Configuration */}
                        <div style={{
                          background: getToolGradient(toolName),
                          color: 'white',
                          padding: '20px',
                          borderRadius: '12px',
                          marginBottom: '20px',
                          boxShadow: '0 4px 15px rgba(0,0,0,0.1)'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                            <span style={{ fontSize: '36px' }}>{getToolIcon(toolName)}</span>
                            <div>
                              <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 'bold' }}>
                                {getToolDisplayName(toolName)}
                              </h3>
                              <p style={{ margin: '5px 0 0 0', opacity: 0.9, fontSize: '14px' }}>
                                {getToolDescription(toolName)}
                                {displayData && Array.isArray(displayData) && ` - ${
                                  toolName === 'windows_sys_programs'
                                    ? displayData.filter(p => p.DisplayName || p.KeyName || p.Name).length
                                    : toolName === 'linux_crontab' && displayData.length === 1 && (displayData[0]?.crontabs || displayData[0]?.cronscripts)
                                      ? (displayData[0].crontabs?.length || 0) + (displayData[0].cronscripts?.length || 0)
                                      : displayData.length
                                  } รายการ`}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Process Tree Visualization - แสดงเฉพาะใน Tab pslist */}
                        {toolName === 'pslist' && analysisResults.analysis_info &&
                          analysisResults.analysis_info.selected_tools &&
                          analysisResults.analysis_info.selected_tools.includes('pslist') && (
                            <div className="process-tree-section-fullwidth">
                              <div className="process-tree-header">
                                <h3><i className="fas fa-project-diagram"></i> Process Tree Visualization</h3>
                                <button
                                  className="download-btn-large"
                                  onClick={() => downloadData(displayData, selectedClient, toolName)}
                                >
                                  📥 Export JSON
                                </button>
                              </div>
                              <ProcessTreeFromFile clientId={selectedClient} />
                            </div>
                          )}

                        {/* Linux Process List Table - แสดงเฉพาะใน Tab linux_pslist */}
                        {toolName === 'linux_pslist' && displayData && Array.isArray(displayData) && displayData.length > 0 && (
                          <div className="process-list-section-fullwidth">
                            <div className="tool-data-stats">
                              <span className="data-count-large">
                                {displayData.length} processes
                              </span>
                              <button
                                className="download-btn-large"
                                onClick={() => downloadData(displayData, selectedClient, toolName)}
                              >
                                📥 Export JSON
                              </button>
                            </div>
                            {renderLinuxProcessListData(displayData)}
                          </div>
                        )}

                        {/* Hide tool-data-container for pslist */}
                        {!(toolName === 'pslist' || toolName === 'linux_pslist') && (
                          <div className="tool-data-container">
                            {/* Debug log before condition check */}
                            {(() => {
                              if (['linux_crontab', 'linux_collection_syslogs', 'linux_apt_history', 'linux_mounts', 'linux_debian_packages', 'linux_rhel_packages', 'linux_suse_packages'].includes(toolName)) {
                                console.log(`🔍 Condition check for ${toolName}:`, {
                                  displayData,
                                  isArray: Array.isArray(displayData),
                                  type: typeof displayData
                                });
                              }
                              return null;
                            })()}
                            {/* Tools that should show custom renderer even with empty data */}
                            {['linux_crontab', 'linux_collection_syslogs', 'linux_apt_history', 'linux_mounts', 'linux_debian_packages', 'linux_rhel_packages', 'linux_suse_packages'].includes(toolName) && displayData && Array.isArray(displayData) ? (
                              <div className="tool-data-display">
                                <div className="tool-data-stats">
                                  <span className="data-count-large">{
                                    toolName === 'linux_crontab' && displayData.length === 1 && (displayData[0]?.crontabs || displayData[0]?.cronscripts)
                                      ? `${(displayData[0].crontabs?.length || 0) + (displayData[0].cronscripts?.length || 0)} รายการ`
                                      : `${displayData.length} รายการ`
                                  }</span>
                                  {toolName === 'linux_crontab' && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                  {toolName === 'linux_apt_history' && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                  {toolName === 'linux_mounts' && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                  {toolName === 'linux_debian_packages' && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                  {toolName === 'linux_rhel_packages' && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                  {toolName === 'linux_suse_packages' && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                </div>
                                {toolName === 'linux_crontab' ? renderLinuxCrontabData(displayData) :
                                  toolName === 'linux_apt_history' ? renderLinuxAPTHistoryData(displayData) :
                                    toolName === 'linux_mounts' ? renderLinuxMountsData(displayData) :
                                      toolName === 'linux_debian_packages' ? renderLinuxDebianPackagesData(displayData) :
                                        toolName === 'linux_rhel_packages' ? renderLinuxRHELPackagesData(displayData) :
                                          toolName === 'linux_suse_packages' ? renderLinuxSUSEPackagesData(displayData) :
                                            renderLinuxSyslogsData(displayData)}
                              </div>
                            ) : displayData && Array.isArray(displayData) && displayData.length > 0 ? (
                              <div className="tool-data-display">
                                <div className="tool-data-stats">
                                  <span className="data-count-large">
                                    {toolName === 'windows_sys_programs'
                                      ? `${displayData.filter(prog => prog.DisplayName).length} รายการ`
                                      : `${displayData.length} รายการ`}
                                  </span>
                                  {/* Hide Export JSON for linux_collection tools that have their own download */}
                                  {!['linux_collection_sysconfig', 'linux_collection_userconfig', 'linux_collection_autoruns', 'linux_collection_syslogs'].includes(toolName) && (
                                    <button
                                      className="download-btn-large"
                                      onClick={() => downloadData(displayData, selectedClient, toolName)}
                                    >
                                      📥 Export JSON
                                    </button>
                                  )}
                                </div>

                                {/* Custom Renderers for different tool types */}
                                {toolName === 'netstat' ? (
                                  renderNetStatData(displayData, toolName)
                                ) : toolName === 'linux_netstat_enriched' ? (
                                  renderLinuxNetStatEnrichedData(displayData)
                                ) : toolName === 'linux_network_config' ? (
                                  renderLinuxNetworkConfigData(displayData)
                                ) : toolName === 'linux_groups' ? (
                                  renderLinuxGroupsData(displayData)
                                ) : toolName === 'linux_users' || toolName === 'linux_users_interactive' ? (
                                  renderLinuxUsersData(displayData, false)
                                ) : toolName === 'linux_users_root' ? (
                                  renderLinuxUsersData(displayData, true)
                                ) : toolName === 'linux_services' ? (
                                  renderLinuxServicesData(displayData)
                                ) : toolName === 'linux_last_user_login' ? (
                                  renderLinuxLastUserLoginData(displayData)
                                ) : toolName === 'linux_command_history' ? (
                                  renderLinuxCommandHistoryData(displayData)
                                ) : toolName === 'linux_collection_sysconfig' ? (
                                  renderLinuxSysConfigData(displayData)
                                ) : toolName === 'linux_collection_userconfig' ? (
                                  renderLinuxUserConfigData(displayData)
                                ) : toolName === 'linux_collection_autoruns' ? (
                                  renderLinuxAutorunData(displayData)
                                ) : toolName === 'linux_crontab' ? (
                                  renderLinuxCrontabData(displayData)
                                ) : toolName === 'linux_collection_syslogs' ? (
                                  renderLinuxSyslogsData(displayData)
                                ) : toolName === 'linux_apt_history' ? (
                                  renderLinuxAPTHistoryData(displayData)
                                ) : toolName === 'linux_system_pam' ? (
                                  renderLinuxPAMData(displayData)
                                ) : toolName === 'linux_mounts' ? (
                                  renderLinuxMountsData(displayData)
                                ) : toolName === 'linux_debian_packages' ? (
                                  renderLinuxDebianPackagesData(displayData)
                                ) : toolName === 'linux_rhel_packages' ? (
                                  renderLinuxRHELPackagesData(displayData)
                                ) : toolName === 'linux_suse_packages' ? (
                                  renderLinuxSUSEPackagesData(displayData)
                                ) : toolName === 'scheduled_tasks' ? (
                                  renderScheduledTasksData(displayData)
                                ) : toolName === 'windows_sys_programs' ? (
                                  renderProgramsData(displayData)
                                ) : toolName === 'amcache' ? (
                                  renderAmcacheData(displayData)
                                ) : toolName === 'userassist' ? (
                                  renderUserAssistData(displayData)
                                ) : toolName === 'shimcache' ? (
                                  renderShimcacheData(displayData)
                                ) : toolName === 'bam' || toolName === 'prefetch' ? (
                                  renderExecutionEvidenceData(displayData, toolName)
                                ) : toolName === 'startup_items' ? (
                                  renderStartupItemsData(displayData)
                                ) : toolName === 'windows_services' ? (
                                  renderWindowsServicesData(displayData)
                                ) : toolName === 'windows_recentdocs' ? (
                                  renderWindowsRecentDocsData(displayData)
                                ) : toolName === 'windows_shellbags' ? (
                                  renderWindowsShellbagsData(displayData)
                                ) : toolName === 'virustotal_analysis' ? (
                                  renderVirusTotalAnalysisData(displayData)
                                ) : toolName === 'windows_eventlogs_dhcp' ? (
                                  renderDhcpData(displayData, toolName)
                                ) : toolName === 'windows_eventlogs_evtx' || toolName === 'windows_eventlogs_evtxhunter' ? (
                                  renderEvtxGroupedData(displayData, toolName)
                                ) : toolName.startsWith('windows_eventlogs_') ? (
                                  renderEventLogsData(displayData, toolName)
                                ) : (
                                  renderGenericTableData(displayData, toolName)
                                )}
                              </div>
                            ) : (
                              <div className="no-data-message">
                                <p>ไม่มีข้อมูล</p>
                                <p style={{ fontSize: '0.9em', color: '#6c757d', marginTop: '8px' }}>
                                  ข้อมูลรูปแบบ: {typeof toolData === 'object' ? JSON.stringify(Object.keys(toolData)) : typeof toolData}
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          </div>
        )}

        {/* Save to Case Dialog */}
        {showSaveToCaseDialog && (
          <div
            className="dialog-overlay"
            onClick={() => setShowSaveToCaseDialog(false)}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0, 0, 0, 0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1000,
              padding: '20px'
            }}
          >
            <div
              className="dialog-content"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'white',
                borderRadius: '12px',
                padding: '24px',
                maxWidth: '600px',
                width: '100%',
                maxHeight: '90vh',
                overflowY: 'auto',
                boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)'
              }}
            >
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '24px',
                paddingBottom: '16px',
                borderBottom: '2px solid #f3f4f6'
              }}>
                <h2 style={{ fontSize: '24px', color: '#111827', margin: 0 }}>💾 Save to Case</h2>
                <button
                  onClick={() => setShowSaveToCaseDialog(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '28px',
                    color: '#9ca3af',
                    cursor: 'pointer',
                    lineHeight: 1,
                    padding: 0,
                    width: '32px',
                    height: '32px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '6px',
                    transition: 'all 0.3s ease'
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.background = '#f3f4f6';
                    e.currentTarget.style.color = '#111827';
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.background = 'none';
                    e.currentTarget.style.color = '#9ca3af';
                  }}
                >
                  ×
                </button>
              </div>

              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
                  <button
                    onClick={() => setSaveToCaseMode('existing')}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: saveToCaseMode === 'existing' ? '#667eea' : '#f3f4f6',
                      color: saveToCaseMode === 'existing' ? 'white' : '#374151',
                      border: 'none',
                      borderRadius: '8px',
                      fontSize: '14px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease'
                    }}
                  >
                    Add to Existing Case
                  </button>
                  <button
                    onClick={() => setSaveToCaseMode('new')}
                    style={{
                      flex: 1,
                      padding: '12px',
                      background: saveToCaseMode === 'new' ? '#667eea' : '#f3f4f6',
                      color: saveToCaseMode === 'new' ? 'white' : '#374151',
                      border: 'none',
                      borderRadius: '8px',
                      fontSize: '14px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease'
                    }}
                  >
                    Create New Case
                  </button>
                </div>

                {saveToCaseMode === 'existing' ? (
                  <div>
                    <label style={{
                      display: 'block',
                      fontSize: '14px',
                      fontWeight: '600',
                      color: '#374151',
                      marginBottom: '8px'
                    }}>
                      Select Case
                    </label>
                    {isLoadingCases ? (
                      <p style={{ color: '#6b7280', fontSize: '14px' }}>Loading cases...</p>
                    ) : availableCases.length === 0 ? (
                      <p style={{ color: '#6b7280', fontSize: '14px' }}>
                        No active cases found. Create a new case instead.
                      </p>
                    ) : (
                      <select
                        value={selectedCaseId}
                        onChange={(e) => setSelectedCaseId(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '12px',
                          border: '2px solid #e5e7eb',
                          borderRadius: '8px',
                          fontSize: '14px',
                          fontFamily: 'inherit',
                          transition: 'border-color 0.3s ease'
                        }}
                      >
                        <option value="">-- Select a case --</option>
                        {availableCases.map((caseItem) => (
                          <option key={caseItem.case_id} value={caseItem.case_id}>
                            {caseItem.case_name} ({caseItem.status})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <div>
                    <label style={{
                      display: 'block',
                      fontSize: '14px',
                      fontWeight: '600',
                      color: '#374151',
                      marginBottom: '8px'
                    }}>
                      Case Name *
                    </label>
                    <input
                      type="text"
                      value={newCaseName}
                      onChange={(e) => setNewCaseName(e.target.value)}
                      placeholder="e.g., Ransomware Attack - 2025-01-15"
                      style={{
                        width: '100%',
                        padding: '12px',
                        border: '2px solid #e5e7eb',
                        borderRadius: '8px',
                        fontSize: '14px',
                        fontFamily: 'inherit',
                        transition: 'border-color 0.3s ease'
                      }}
                    />
                  </div>
                )}
              </div>

              <div style={{
                display: 'flex',
                gap: '12px',
                justifyContent: 'flex-end',
                paddingTop: '24px',
                borderTop: '2px solid #f3f4f6'
              }}>
                <button
                  onClick={() => setShowSaveToCaseDialog(false)}
                  style={{
                    padding: '12px 24px',
                    background: '#f3f4f6',
                    color: '#374151',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.3s ease'
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.background = '#e5e7eb';
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.background = '#f3f4f6';
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveToCase}
                  disabled={isSavingToCase}
                  style={{
                    padding: '12px 24px',
                    background: isSavingToCase ? '#9ca3af' : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: '600',
                    cursor: isSavingToCase ? 'not-allowed' : 'pointer',
                    transition: 'all 0.3s ease',
                    opacity: isSavingToCase ? 0.6 : 1
                  }}
                  onMouseOver={(e) => {
                    if (!isSavingToCase) {
                      e.currentTarget.style.transform = 'translateY(-2px)';
                      e.currentTarget.style.boxShadow = '0 4px 12px rgba(102, 126, 234, 0.4)';
                    }
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  {isSavingToCase ? 'Saving...' : 'Save to Case'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TriageAnalysis; 