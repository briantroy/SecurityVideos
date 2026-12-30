import React, { useState, useEffect } from 'react';
import ConfirmDialog from './ConfirmDialog';
import Avatar from './Avatar';
import { THEMES } from './AccountSheet';
import { UpIcon, DownIcon, BatteryIcon, SunIcon, MoonIcon, AutoThemeIcon } from './Icons';
import { isBatteryLow } from '../hooks/useSensors';
import { baseScope } from '../scopes';

const move = (list, index, step) => {
    const next = [...list];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next;
};

function MoveButtons({ name, index, count, onMove }) {
    return (
        <>
            <button type="button" className="row-action" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => onMove(-1)}>
                <UpIcon size={20} />
            </button>
            <button type="button" className="row-action" aria-label={`Move ${name} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
                <DownIcon size={20} />
            </button>
        </>
    );
}

const THEME_ICONS = { auto: AutoThemeIcon, light: SunIcon, dark: MoonIcon };

// Shows the appearance in use; pressing it moves to the next
function ThemeButton({ theme, onSelect }) {
    const index = Math.max(THEMES.findIndex(([value]) => value === theme), 0);
    const [value, label] = THEMES[index];
    const [next, nextLabel] = THEMES[(index + 1) % THEMES.length];
    const ThemeIcon = THEME_ICONS[value];
    return (
        <button type="button" className="footer-button" title={`Appearance: ${label}`}
            aria-label={`Appearance: ${label}. Switch to ${nextLabel}`} onClick={() => onSelect(next)}>
            <ThemeIcon size={22} />
        </button>
    );
}

// The one tap target for a camera's temperature and battery
function SensorButton({ camera, temperature, battery, onOpen }) {
    if (!temperature && !battery) return null;
    const low = isBatteryLow(battery);
    const reading = temperature ? `${temperature.temperature}°${temperature.unit}` : null;
    return (
        <button
            type="button"
            className={`sensor-button${low ? ' low' : ''}`}
            aria-label={`${camera}: ${[reading, battery && (low ? 'battery low' : 'battery OK')].filter(Boolean).join(', ')}. Show history`}
            onClick={() => onOpen(camera)}
        >
            {/* Temperature last, in a column of its own, so that both line up down the list.
                Only a low battery takes room from the camera's name. */}
            <span className="battery-slot" title={battery && (low ? 'Battery low' : 'Battery OK')}>
                {battery && (
                    <span className={low ? 'low-badge' : 'battery-ok'}>
                        <BatteryIcon low={low} size={20} />
                        {low && 'Low'}
                    </span>
                )}
            </span>
            <span className="temp-slot">{reading}</span>
        </button>
    );
}

// Groups and cameras. A column on desktop. Elsewhere the Cameras screen is used,
// and this opens over it for renaming, reordering and deleting (CSS).
function Sidebar({
    cameras, filters, filterOrder, currentScope, onSelectScope, onResetScope, onSaveFilters, onEditGroup,
    temperatures, batteries, onOpenSensors, user, onOpenAccount, theme, onSelectTheme, isOpen, onClose,
}) {
    const [editingGroups, setEditingGroups] = useState(false);
    const [editingCameras, setEditingCameras] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);

    // Opened over the page, it is there for editing
    useEffect(() => {
        setEditingGroups(isOpen);
        setEditingCameras(isOpen);
    }, [isOpen]);

    // Said by the heading too, as the camera itself may be scrolled out of sight
    const lowCount = cameras.filter(camera => isBatteryLow(batteries[camera])).length;

    // A date search still highlights the view it looks into
    const activeScope = baseScope(currentScope);

    // Rebuild the groups in the given order (their order is the saved order)
    const inOrder = (names, source = filters) =>
        Object.fromEntries(names.map(name => [name, source[name]]));

    const handleDeleteFilter = (filterName) => {
        onSaveFilters(inOrder(Object.keys(filters).filter(name => name !== filterName)));
        setShowDeleteConfirm(null);
        if (activeScope === `filter:${filterName}`) {
            onResetScope();
        }
    };

    const row = (scope, label) => (
        <button
            type="button"
            className="view-row"
            aria-current={activeScope === scope ? 'true' : undefined}
            onClick={() => onSelectScope(scope)}
        >
            <span className="view-name">{label}</span>
        </button>
    );

    return (
        <aside className={`views${isOpen ? ' open' : ''}`} aria-label="Cameras and groups">
            <div className="views-header">
                <h2><span className="views-title-wide">Security Videos</span><span className="views-title-narrow">Edit cameras</span></h2>
                <button type="button" className="text-button views-close" onClick={onClose}>Done</button>
            </div>

            <div className="views-list">
                <ul>
                    <li className="view-item">{row('latest', 'All cameras')}</li>
                </ul>

                <div className="views-section">
                    <h3>Groups</h3>
                    {filterOrder.length > 0 && (
                        <button type="button" className="text-button" aria-label={editingGroups ? 'Finish editing groups' : 'Edit groups'} onClick={() => setEditingGroups(!editingGroups)}>
                            {editingGroups ? 'Done' : 'Edit'}
                        </button>
                    )}
                </div>
                <ul>
                    {filterOrder.map((name, index) => (
                        <li key={name} className={`view-item${editingGroups ? ' editing' : ''}`}>
                            {row(`filter:${name}`, name)}
                            {editingGroups && (
                                <div className="row-actions">
                                    <button type="button" className="row-action text" aria-label={`Edit ${name}`} onClick={() => onEditGroup(name)}>Edit</button>
                                    <button type="button" className="row-action text" aria-label={`Delete ${name}`} onClick={() => setShowDeleteConfirm(name)}>Delete</button>
                                    <MoveButtons name={name} index={index} count={filterOrder.length}
                                        onMove={(step) => onSaveFilters(inOrder(move(filterOrder, index, step)))} />
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
                <button type="button" className="new-group" onClick={() => onEditGroup(null)}>+ New group</button>

                {cameras.length > 0 && (
                    <>
                        <div className="views-section">
                            <h3>Cameras{lowCount > 0 && <span className="low-count"> · {lowCount} low battery</span>}</h3>
                            <button type="button" className="text-button" aria-label={editingCameras ? 'Finish editing cameras' : 'Edit cameras'} onClick={() => setEditingCameras(!editingCameras)}>
                                {editingCameras ? 'Done' : 'Edit'}
                            </button>
                        </div>
                        <ul>
                            {cameras.map((camera, index) => (
                                <li key={camera} className="view-item">
                                    {row(camera, camera)}
                                    {editingCameras ? (
                                        <MoveButtons name={camera} index={index} count={cameras.length}
                                            onMove={(step) => onSaveFilters(filters, move(cameras, index, step))} />
                                    ) : (
                                        <SensorButton camera={camera} temperature={temperatures[camera]} battery={batteries[camera]} onOpen={onOpenSensors} />
                                    )}
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>

            <div className="views-footer">
                <button type="button" className="footer-button" title="Account and settings" aria-label="Account and settings" onClick={onOpenAccount}>
                    <Avatar user={user} />
                </button>
                <ThemeButton theme={theme} onSelect={onSelectTheme} />
            </div>

            {showDeleteConfirm && (
                <ConfirmDialog
                    title="Delete group?"
                    message={`Are you sure you want to delete "${showDeleteConfirm}"? This cannot be undone.`}
                    onConfirm={() => handleDeleteFilter(showDeleteConfirm)}
                    onCancel={() => setShowDeleteConfirm(null)}
                />
            )}
        </aside>
    );
}

export default Sidebar;
