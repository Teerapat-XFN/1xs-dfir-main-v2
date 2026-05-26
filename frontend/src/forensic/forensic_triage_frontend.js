/**
 * Frontend JavaScript for Forensic Triage Collection Workflow
 *
 * Usage in your React/Vue/vanilla JS app:
 * 1. Call handleForensicTriageComplete() when collection finishes
 * 2. System will prepare download and open browser tab
 * 3. Tab auto-closes after download starts
 */

/**
 * Handle complete forensic triage workflow
 * @param {string} clientId - Velociraptor client ID
 * @param {string} flowId - Flow ID from collection
 */
async function handleForensicTriageComplete(clientId, flowId) {
    console.log('Starting forensic triage download workflow...');
    console.log('Client ID:', clientId);
    console.log('Flow ID:', flowId);

    try {
        // Step 1: Show loading indicator
        showLoadingMessage('Preparing download... This may take a few minutes.');

        // Step 2: Call backend API to prepare download
        const response = await fetch('/api/forensic-triage/prepare-download', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                client_id: clientId,
                flow_id: flowId,
                wait: false // Don't wait for completion, assume flow is done
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        // Step 3: Check if successful
        if (!result.success) {
            throw new Error(result.error || 'Failed to prepare download');
        }

        console.log('Download URL ready:', result.download_url);

        // Step 4: Hide loading and show download ready
        hideLoadingMessage();
        showDownloadReady(result.download_url, clientId, flowId);

        // Step 5: Auto-open download in new tab
        openDownloadTab(result.download_url);

    } catch (error) {
        console.error('Error in forensic triage workflow:', error);
        hideLoadingMessage();
        showErrorMessage('Failed to prepare download: ' + error.message);
    }
}

/**
 * Open download URL in new tab and auto-close after download starts
 * @param {string} downloadUrl - The download URL
 */
function openDownloadTab(downloadUrl) {
    console.log('Opening download tab...');

    // Open new tab/window
    const downloadWindow = window.open(downloadUrl, '_blank');

    if (!downloadWindow) {
        // Popup blocked
        console.warn('Popup blocked. User must allow popups or click the download link.');
        alert('Please allow popups for this site to auto-download, or click the download link shown.');
        return;
    }

    // Try to detect when download starts and close the tab
    // Note: This is tricky because we can't directly detect download start in a new tab
    // Best approach: Close tab after a delay (give browser time to start download)

    // Option 1: Close after delay (safe approach)
    setTimeout(() => {
        try {
            downloadWindow.close();
            console.log('Download tab closed automatically');
        } catch (e) {
            console.log('Could not auto-close download tab (user may have navigated):', e);
        }
    }, 3000); // Close after 3 seconds (enough time for download to start)

    // Option 2: Monitor if window is still open and close when download starts
    // This is more advanced but may not work in all browsers due to CORS
    /*
    let checkCount = 0;
    const maxChecks = 20; // Check for 10 seconds max

    const interval = setInterval(() => {
        checkCount++;

        try {
            // Try to access window - if download started, access may fail
            if (downloadWindow.closed) {
                clearInterval(interval);
                console.log('Download tab was closed');
                return;
            }

            // Close after max checks
            if (checkCount >= maxChecks) {
                clearInterval(interval);
                downloadWindow.close();
                console.log('Download tab closed after timeout');
            }
        } catch (e) {
            // Error accessing window - download may have started
            clearInterval(interval);
            try {
                downloadWindow.close();
            } catch (closeError) {
                // Couldn't close - that's okay
            }
        }
    }, 500); // Check every 500ms
    */
}

/**
 * Show loading message to user
 * @param {string} message - Message to display
 */
function showLoadingMessage(message) {
    // Implementation depends on your UI framework
    // Example for vanilla JS:
    const loadingDiv = document.createElement('div');
    loadingDiv.id = 'forensic-triage-loading';
    loadingDiv.className = 'loading-overlay';
    loadingDiv.innerHTML = `
        <div class="loading-content">
            <div class="spinner"></div>
            <p>${message}</p>
        </div>
    `;
    document.body.appendChild(loadingDiv);
}

/**
 * Hide loading message
 */
function hideLoadingMessage() {
    const loadingDiv = document.getElementById('forensic-triage-loading');
    if (loadingDiv) {
        loadingDiv.remove();
    }
}

/**
 * Show download ready message with link
 * @param {string} downloadUrl - The download URL
 * @param {string} clientId - Client ID
 * @param {string} flowId - Flow ID
 */
function showDownloadReady(downloadUrl, clientId, flowId) {
    // Implementation depends on your UI framework
    // Example for vanilla JS:
    const messageDiv = document.createElement('div');
    messageDiv.className = 'download-ready-message';
    messageDiv.innerHTML = `
        <div class="alert alert-success">
            <h4>✓ Forensic Triage Collection Ready</h4>
            <p><strong>Client:</strong> ${clientId}</p>
            <p><strong>Flow:</strong> ${flowId}</p>
            <p>Your download should start automatically. If not, click below:</p>
            <a href="${downloadUrl}" target="_blank" class="btn btn-primary">
                Download Forensic Triage Package
            </a>
            <p class="text-muted mt-2">
                <small>Note: You may need to be logged into Velociraptor in your browser.</small>
            </p>
        </div>
    `;

    // Insert into your UI
    const container = document.getElementById('forensic-triage-results') || document.body;
    container.appendChild(messageDiv);
}

/**
 * Show error message
 * @param {string} errorMessage - Error message to display
 */
function showErrorMessage(errorMessage) {
    // Implementation depends on your UI framework
    alert('Error: ' + errorMessage);
    console.error(errorMessage);
}

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        handleForensicTriageComplete,
        openDownloadTab
    };
}
