import React, { useEffect } from 'react';
import Avatar from './Avatar';
import { isBatteryLow } from '../hooks/useSensors';
import { baseScope } from '../scopes';
import { sinceLabel } from '../timeLabels';

const pictureText = (frame) => {
    if (frame === undefined) return 'Loading…';
    if (frame === false) return 'Couldn’t load';
    return frame ? 'No picture' : 'No videos yet';
};

function Sensors({ camera, temperature, battery, onOpen }) {
    if (!temperature && !battery) return <span className="tile-sensors none">No sensors</span>;
    const low = isBatteryLow(battery);
    const text = [
        low && 'Low battery',
        temperature && `${temperature.temperature}°${temperature.unit}`,
        !low && battery && 'Battery OK',
    ].filter(Boolean).join(' · ');
    return (
        <button type="button" className={`tile-sensors${low ? ' low' : ''}`} aria-label={`${camera}: ${text}. Show history`} onClick={() => onOpen(camera)}>
            {text}
        </button>
    );
}

// Every camera with its latest picture, on screens without room for the sidebar
function CamerasScreen({
    user, cameras, groups, currentScope, frames, temperatures, batteries,
    onSelectScope, onOpenSensors, onNewGroup, onEdit, onClose, onOpenAccount,
}) {
    // Escape leaves, unless it is closing something on top
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === 'Escape' && !document.querySelector('[role="dialog"], .modal-overlay')) onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    const activeScope = baseScope(currentScope);
    const lowCount = cameras.filter(camera => isBatteryLow(batteries[camera])).length;
    const chip = (scope, label) => (
        <button key={scope} type="button" className="chip" aria-current={activeScope === scope ? 'true' : undefined} onClick={() => onSelectScope(scope)}>
            {label}
        </button>
    );

    return (
        <section className="cameras-screen" aria-label="All cameras and groups">
            <div className="cameras-header">
                <div className="view-heading">
                    <h2>Cameras</h2>
                    <span className="view-subtitle">
                        {cameras.length} {cameras.length === 1 ? 'camera' : 'cameras'}
                        {lowCount > 0 && ` · ${lowCount} ${lowCount === 1 ? 'needs' : 'need'} a battery`}
                    </span>
                </div>
                <button type="button" className="text-button" onClick={onEdit}>Edit</button>
                <button type="button" className="text-button cameras-done" onClick={onClose}>Done</button>
                <button type="button" className="account-button header-account" aria-label="Account and appearance" onClick={onOpenAccount}>
                    <Avatar user={user} />
                </button>
            </div>

            <div className="cameras-chips" role="group" aria-label="Views">
                {chip('latest', 'All cameras')}
                {groups.map(name => chip(`filter:${name}`, name))}
                <button type="button" className="chip new" onClick={onNewGroup}>+ New group</button>
            </div>

            <ul className="camera-grid">
                {cameras.map(camera => {
                    const frame = frames[camera];
                    return (
                        <li key={camera} className="camera-tile">
                            <button type="button" className="tile-main" aria-current={activeScope === camera ? 'true' : undefined} onClick={() => onSelectScope(camera)}>
                                <span className="tile-picture">
                                    {frame?.thumbnail_uri ? <img src={frame.thumbnail_uri} alt="" /> : pictureText(frame)}
                                </span>
                                <span className="tile-name">{camera}</span>
                                <span className="tile-time">{frame ? sinceLabel(frame.event_ts) : ' '}</span>
                            </button>
                            <Sensors camera={camera} temperature={temperatures[camera]} battery={batteries[camera]} onOpen={onOpenSensors} />
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

export default CamerasScreen;
