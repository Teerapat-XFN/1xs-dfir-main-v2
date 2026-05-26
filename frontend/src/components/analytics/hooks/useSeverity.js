import { useState, useCallback } from 'react';

const API_BASE = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

export default function useSeverity() {
  const [severity, setSeverity] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchSeverity = useCallback(async (analysisId) => {
    if (!analysisId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/dashboard/analyses/${encodeURIComponent(analysisId)}/severity`
      );
      if (!res.ok) throw new Error('Failed to fetch severity');
      setSeverity(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  return { severity, loading, error, fetchSeverity };
}
