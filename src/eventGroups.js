// Clips this close to the one before are part of the same event
const SAME_EVENT_MS = 60000;

/**
 * The events in a list of clips that is in time order, newest first. Working from
 * the whole list keeps an event that arrived in two answers in one piece.
 * @param {boolean} together - false where every clip is an event of its own
 * @returns {Array<Array>} - events in the list's order, each with its clips oldest first
 */
export const groupClips = (clips, together) => {
    if (!together) return clips.map(clip => [clip]);

    const events = [];
    for (const clip of clips) {
        const event = events[events.length - 1];
        if (event && Math.abs(clip.event_ts - event[event.length - 1].event_ts) <= SAME_EVENT_MS) {
            event.push(clip);
        } else {
            events.push([clip]);
        }
    }
    return events.map(event => event.sort((a, b) => a.event_ts - b.event_ts));
};

// Names an event's row by the first of its clips to have been loaded, which does
// not change when other clips join the event
export const rowKey = (event) =>
    event.reduce((first, clip) => (clip.arrival < first.arrival ? clip : first)).object_key;
