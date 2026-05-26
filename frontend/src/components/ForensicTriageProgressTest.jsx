import React, { useState } from 'react';
import { ForensicTriageProgressContainer, startForensicTriageTracking } from './ForensicTriageProgress';
import './ForensicTriageProgress.css';

/**
 * Test component for Forensic Triage Progress
 * Use this to verify the progress tracking works
 */
const ForensicTriageProgressTest = () => {
  const [testClientId, setTestClientId] = useState('C.test123');
  const [testFlowId, setTestFlowId] = useState('F.test456');
  const [testHostname, setTestHostname] = useState('TEST-MACHINE');

  const handleStartTest = () => {
    console.log('🧪 Starting test tracking...');
    console.log('Client ID:', testClientId);
    console.log('Flow ID:', testFlowId);
    console.log('Hostname:', testHostname);

    // Call the function to start tracking
    startForensicTriageTracking(testClientId, testFlowId, testHostname);

    console.log('✅ Event dispatched!');
  };

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{
        background: 'white',
        padding: '20px',
        borderRadius: '8px',
        marginBottom: '20px',
        boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
      }}>
        <h2>🧪 Forensic Triage Progress Test</h2>
        <p style={{ color: '#666', marginBottom: '20px' }}>
          Test the progress tracking component without needing a real flow
        </p>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '600' }}>
            Client ID:
          </label>
          <input
            type="text"
            value={testClientId}
            onChange={(e) => setTestClientId(e.target.value)}
            style={{
              width: '100%',
              padding: '8px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '600' }}>
            Flow ID:
          </label>
          <input
            type="text"
            value={testFlowId}
            onChange={(e) => setTestFlowId(e.target.value)}
            style={{
              width: '100%',
              padding: '8px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>

        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: '600' }}>
            Hostname:
          </label>
          <input
            type="text"
            value={testHostname}
            onChange={(e) => setTestHostname(e.target.value)}
            style={{
              width: '100%',
              padding: '8px',
              border: '1px solid #ddd',
              borderRadius: '4px'
            }}
          />
        </div>

        <button
          onClick={handleStartTest}
          style={{
            background: '#4caf50',
            color: 'white',
            padding: '12px 24px',
            border: 'none',
            borderRadius: '6px',
            fontSize: '16px',
            fontWeight: '600',
            cursor: 'pointer'
          }}
        >
          🚀 Start Test Progress Tracking
        </button>

        <div style={{
          marginTop: '15px',
          padding: '10px',
          background: '#f0f0f0',
          borderRadius: '4px',
          fontSize: '13px',
          fontFamily: 'monospace'
        }}>
          <strong>Instructions:</strong><br />
          1. Click the button above to start tracking<br />
          2. Progress bar should appear below<br />
          3. Open browser console to see debug messages<br />
          4. Note: This test won't connect to real backend API
        </div>
      </div>

      {/* Progress Container - This is where progress bars will appear */}
      <ForensicTriageProgressContainer apiBaseUrl="" />

      <div style={{
        marginTop: '20px',
        padding: '15px',
        background: '#fff3cd',
        borderRadius: '6px',
        fontSize: '14px'
      }}>
        <strong>⚠️ Note:</strong> If progress bar appears but shows errors, it means:
        <ul style={{ marginTop: '10px', marginBottom: '0' }}>
          <li>Backend API is not running (this is expected in test mode)</li>
          <li>The component is working correctly!</li>
          <li>In real usage with backend, it will fetch real progress data</li>
        </ul>
      </div>
    </div>
  );
};

export default ForensicTriageProgressTest;
