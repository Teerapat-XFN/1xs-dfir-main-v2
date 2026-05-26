import { useState, useCallback } from 'react';

const API_BASE = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

export default function useComparison() {
  const [comparison, setComparison] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const compare = useCallback(async (idA, idB) => {
    if (!idA || !idB) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/dashboard/compare/${encodeURIComponent(idA)}/${encodeURIComponent(idB)}`
      );
      if (!res.ok) throw new Error('Failed to compare analyses');
      setComparison(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setComparison(null);
    setError(null);
  }, []);

  return { comparison, loading, error, compare, reset };
}
