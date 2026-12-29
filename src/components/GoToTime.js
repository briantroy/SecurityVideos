import React, { useState } from 'react';
import { isSearch, searchTime } from '../scopes';
import { dayAndTime } from '../timeLabels';

// Times people usually want, none of them in the future
const presets = () => {
    const now = new Date();
    const at = (daysAgo, hour) => {
        const time = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour);
        return time > now ? now : time;
    };
    return [
        ['1 hour ago', new Date(now.getTime() - 60 * 60 * 1000)],
        ['This morning', at(0, 12)],
        ['Last night', at(0, 6)],
        ['Yesterday noon', at(1, 12)],
    ];
};

// Pick a time to see the events before it
function GoToTime({ scope, onSearch, onBackToLive }) {
    const [start] = useState(() => (isSearch(scope) ? searchTime(scope) : new Date()));
    const [date, setDate] = useState(() => start.toLocaleDateString('en-CA')); // YYYY-MM-DD
    const [time, setTime] = useState(() => start.toTimeString().slice(0, 5)); // HH:MM
    const [choices] = useState(presets);

    const submit = (event) => {
        event.preventDefault();
        if (date && time) onSearch(`search:${new Date(`${date}T${time}`).getTime()}`);
    };

    return (
        <form className="goto-form" onSubmit={submit}>
            {choices.map(([label, when]) => (
                <button key={label} type="button" className="preset-button" onClick={() => onSearch(`search:${when.getTime()}`)}>
                    <span>{label}</span>
                    <small>{dayAndTime(when.getTime())}</small>
                </button>
            ))}
            <label>
                Date
                <input type="date" className="search-date-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label>
                Time
                <input type="time" className="search-time-input" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <button type="submit" className="search-button">Show events before this time</button>
            {isSearch(scope) && (
                <button type="button" className="secondary-button" onClick={onBackToLive}>Back to live</button>
            )}
        </form>
    );
}

export default GoToTime;
