import { useState, useEffect } from 'react';
import { getEvents } from '../api';

export const SAME_MOMENT_MS = 2 * 60 * 1000;
// Long enough to skip the events passed over while stepping quickly
const SETTLE_MS = 250;
const NONE = [];

// One video from each camera that is not in the event, recorded close to it
export default function useSameMoment(eventGroup) {
    const [found, setFound] = useState({ group: null, clips: NONE });

    useEffect(() => {
        if (!eventGroup?.length) return undefined;
        let stale = false;
        const times = eventGroup.map(clip => clip.event_ts);
        const from = Math.min(...times) - SAME_MOMENT_MS;
        const until = Math.max(...times) + SAME_MOMENT_MS;
        // The server reads one day at a time, newest first, so start on the
        // later day when the window runs past midnight
        const captured = eventGroup[eventGroup.length - 1].capture_date;
        const day = new Date(until).toLocaleDateString('en-CA');
        const options = {
            num_results: 30,
            video_date: captured && captured > day ? captured : day,
            older_than_ts: until + 1,
        };

        const timer = setTimeout(() => {
            getEvents('latest', options)
                .then(data => {
                    if (stale) return;
                    const cameras = new Set(eventGroup.map(clip => clip.camera_name));
                    const nearest = new Map();
                    const distance = (clip) => Math.abs(clip.event_ts - times[0]);
                    data.Items
                        .filter(clip => clip.event_ts >= from && clip.event_ts <= until && !cameras.has(clip.camera_name))
                        .forEach(clip => {
                            const best = nearest.get(clip.camera_name);
                            if (!best || distance(clip) < distance(best)) nearest.set(clip.camera_name, clip);
                        });
                    const clips = [...nearest.values()].sort((a, b) => a.event_ts - b.event_ts);
                    setFound({ group: eventGroup, clips });
                })
                .catch(error => console.warn('Failed to look for other cameras:', error));
        }, SETTLE_MS);

        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [eventGroup]);

    return found.group === eventGroup ? found.clips : NONE;
}
