import { useState, useEffect, useCallback } from 'react';

const API_BASE = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

/**
 * Hook to fetch client list for tool analytics.
 */
export function useToolAnalyticsClients() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchClients = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/tool-analytics/clients`);
      if (!res.ok) throw new Error('Failed to fetch clients');
      const data = await res.json();
      setClients(data.clients || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  return { clients, loading, error, refresh: fetchClients };
}

/**
 * Hook to fetch full tool analytics for a selected client.
 */
export function useToolAnalyticsData(clientId) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    if (!clientId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/tool-analytics/clients/${encodeURIComponent(clientId)}`);
      if (!res.ok) throw new Error('Failed to fetch tool analytics');
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { data, loading, error, refresh: fetchData };
}

/**
 * Hook to fetch severity-classified rows for a tool (on-demand).
 */
export function useSeverityRows(clientId, toolName) {
  const [rows, setRows] = useState([]);
  const [distribution, setDistribution] = useState(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchRows = useCallback(async (severityLevel = null) => {
    if (!clientId || !toolName) return;
    setLoading(true);
    setError(null);
    try {
      let url = `${API_BASE}/api/tool-analytics/clients/${encodeURIComponent(clientId)}/tools/${encodeURIComponent(toolName)}/severity-rows`;
      if (severityLevel) {
        url += `?severity_level=${encodeURIComponent(severityLevel)}`;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch severity rows');
      const data = await res.json();
      setRows(data.rows || []);
      setDistribution(data.distribution || null);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [clientId, toolName]);

  return { rows, distribution, total, loading, error, fetchRows };
}
