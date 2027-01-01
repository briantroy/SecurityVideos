import React, { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Sheet from './Sheet';
import { PersonIcon, VehicleIcon, AnimalIcon, ThingIcon, SearchIcon } from './Icons';
import { KINDS, LABELS, NO_FIND, filterLabel, findLabel, isFiltering, isFinding, suggestLabels, title } from '../detections';

export const KIND_ICONS = { person: PersonIcon, vehicle: VehicleIcon, animal: AnimalIcon, other: ThingIcon };

const kindNames = (picks) => KINDS.filter(kind => picks.includes(kind.id)).map(kind => kind.name).join(', ');

// Says what the list is filtered to or searched for, and opens the choice
export function DetectionButton({ picks, find = NO_FIND, onOpen }) {
    const finding = isFinding(find);
    let name = 'Filter';
    if (finding) name = `Filter: searching for ${find.objects.join(', ')}`;
    else if (isFiltering(picks)) name = `Filter: ${kindNames(picks)}`;

    return (
        <button
            type="button"
            className="detection-button"
            data-on={finding || isFiltering(picks)}
            aria-haspopup="dialog"
            aria-label={name}
            onClick={(e) => onOpen(e.currentTarget)}
        >
            <span>{finding ? findLabel(find) : filterLabel(picks)} ▾</span>
        </button>
    );
}

// Which kinds of thing an event must hold to be listed, each choice taking
// effect at once, and the way to search all history for one thing.
// anchor: the button to hang from, on screens with room for that
// seen: the names seen today, which are offered first
// startFinding: opened to search, with the keyboard up
export function DetectionSheet({
    picks, onChange, find = NO_FIND, onFind, seen = [], scopeName, startFinding = false, anchor, onClose,
}) {
    const [finding, setFinding] = useState(startFinding);
    const [typed, setTyped] = useState('');
    const inputRef = useRef(null);
    const toggle = (id) => onChange(picks.includes(id)
        ? picks.filter(pick => pick !== id)
        : KINDS.map(kind => kind.id).filter(kind => kind === id || picks.includes(kind)));

    const suggestions = suggestLabels(typed, seen);
    // The box has to be on the page before it is given the keyboard, and an
    // iPhone only brings one up while a tap is being handled
    const openFind = () => {
        flushSync(() => setFinding(true));
        inputRef.current?.focus();
    };
    const pickFirst = (event) => {
        event.preventDefault();
        if (typed.trim() && suggestions.length) onFind(suggestions[0]);
    };

    if (finding) {
        return (
            <Sheet title="Find an object" closeLabel="Cancel" className="detection-sheet finding" anchor={anchor} onClose={onClose}>
                <form className="find-field" role="search" onSubmit={pickFirst}>
                    <SearchIcon size={18} />
                    <input
                        ref={inputRef}
                        type="search"
                        aria-label="Object to find"
                        placeholder="Truck, dog, bicycle…"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        autoFocus
                        autoComplete="off"
                        autoCapitalize="none"
                        enterKeyHint="search"
                    />
                </form>
                <p className="find-scope">Searches all history for {scopeName}</p>
                <div className="find-list">
                    {suggestions.map(label => (
                        <button key={label} type="button" className="find-option" onClick={() => onFind(label)}>
                            <span>{title(label)}</span>
                            {seen.includes(label) && <span className="find-seen">seen today</span>}
                            <span className="find-picked" aria-hidden="true">{find.objects.includes(label) ? '✓' : ''}</span>
                        </button>
                    ))}
                    {!suggestions.length && (
                        <p className="find-unknown">
                            The camera cannot recognise “{typed.trim()}”. It knows {LABELS.length} things, such as dog, truck and bicycle.
                        </p>
                    )}
                </div>
            </Sheet>
        );
    }

    return (
        <Sheet title="Show events with" className="detection-sheet" anchor={anchor} onClose={onClose}>
            <button type="button" className="find-open" onClick={openFind}>
                <SearchIcon size={18} />
                <span>{isFinding(find) ? find.objects.map(title).join(', ') : 'Find an object in all history'}</span>
            </button>
            {isFinding(find) && <p className="detection-note">Paused while you are searching:</p>}
            <div className={isFinding(find) ? 'detection-choices paused' : 'detection-choices'}>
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
