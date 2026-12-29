import React, { useState } from 'react';
import { isSearch, searchTime } from '../scopes';

// Pick a date and time to see the events before it
function GoToTime({ scope, onSearch, onBackToLive }) {
    const [start] = useState(() => (isSearch(scope) ? searchTime(scope) : new Date()));
    const [date, setDate] = useState(() => start.toLocaleDateString('en-CA')); // YYYY-MM-DD
    const [time, setTime] = useState(() => start.toTimeString().slice(0, 5)); // HH:MM

    const submit = (event) => {
        event.preventDefault();
        if (date && time) onSearch(`search:${new Date(`${date}T${time}`).getTime()}`);
    };

    return (
        <form className="goto-form" onSubmit={submit}>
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
