import { useState, useEffect } from 'react';
import { getLatestTemperatures, getLatestBatteryStatus } from '../api';

const REFRESH_MS = 5 * 60 * 1000;

// Latest temperature and battery reading for each camera. Both are optional
// extras, so a failure is logged and otherwise ignored.
export default function useSensors(enabled) {
    const [temperatures, setTemperatures] = useState({});
    const [batteries, setBatteries] = useState({});

    useEffect(() => {
        if (!enabled) return undefined;
        const refresh = () => {
            getLatestTemperatures()
                .then(data => setTemperatures(data.cameras || {}))
                .catch(error => console.warn('Failed to fetch temperatures:', error));
            getLatestBatteryStatus()
                .then(data => setBatteries(data.cameras || {}))
                .catch(error => console.warn('Failed to fetch battery status:', error));
        };
        refresh();
        const interval = setInterval(refresh, REFRESH_MS);
        return () => clearInterval(interval);
    }, [enabled]);

    return { temperatures, batteries };
}

export const isBatteryLow = (battery) => Boolean(battery) && battery.battery !== 'ok';

// The collector stores Blink's own whole number, whose unit is not confirmed,
// so only a value that can only be volts is labelled as volts
export const volts = (value) => (value == null || value >= 10 ? null : `${value} V`);
