import { useState, useEffect, useRef } from 'react';
import { getEvents } from '../api';
import { groupClips } from '../eventGroups';
import { dayName, daysToCheck, eventsSince, newestOf, nextDay } from '../newEvents';
import { baseScope, isSearch, searchTime } from '../scopes';

// Coming back after longer than this reloads the view; sooner just adds new videos
const RELOAD_AFTER_AWAY_MS = 5 * 60 * 1000;
const REFRESH_EVERY_MS = 5 * 60 * 1000;
// Stored instead of a message when the session has ended, which App reports
export const SIGNED_OUT = 'signed-out';

// The all-camera and group lists are filed by day; one camera's history is not
const isDaily = (view) => view === 'latest' || view.startsWith('filter:');

/**
 * The clips of a view, newest first: loading them a page at a time, and adding
 * what is recorded meanwhile.
 * @param {object} watched - from useWatched
 * @param {*} idleKey - the wait before looking for new videos starts again when this changes
 * @param {function} onReload - the list is being emptied, to be loaded again
 * @param {function} onFirstEvent - the first event of an empty list has arrived
 * @param {function} onAdding - videos are about to be added at the top: (number of new events)
 */
export default function useEventList({ scope, user, watched, idleKey, onReload, onFirstEvent, onAdding }) {
    const [clips, setClips] = useState([]);
    const [lastKey, setLastKey] = useState(null); // where the next page starts: { event_ts, capture_date }
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [reachedEnd, setReachedEnd] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [updatedAt, setUpdatedAt] = useState(null);
    // Each (re)load of a view gets a number, so late answers for an old view are ignored
    const viewRef = useRef(0);
    const loadingRef = useRef(null); // number of the view with a request in flight
    const refreshingRef = useRef(null); // number of the view being checked for new events
    // The newest video on screen and when the view was last up to date
    const newestRef = useRef(null);
    const clipsRef = useRef([]); // the clips as of now, for use outside rendering
    const arrivalRef = useRef(0); // counts the answers that have added clips
    const hiddenAtRef = useRef(null);
    const refreshRef = useRef(null);
    const visibilityRef = useRef(null);

    const view = baseScope(scope);
    const together = view !== 'latest';
    // A date search shows only what was recorded before the time asked for
    const searchAt = isSearch(scope) ? searchTime(scope).getTime() : null;
    const inSearch = (items) => (searchAt ? items.filter(clip => clip.event_ts < searchAt) : items);

    const putClips = (next) => {
        clipsRef.current = next;
        setClips(next);
    };

    // The clips not in the list already, noted as arriving together
    const unlisted = (items) => {
        const listed = new Set(clipsRef.current.map(clip => clip.object_key));
        const arrival = arrivalRef.current++;
        return items
            .filter(clip => !listed.has(clip.object_key) && listed.add(clip.object_key))
            .map(clip => ({ ...clip, arrival }));
    };

    const load = (loadMore = false) => {
        const current = viewRef.current;
        if (loadingRef.current === current) return; // one request per view at a time
        loadingRef.current = current;
        setLoading(true);
        setError(null);

        // Remembered for a date search to look into
        if (searchAt === null) localStorage.setItem('lastNonSearchScope', scope);

        const options = { num_results: 50 };
        let ahead = [];
        if (loadMore && lastKey) {
            if (lastKey.event_ts) options.older_than_ts = lastKey.event_ts;
            if (lastKey.capture_date) options.video_date = lastKey.capture_date;
        } else if (searchAt !== null) {
            options.older_than_ts = searchAt;
            if (isDaily(view)) {
                options.video_date = dayName(searchAt);
                // The server applies the time only to the first day it reads, so
                // the cameras' next day is asked about separately
                ahead = eventsSince(view, 1, [nextDay(dayName(searchAt))], null)
                    .then(answer => answer.items || [])
                    .catch(err => {
                        console.warn('Failed to look at the next day:', err);
                        return [];
                    });
            }
        } else if (isDaily(view)) {
            // Videos are filed by the cameras' day, which may be ahead of this
            // device's. The server reads back from the day asked for.
            options.video_date = nextDay(dayName(Date.now()));
        }

        const before = watched.watchedHere();
        const startedAt = Date.now();

        Promise.all([getEvents(view, options, user ? user.email : null), ahead])
            .then(([data, early]) => {
                // Before the view check: what has been watched is not tied to a view
                data.watched?.then(answer => watched.applyAnswer(answer, before));
                if (viewRef.current !== current) return;

                if (!loadMore) setUpdatedAt(Date.now());
                let next = data.LastEvaluatedKey || null;
                // Getting back the key we just sent means asking again would never end
                if (loadMore && next && lastKey && next.event_ts === lastKey.event_ts && next.capture_date === lastKey.capture_date) {
                    next = null;
                }
                setLastKey(next);
                setReachedEnd(!next);

                // With nothing here and a next page, useLoadAhead asks again
                const items = inSearch([...early, ...data.Items]);
                if (!items.length) return;

                if (!loadMore) clipsRef.current = [];
                const first = clipsRef.current.length === 0;
                putClips([...clipsRef.current, ...unlisted(items)]);
                if (first) {
                    // Where checking for newer videos starts from
                    newestRef.current = newestOf(items[0], startedAt);
                    onFirstEvent(groupClips(clipsRef.current, together)[0]);
                }
            })
            .catch(err => {
                if (viewRef.current !== current) return;
                console.error('Failed to fetch events:', err);
                setError(err.sessionEnded ? SIGNED_OUT : 'Couldn’t load events.');
            })
            .finally(() => {
                if (viewRef.current !== current) return;
                setLoading(false);
                loadingRef.current = null;
            });
    };

    // Initial load, scope change, and coming back after a while
    const reload = () => {
        viewRef.current += 1;
        newestRef.current = null;
        putClips([]);
        setLastKey(null);
        setReachedEnd(false);
        setRefreshing(false);
        setUpdatedAt(null);
        onReload();
        load();
    };

    useEffect(() => {
        reload();
    }, [scope]);

    // Videos recorded since the newest on screen, newest first
    const addNew = (items) => {
        const fresh = unlisted(items);
        if (!fresh.length) return;
        const next = [...fresh, ...clipsRef.current];
        // Some may belong to an event already listed
        onAdding(groupClips(next, together).length - groupClips(clipsRef.current, together).length);
        putClips(next);
    };

    const refresh = () => {
        const newest = newestRef.current;
        if (!newest) {
            // Only reload when there is nothing on screen to lose
            if (!clipsRef.current.length) reload();
            return;
        }
        const current = viewRef.current;
        if (refreshingRef.current === current) return; // already checking

        // Nothing more is recorded before a time that had passed when last asked
        if (searchAt !== null && searchAt <= newest.checkedAt) {
            setUpdatedAt(Date.now());
            return;
        }

        const startedAt = Date.now();
        const days = isDaily(view) ? daysToCheck(newest, startedAt) : [null];
        if (!days) {
            reload();
            return;
        }

        refreshingRef.current = current;
        setRefreshing(true);
        const before = watched.watchedHere();

        eventsSince(view, newest.ts, days, user ? user.email : null)
            .then((answer) => {
                answer.watched?.then(marks => watched.applyAnswer(marks, before));
                if (viewRef.current !== current) return;
                if (!answer.items) {
                    reload();
                    return;
                }
                setUpdatedAt(Date.now());
                const items = inSearch(answer.items);
                newestRef.current = items.length
                    ? newestOf(items[0], startedAt)
                    : { ...newest, checkedAt: startedAt };
                addNew(items);
            })
            .catch(err => {
                console.error('Failed to fetch new events:', err);
            })
            .finally(() => {
                if (viewRef.current !== current) return;
                refreshingRef.current = null;
                setRefreshing(false);
            });
    };
    // The timer below outlives the render that started it
    refreshRef.current = refresh;

    useEffect(() => {
        const timer = setInterval(() => {
            // A date search stays as asked for
            if (!isSearch(scope)) refreshRef.current();
        }, REFRESH_EVERY_MS);
        return () => clearInterval(timer);
    }, [idleKey, scope]);

    // Coming back to the app should show what happened while it was away
    visibilityRef.current = () => {
        if (document.visibilityState === 'hidden') {
            hiddenAtRef.current = Date.now();
            return;
        }
        const away = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        hiddenAtRef.current = null;
        // A date search is a fixed point in the past, so leave it alone
        if (!away || isSearch(scope)) return;
        if (away >= RELOAD_AFTER_AWAY_MS || !newestRef.current) {
            reload();
        } else {
            refresh();
        }
    };
    useEffect(() => {
        const listener = () => visibilityRef.current();
        document.addEventListener('visibilitychange', listener);
        return () => document.removeEventListener('visibilitychange', listener);
    }, []);

    return {
        clips, together, lastKey, loading, error, reachedEnd, refreshing, updatedAt,
        loadOlder: () => load(true),
        retry: () => load(Boolean(lastKey)),
        refresh,
    };
}
