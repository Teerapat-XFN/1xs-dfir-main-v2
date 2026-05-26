import { useState, useEffect, useCallback } from 'react';

const API_BASE = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

export default function useClientHistory(clientId) {
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchHistory = useCallback(async (page = 1) => {
    if (!clientId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/dashboard/clients/${encodeURIComponent(clientId)}/history?page=${page}&page_size=50`
      );
      if (!res.ok) throw new Error('Failed to fetch client history');
      setHistory(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  return { history, loading, error, refresh: fetchHistory };
}
