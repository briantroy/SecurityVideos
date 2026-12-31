import { useState, useEffect, useRef, useCallback } from 'react';
import { markVideoAsViewed as saveVideoViewed, markEventAsViewed as saveEventViewed } from '../api';

const storedList = (key) => JSON.parse(localStorage.getItem(key) || '[]');
// What this device has as watched, for telling apart marks made later
const watchedHere = () => ({ viewedEvents: storedList('viewedEvents'), viewedVideos: storedList('viewedVideos') });
const eventId = (clips) => clips.map(clip => clip.object_key).sort().join('|');

/**
 * What has been watched, on this device and as the server knows it.
 * @param {object} user - whose history to record, if signed in
 * @param {function} onElsewhere - told of videos watched on another device:
 * (ids of those, ids of everything now watched)
 */
export default function useWatched(user, onElsewhere) {
    const [seenVideos, setSeenVideos] = useState(() => storedList('viewedVideos'));
    const mountedRef = useRef(false);

    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    const markVideo = useCallback((objectKey, timestamp) => {
        setSeenVideos(previous => {
            if (previous.includes(objectKey)) return previous;
            const next = [...previous, objectKey];
            localStorage.setItem('viewedVideos', JSON.stringify(next));
            if (user && user.email) saveVideoViewed(user.email, objectKey, timestamp);
            return next;
        });
    }, [user]);

    // Events opened are recorded too, though they do not decide what counts as watched
    const markEvent = (clips) => {
        const id = eventId(clips);
        const seen = storedList('viewedEvents');
        if (seen.includes(id)) return;
        localStorage.setItem('viewedEvents', JSON.stringify([...seen, id]));
        if (user && user.email && clips.length > 0) {
            saveEventViewed(user.email, id, new Date(clips[0].event_ts).toISOString());
        }
    };

    const markPlayed = (clips, clip) => {
        markVideo(clip.object_key, new Date(clip.event_ts).toISOString());
        markEvent(clips);
    };

    // Watched marks arrive after the events do. `before` is what was marked when
    // they were asked for, so that marks made while waiting are not lost.
    const applyAnswer = (answer, before) => {
        // Signed out, or this list has been replaced: leave them for the next ask
        if (!answer || !mountedRef.current) return;

        const merge = (key) => {
            const here = storedList(key);
            // A complete answer replaces what was here when it was asked for
            const kept = answer.isIncremental ? here : here.filter(id => !before[key].includes(id));
            const next = [...new Set([...kept, ...answer[key]])];
            localStorage.setItem(key, JSON.stringify(next));
            return next;
        };
        merge('viewedEvents');
        setSeenVideos(() => merge('viewedVideos'));
        if (answer.timestamp) localStorage.setItem('viewedVideosTimestamp', answer.timestamp);

        const elsewhere = new Set(answer.viewedVideos.filter(id => !before.viewedVideos.includes(id)));
        onElsewhere(elsewhere, new Set([...before.viewedVideos, ...answer.viewedVideos]));
    };

    return { seenVideos, markVideo, markEvent, markPlayed, watchedHere, applyAnswer };
}
