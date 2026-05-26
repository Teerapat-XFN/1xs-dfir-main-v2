import { useState, useEffect, useCallback } from 'react';

const API_BASE = window.APP_CONFIG?.VELOCIRAPTOR_API_URL || '';

export default function useDashboardData(timeRange = '30d') {
  const [stats, setStats] = useState(null);
  const [clients, setClients] = useState(null);
  const [timeseries, setTimeseries] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
  const days = daysMap[timeRange] || 30;

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, clientsRes, tsRes] = await Promise.all([
        fetch(`${API_BASE}/api/dashboard/stats`),
        fetch(`${API_BASE}/api/dashboard/clients?page_size=200`),
        fetch(`${API_BASE}/api/dashboard/timeseries?interval=day&days=${days}`),
      ]);

      if (!statsRes.ok || !clientsRes.ok || !tsRes.ok) {
        throw new Error('Failed to fetch dashboard data');
      }

      setStats(await statsRes.json());
      setClients(await clientsRes.json());
      setTimeseries(await tsRes.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 60000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  return { stats, clients, timeseries, loading, error, refresh: fetchAll };
}
