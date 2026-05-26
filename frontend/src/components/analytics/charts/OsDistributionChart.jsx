import React from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';

const COLORS = ['#1e3a8a', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0284c7'];

const OsDistributionChart = ({ data = [] }) => {
  const formatted = data.map((d) => ({
    name: d.os_type || 'Unknown',
    value: d.count || 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie
          data={formatted}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={3}
          dataKey="value"
          label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
        >
          {formatted.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e0e0e0' }} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
};

export default OsDistributionChart;
