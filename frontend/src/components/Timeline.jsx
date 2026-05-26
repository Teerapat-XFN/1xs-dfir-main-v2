import React, { useState, useEffect, useMemo } from 'react';
import './Timeline.css';

const Timeline = ({ analysisResults }) => {
  const [selectedEventType, setSelectedEventType] = useState('all');
  const [timeRange, setTimeRange] = useState('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [appliedStartDate, setAppliedStartDate] = useState('');
  const [appliedEndDate, setAppliedEndDate] = useState('');

  // Extract timeline events from analysis results
  const timelineEvents = useMemo(() => {
    if (!analysisResults) {
      console.log('Timeline: No analysisResults');
      return [];
    }

    console.log('Timeline: analysisResults keys:', Object.keys(analysisResults));

    // ถ้ามี timeline data จาก backend ให้ใช้ข้อมูลนั้นก่อน
    if (analysisResults.timeline && analysisResults.timeline.events) {
      console.log('Using timeline data from backend:', analysisResults.timeline);

      // แปลง backend format ให้เข้ากับ frontend
      return analysisResults.timeline.events.map(event => ({
        timestamp: new Date(event.timestamp),
        type: event.event_type,
        icon: event.icon,
        title: event.title,
        description: event.description,
        source: event.tool_name.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
        details: event.details,
        priority: event.priority
      }));
    }

    // ถ้าไม่มี ให้ extract จาก tool data
    console.log('Extracting timeline from tool data...');
    const events = [];

    // Helper function to parse various date formats
    const parseDate = (dateStr) => {
      if (!dateStr) return null;

      try {
        // Handle epoch timestamps (numbers)
        if (typeof dateStr === 'number') {
          return new Date(dateStr > 1e10 ? dateStr : dateStr * 1000);
        }

        // Handle string dates
        const date = new Date(dateStr);
        if (!isNaN(date.getTime()) && date.getFullYear() > 1980) {
          return date;
        }

        return null;
      } catch (e) {
        return null;
      }
    };

    // Extract events from different tools
    const toolExtractors = {
      scheduled_tasks: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.LastRun || item.NextRunTime || item.CreationDate),
          type: 'scheduled_task',
          icon: '⏰',
          title: `Scheduled Task: ${item.TaskName || item.Name || 'Unknown'}`,
          description: item.TaskPath || item.Actions || 'Scheduled task execution',
          source: 'Scheduled Tasks',
          details: {
            path: item.TaskPath,
            enabled: item.Enabled,
            lastResult: item.LastTaskResult
          },
          priority: item.Enabled === 'True' ? 'medium' : 'low'
        })).filter(event => event.timestamp);
      },

      amcache: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.LastModified || item.LastExecuted || item.CreationTime),
          type: 'execution',
          icon: '📦',
          title: `Program Execution: ${item.Name || item.ExecutableName || 'Unknown'}`,
          description: item.FullPath || item.Path || 'Program executed',
          source: 'AMCache',
          details: {
            path: item.FullPath,
            hash: item.SHA1 || item.MD5,
            size: item.FileSize
          },
          priority: 'medium'
        })).filter(event => event.timestamp);
      },

      bam: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.ExecutionTime || item.LastExecuted || item.Timestamp),
          type: 'execution',
          icon: '🎯',
          title: `BAM Execution: ${item.ApplicationName || item.Name || 'Unknown'}`,
          description: item.FullPath || item.Path || 'Background application execution',
          source: 'BAM',
          details: {
            path: item.FullPath,
            userId: item.UserSid || item.UserId
          },
          priority: 'medium'
        })).filter(event => event.timestamp);
      },

      userassist: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.LastExecuted || item.LastRun || item.Timestamp),
          type: 'user_activity',
          icon: '👤',
          title: `User Activity: ${item.Name || item.ApplicationName || 'Unknown'}`,
          description: item.FullPath || item.Path || 'User program execution',
          source: 'UserAssist',
          details: {
            path: item.FullPath,
            runCount: item.RunCount || item.Count,
            version: item.Version
          },
          priority: 'high'
        })).filter(event => event.timestamp);
      },

      shimcache: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.LastModified || item.LastWriteTime || item.ModTime),
          type: 'file_access',
          icon: '🔄',
          title: `File Access: ${item.Name || item.Path || 'Unknown'}`,
          description: item.FullPath || item.Path || 'File system access',
          source: 'ShimCache',
          details: {
            path: item.FullPath,
            executed: item.Executed || 'Unknown'
          },
          priority: 'medium'
        })).filter(event => event.timestamp);
      },

      prefetch: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.LastExecuted || item.LastRun || item.CreationTime),
          type: 'execution',
          icon: '⚡',
          title: `Prefetch: ${item.ExecutableName || item.Name || 'Unknown'}`,
          description: item.FullPath || item.Path || 'Program prefetch',
          source: 'Prefetch',
          details: {
            path: item.FullPath,
            runCount: item.RunCount || item.TimesExecuted,
            hash: item.Hash
          },
          priority: 'high'
        })).filter(event => event.timestamp);
      },

      linux_pslist: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.CreateTime || item.StartTime || item.Timestamp),
          type: 'process_start',
          icon: '📋',
          title: `Process Start: ${item.Name || item.Comm || 'Unknown'} (PID: ${item.Pid})`,
          description: item.Exe || item.Cmdline || 'Process started',
          source: 'Linux Process List',
          details: {
            pid: item.Pid,
            ppid: item.PPid,
            user: item.User || item.Username,
            command: item.Cmdline
          },
          priority: 'medium'
        })).filter(event => event.timestamp);
      },

      // ============== Windows Event Log Tools ==============
      windows_eventlogs_cleared: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'log_clearing',
          icon: '🗑️',
          title: `Event Log Cleared: ${item.Channel || 'Unknown'}`,
          description: `Log cleared by ${item.UserName || item.SubjectUserName || 'Unknown user'}`,
          source: 'Windows Event Logs - Cleared',
          details: {
            channel: item.Channel,
            eventId: item.EventID || item.Id,
            computer: item.Computer,
            user: item.UserName || item.SubjectUserName,
            backupPath: item.BackupPath
          },
          priority: 'high'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_rdp_auth: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'rdp_authentication',
          icon: '🖥️',
          title: `RDP ${item.EventID === 4624 ? 'Logon' : 'Event'}: ${item.TargetUserName || item.UserName || 'Unknown'}`,
          description: `RDP authentication from ${item.IpAddress || item.SourceNetworkAddress || 'Unknown IP'}`,
          source: 'Windows Event Logs - RDP Auth',
          details: {
            eventId: item.EventID || item.Id,
            targetUser: item.TargetUserName || item.UserName,
            ipAddress: item.IpAddress || item.SourceNetworkAddress,
            logonType: item.LogonType,
            computer: item.Computer,
            sessionId: item.SessionID
          },
          priority: item.EventID === 4625 ? 'high' : 'medium'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_powershell_scriptblock: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'powershell_execution',
          icon: '⚡',
          title: `PowerShell Script Execution`,
          description: item.ScriptBlockText?.substring(0, 100) || item.MessageTotal || 'PowerShell script executed',
          source: 'Windows Event Logs - PowerShell ScriptBlock',
          details: {
            eventId: item.EventID || item.Id || 4104,
            scriptBlock: item.ScriptBlockText?.substring(0, 200),
            path: item.Path,
            computer: item.Computer,
            user: item.UserID || item.UserId
          },
          priority: item.ScriptBlockText?.toLowerCase().includes('invoke') ||
                   item.ScriptBlockText?.toLowerCase().includes('download') ? 'high' : 'medium'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_powershell_module: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'powershell_module',
          icon: '📦',
          title: `PowerShell Module: ${item.ContextInfo || item.Payload || 'Unknown'}`,
          description: item.Payload || item.ContextInfo || 'PowerShell module loaded',
          source: 'Windows Event Logs - PowerShell Module',
          details: {
            eventId: item.EventID || item.Id || 4103,
            contextInfo: item.ContextInfo,
            payload: item.Payload?.substring(0, 200),
            computer: item.Computer,
            user: item.UserID || item.UserId
          },
          priority: 'medium'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_explicit_logon: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'explicit_logon',
          icon: '🔐',
          title: `Explicit Logon: ${item.TargetUserName || item.SubjectUserName || 'Unknown'}`,
          description: `Target: ${item.TargetServerName || item.TargetInfo || 'Unknown'} using ${item.ProcessName || 'Unknown process'}`,
          source: 'Windows Event Logs - Explicit Logon',
          details: {
            eventId: item.EventID || item.Id || 4648,
            subjectUser: item.SubjectUserName,
            targetUser: item.TargetUserName,
            targetServer: item.TargetServerName || item.TargetInfo,
            process: item.ProcessName,
            ipAddress: item.IpAddress,
            computer: item.Computer
          },
          priority: 'high'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_kerberoasting: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'kerberoasting',
          icon: '🎫',
          title: `Kerberoasting Detected: ${item.ServiceName || item.TargetUserName || 'Unknown'}`,
          description: `Suspicious Kerberos ticket request for ${item.ServiceName || 'service'}`,
          source: 'Windows Event Logs - Kerberoasting',
          details: {
            eventId: item.EventID || item.Id || 4769,
            serviceName: item.ServiceName,
            targetUser: item.TargetUserName,
            ticketOptions: item.TicketOptions,
            ticketEncryption: item.TicketEncryptionType,
            ipAddress: item.IpAddress,
            computer: item.Computer
          },
          priority: 'critical'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_modifications: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'log_modification',
          icon: '⚠️',
          title: `Event Log Modified: ${item.Channel || item.LogName || 'Unknown'}`,
          description: `Modification by ${item.UserName || item.SubjectUserName || 'Unknown user'}`,
          source: 'Windows Event Logs - Modifications',
          details: {
            eventId: item.EventID || item.Id,
            channel: item.Channel || item.LogName,
            user: item.UserName || item.SubjectUserName,
            computer: item.Computer,
            modificationType: item.EventType
          },
          priority: 'high'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_scheduled_tasks: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'scheduled_task_event',
          icon: '⏰',
          title: `Scheduled Task Event: ${item.TaskName || 'Unknown'}`,
          description: `Task ${item.EventID === 106 ? 'created' : item.EventID === 140 ? 'updated' : 'triggered'}: ${item.TaskName || 'Unknown'}`,
          source: 'Windows Event Logs - Scheduled Tasks',
          details: {
            eventId: item.EventID || item.Id,
            taskName: item.TaskName,
            actionName: item.ActionName,
            user: item.UserContext || item.UserName,
            computer: item.Computer,
            instanceId: item.InstanceId
          },
          priority: item.EventID === 106 || item.EventID === 140 ? 'high' : 'medium'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_dhcp: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.LeaseExpires),
          type: 'dhcp_activity',
          icon: '🌐',
          title: `DHCP Event: ${item.HostName || 'Unknown'}`,
          description: `IP ${item.IPAddress || 'Unknown'} assigned to ${item.MACAddress || 'Unknown MAC'}`,
          source: 'Windows Event Logs - DHCP',
          details: {
            eventId: item.EventID || item.Id,
            hostname: item.HostName,
            ipAddress: item.IPAddress,
            macAddress: item.MACAddress,
            leaseExpires: item.LeaseExpires,
            computer: item.Computer
          },
          priority: 'low'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_evtx: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'evtx_event',
          icon: '📄',
          title: `Event ID ${item.EventID || item.Id}: ${item.Channel || 'Unknown Channel'}`,
          description: item.Message || item.EventData || 'Windows Event Log entry',
          source: 'Windows Event Logs - EVTX',
          details: {
            eventId: item.EventID || item.Id,
            channel: item.Channel,
            level: item.Level,
            computer: item.Computer,
            provider: item.Provider,
            message: item.Message?.substring(0, 200)
          },
          priority: item.Level === 'Critical' || item.Level === 'Error' ? 'high' : 'medium'
        })).filter(event => event.timestamp);
      },

      windows_eventlogs_evtxhunter: (data) => {
        if (!Array.isArray(data)) return [];
        return data.map(item => ({
          timestamp: parseDate(item.EventTime || item.TimeCreated || item.SystemTime),
          type: 'evtx_hunt',
          icon: '🔍',
          title: `Hunted Event ID ${item.EventID || item.Id}: ${item.Channel || 'Unknown'}`,
          description: item.Message || item.EventData || 'Hunted event log entry',
          source: 'Windows Event Logs - EvtxHunter',
          details: {
            eventId: item.EventID || item.Id,
            channel: item.Channel,
            computer: item.Computer,
            provider: item.Provider,
            keywords: item.Keywords,
            message: item.Message?.substring(0, 200)
          },
          priority: 'high'
        })).filter(event => event.timestamp);
      }
    };

    // Process each tool's data
    Object.entries(analysisResults).forEach(([toolName, toolData]) => {
      if (toolExtractors[toolName] && toolData) {
        const toolEvents = toolExtractors[toolName](toolData);
        events.push(...toolEvents);
      }
    });

    // Sort events by timestamp (newest first)
    return events.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }, [analysisResults]);

  // Filter events based on selected criteria
  const filteredEvents = useMemo(() => {
    let filtered = timelineEvents;

    // Filter by event type
    if (selectedEventType !== 'all') {
      filtered = filtered.filter(event => event.type === selectedEventType);
    }

    // Filter by time range preset
    if (timeRange !== 'all') {
      const now = new Date();
      const timeRanges = {
        '1h': 60 * 60 * 1000,
        '6h': 6 * 60 * 60 * 1000,
        '24h': 24 * 60 * 60 * 1000,
        '7d': 7 * 24 * 60 * 60 * 1000,
        '30d': 30 * 24 * 60 * 60 * 1000
      };
      if (timeRanges[timeRange]) {
        const cutoff = new Date(now - timeRanges[timeRange]);
        filtered = filtered.filter(event => new Date(event.timestamp) > cutoff);
      }
    }

    // Filter by custom date range (applied only when Apply button is clicked)
    if (appliedStartDate) {
      filtered = filtered.filter(event => new Date(event.timestamp) >= new Date(appliedStartDate));
    }
    if (appliedEndDate) {
      filtered = filtered.filter(event => new Date(event.timestamp) <= new Date(appliedEndDate));
    }

    return filtered;
  }, [timelineEvents, selectedEventType, timeRange, appliedStartDate, appliedEndDate]);

  // Get unique event types for filter dropdown
  const eventTypes = useMemo(() => {
    const types = [...new Set(timelineEvents.map(event => event.type))];
    return types.sort();
  }, [timelineEvents]);

  // Group events by date for better visualization
  const groupedEvents = useMemo(() => {
    const groups = {};
    filteredEvents.forEach(event => {
      const dateKey = new Date(event.timestamp).toDateString();
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(event);
    });
    return groups;
  }, [filteredEvents]);

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'critical': return '#721c24';
      case 'high': return '#dc3545';
      case 'medium': return '#ffc107';
      case 'low': return '#28a745';
      default: return '#6c757d';
    }
  };

  if (!analysisResults || timelineEvents.length === 0) {
    return (
      <div className="timeline-container">
        <div className="timeline-header">
          <h3>🕐 Activity Timeline</h3>
          <p>No timeline data available from analysis results</p>
        </div>
      </div>
    );
  }

  return (
    <div className="timeline-container">
      <div className="timeline-header">
        <h3>🕐 Activity Timeline</h3>
        <div className="timeline-stats">
          <span className="stat-item">📊 Total Events: {timelineEvents.length}</span>
          <span className="stat-item">🔍 Filtered: {filteredEvents.length}</span>
        </div>
      </div>

      <div className="timeline-controls">
        <div className="control-group">
          <label>Event Type:</label>
          <select
            value={selectedEventType}
            onChange={(e) => setSelectedEventType(e.target.value)}
            className="timeline-select"
          >
            <option value="all">All Events</option>
            {eventTypes.map(type => (
              <option key={type} value={type}>
                {type.replace('_', ' ').toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <label>Time Range:</label>
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="timeline-select"
          >
            <option value="all">All Time</option>
            <option value="1h">Last Hour</option>
            <option value="6h">Last 6 Hours</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>

        <div className="custom-range-group">
          <div className="control-group">
            <label>Start:</label>
            <input
              type="datetime-local"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="timeline-datetime-input"
            />
          </div>
          <div className="control-group">
            <label>End:</label>
            <input
              type="datetime-local"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="timeline-datetime-input"
            />
          </div>
          <button
            className="timeline-apply-btn"
            onClick={() => { setAppliedStartDate(customStartDate); setAppliedEndDate(customEndDate); }}
          >
            Apply
          </button>
          {(appliedStartDate || appliedEndDate) && (
            <button
              className="timeline-clear-btn"
              onClick={() => { setCustomStartDate(''); setCustomEndDate(''); setAppliedStartDate(''); setAppliedEndDate(''); }}
            >
              ✕ Clear
            </button>
          )}
        </div>
      </div>

      <div className="timeline-content">
        {Object.keys(groupedEvents).length === 0 ? (
          <div className="no-events">
            <p>No events found for the selected filters</p>
          </div>
        ) : (
          Object.entries(groupedEvents).map(([dateKey, events]) => (
            <div key={dateKey} className="timeline-day-group">
              <div className="timeline-date-header">
                <h4>📅 {dateKey}</h4>
                <span className="event-count">{events.length} events</span>
              </div>

              <div className="timeline-events">
                {events.map((event, index) => (
                  <div key={`${dateKey}-${index}`} className={`timeline-event ${event.priority}`}>
                    <div className="event-indicator">
                      <div
                        className="event-dot"
                        style={{ backgroundColor: getPriorityColor(event.priority) }}
                      >
                        <span className="event-icon">{event.icon}</span>
                      </div>
                      {index < events.length - 1 && <div className="event-line"></div>}
                    </div>

                    <div className="event-content">
                      <div className="event-header">
                        <h5 className="event-title">{event.title}</h5>
                        <div className="event-meta">
                          <span className="event-time">
                            {new Date(event.timestamp).toLocaleTimeString()}
                          </span>
                          <span className="event-source">{event.source}</span>
                        </div>
                      </div>

                      <p className="event-description">{event.description}</p>

                      {event.details && (
                        <div className="event-details">
                          {Object.entries(event.details).map(([key, value]) => (
                            value && (
                              <div key={key} className="detail-item">
                                <strong>{key}:</strong> {String(value)}
                              </div>
                            )
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default Timeline;