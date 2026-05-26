/**
 * Forensic Triage Flow Polling Utility
 *
 * Polls Velociraptor server to check if forensic triage collection is complete.
 * Runs indefinitely until completion or manual stop.
 */

class ForensicTriagePoller {
  constructor(apiBaseUrl) {
    this.apiBaseUrl = apiBaseUrl;
    this.activePolls = new Map(); // flowId -> { intervalId, clientId, callbacks }
    this.pollInterval = 30000; // 30 seconds
  }

  /**
   * Start polling for a flow (unlimited time)
   *
   * @param {string} clientId - Velociraptor client ID
   * @param {string} flowId - Flow ID to monitor
   * @param {Function} onComplete - Callback when flow completes
   * @param {Function} onError - Callback on error (optional)
   * @param {Function} onProgress - Callback on each check (optional)
   */
  startPolling(clientId, flowId, onComplete, onError = null, onProgress = null) {
    // Stop existing poll if any
    this.stopPolling(flowId);

    console.log(`🔄 Starting unlimited polling for flow ${flowId}`);

    // Poll function
    const pollOnce = async () => {
      try {
        const response = await fetch(
          `${this.apiBaseUrl}/api/triage/check-flow-status/${clientId}/${flowId}`
        );
        const data = await response.json();

        console.log(`📊 Flow ${flowId} status:`, data.status);

        // Progress callback
        if (onProgress) {
          onProgress(data);
        }

        // Check if completed
        if (data.status === 'completed') {
          console.log(`✅ Flow ${flowId} completed!`);
          this.stopPolling(flowId);
          if (onComplete) {
            onComplete(data);
          }
        } else if (data.status === 'error') {
          console.error(`❌ Flow ${flowId} error:`, data.error);
          this.stopPolling(flowId);
          if (onError) {
            onError(data);
          }
        }
        // If status is "running", continue polling

      } catch (error) {
        console.error(`❌ Error polling flow ${flowId}:`, error);
        if (onError) {
          onError({ status: 'error', error: error.message });
        }
        // Don't stop polling on network errors - might be temporary
      }
    };

    // Poll immediately
    pollOnce();

    // Then poll every 30 seconds (unlimited)
    const intervalId = setInterval(pollOnce, this.pollInterval);

    // Store poll info
    this.activePolls.set(flowId, {
      intervalId,
      clientId,
      startTime: Date.now(),
      callbacks: { onComplete, onError, onProgress }
    });

    console.log(`✅ Polling started for flow ${flowId} (checks every 30s)`);
  }

  /**
   * Stop polling for a specific flow
   */
  stopPolling(flowId) {
    const poll = this.activePolls.get(flowId);
    if (poll) {
      clearInterval(poll.intervalId);
      this.activePolls.delete(flowId);
      console.log(`🛑 Stopped polling for flow ${flowId}`);
    }
  }

  /**
   * Stop all active polls
   */
  stopAllPolling() {
    console.log(`🛑 Stopping all polling (${this.activePolls.size} active polls)`);
    this.activePolls.forEach((poll, flowId) => {
      clearInterval(poll.intervalId);
    });
    this.activePolls.clear();
  }

  /**
   * Get info about active polls
   */
  getActivePolls() {
    const polls = [];
    this.activePolls.forEach((poll, flowId) => {
      polls.push({
        flowId,
        clientId: poll.clientId,
        duration: Math.floor((Date.now() - poll.startTime) / 1000), // seconds
        startTime: new Date(poll.startTime).toISOString()
      });
    });
    return polls;
  }

  /**
   * Check if a flow is currently being polled
   */
  isPolling(flowId) {
    return this.activePolls.has(flowId);
  }
}

// Export singleton instance
let pollerInstance = null;

export const getForensicTriagePoller = (apiBaseUrl) => {
  if (!pollerInstance) {
    pollerInstance = new ForensicTriagePoller(apiBaseUrl);
  }
  return pollerInstance;
};

export default ForensicTriagePoller;
