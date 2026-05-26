import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

// Module-level session store — persists across navigations, cleared on End Session
const shellSessions = new Map();

const LiveShell = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const clientId = searchParams.get('client_id') || '';
  const hostname = searchParams.get('hostname') || 'Unknown';
  const osType = searchParams.get('os_type') || 'windows';
  const online = searchParams.get('online') !== 'false';

  const [command, setCommand] = useState('');
  const [outputEntries, setOutputEntries] = useState(() => shellSessions.get(clientId)?.entries || []);
  const [executing, setExecuting] = useState(false);
  const [timeout, setTimeout_] = useState(30);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const outputRef = useRef(null);
  const inputRef = useRef(null);
  const pollingRef = useRef(null);

  const prompt = osType.toLowerCase().includes('linux') ? '$' : 'PS>';

  // Load command history from localStorage
  const getHistory = useCallback(() => {
    try {
      const raw = localStorage.getItem(`shell_history_${clientId}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, [clientId]);

  const saveToHistory = useCallback((cmd) => {
    const history = getHistory();
    if (history.length === 0 || history[history.length - 1] !== cmd) {
      history.push(cmd);
    }
    if (history.length > 50) {
      history.splice(0, history.length - 50);
    }
    localStorage.setItem(`shell_history_${clientId}`, JSON.stringify(history));
  }, [clientId, getHistory]);

  // Save session + auto-scroll
  useEffect(() => {
    if (clientId && outputEntries.length > 0) {
      shellSessions.set(clientId, { entries: outputEntries });
    }
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [outputEntries, clientId]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, []);

  // Focus input on mount
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  const getAuthHeaders = () => {
    const token = localStorage.getItem('dfir_auth_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const executeCommand = async () => {
    const trimmed = command.trim();
    if (!trimmed || executing) return;

    saveToHistory(trimmed);
    setHistoryIndex(-1);

    // Append prompt + command to output
    setOutputEntries((prev) => [
      ...prev,
      { type: 'command', text: `${prompt} ${trimmed}` },
    ]);
    setCommand('');
    setExecuting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/endpoint-actions/shell/execute`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          client_id: clientId,
          os_type: osType,
          command: trimmed,
          timeout: timeout,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || errData.message || `HTTP ${res.status}`);
      }

      const data = await res.json();
      const flowId = data.flow_id;

      if (!flowId) {
        throw new Error('No flow_id returned from server');
      }

      // Poll for result
      pollForResult(flowId);
    } catch (err) {
      setOutputEntries((prev) => [
        ...prev,
        { type: 'error', text: `Error: ${err.message}` },
      ]);
      setExecuting(false);
      if (inputRef.current) inputRef.current.focus();
    }
  };

  const pollForResult = (flowId) => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
    }

    pollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/endpoint-actions/shell/result/${clientId}/${flowId}?os_type=${encodeURIComponent(osType)}`,
          { headers: getAuthHeaders() }
        );

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();

        if (data.status === 'FINISHED') {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
          const output = data.output || data.stdout || data.result || '(no output)';
          setOutputEntries((prev) => [
            ...prev,
            { type: 'output', text: output },
          ]);
          setExecuting(false);
          if (inputRef.current) inputRef.current.focus();
        } else if (data.status === 'ERROR') {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
          const errMsg = data.error || data.message || 'Command execution failed';
          setOutputEntries((prev) => [
            ...prev,
            { type: 'error', text: `Error: ${errMsg}` },
          ]);
          setExecuting(false);
          if (inputRef.current) inputRef.current.focus();
        }
        // Otherwise keep polling (status is RUNNING or similar)
      } catch (err) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
        setOutputEntries((prev) => [
          ...prev,
          { type: 'error', text: `Polling error: ${err.message}` },
        ]);
        setExecuting(false);
        if (inputRef.current) inputRef.current.focus();
      }
    }, 2000);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeCommand();
      return;
    }

    const history = getHistory();
    if (history.length === 0) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const newIndex = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(newIndex);
      setCommand(history[newIndex]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex === -1) return;
      const newIndex = historyIndex + 1;
      if (newIndex >= history.length) {
        setHistoryIndex(-1);
        setCommand('');
      } else {
        setHistoryIndex(newIndex);
        setCommand(history[newIndex]);
      }
    }
  };

  const clearOutput = () => {
    setOutputEntries([]);
    shellSessions.delete(clientId);
  };

  const endSession = () => {
    if (!window.confirm('End this shell session? All output will be cleared.')) return;
    clearOutput();
    navigate('/clientManagement');
  };

  // -- Styles --

  const styles = {
    container: {
      display: 'flex',
      flexDirection: 'column',
      height: '100vh',
      backgroundColor: '#111',
      color: '#d4d4d4',
      fontFamily: "Consolas, 'Courier New', monospace",
    },
    header: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 16px',
      backgroundColor: '#252526',
      borderBottom: '1px solid #333',
      flexShrink: 0,
    },
    headerLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
    },
    backButton: {
      background: 'none',
      border: '1px solid #555',
      color: '#d4d4d4',
      padding: '6px 12px',
      borderRadius: '4px',
      cursor: 'pointer',
      fontSize: '13px',
      fontFamily: "Consolas, 'Courier New', monospace",
    },
    clientInfo: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      fontSize: '13px',
    },
    osBadge: {
      padding: '2px 8px',
      borderRadius: '3px',
      fontSize: '11px',
      fontWeight: 'bold',
      backgroundColor: osType.toLowerCase().includes('linux') ? '#264f36' : '#1e3a5f',
      color: osType.toLowerCase().includes('linux') ? '#4ec970' : '#4fc1ff',
      border: `1px solid ${osType.toLowerCase().includes('linux') ? '#4ec970' : '#4fc1ff'}`,
    },
    headerRight: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
    },
    clearButton: {
      background: 'none',
      border: '1px solid #555',
      color: '#d4d4d4',
      padding: '6px 12px',
      borderRadius: '4px',
      cursor: 'pointer',
      fontSize: '12px',
      fontFamily: "Consolas, 'Courier New', monospace",
    },
    timeoutSelect: {
      backgroundColor: '#333',
      color: '#d4d4d4',
      border: '1px solid #555',
      borderRadius: '4px',
      padding: '5px 8px',
      fontSize: '12px',
      fontFamily: "Consolas, 'Courier New', monospace",
    },
    outputArea: {
      flex: 1,
      overflowY: 'auto',
      padding: '12px 16px',
      backgroundColor: '#1e1e1e',
      fontSize: '13px',
      lineHeight: '1.5',
    },
    commandLine: {
      color: '#569cd6',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-all',
      marginBottom: '2px',
    },
    outputLine: {
      color: '#d4d4d4',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-all',
      marginBottom: '12px',
    },
    errorLine: {
      color: '#f44747',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-all',
      marginBottom: '12px',
    },
    executingIndicator: {
      color: '#dcdcaa',
      marginBottom: '12px',
    },
    inputBar: {
      display: 'flex',
      alignItems: 'center',
      padding: '8px 16px',
      backgroundColor: '#252526',
      borderTop: '1px solid #333',
      gap: '8px',
      flexShrink: 0,
    },
    promptLabel: {
      color: '#569cd6',
      fontWeight: 'bold',
      fontSize: '13px',
      flexShrink: 0,
    },
    commandInput: {
      flex: 1,
      backgroundColor: '#1e1e1e',
      color: '#d4d4d4',
      border: '1px solid #444',
      borderRadius: '4px',
      padding: '8px 10px',
      fontSize: '13px',
      fontFamily: "Consolas, 'Courier New', monospace",
      outline: 'none',
    },
    executeButton: {
      backgroundColor: '#0e639c',
      color: '#fff',
      border: 'none',
      borderRadius: '4px',
      padding: '8px 16px',
      cursor: 'pointer',
      fontSize: '13px',
      fontFamily: "Consolas, 'Courier New', monospace",
      flexShrink: 0,
    },
    executeButtonDisabled: {
      backgroundColor: '#333',
      color: '#666',
      border: 'none',
      borderRadius: '4px',
      padding: '8px 16px',
      cursor: 'not-allowed',
      fontSize: '13px',
      fontFamily: "Consolas, 'Courier New', monospace",
      flexShrink: 0,
    },
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <button
            style={styles.backButton}
            onClick={() => navigate('/clientManagement')}
            onMouseEnter={(e) => (e.target.style.borderColor = '#999')}
            onMouseLeave={(e) => (e.target.style.borderColor = '#555')}
          >
            &larr; Back
          </button>
          <div style={styles.clientInfo}>
            <span style={{ color: '#ccc', fontWeight: 'bold' }}>{hostname}</span>
            <span style={{ color: '#888' }}>|</span>
            <span style={{ color: '#888', fontSize: '12px' }}>{clientId}</span>
            <span style={styles.osBadge}>
              {osType.toLowerCase().includes('linux') ? 'Linux' : 'Windows'}
            </span>
          </div>
        </div>
        <div style={styles.headerRight}>
          <label style={{ color: '#888', fontSize: '12px' }}>Timeout:</label>
          <select
            style={styles.timeoutSelect}
            value={timeout}
            onChange={(e) => setTimeout_(Number(e.target.value))}
          >
            <option value={15}>15s</option>
            <option value={30}>30s</option>
            <option value={60}>60s</option>
            <option value={120}>120s</option>
            <option value={300}>300s</option>
          </select>
          <button
            style={styles.clearButton}
            onClick={clearOutput}
            onMouseEnter={(e) => (e.target.style.borderColor = '#999')}
            onMouseLeave={(e) => (e.target.style.borderColor = '#555')}
          >
            Clear Output
          </button>
          <button
            style={{ ...styles.clearButton, borderColor: '#dc2626', color: '#f87171' }}
            onClick={endSession}
            onMouseEnter={(e) => { e.target.style.borderColor = '#f87171'; e.target.style.backgroundColor = '#2d1216'; }}
            onMouseLeave={(e) => { e.target.style.borderColor = '#dc2626'; e.target.style.backgroundColor = 'transparent'; }}
          >
            End Session
          </button>
        </div>
      </div>

      {/* Terminal Output */}
      <div ref={outputRef} style={styles.outputArea}>
        {!online && (
          <div style={{ color: '#f44747', padding: '20px 0', display: 'flex', alignItems: 'center', gap: 10 }}>
            <i className="fas fa-exclamation-triangle" style={{ fontSize: 18 }}></i>
            <span>This client is <strong>offline</strong>. Shell commands cannot be executed until the client reconnects.</span>
          </div>
        )}
        {outputEntries.length === 0 && !executing && online && (
          <div style={{ color: '#666', fontStyle: 'italic' }}>
            Live Shell ready. Type a command below and press Enter.
          </div>
        )}
        {outputEntries.map((entry, idx) => {
          if (entry.type === 'command') {
            return (
              <div key={idx} style={styles.commandLine}>
                {entry.text}
              </div>
            );
          } else if (entry.type === 'error') {
            return (
              <pre key={idx} style={styles.errorLine}>
                {entry.text}
              </pre>
            );
          } else {
            return (
              <pre key={idx} style={styles.outputLine}>
                {entry.text}
              </pre>
            );
          }
        })}
        {executing && (
          <div style={styles.executingIndicator}>
            Executing...
          </div>
        )}
      </div>

      {/* Input Bar */}
      <div style={styles.inputBar}>
        <span style={styles.promptLabel}>{prompt}</span>
        <input
          ref={inputRef}
          type="text"
          style={styles.commandInput}
          value={command}
          onChange={(e) => {
            setCommand(e.target.value);
            setHistoryIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={online ? "Type a command..." : "Client offline — shell unavailable"}
          disabled={executing || !online}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          style={(executing || !online) ? styles.executeButtonDisabled : styles.executeButton}
          onClick={executeCommand}
          disabled={executing || !online}
        >
          Execute
        </button>
      </div>
    </div>
  );
};

export default LiveShell;
