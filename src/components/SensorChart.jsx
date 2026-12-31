import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

// The history of one reading. Loaded only when first needed, as the charting
// library is most of the size of the app.
// hours: the period shown; points: [{ time, value }]
function SensorChart({ points, hours, unit, label }) {
    const axisTime = (time) => new Date(time).toLocaleString([], hours <= 24 ? { hour: 'numeric' } : { month: 'short', day: 'numeric' });
    const fullTime = (time) => new Date(time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const tick = { fill: 'var(--text-secondary)', fontSize: 12 };

    return (
        <ResponsiveContainer width="99%" height={220}>
            <LineChart data={points} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--border-color)" vertical={false} />
                <XAxis dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} stroke="var(--border-color)" tick={tick} tickFormatter={axisTime} minTickGap={24} />
                <YAxis stroke="var(--border-color)" tick={tick} domain={['auto', 'auto']} />
                <Tooltip
                    contentStyle={{ backgroundColor: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', borderRadius: '8px', color: 'var(--text-primary)' }}
                    formatter={(value) => [`${value}${unit}`, label]}
                    labelFormatter={fullTime}
                />
                <Line type="monotone" dataKey="value" stroke="var(--accent-primary)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
        </ResponsiveContainer>
    );
}

export default SensorChart;
