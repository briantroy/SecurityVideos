import React, { useState } from 'react';
import Sheet from './Sheet';

// Create or change a group. A group is saved as { operator, value }: 'in' with
// a list of cameras, or 'contains' / 'not_contains' with text from their names.
function GroupEditor({ name: original, filters, cameras, frames, onSave, onCancel }) {
    const saved = original ? filters[original] : null;
    const savedRule = saved && saved.operator !== 'in' ? saved : null;

    const [name, setName] = useState(original || '');
    const [byName, setByName] = useState(Boolean(savedRule));
    const [picked, setPicked] = useState(saved?.operator === 'in' ? saved.value : []);
    const [operator, setOperator] = useState(savedRule?.operator || 'contains');
    const [text, setText] = useState(savedRule?.value || '');
    const [tried, setTried] = useState(false); // problems are only listed after a save attempt

    // Keep showing a chosen camera that is no longer listed, so it can be removed
    const choices = [...cameras, ...picked.filter(camera => !cameras.includes(camera))];
    const matches = text ? cameras.filter(camera => camera.includes(text) === (operator === 'contains')) : [];

    const trimmed = name.trim();
    const problems = [
        !trimmed && 'Give the group a name.',
        trimmed !== original && Object.prototype.hasOwnProperty.call(filters, trimmed) && `There is already a group called “${trimmed}”.`,
        byName && !text && 'Type the text to match camera names against.',
        !byName && picked.length === 0 && 'Pick at least one camera.',
    ].filter(Boolean);

    const toggle = (camera) => setPicked(previous =>
        (previous.includes(camera) ? previous.filter(c => c !== camera) : [...previous, camera]));

    const switchMode = () => {
        // Coming from a name rule, start with the cameras it matched
        if (byName && picked.length === 0) setPicked(matches);
        setByName(!byName);
    };

    const submit = (event) => {
        event.preventDefault();
        setTried(true);
        if (problems.length) return;
        onSave(byName
            ? { name: trimmed, operator, value: text }
            : { name: trimmed, operator: 'in', value: choices.filter(camera => picked.includes(camera)) });
    };

    return (
        <Sheet title={original ? 'Edit group' : 'New group'} closeLabel="Cancel" className="wide" onClose={onCancel}>
            <form className="group-form" onSubmit={submit} noValidate>
                <label className="field">
                    Name
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
                </label>

                {byName ? (
                    <>
                        <div className="choice" role="group" aria-label="Rule">
                            {[['contains', 'Name contains'], ['not_contains', 'Does not contain']].map(([value, label]) => (
                                <button key={value} type="button" aria-pressed={operator === value} onClick={() => setOperator(value)}>{label}</button>
                            ))}
                        </div>
                        <label className="field">
                            Text
                            <input type="text" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="off" />
                        </label>
                        <p className="hint" role="status">
                            {!text && 'Capital letters matter. New cameras that match join the group automatically.'}
                            {text && matches.length > 0 && `Matches ${matches.length}: ${matches.join(', ')}`}
                            {text && matches.length === 0 && 'No camera matches yet.'}
                        </p>
                    </>
                ) : (
                    <fieldset>
                        <legend>Cameras in this group · {picked.length} selected</legend>
                        <div className="pick-grid">
                            {choices.map(camera => (
                                <button key={camera} type="button" className="pick-tile" aria-pressed={picked.includes(camera)} onClick={() => toggle(camera)}>
                                    <span className="tile-picture">
                                        {frames[camera]?.thumbnail_uri && <img src={frames[camera].thumbnail_uri} alt="" />}
                                    </span>
                                    <span className="tile-name">{camera}</span>
                                </button>
                            ))}
                        </div>
                    </fieldset>
                )}

                <button type="button" className="text-button link" onClick={switchMode}>
                    {byName ? 'Or pick cameras instead ›' : 'Or match cameras by name instead ›'}
                </button>

                <div className="sheet-footer">
                    {tried && problems.length > 0 && (
                        <div className="problems" role="alert">{problems.map(problem => <div key={problem}>{problem}</div>)}</div>
                    )}
                    <button type="submit" className="search-button">{original ? 'Save group' : 'Create group'}</button>
                </div>
            </form>
        </Sheet>
    );
}

export default GroupEditor;
