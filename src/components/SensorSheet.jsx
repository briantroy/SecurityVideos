import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import Sheet from './Sheet';
import { isBatteryLow, volts } from '../hooks/useSensors';
import { getTemperatureHistory, getBatteryHistory } from '../api';
import { sinceLabel } from '../timeLabels';

const RANGES = [['6h', 6], ['12h', 12], ['24h', 24], ['48h', 48], ['7d', 168]];
const KINDS = {
    temperature: { label: 'Temperature', load: getTemperatureHistory, field: 'temperature' },
    battery: { label: 'Battery', load: getBatteryHistory, field: 'battery_voltage' },
};

function History({ camera, kind, unit }) {
    const [hours, setHours] = useState(24);
    const [attempt, setAttempt] = useState(0); // bumped by Try again
    const request = `${kind}:${hours}:${attempt}`;
    const [answer, setAnswer] = useState({});
    const [chartReady, setChartReady] = useState(false);
    const { label, load, field } = KINDS[kind];

    // The chart measures its box, so wait until the sheet is on screen
    useEffect(() => {
        const timer = setTimeout(() => setChartReady(true), 100);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        let stale = false;
        load(camera, hours)
            .then(data => {
                if (!stale) setAnswer({ request, readings: data.readings || [] });
            })
            .catch(error => {
                console.error(`Failed to fetch ${kind} history:`, error);
                if (!stale) setAnswer({ request, failed: true });
            });
        return () => { stale = true; };
    }, [camera, hours, kind, load, request]);

    const loading = answer.request !== request;
    const points = loading || answer.failed ? [] : answer.readings
        .filter(reading => reading[field] != null)
        .map(reading => ({ time: reading.timestamp * 1000, value: reading[field] }));

    const axisTime = (time) => new Date(time).toLocaleString([], hours <= 24 ? { hour: 'numeric' } : { month: 'short', day: 'numeric' });
    const fullTime = (time) => new Date(time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const tick = { fill: 'var(--text-secondary)', fontSize: 12 };

    return (
        <>
            <div className="choice" role="group" aria-label="Period">
                {RANGES.map(([text, value]) => (
                    <button key={value} type="button" aria-pressed={hours === value} onClick={() => setHours(value)}>{text}</button>
                ))}
            </div>
            <div className="chart-box">
                {loading && <div role="status"><span className="spinner" aria-hidden="true" /> Loading…</div>}
                {!loading && answer.failed && (
                    <div role="alert">
                        Couldn’t load the history.{' '}
                        <button type="button" className="retry-button" onClick={() => setAttempt(n => n + 1)}>Try again</button>
                    </div>
                )}
                {!loading && !answer.failed && points.length === 0 && <div>No readings in this period.</div>}
                {points.length > 0 && chartReady && (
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
                )}
            </div>
        </>
    );
}

// A camera's temperature and battery: the reading now, and how it got there.
// Opens on the battery when it is low.
function SensorSheet({ camera, temperature, battery, onClose }) {
    const low = isBatteryLow(battery);
    const [chosen, setChosen] = useState(() => (battery && (low || !temperature) ? 'battery' : 'temperature'));
    const both = Boolean(temperature && battery);
    // With one kind of reading there is nothing to choose, and it may arrive late
    let kind = chosen;
    if (!both && battery) kind = 'battery';
    if (!both && temperature) kind = 'temperature';

    const current = kind === 'battery' ? battery : temperature;
    const voltage = battery ? volts(battery.battery_voltage) : null;
    let value = null;
    if (kind === 'temperature' && temperature) value = `${temperature.temperature}°${temperature.unit}`;
    if (kind === 'battery' && battery) value = voltage || (low ? 'Low' : 'OK');

    const details = [
        current?.timestamp && `Updated ${sinceLabel(current.timestamp * 1000)}`,
        kind === 'battery' && !voltage && battery?.battery_voltage != null && `reading ${battery.battery_voltage}`,
    ].filter(Boolean).join(' · ');

    const unit = kind === 'temperature' ? `°${temperature?.unit || 'F'}` : (voltage ? ' V' : '');
    const title = `${camera} ${both ? 'sensors' : KINDS[kind].label.toLowerCase()}`;

    return (
        <Sheet title={title} className="wide" onClose={onClose}>
            {both && (
                <div className="choice" role="group" aria-label="Reading">
                    {Object.entries(KINDS).map(([name, { label }]) => (
                        <button key={name} type="button" aria-pressed={kind === name} onClick={() => setChosen(name)}>{label}</button>
                    ))}
                </div>
            )}
            {value && (
                <div>
                    <div className="reading">
                        <strong>{value}</strong>
                        {kind === 'battery' && low && <span className="reading-warning">{voltage ? 'Low — replace soon' : 'Replace soon'}</span>}
                    </div>
                    {details && <p className="hint">{details}</p>}
                </div>
            )}
            <History key={kind} camera={camera} kind={kind} unit={unit} />
        </Sheet>
    );
}

export default SensorSheet;
