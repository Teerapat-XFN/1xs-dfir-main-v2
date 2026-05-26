import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';

const ToolUsageChart = ({ data = [] }) => {
  const formatted = data.map((d) => ({
    name: d.tool_name || d.name || '',
    count: d.count || 0,
  })).sort((a, b) => b.count - a.count);

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={formatted} layout="vertical" margin={{ top: 5, right: 20, left: 100, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis type="number" tick={{ fontSize: 12, fill: '#666' }} />
        <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#555' }} width={95} />
        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e0e0e0' }} />
        <Bar dataKey="count" name="Usage Count" fill="#1e3a8a" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
};

export default ToolUsageChart;
