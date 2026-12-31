import { useState, useEffect, useMemo } from 'react';
import { getEvents } from '../api';
import { dayName, nextDay } from '../newEvents';

export const SAME_MOMENT_MS = 2 * 60 * 1000;
// Long enough to skip the events passed over while stepping quickly
const SETTLE_MS = 250;
const NONE = [];

// The videos around the window, newest first. Videos are filed by the cameras'
// day, which this device may not share, so the clip's own day is asked for.
const around = async (eventGroup, from, until) => {
    const last = eventGroup[eventGroup.length - 1];
    const day = last.capture_date || dayName(until);
    const asked = [getEvents('latest', { num_results: 30, video_date: day, older_than_ts: until + 1 })];
    // In the last hour of that day, the rest of the moment may be filed under the next
    if (Number(last.capture_hour) === 23) {
        asked.push(getEvents('latest', { num_results: 30, video_date: nextDay(day), newer_than_ts: from }));
    }
    const answers = await Promise.all(asked);
    return answers.flatMap(answer => answer.Items);
};

// One video from each camera that is not in the event, recorded close to it
export default function useSameMoment(eventGroup) {
    const [found, setFound] = useState({ event: null, clips: NONE });
    const event = eventGroup?.id ?? eventGroup;

    useEffect(() => {
        if (!eventGroup?.length) return undefined;
        let stale = false;
        const times = eventGroup.map(clip => clip.event_ts);
        const from = Math.min(...times) - SAME_MOMENT_MS;
        const until = Math.max(...times) + SAME_MOMENT_MS;

        const timer = setTimeout(() => {
            around(eventGroup, from, until)
                .then(items => {
                    if (stale) return;
                    const cameras = new Set(eventGroup.map(clip => clip.camera_name));
                    const nearest = new Map();
                    const distance = (clip) => Math.abs(clip.event_ts - times[0]);
                    items
                        .filter(clip => clip.event_ts >= from && clip.event_ts <= until && !cameras.has(clip.camera_name))
                        .forEach(clip => {
                            const best = nearest.get(clip.camera_name);
                            if (!best || distance(clip) < distance(best)) nearest.set(clip.camera_name, clip);
                        });
                    const clips = [...nearest.values()].sort((a, b) => a.event_ts - b.event_ts);
                    setFound({ event, clips });
                })
                .catch(error => console.warn('Failed to look for other cameras:', error));
        }, SETTLE_MS);

        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [eventGroup]);

    // What was found before stays up while an event that has gained a clip is
    // looked into again, less any camera that is now part of it
    return useMemo(() => {
        if (!eventGroup || found.event !== event) return NONE;
        const cameras = new Set(eventGroup.map(clip => clip.camera_name));
        const rest = found.clips.filter(clip => !cameras.has(clip.camera_name));
        return rest.length === found.clips.length ? found.clips : rest;
    }, [found, event, eventGroup]);
}
