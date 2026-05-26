import React from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';

const AnalysisTrendChart = ({ data = [] }) => {
  const formatted = data.map((d) => ({
    ...d,
    date: d.period ? new Date(d.period).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '',
  }));

  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={formatted} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#1e3a8a" stopOpacity={0.8} />
            <stop offset="95%" stopColor="#1e3a8a" stopOpacity={0.05} />
          </linearGradient>
          <linearGradient id="colorClients" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.8} />
            <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#666' }} />
        <YAxis tick={{ fontSize: 12, fill: '#666' }} />
        <Tooltip
          contentStyle={{ borderRadius: 8, border: '1px solid #e0e0e0' }}
        />
        <Area
          type="monotone"
          dataKey="count"
          name="Analyses"
          stroke="#1e3a8a"
          fillOpacity={1}
          fill="url(#colorCount)"
        />
        <Area
          type="monotone"
          dataKey="unique_clients"
          name="Unique Clients"
          stroke="#7c3aed"
          fillOpacity={1}
          fill="url(#colorClients)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
};

export default AnalysisTrendChart;
