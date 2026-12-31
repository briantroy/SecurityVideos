import React, { useState, useEffect, Suspense, lazy } from 'react';
import Sheet from './Sheet';
import { isBatteryLow, volts } from '../hooks/useSensors';
import { getTemperatureHistory, getBatteryHistory } from '../api';
import { sinceLabel } from '../timeLabels';

const SensorChart = lazy(() => import('./SensorChart'));

const RANGES = [['6h', 6], ['12h', 12], ['24h', 24], ['48h', 48], ['7d', 168]];
const KINDS = {
    temperature: { label: 'Temperature', load: getTemperatureHistory, field: 'temperature' },
    battery: { label: 'Battery', load: getBatteryHistory, field: 'battery_voltage' },
};

// The chart is fetched when first shown. That fails without a connection, or if a
// new release has replaced the file since the app was opened; reloading fixes both.
class ChartLoad extends React.Component {
    constructor(props) {
        super(props);
        this.state = { failed: false };
    }

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div role="alert">
                Couldn’t load the chart.{' '}
                <button type="button" className="retry-button" onClick={() => window.location.reload()}>Reload</button>
            </div>
        );
    }
}

const waiting = <div role="status"><span className="spinner" aria-hidden="true" /> Loading…</div>;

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

    return (
        <>
            <div className="choice" role="group" aria-label="Period">
                {RANGES.map(([text, value]) => (
                    <button key={value} type="button" aria-pressed={hours === value} onClick={() => setHours(value)}>{text}</button>
                ))}
            </div>
            <div className="chart-box">
                {loading && waiting}
                {!loading && answer.failed && (
                    <div role="alert">
                        Couldn’t load the history.{' '}
                        <button type="button" className="retry-button" onClick={() => setAttempt(n => n + 1)}>Try again</button>
                    </div>
                )}
                {!loading && !answer.failed && points.length === 0 && <div>No readings in this period.</div>}
                {points.length > 0 && chartReady && (
                    <ChartLoad>
                        <Suspense fallback={waiting}>
                            <SensorChart points={points} hours={hours} unit={unit} label={label} />
                        </Suspense>
                    </ChartLoad>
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
