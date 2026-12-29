import React, { useState } from 'react';
import TemperatureModal from './TemperatureModal';
import BatteryModal from './BatteryModal';
import { isBatteryLow } from '../hooks/useSensors';

// One way into a camera's readings. Opens on the battery when it is low, and
// offers a switch when the camera reports both.
function SensorModal({ camera, temperature, battery, onClose }) {
    const [kind, setKind] = useState(() => (battery && (isBatteryLow(battery) || !temperature) ? 'battery' : 'temperature'));

    const tabs = temperature && battery ? (
        <div className="sensor-tabs" role="group" aria-label="Reading">
            {[['temperature', 'Temperature'], ['battery', 'Battery']].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>
                    {label}
                </button>
            ))}
        </div>
    ) : null;

    return kind === 'battery'
        ? <BatteryModal cameraName={camera} currentBattery={battery} onClose={onClose} tabs={tabs} />
        : <TemperatureModal cameraName={camera} currentTemp={temperature} onClose={onClose} tabs={tabs} />;
}

export default SensorModal;
