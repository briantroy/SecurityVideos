import { useState, useEffect } from 'react';
import { getEvents } from '../api';

// The newest video of each camera, for its picture and "last seen" time.
// Per camera: undefined while loading, null if it has none, false if it failed.
// Fetched again each time it is switched on; old pictures stay up meanwhile.
export default function useLatestFrames(cameras, enabled) {
    const [frames, setFrames] = useState({});
    const names = cameras.join('\n');

    useEffect(() => {
        if (!enabled || !names) return undefined;
        let stale = false;
        names.split('\n').forEach(camera => {
            getEvents(camera, { num_results: 1 })
                .then(data => {
                    if (!stale) setFrames(previous => ({ ...previous, [camera]: data.Items[0] || null }));
                })
                .catch(error => {
                    console.warn(`Failed to fetch the latest video of ${camera}:`, error);
                    if (!stale) setFrames(previous => (previous[camera] ? previous : { ...previous, [camera]: false }));
                });
        });
        return () => { stale = true; };
    }, [names, enabled]);

    return frames;
}
