import React, { useState } from 'react';
import FilterEditModal from './FilterEditModal';
import ConfirmDialog from './ConfirmDialog';
import Avatar from './Avatar';
import { UpIcon, DownIcon } from './Icons';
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
            {reading && <span>{reading}</span>}
            {low && <span className="low-badge">Low batt</span>}
            {!reading && !low && <span>Batt OK</span>}
        </button>
    );
}

// Groups and cameras. A column on desktop; a panel over the page elsewhere (CSS).
function Sidebar({
    user, cameras, filters, filterOrder, currentScope, onSelectScope, onResetScope, onSaveFilters,
    temperatures, batteries, onOpenSensors, onOpenAccount, isOpen, onClose,
}) {
    const [editingGroups, setEditingGroups] = useState(false);
    const [editingCameras, setEditingCameras] = useState(false);
    const [isFilterModalOpen, setFilterModalOpen] = useState(false);
    const [editingFilter, setEditingFilter] = useState(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);

    // A date search still highlights the view it looks into
    const activeScope = baseScope(currentScope);

    const openFilterModal = (filter) => {
        setEditingFilter(filter);
        setFilterModalOpen(true);
    };

    // Rebuild the groups in the given order (their order is the saved order)
    const inOrder = (names, source = filters) =>
        Object.fromEntries(names.map(name => [name, source[name]]));

    const handleSaveFilter = ({ name, operator, value }) => {
        const definition = { operator, value };
        if (editingFilter && editingFilter.name !== name) {
            // Renamed: keep its place in the list
            onSaveFilters(Object.fromEntries(Object.keys(filters).map(key =>
                (key === editingFilter.name ? [name, definition] : [key, filters[key]]))));
        } else {
            onSaveFilters({ ...filters, [name]: definition });
        }
        setFilterModalOpen(false);
    };

    const handleDeleteFilter = (filterName) => {
        onSaveFilters(inOrder(Object.keys(filters).filter(name => name !== filterName)));
        setShowDeleteConfirm(null);
        if (currentScope === `filter:${filterName}`) {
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
                <h2><span className="views-title-wide">Security Videos</span><span className="views-title-narrow">Cameras</span></h2>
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
                                    <button type="button" className="row-action text" aria-label={`Edit ${name}`} onClick={() => openFilterModal({ name })}>Edit</button>
                                    <button type="button" className="row-action text" aria-label={`Delete ${name}`} onClick={() => setShowDeleteConfirm(name)}>Delete</button>
                                    <MoveButtons name={name} index={index} count={filterOrder.length}
                                        onMove={(step) => onSaveFilters(inOrder(move(filterOrder, index, step)))} />
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
                <button type="button" className="new-group" onClick={() => openFilterModal(null)}>+ New group</button>

                {cameras.length > 0 && (
                    <>
                        <div className="views-section">
                            <h3>Cameras</h3>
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

            <button type="button" className="account-button views-account" onClick={onOpenAccount}>
                <Avatar user={user} />
                <span>Account · Appearance</span>
            </button>

            {isFilterModalOpen && (
                <FilterEditModal
                    filter={editingFilter}
                    filters={filters}
                    cameras={cameras}
                    onSave={handleSaveFilter}
                    onCancel={() => setFilterModalOpen(false)}
                />
            )}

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
