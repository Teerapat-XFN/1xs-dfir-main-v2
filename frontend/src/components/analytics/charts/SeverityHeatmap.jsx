import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const SeverityHeatmap = ({ data }) => {
  if (!data) return null;

  const chartData = [
    { name: 'Critical', value: data.critical || 0, fill: '#dc2626' },
    { name: 'High', value: data.high || 0, fill: '#ea580c' },
    { name: 'Medium', value: data.medium || 0, fill: '#d97706' },
    { name: 'Low', value: data.low || 0, fill: '#059669' },
  ];

  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#555' }} />
        <YAxis tick={{ fontSize: 12, fill: '#666' }} />
        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e0e0e0' }} />
        <Bar dataKey="value" name="Analyses" radius={[4, 4, 0, 0]}>
          {chartData.map((entry, i) => (
            <React.Fragment key={i}>
              {/* Using fill from data */}
            </React.Fragment>
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};

export default SeverityHeatmap;
