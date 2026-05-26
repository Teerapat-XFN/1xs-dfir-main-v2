import { useState, useEffect, useCallback } from 'react';

const API_BASE = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

export default function useTimeSeries(interval = 'day', days = 90) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchTimeSeries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/api/dashboard/timeseries?interval=${interval}&days=${days}`
      );
      if (!res.ok) throw new Error('Failed to fetch timeseries');
      setData(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [interval, days]);

  useEffect(() => {
    fetchTimeSeries();
  }, [fetchTimeSeries]);

  return { data, loading, error, refresh: fetchTimeSeries };
}
