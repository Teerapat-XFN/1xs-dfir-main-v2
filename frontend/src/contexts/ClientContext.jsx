import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

const ClientContext = createContext();

export const useClient = () => {
  const context = useContext(ClientContext);
  if (!context) {
    throw new Error('useClient must be used within ClientProvider');
  }
  return context;
};

export const ClientProvider = ({ children }) => {
  const [detectedOS, setDetectedOS] = useState(null);
  const [velociraptorClientInfo, setVelociraptorClientInfo] = useState(null);
  const [genericClientInfo, setGenericClientInfo] = useState(null);
  const [isLoadingClientInfo, setIsLoadingClientInfo] = useState(false);
  const [currentClientId, setCurrentClientId] = useState(null); // Track which client we're fetching for

  // Use refs for Maps to avoid re-renders
  const clientInfoCacheRef = useRef(new Map());
  const ongoingRequestsRef = useRef(new Map());
  const abortControllersRef = useRef(new Map());

  const API_BASE_URL = typeof window !== 'undefined' && window.APP_CONFIG?.VELOCIRAPTOR_API_URL
    ? window.APP_CONFIG.VELOCIRAPTOR_API_URL
    : '';

  const cancelOngoingRequests = useCallback((clientId) => {
    const controller = abortControllersRef.current.get(clientId);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(clientId);
    }
  }, []);

  const fetchClientDetails = useCallback(async (clientId, hostname, force = false, timeoutMs = 15000) => {
    // Set current client being fetched
    setCurrentClientId(clientId);

    // Check cache first
    if (!force && clientInfoCacheRef.current.has(clientId)) {
      const cached = clientInfoCacheRef.current.get(clientId);
      const age = Date.now() - cached.timestamp;

      // Use cache if less than 5 minutes old
      if (age < 5 * 60 * 1000) {
        console.log(`Using cached client info for ${clientId}`);
        setDetectedOS(cached.detectedOS);
        setVelociraptorClientInfo(cached.velociraptorClientInfo);
        setGenericClientInfo(cached.genericClientInfo);
        return cached;
      }
    }

    // Check if already fetching this client
    if (ongoingRequestsRef.current.has(clientId)) {
      console.log(`Already fetching client info for ${clientId}, waiting...`);
      return ongoingRequestsRef.current.get(clientId);
    }

    // Cancel any previous requests for this client
    cancelOngoingRequests(clientId);

    // Create new abort controller
    const controller = new AbortController();
    abortControllersRef.current.set(clientId, controller);

    // Set timeout to abort if request takes too long
    const timeoutId = setTimeout(() => {
      controller.abort();
      console.warn(`Client info fetch timeout after ${timeoutMs}ms for ${clientId}`);
    }, timeoutMs);

    setIsLoadingClientInfo(true);

    const fetchPromise = (async () => {
      try {
        let finalOSType = '';

        // Step 1: Search client to get basic info (using DIRECT endpoint - bypasses MCP)
        const searchResponse = await fetch(`${API_BASE_URL}/api/triage/search-client-direct`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostname }),
          signal: controller.signal
        });

        const searchData = await searchResponse.json();

        if (searchData.success && searchData.client) {
          finalOSType = searchData.client.OSType || '';

          let fetchedVelociraptorInfo = null;
          let fetchedGenericInfo = null;

          // Step 2: Fetch detailed client info (using direct gRPC - bypasses MCP)
          try {
            const clientInfoResponse = await fetch(
              `${API_BASE_URL}/api/triage/client-info-direct/${hostname.trim()}`,
              { signal: controller.signal }
            );

            if (clientInfoResponse.ok) {
              const clientInfoData = await clientInfoResponse.json();
              if (clientInfoData.success && clientInfoData.data) {
                fetchedVelociraptorInfo = clientInfoData.data;
                setVelociraptorClientInfo(fetchedVelociraptorInfo);
                if (fetchedVelociraptorInfo.OSType) {
                  finalOSType = fetchedVelociraptorInfo.OSType;
                }
              }
            }
          } catch (infoError) {
            if (infoError.name !== 'AbortError') {
              console.warn('Error fetching detailed client info:', infoError);
            }
          }

          // Step 3: Fetch Generic.Client.Info (using direct gRPC - bypasses MCP)
          try {
            const genericInfoResponse = await fetch(
              `${API_BASE_URL}/api/triage/generic-client-info-direct`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ client_id: clientId }),
                signal: controller.signal
              }
            );

            const genericInfoData = await genericInfoResponse.json();
            if (genericInfoResponse.ok && genericInfoData.success) {
              fetchedGenericInfo = genericInfoData.data;
              setGenericClientInfo(fetchedGenericInfo);
            }
          } catch (genericError) {
            if (genericError.name !== 'AbortError') {
              console.warn('Error fetching generic client info:', genericError);
            }
          }

          // Detect OS
          const osTypeLower = finalOSType.toLowerCase();
          let detectedOSValue = null;

          if (osTypeLower.includes('windows')) {
            detectedOSValue = 'windows';
          } else if (osTypeLower.includes('linux')) {
            detectedOSValue = 'linux';
          } else if (osTypeLower.includes('darwin') || osTypeLower.includes('macos')) {
            detectedOSValue = 'darwin';
          } else {
            detectedOSValue = 'unknown';
          }

          setDetectedOS(detectedOSValue);

          // Cache the result
          const cacheData = {
            detectedOS: detectedOSValue,
            velociraptorClientInfo: fetchedVelociraptorInfo,
            genericClientInfo: fetchedGenericInfo,
            timestamp: Date.now()
          };

          clientInfoCacheRef.current.set(clientId, cacheData);

          return cacheData;
        } else {
          setDetectedOS('unknown');
          return { detectedOS: 'unknown' };
        }
      } catch (error) {
        if (error.name === 'AbortError') {
          console.log(`Request aborted for ${clientId}`);
        } else {
          console.error('Error fetching client details:', error);
          setDetectedOS('error');
        }
        return { detectedOS: 'error', error };
      } finally {
        clearTimeout(timeoutId); // Clear timeout when request completes
        setIsLoadingClientInfo(false);
        ongoingRequestsRef.current.delete(clientId);
        abortControllersRef.current.delete(clientId);
      }
    })();

    ongoingRequestsRef.current.set(clientId, fetchPromise);

    return fetchPromise;
  }, [API_BASE_URL, cancelOngoingRequests]);

  const clearClientInfo = useCallback(() => {
    // Cancel all ongoing requests
    abortControllersRef.current.forEach(controller => controller.abort());
    abortControllersRef.current.clear();
    ongoingRequestsRef.current.clear();

    setCurrentClientId(null);
    setDetectedOS(null);
    setVelociraptorClientInfo(null);
    setGenericClientInfo(null);
  }, []);

  const value = {
    currentClientId,
    detectedOS,
    velociraptorClientInfo,
    genericClientInfo,
    isLoadingClientInfo,
    fetchClientDetails,
    clearClientInfo,
    clientInfoCache: clientInfoCacheRef.current
  };

  return (
    <ClientContext.Provider value={value}>
      {children}
    </ClientContext.Provider>
  );
};

export default ClientContext;
