import React, { forwardRef } from 'react';
import { title } from '../detections';

// Above the results of a search: what is searched for, and whether things that
// stayed put count
const FindBar = forwardRef(function FindBar({ find, onChange, onAdd }, ref) {
    const drop = (label) => {
        const objects = find.objects.filter(other => other !== label);
        onChange({ objects, moving: objects.length > 0 && find.moving });
    };
    const choice = (moving, text) => (
        <label>
            <input type="radio" name="find-motion" checked={find.moving === moving} onChange={() => onChange({ ...find, moving })} />
            {text}
        </label>
    );

    return (
        <div className="find-bar" ref={ref}>
            {find.objects.map(label => (
                <button key={label} type="button" className="find-chip" aria-label={`Stop searching for ${label}`} onClick={() => drop(label)}>
                    <span>{title(label)} ✕</span>
                </button>
            ))}
            <button type="button" className="find-more" aria-label="Search for another object too" onClick={(e) => onAdd(e.currentTarget)}>+</button>
            <span className="find-motion" role="radiogroup" aria-label="Which sightings count">
                {choice(false, 'Moving or still')}
                {choice(true, 'Moving only')}
            </span>
        </div>
    );
});

export default FindBar;
