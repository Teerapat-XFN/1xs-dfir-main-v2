/**
 * Frontend JavaScript for Forensic Triage Progress Tracking
 * With persistent progress bars that survive page refresh
 *
 * Features:
 * - Real-time progress updates via polling
 * - Progress bar with percentage
 * - Auto-resume progress after page refresh
 * - Auto-download when ready
 * - Multiple concurrent flows support
 */

// Configuration
const POLL_INTERVAL_MS = 3000; // Poll every 3 seconds
const MAX_POLL_ATTEMPTS = 1200; // Max 1 hour (1200 * 3 sec)

// Active polling intervals
const activePolls = new Map();

/**
 * Start tracking a new forensic triage flow
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 * @param {string} hostname - Optional hostname for display
 */
async function startForensicTriageTracking(clientId, flowId, hostname = null) {
    console.log('Starting forensic triage tracking:', clientId, flowId);

    try {
        // Call backend to start tracking
        const response = await fetch('/api/forensic-triage/start-tracking', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                client_id: clientId,
                flow_id: flowId
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        // Create progress UI
        createProgressUI(clientId, flowId, hostname || clientId);

        // Start polling for updates
        startPolling(clientId, flowId);

        // Update initial progress
        updateProgressUI(clientId, flowId, result);

        return result;

    } catch (error) {
        console.error('Error starting tracking:', error);
        showError(clientId, flowId, 'Failed to start tracking: ' + error.message);
        throw error;
    }
}

/**
 * Create progress bar UI
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 * @param {string} displayName - Name to display
 */
function createProgressUI(clientId, flowId, displayName) {
    const containerId = getProgressContainerId(clientId, flowId);

    // Check if already exists
    if (document.getElementById(containerId)) {
        return; // Already created
    }

    // Create progress container
    const container = document.createElement('div');
    container.id = containerId;
    container.className = 'forensic-triage-progress';
    container.innerHTML = `
        <div class="progress-header">
            <h4>Forensic Triage Collection</h4>
            <button class="close-btn" onclick="dismissProgress('${clientId}', '${flowId}')">×</button>
        </div>
        <div class="progress-info">
            <div class="client-info">
                <strong>Client:</strong> ${displayName}
            </div>
            <div class="flow-info">
                <strong>Flow:</strong> ${flowId}
            </div>
        </div>
        <div class="progress-status">
            <span class="status-text">Initializing...</span>
            <span class="status-badge status-running">Running</span>
        </div>
        <div class="progress-bar-container">
            <div class="progress-bar" style="width: 0%">
                <span class="progress-text">0%</span>
            </div>
        </div>
        <div class="progress-details">
            <div class="detail-item">
                <span class="detail-label">Collected:</span>
                <span class="detail-value" id="rows-${flowId}">0 rows</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Uploaded:</span>
                <span class="detail-value" id="bytes-${flowId}">0 MB</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Duration:</span>
                <span class="detail-value" id="duration-${flowId}">0s</span>
            </div>
        </div>
        <div class="progress-actions" style="display: none;">
            <!-- Download button appears here when ready -->
        </div>
    `;

    // Add to page
    const progressContainer = document.getElementById('forensic-triage-progress-container') || document.body;
    progressContainer.appendChild(container);
}

/**
 * Update progress UI with new data
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 * @param {object} progressData - Progress data from API
 */
function updateProgressUI(clientId, flowId, progressData) {
    const containerId = getProgressContainerId(clientId, flowId);
    const container = document.getElementById(containerId);

    if (!container) {
        console.warn('Progress container not found:', containerId);
        return;
    }

    // Update progress bar
    const progressBar = container.querySelector('.progress-bar');
    const progressText = container.querySelector('.progress-text');
    const percent = progressData.progress_percent || 0;

    progressBar.style.width = percent + '%';
    progressText.textContent = percent + '%';

    // Update status
    const statusText = container.querySelector('.status-text');
    const statusBadge = container.querySelector('.status-badge');

    statusText.textContent = getStatusMessage(progressData.status, percent);
    statusBadge.className = 'status-badge status-' + progressData.status.toLowerCase();
    statusBadge.textContent = progressData.status;

    // Update details
    const rowsElement = document.getElementById('rows-' + flowId);
    const bytesElement = document.getElementById('bytes-' + flowId);
    const durationElement = document.getElementById('duration-' + flowId);

    if (rowsElement) {
        rowsElement.textContent = (progressData.total_rows || 0).toLocaleString() + ' rows';
    }

    if (bytesElement) {
        const mb = (progressData.uploaded_bytes || 0) / (1024 * 1024);
        const totalMb = (progressData.expected_bytes || 0) / (1024 * 1024);

        if (totalMb > 0) {
            bytesElement.textContent = `${mb.toFixed(1)} / ${totalMb.toFixed(1)} MB`;
        } else {
            bytesElement.textContent = `${mb.toFixed(1)} MB`;
        }
    }

    if (durationElement) {
        const duration = progressData.duration_seconds || 0;
        durationElement.textContent = formatDuration(duration);
    }

    // Handle completion
    if (progressData.status === 'READY' && progressData.download_url) {
        showDownloadReady(container, progressData.download_url, clientId, flowId);
    } else if (progressData.status === 'ERROR') {
        showError(clientId, flowId, progressData.error || 'Flow failed');
    }
}

/**
 * Start polling for progress updates
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 */
function startPolling(clientId, flowId) {
    const pollKey = clientId + ':' + flowId;

    // Stop existing poll if any
    stopPolling(clientId, flowId);

    let pollCount = 0;

    const intervalId = setInterval(async () => {
        pollCount++;

        try {
            const response = await fetch(`/api/forensic-triage/progress/${clientId}/${flowId}`);

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const progressData = await response.json();

            // Update UI
            updateProgressUI(clientId, flowId, progressData);

            // Stop polling if complete or error
            if (progressData.status === 'READY' ||
                progressData.status === 'FINISHED' ||
                progressData.status === 'ERROR') {
                stopPolling(clientId, flowId);
            }

            // Stop polling after max attempts
            if (pollCount >= MAX_POLL_ATTEMPTS) {
                console.warn('Max poll attempts reached for', flowId);
                stopPolling(clientId, flowId);
            }

        } catch (error) {
            console.error('Error polling progress:', error);

            // Stop polling after several failures
            if (pollCount > 10) {
                stopPolling(clientId, flowId);
                showError(clientId, flowId, 'Lost connection to server');
            }
        }
    }, POLL_INTERVAL_MS);

    activePolls.set(pollKey, intervalId);
}

/**
 * Stop polling for a flow
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 */
function stopPolling(clientId, flowId) {
    const pollKey = clientId + ':' + flowId;
    const intervalId = activePolls.get(pollKey);

    if (intervalId) {
        clearInterval(intervalId);
        activePolls.delete(pollKey);
        console.log('Stopped polling for', flowId);
    }
}

/**
 * Show download ready state
 * @param {HTMLElement} container - Progress container
 * @param {string} downloadUrl - Download URL
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 */
function showDownloadReady(container, downloadUrl, clientId, flowId) {
    const actionsDiv = container.querySelector('.progress-actions');

    actionsDiv.innerHTML = `
        <button class="btn btn-primary download-btn" onclick="downloadForensicTriage('${downloadUrl}', '${clientId}', '${flowId}')">
            <span class="icon">⬇</span> Download Forensic Package
        </button>
        <p class="download-note">
            Note: You must be logged into Velociraptor in your browser
        </p>
    `;

    actionsDiv.style.display = 'block';

    // Auto-download
    setTimeout(() => {
        downloadForensicTriage(downloadUrl, clientId, flowId);
    }, 1000);
}

/**
 * Download forensic triage package
 * @param {string} downloadUrl - Download URL
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 */
function downloadForensicTriage(downloadUrl, clientId, flowId) {
    console.log('Starting download:', downloadUrl);

    // Open in new tab
    const downloadWindow = window.open(downloadUrl, '_blank');

    if (!downloadWindow) {
        alert('Please allow popups for this site to auto-download, or click the download button.');
        return;
    }

    // Auto-close after 3 seconds
    setTimeout(() => {
        try {
            downloadWindow.close();
            console.log('Download tab closed');
        } catch (e) {
            console.log('Could not close download tab:', e);
        }
    }, 3000);
}

/**
 * Dismiss/close progress display
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 */
async function dismissProgress(clientId, flowId) {
    // Stop polling
    stopPolling(clientId, flowId);

    // Delete saved state from backend
    try {
        await fetch(`/api/forensic-triage/state/${clientId}/${flowId}`, {
            method: 'DELETE'
        });
    } catch (error) {
        console.error('Error deleting state:', error);
    }

    // Remove UI
    const containerId = getProgressContainerId(clientId, flowId);
    const container = document.getElementById(containerId);
    if (container) {
        container.remove();
    }
}

/**
 * Show error state
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 * @param {string} errorMessage - Error message
 */
function showError(clientId, flowId, errorMessage) {
    const containerId = getProgressContainerId(clientId, flowId);
    const container = document.getElementById(containerId);

    if (!container) return;

    const statusText = container.querySelector('.status-text');
    const statusBadge = container.querySelector('.status-badge');

    statusText.textContent = 'Error: ' + errorMessage;
    statusBadge.className = 'status-badge status-error';
    statusBadge.textContent = 'ERROR';

    // Stop polling
    stopPolling(clientId, flowId);
}

/**
 * Restore all active flows on page load
 * Call this when page loads to resume progress bars
 */
async function restoreActiveFlows() {
    try {
        const response = await fetch('/api/forensic-triage/active-flows');

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        if (result.success && result.flows) {
            console.log('Restoring', result.flows.length, 'active flows');

            result.flows.forEach(flow => {
                // Create UI
                createProgressUI(flow.client_id, flow.flow_id, flow.client_id);

                // Update with saved state
                updateProgressUI(flow.client_id, flow.flow_id, flow);

                // Resume polling if still running
                if (flow.status === 'RUNNING' || flow.status === 'PENDING') {
                    startPolling(flow.client_id, flow.flow_id);
                }
            });
        }
    } catch (error) {
        console.error('Error restoring active flows:', error);
    }
}

// Helper functions

function getProgressContainerId(clientId, flowId) {
    return 'forensic-progress-' + flowId;
}

function getStatusMessage(status, percent) {
    const messages = {
        'PENDING': 'Waiting to start...',
        'RUNNING': 'Collecting evidence... ' + percent + '% complete',
        'PREPARING': 'Preparing download package...',
        'READY': 'Download ready!',
        'FINISHED': 'Collection complete',
        'ERROR': 'Collection failed'
    };
    return messages[status] || 'Unknown status';
}

function formatDuration(seconds) {
    if (seconds < 60) {
        return seconds + 's';
    } else if (seconds < 3600) {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return mins + 'm ' + secs + 's';
    } else {
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        return hours + 'h ' + mins + 'm';
    }
}

// Auto-restore flows on page load
document.addEventListener('DOMContentLoaded', () => {
    console.log('Restoring forensic triage progress...');
    restoreActiveFlows();
});

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        startForensicTriageTracking,
        dismissProgress,
        restoreActiveFlows,
        downloadForensicTriage
    };
}
