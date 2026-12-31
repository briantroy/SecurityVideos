import React from 'react';
import Sheet from './Sheet';
import { PersonIcon, VehicleIcon, AnimalIcon, ThingIcon } from './Icons';
import { KINDS, filterLabel, isFiltering } from '../detections';

export const KIND_ICONS = { person: PersonIcon, vehicle: VehicleIcon, animal: AnimalIcon, other: ThingIcon };

const kindNames = (picks) => KINDS.filter(kind => picks.includes(kind.id)).map(kind => kind.name).join(', ');

// Says what the list is filtered to, and opens the choice
export function DetectionButton({ picks, onOpen }) {
    return (
        <button
            type="button"
            className="detection-button"
            data-on={isFiltering(picks)}
            aria-haspopup="dialog"
            aria-label={isFiltering(picks) ? `Filter: ${kindNames(picks)}` : 'Filter'}
            onClick={(e) => onOpen(e.currentTarget)}
        >
            <span>{filterLabel(picks)} ▾</span>
        </button>
    );
}

// Which kinds of thing an event must hold to be listed. Each choice takes
// effect at once.
// anchor: the button to hang from, on screens with room for that
export function DetectionSheet({ picks, onChange, anchor, onClose }) {
    const toggle = (id) => onChange(picks.includes(id)
        ? picks.filter(pick => pick !== id)
        : KINDS.map(kind => kind.id).filter(kind => kind === id || picks.includes(kind)));

    return (
        <Sheet title="Show events with" className="detection-sheet" anchor={anchor} onClose={onClose}>
            <div className="detection-choices">
                {KINDS.map(({ id, name, detail }) => {
                    const Icon = KIND_ICONS[id];
                    return (
                        <button key={id} type="button" className="detection-choice" aria-pressed={picks.includes(id)} onClick={() => toggle(id)}>
                            <span className={`strip-mark ${id}`}><Icon size={14} /></span>
                            <span className="detection-text">
                                <strong>{name}</strong>
                                <span>{detail}</span>
                            </span>
                            <span className="detection-check" aria-hidden="true">✓</span>
                        </button>
                    );
                })}
            </div>
            <button type="button" className="text-button" onClick={() => { onChange([]); onClose(); }}>Show everything</button>
            <p className="detection-note">Everything else folds into a line, including clips not checked.</p>
        </Sheet>
    );
}
