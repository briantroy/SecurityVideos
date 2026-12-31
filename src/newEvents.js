// Asking for what has been recorded since the newest video on screen.
import { getEvents } from './api';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
// Further behind than this and the view is reloaded instead
const MAX_DAYS = 8;
const MAX_REQUESTS = 10;

// A day as the API names it, YYYY-MM-DD
export const dayName = (time) => new Date(time).toLocaleDateString('en-CA');

export const nextDay = (name) => {
    const [year, month, day] = name.split('-').map(Number);
    return dayName(new Date(year, month - 1, day + 1));
};

// What is needed to ask again later: the newest video, the day the all-camera
// list files it under, and when the view was last known to be up to date
export const newestOf = (clip, checkedAt) => ({
    ts: clip.event_ts,
    day: clip.capture_date || dayName(clip.event_ts),
    checkedAt,
});

// The days that may hold videos not seen yet, oldest first, or null if there
// are too many. Days with nothing new were covered by the last check, less a
// day for late uploads. Videos are filed by the cameras' day, which may be
// ahead of this device's, so the day after today is always asked about.
export const daysToCheck = ({ day, checkedAt }, now) => {
    const dayBefore = dayName(checkedAt - ONE_DAY_MS);
    const tomorrow = nextDay(dayName(now));
    let name = day > dayBefore ? day : dayBefore;
    const days = [name];
    while (name < tomorrow) {
        if (days.length === MAX_DAYS) return null;
        name = nextDay(name);
        days.push(name);
    }
    return days;
};

/**
 * Every video recorded after `after`.
 * @param {Array} days - from daysToCheck, or [null] for a single camera, whose
 * history is not filed by day
 * @returns {Promise<{items: Array|null, watched: Promise|undefined}>} - items
 * newest first, or null if there is more than is worth adding piece by piece
 */
export const eventsSince = async (scope, after, days, userId) => {
    const pageSize = scope.startsWith('filter:') ? 100 : 50;
    const items = [];
    let watched;
    let requests = 0;

    for (const day of days) {
        let from = after;
        while (from !== null) {
            if (requests === MAX_REQUESTS) return { items: null, watched };
            const options = { num_results: pageSize, newer_than_ts: from, ...(day && { video_date: day }) };
            // What has been watched is only needed once
            const data = await getEvents(scope, options, requests ? null : userId);
            requests += 1;
            watched = watched || data.watched;
            items.push(...(data.Items || []));
            // The API answers oldest first here, so a next page is newer still
            const next = data.LastEvaluatedKey?.event_ts;
            from = next > from ? next : null;
        }
    }

    items.sort((a, b) => b.event_ts - a.event_ts);
    return { items, watched };
};
