import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import './ProcessTreeVisualization.css';

const ProcessTreeVisualization = ({ pslistData, clientId }) => {
  const { t } = useLanguage();
  const [isGenerating, setIsGenerating] = useState(false);
  const [visualizationHtml, setVisualizationHtml] = useState('');
  const [error, setError] = useState('');
  const [treeStats, setTreeStats] = useState(null);
  const [activeModal, setActiveModal] = useState(null); // 'interactive', 'text', 'json' or null
  const [textTree, setTextTree] = useState('');
  const [jsonTree, setJsonTree] = useState('');
  const iframeRef = useRef(null);

  useEffect(() => {
    if (pslistData) {
      generateVisualization();
    }
  }, [pslistData]);

  // Handle Escape key to close modal
  useEffect(() => {
    const handleEsc = (event) => {
      if (event.keyCode === 27) {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const generateVisualization = async () => {
    if (!pslistData) {
      setError('No process list data available');
      return;
    }

    setIsGenerating(true);
    setError('');

    try {
      // สร้าง process tree จากข้อมูล pslist โดยตรง
      generateBasicTree();

    } catch (error) {
      console.error('Error generating visualization:', error);
      setError('Failed to generate process tree visualization');
    } finally {
      setIsGenerating(false);
    }
  };

  const generateBasicTree = () => {
    try {
      // สร้าง process tree แบบพื้นฐานจาก pslist data
      const processes = extractProcesses(pslistData);
      const tree = buildProcessTree(processes);
      const htmlContent = generateBasicHtml(tree, processes);
      const textContent = generateTextTree(tree);

      // Add high_risk field to JSON tree
      const enrichedTree = addHighRiskToTree(tree);
      const jsonContent = JSON.stringify({ process_tree: enrichedTree }, null, 2);

      setVisualizationHtml(htmlContent);
      setTextTree(textContent);
      setJsonTree(jsonContent);

      // สร้างสถิติพื้นฐาน
      const stats = generateBasicStats(processes);
      setTreeStats(stats);

    } catch (error) {
      console.error('Error generating basic tree:', error);
      setError('Failed to generate process tree');
    }
  };

  const extractProcesses = (pslistData) => {
    const processes = [];

    try {
      // ตรวจสอบว่าเป็นข้อมูล pslist จริงจาก Velociraptor
      if (!pslistData || !pslistData.content || !Array.isArray(pslistData.content)) {
        throw new Error('Invalid pslist data structure from Velociraptor');
      }

      console.log('🔍 Extracting processes from REAL Velociraptor pslist data');
      console.log(`📊 Processing ${pslistData.content.length} process entries`);

      for (const item of pslistData.content) {
        let processData;

        // รองรับรูปแบบข้อมูลจาก Velociraptor
        if (typeof item === 'string') {
          processData = JSON.parse(item);
        } else if (item.text) {
          processData = JSON.parse(item.text);
        } else {
          processData = item;
        }

        // ตรวจสอบว่าเป็นข้อมูล process จริง
        if (!processData.Pid || !processData.Name) {
          console.warn('⚠️ Skipping invalid process entry:', processData);
          continue;
        }

        processes.push({
          pid: processData.Pid,
          ppid: processData.Ppid || 0,
          name: processData.Name,
          exe: processData.Exe || '',
          commandLine: processData.CommandLine || '',
          username: processData.Username || '',
          tokenElevated: processData.TokenIsElevated || false,
          // อ่าน field Authenticode.Trusted ตรงตามที่ Velociraptor ส่งมา
          authenticodeTrusted: processData['Authenticode.Trusted'] || null,
          // เพิ่ม hash fields ที่จำเป็นสำหรับ high risk analysis
          sha1: processData['Hash.SHA1'] || '',
          sha256: processData['Hash.SHA256'] || '',
          md5: processData['Hash.MD5'] || ''
        });
      }

      console.log(`✅ Successfully extracted ${processes.length} REAL processes from Velociraptor`);

      // ตรวจสอบสถิติเบื้องต้น
      const trustedCount = processes.filter(p => p.authenticodeTrusted === 'trusted').length;
      const untrustedCount = processes.filter(p => p.authenticodeTrusted === 'untrusted').length;
      const elevatedCount = processes.filter(p => p.tokenElevated).length;

      console.log(`📈 Process statistics: Total=${processes.length}, Trusted=${trustedCount}, Untrusted=${untrustedCount}, Elevated=${elevatedCount}`);

    } catch (error) {
      console.error('❌ Error extracting processes from Velociraptor data:', error);
      throw error;
    }

    return processes;
  };

  const buildProcessTree = (processes) => {
    const processMap = {};
    const roots = [];

    // สร้าง process map
    processes.forEach(proc => {
      processMap[proc.pid] = { ...proc, children: [] };
    });

    // สร้าง parent-child relationships
    processes.forEach(proc => {
      const parent = processMap[proc.ppid];
      if (parent && parent.pid !== proc.pid) {
        parent.children.push(processMap[proc.pid]);
      } else {
        roots.push(processMap[proc.pid]);
      }
    });

    return roots;
  };

  const addHighRiskToTree = (tree) => {
    // Helper function to check if process is high risk
    const isSuspiciousPath = (exePath) => {
      if (!exePath) return false;
      const pathLower = exePath.toLowerCase();
      const suspiciousPaths = [
        "c:\\users",           // User directories
        "c:\\temp",            // Temp directories
        "c:\\tmp",             // Alternative temp
        "c:\\windows\\temp",   // Windows temp directory
      ];
      return suspiciousPaths.some(path => pathLower.startsWith(path));
    };

    const isHighRisk = (process) => {
      const hasHash = !!(process.sha1 || process.sha256 || process.md5);
      if (!hasHash) return false;

      const isElevated = process.tokenElevated;
      const isUntrusted = process.authenticodeTrusted === 'untrusted';
      const fromSuspiciousPath = isSuspiciousPath(process.exe);
      const isSuspicious = isUntrusted || fromSuspiciousPath;

      return ((isElevated && isSuspicious) || fromSuspiciousPath) && hasHash;
    };

    const enrichNode = (node) => {
      const enriched = {
        ...node,
        high_risk: isHighRisk(node),
        children: node.children ? node.children.map(enrichNode) : []
      };
      return enriched;
    };

    return tree.map(enrichNode);
  };

  const generateBasicHtml = (tree, processes) => {
    // Helper function to check if process is high risk
    const isSuspiciousPath = (exePath) => {
      if (!exePath) return false;
      const pathLower = exePath.toLowerCase();
      const suspiciousPaths = [
        "c:\\users",           // User directories
        "c:\\temp",            // Temp directories
        "c:\\tmp",             // Alternative temp
        "c:\\windows\\temp",   // Windows temp directory
      ];
      return suspiciousPaths.some(path => pathLower.startsWith(path));
    };

    const isHighRisk = (process) => {
      const hasHash = !!(process.sha1 || process.sha256 || process.md5);
      if (!hasHash) return false;

      const isElevated = process.tokenElevated;
      const isUntrusted = process.authenticodeTrusted === 'untrusted';
      const fromSuspiciousPath = isSuspiciousPath(process.exe);
      const isSuspicious = isUntrusted || fromSuspiciousPath;

      return ((isElevated && isSuspicious) || fromSuspiciousPath) && hasHash;
    };

    const renderProcess = (proc, level = 0) => {
      const elevatedClass = proc.tokenElevated ? ' elevated' : '';
      const trustClass = proc.authenticodeTrusted === 'trusted' ? ' trusted' :
        proc.authenticodeTrusted === 'untrusted' ? ' untrusted' : '';
      const highRisk = isHighRisk(proc);
      const riskClass = highRisk ? ' high-risk' : '';

      // สร้าง security badges
      let securityBadges = '';

      // High Risk Badge (แสดงก่อนเสมอถ้าเป็น high risk)
      if (highRisk) {
        securityBadges += '<span class="status-badge high-risk">🚨 HIGH RISK</span>';
      }

      if (proc.tokenElevated) {
        securityBadges += '<span class="status-badge elevated">🔴 ELEVATED</span>';
      }
      if (proc.authenticodeTrusted) {
        const trustIcon = proc.authenticodeTrusted === 'trusted' ? '🛡️' : '⚠️';
        securityBadges += `<span class="status-badge ${proc.authenticodeTrusted}">${trustIcon} ${proc.authenticodeTrusted.toUpperCase()}</span>`;
      } else {
        securityBadges += '<span class="status-badge unknown">❓ UNKNOWN</span>';
      }

      const indentStyle = level > 0 ? `style="margin-left: ${level * 24}px; margin-top: 8px;"` : '';

      let html = `
        <div class="process-item${elevatedClass}${trustClass}${riskClass}" ${indentStyle}>
          <div class="process-card">
            <div class="process-card-header">
              <div class="process-main-info">
                <span class="process-name">${proc.name}</span>
                <span class="process-pid">PID: ${proc.pid}</span>
                ${proc.ppid ? `<span class="process-ppid">PPID: ${proc.ppid}</span>` : ''}
              </div>
              <div class="process-user">👤 ${proc.username || 'N/A'}</div>
            </div>
            <div class="process-badges">${securityBadges}</div>
            ${proc.commandLine ? `<div class="command-line"><span class="cmd-label">Command:</span> <span class="cmd-text">${proc.commandLine}</span></div>` : ''}
            ${proc.exe ? `<div class="exe-path"><span class="path-label">Executable:</span> <span class="path-text">${proc.exe}</span></div>` : ''}
            ${(proc.sha1 || proc.md5) ? `<div class="hash-info">
              ${proc.sha1 ? `<span class="hash-badge">SHA1: ${proc.sha1.substring(0, 16)}...</span>` : ''}
              ${proc.md5 ? `<span class="hash-badge">MD5: ${proc.md5.substring(0, 16)}...</span>` : ''}
            </div>` : ''}
          </div>
        </div>`;

      if (proc.children && proc.children.length > 0) {
        proc.children.forEach(child => {
          html += renderProcess(child, level + 1);
        });
      }

      return html;
    };

    const stats = generateBasicStats(processes);

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Process Tree - ${clientId}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
            background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
            padding: 20px;
            min-height: 100vh;
          }
          .container {
            max-width: 1400px;
            margin: 0 auto;
          }
          .process-item {
            animation: slideIn 0.3s ease-out forwards;
          }
          @keyframes slideIn {
            from { opacity: 0; transform: translateX(-10px); }
            to { opacity: 1; transform: translateX(0); }
          }
          .process-card {
            background: white;
            border-radius: 12px;
            padding: 16px;
            margin-bottom: 12px;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
            border-left: 4px solid #667eea;
            transition: all 0.3s ease;
          }
          .process-card:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.12);
          }
          .process-item.elevated .process-card {
            border-left-color: #f83600;
            background: linear-gradient(135deg, #fff5f5 0%, #ffffff 100%);
          }
          .process-item.trusted .process-card {
            border-left-color: #11998e;
          }
          .process-item.untrusted .process-card {
            border-left-color: #f5576c;
          }
          .process-item.high-risk .process-card {
            border-left-color: #ff416c;
            border-left-width: 6px;
            background: linear-gradient(135deg, #ffe6e6 0%, #ffffff 100%);
            box-shadow: 0 4px 15px rgba(255, 65, 108, 0.2);
          }
          .process-card-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
            flex-wrap: wrap;
            gap: 10px;
          }
          .process-main-info {
            display: flex;
            align-items: center;
            gap: 12px;
            flex-wrap: wrap;
          }
          .process-name {
            font-size: 16px;
            font-weight: 700;
            color: #2c3e50;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
          }
          .process-pid {
            background: #667eea;
            color: white;
            padding: 4px 10px;
            border-radius: 20px;
            font-size: 12px;
            font-weight: 600;
          }
          .process-ppid {
            background: #e9ecef;
            color: #6c757d;
            padding: 4px 10px;
            border-radius: 20px;
            font-size: 11px;
            font-weight: 600;
          }
          .process-user {
            color: #6c757d;
            font-size: 13px;
            padding: 6px 12px;
            background: #f8f9fa;
            border-radius: 20px;
            font-weight: 500;
          }
          .process-badges {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin-bottom: 12px;
          }
          .status-badge {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 5px 12px;
            border-radius: 20px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .status-badge.elevated {
            background: linear-gradient(135deg, #f83600 0%, #f9d423 100%);
            color: white;
          }
          .status-badge.trusted {
            background: linear-gradient(135deg, #11998e 0%, #38ef7d 100%);
            color: white;
          }
          .status-badge.untrusted {
            background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
            color: white;
          }
          .status-badge.unknown {
            background: linear-gradient(135deg, #bdc3c7 0%, #2c3e50 100%);
            color: white;
          }
          .status-badge.high-risk {
            background: linear-gradient(135deg, #ff416c 0%, #ff4b2b 100%);
            color: white;
            animation: pulse-glow 2s ease-in-out infinite;
          }
          @keyframes pulse-glow {
            0%, 100% { box-shadow: 0 2px 8px rgba(255, 65, 108, 0.4); }
            50% { box-shadow: 0 2px 16px rgba(255, 65, 108, 0.7); }
          }
          .command-line, .exe-path {
            background: #f8f9fa;
            padding: 10px 14px;
            border-radius: 8px;
            font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
            font-size: 13px;
            line-height: 1.5;
            margin-bottom: 8px;
            word-break: break-all;
          }
          .cmd-label, .path-label {
            color: #6c757d;
            font-weight: 600;
            margin-right: 8px;
          }
          .cmd-text {
            color: #495057;
          }
          .path-text {
            color: #6c757d;
            word-break: break-all;
          }
          .hash-info {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin-top: 8px;
          }
          .hash-badge {
            background: #e9ecef;
            color: #495057;
            padding: 4px 10px;
            border-radius: 6px;
            font-family: 'Consolas', 'Monaco', monospace;
            font-size: 11px;
            font-weight: 500;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="process-tree">
            ${tree.map(root => renderProcess(root)).join('')}
          </div>
        </div>
      </body>
      </html>`;
  };

  const generateTextTree = (tree) => {
    // Helper function to check if process is high risk
    const isSuspiciousPath = (exePath) => {
      if (!exePath) return false;
      const pathLower = exePath.toLowerCase();
      const suspiciousPaths = [
        "c:\\users",           // User directories
        "c:\\temp",            // Temp directories
        "c:\\tmp",             // Alternative temp
        "c:\\windows\\temp",   // Windows temp directory
      ];
      return suspiciousPaths.some(path => pathLower.startsWith(path));
    };

    const isHighRisk = (process) => {
      const hasHash = !!(process.sha1 || process.sha256 || process.md5);
      if (!hasHash) return false;

      const isElevated = process.tokenElevated;
      const isUntrusted = process.authenticodeTrusted === 'untrusted';
      const fromSuspiciousPath = isSuspiciousPath(process.exe);
      const isSuspicious = isUntrusted || fromSuspiciousPath;

      return ((isElevated && isSuspicious) || fromSuspiciousPath) && hasHash;
    };

    const renderTextProcess = (proc, prefix = '', isLast = true) => {
      const connector = isLast ? '└── ' : '├── ';
      let result = `${prefix}${connector}${proc.name} (PID: ${proc.pid}, User: ${proc.username})`;

      // เพิ่ม security badges
      const badges = [];

      // High Risk Badge แสดงก่อน
      if (isHighRisk(proc)) {
        badges.push('🚨HIGH RISK');
      }

      if (proc.tokenElevated) badges.push('ELEVATED');
      if (proc.authenticodeTrusted) {
        const trustIcon = proc.authenticodeTrusted === 'trusted' ? '🛡️' : '⚠️';
        badges.push(`${trustIcon}${proc.authenticodeTrusted.toUpperCase()}`);
      } else {
        badges.push('❓UNKNOWN');
      }

      if (badges.length > 0) {
        result += ` [${badges.join(', ')}]`;
      }

      result += '\n';

      if (proc.commandLine) {
        const cmdPrefix = prefix + (isLast ? '    ' : '│   ');
        result += `${cmdPrefix}Command: ${proc.commandLine}\n`;
      }

      if (proc.exe) {
        const exePrefix = prefix + (isLast ? '    ' : '│   ');
        result += `${exePrefix}Executable: ${proc.exe}\n`;
      }

      if (proc.children && proc.children.length > 0) {
        const childPrefix = prefix + (isLast ? '    ' : '│   ');
        proc.children.forEach((child, index) => {
          const isLastChild = index === proc.children.length - 1;
          result += renderTextProcess(child, childPrefix, isLastChild);
        });
      }

      return result;
    };

    return tree.map(root => renderTextProcess(root)).join('\n');
  };

  const generateBasicStats = (processes) => {
    // Helper function to check if process is from suspicious path
    const isSuspiciousPath = (exePath) => {
      if (!exePath) return false;
      // Normalize path (handle both single and double backslashes)
      const pathLower = exePath.toLowerCase().replace(/\\\\/g, '\\');
      const suspiciousPaths = [
        "c:\\users",           // User directories
        "c:\\temp",            // Temp directories
        "c:\\tmp",             // Alternative temp
        "c:\\windows\\temp",   // Windows temp directory
      ];
      return suspiciousPaths.some(path => pathLower.startsWith(path));
    };

    // Helper function to determine high risk (matches Python logic)
    // IMPORTANT: Keep this logic in sync with analyze_high_risk_processes() in velociraptor_agent.py
    const isHighRisk = (process) => {
      const hasHash = process.sha1 || process.sha256 || process.md5;
      if (!hasHash) return false;

      const isElevated = process.tokenElevated;
      const isTrusted = process.authenticodeTrusted === 'trusted';
      const isUntrusted = process.authenticodeTrusted === 'untrusted';
      const fromSuspiciousPath = isSuspiciousPath(process.exe);

      const isSuspicious = isUntrusted || fromSuspiciousPath;

      // Debug logging for high risk calculation
      if (isElevated && (isUntrusted || fromSuspiciousPath)) {
        console.log(`🔍 High Risk Debug for ${process.name}:`, {
          hasHash: !!hasHash,
          isElevated,
          isUntrusted,
          fromSuspiciousPath,
          isSuspicious,
          exe: process.exe,
          normalizedPath: process.exe ? process.exe.toLowerCase().replace(/\\\\/g, '\\') : null
        });
      }

      // High risk if: ((elevated AND suspicious) OR suspicious path) AND has hash
      return ((isElevated && isSuspicious) || fromSuspiciousPath) && hasHash;
    };

    // Debug high risk calculation
    const highRiskProcesses = processes.filter(p => isHighRisk(p));
    console.log(`🔍 High Risk Debug: Found ${highRiskProcesses.length} high risk processes`);
    if (highRiskProcesses.length > 0) {
      console.log('🚨 High Risk Processes:', highRiskProcesses.map(p => ({
        name: p.name,
        pid: p.pid,
        elevated: p.tokenElevated,
        trusted: p.authenticodeTrusted,
        hasHash: !!(p.sha1 || p.sha256 || p.md5),
        exe: p.exe
      })));
    }

    return {
      totalProcesses: processes.length,
      elevatedProcesses: processes.filter(p => p.tokenElevated).length,
      trustedProcesses: processes.filter(p => p.authenticodeTrusted === 'trusted').length,
      untrustedProcesses: processes.filter(p => p.authenticodeTrusted === 'untrusted').length,
      unknownProcesses: processes.filter(p => !p.authenticodeTrusted).length,
      uniqueUsers: new Set(processes.map(p => p.username)).size,
      // Security analysis - using same logic as Python analysis
      riskyProcesses: highRiskProcesses.length,
      systemProcesses: processes.filter(p => p.username.includes('SYSTEM')).length,
      userProcesses: processes.filter(p => !p.username.includes('SYSTEM')).length
    };
  };

  const downloadVisualization = (format) => {
    let content, filename, mimeType;

    switch (format) {
      case 'html':
        content = visualizationHtml;
        filename = `process_tree_${clientId}_${Date.now()}.html`;
        mimeType = 'text/html';
        break;
      case 'text':
        content = textTree;
        filename = `process_tree_${clientId}_${Date.now()}.txt`;
        mimeType = 'text/plain';
        break;
      case 'json':
        content = jsonTree;
        filename = `process_tree_${clientId}_${Date.now()}.json`;
        mimeType = 'application/json';
        break;
      default:
        return;
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!pslistData) {
    return (
      <div className="process-tree-container">
        <div className="no-data">
          <p>No process list data available for visualization</p>
        </div>
      </div>
    );
  }

  return (
    <div className="process-tree-container">
      <div className="tree-header">
        <h3>Process Tree Visualization</h3>
        <div className="tree-controls">
          <div className="view-mode-selector">
            <button
              onClick={() => setActiveModal('interactive')}
              className="view-btn"
              title="View interactive process tree"
            >
              <i className="fas fa-project-diagram"></i> Interactive
            </button>
            <button
              onClick={() => setActiveModal('text')}
              className="view-btn"
              title="View as text tree"
            >
              <i className="fas fa-file-alt"></i> Text
            </button>
            <button
              onClick={() => setActiveModal('json')}
              className="view-btn"
              title="View as JSON"
            >
              <i className="fas fa-code"></i> JSON
            </button>
          </div>

        </div>
      </div>

      {error && (
        <div className="error-message">
          <p>{error}</p>
        </div>
      )}

      {isGenerating && (
        <div className="loading-message">
          <p>Generating process tree visualization...</p>
          <div className="spinner"></div>
        </div>
      )}

      {treeStats && (
        <div className="tree-stats">
          <div className="stat-item">
            <span className="stat-label">Total Processes</span>
            <span className="stat-value">{treeStats.totalProcesses || 0}</span>
          </div>
          <div className="stat-item elevated">
            <span className="stat-label">Elevated</span>
            <span className="stat-value elevated">{treeStats.elevatedProcesses || 0}</span>
          </div>
          <div className="stat-item trusted">
            <span className="stat-label">Trusted</span>
            <span className="stat-value trusted">{treeStats.trustedProcesses || 0}</span>
          </div>
          <div className="stat-item untrusted">
            <span className="stat-label">Untrusted</span>
            <span className="stat-value untrusted">{treeStats.untrustedProcesses || 0}</span>
          </div>
          <div className="stat-item unknown">
            <span className="stat-label">Unknown</span>
            <span className="stat-value unknown">{treeStats.unknownProcesses || 0}</span>
          </div>
          {treeStats.riskyProcesses > 0 && (
            <div className="stat-item risky">
              <span className="stat-label">High Risk</span>
              <span className="stat-value risky">{treeStats.riskyProcesses}</span>
            </div>
          )}
        </div>
      )}

      <div className="tree-content-placeholder">
        <p className="placeholder-text">Click the buttons above to visualize the process tree in regular, text or JSON format.</p>
      </div>

      {/* Modal Overlay */}
      {activeModal && (
        <div className="tree-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="tree-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="tree-modal-header">
              <h3>
                {activeModal === 'interactive' && 'Interactive Process Tree'}
                {activeModal === 'text' && 'Text Process Tree'}
                {activeModal === 'json' && 'JSON Process Tree'}
              </h3>
              <div className="tree-modal-actions">
                <button className="modal-download-btn" onClick={() => downloadVisualization(activeModal === 'interactive' ? 'html' : activeModal)}>
                  <i className="fas fa-download"></i> Download
                </button>
                <button className="modal-close-btn" onClick={() => setActiveModal(null)}>
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>

            <div className="tree-modal-content">
              {activeModal === 'interactive' && visualizationHtml && (
                <div className="interactive-tree full-height">
                  <iframe
                    ref={iframeRef}
                    srcDoc={visualizationHtml}
                    className="modal-iframe"
                    title="Process Tree Visualization"
                  />
                </div>
              )}

              {activeModal === 'text' && (
                <div className="text-tree full-height">
                  <pre>{textTree}</pre>
                </div>
              )}

              {activeModal === 'json' && (
                <div className="json-tree full-height">
                  <pre>{jsonTree}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProcessTreeVisualization;