import React from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';

const FindingsTimeline = ({ analyses = [] }) => {
  // Group by date and keep highest severity score per day
  const grouped = {};
  analyses.forEach((a) => {
    const dateKey = a.created_at
      ? new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : '';
    if (!dateKey) return;
    const score = a.severity_score || 0;
    if (!grouped[dateKey] || score > grouped[dateKey].score) {
      grouped[dateKey] = { date: dateKey, score, hostname: a.hostname || '' };
    }
  });
  const data = Object.values(grouped).reverse();

  return (
    <ResponsiveContainer width="100%" height={250}>
      <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#666' }} />
        <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#666' }} />
        <Tooltip
          contentStyle={{ borderRadius: 8, border: '1px solid #e0e0e0' }}
          formatter={(val, name) => [val, 'Severity Score']}
          labelFormatter={(label, payload) => {
            const item = payload?.[0]?.payload;
            return item ? `${item.hostname} - ${label}` : label;
          }}
        />
        <Line
          type="monotone"
          dataKey="score"
          stroke="#dc2626"
          strokeWidth={2}
          dot={{ fill: '#dc2626', r: 4 }}
          activeDot={{ r: 6 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
};

export default FindingsTimeline;
