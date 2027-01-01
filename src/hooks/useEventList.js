import { useState, useEffect, useRef } from 'react';
import { getEvents } from '../api';
import { foundOn, isChecked, isFinding, NO_FIND } from '../detections';
import { groupClips } from '../eventGroups';
import { dayName, daysToCheck, eventsSince, newestOf, nextDay } from '../newEvents';
import { baseScope, isSearch, searchTime } from '../scopes';

// Coming back after longer than this reloads the view; sooner just adds new videos
const RELOAD_AFTER_AWAY_MS = 5 * 60 * 1000;
const REFRESH_EVERY_MS = 5 * 60 * 1000;
// Clips are listed before the detector has looked at them. Those it has not got
// to are asked for again along with what is new, for this long.
const RECHECK_MS = 30 * 60 * 1000;
// How often, while the list is filtered on what it finds, and for how long after
// a clip is recorded: past that it is likely from a camera that is not checked
const RECHECK_EVERY_MS = 60 * 1000;
const RECHECK_SOON_MS = 10 * 60 * 1000;
// Stored instead of a message when the session has ended, which App reports
export const SIGNED_OUT = 'signed-out';
const CANNOT_SEARCH = 'The server can’t search by object yet.';
// A search asks again by itself until it has looked this far back, or has found
// this many videos, but no more than this many times. Older ones are asked for.
const STEP_SPAN_MS = 6 * 24 * 60 * 60 * 1000;
const STEP_CLIPS = 20;
const STEP_REQUESTS = 10;
const NO_CLIPS = [];

const earliest = (...times) => {
    const known = times.filter(Boolean);
    return known.length ? Math.min(...known) : null;
};

// The all-camera and group lists are filed by day; one camera's history is not
const isDaily = (view) => view === 'latest' || view.startsWith('filter:');

/**
 * The clips of a view, newest first: loading them a page at a time, and adding
 * what is recorded meanwhile.
 * @param {object} watched - from useWatched
 * @param {*} idleKey - the wait before looking for new videos starts again when this changes
 * @param {function} onReload - the list is being emptied, to be loaded again
 * @param {function} onFirstEvent - the first event of an empty list has arrived
 * @param {function} onAdding - the list is about to change: (clips as they will be, clips as they are)
 * @param {boolean} eager - look often for what the detector has found
 * @param {object} find - what to search all history for, if anything. The list
 * is then what the server found, and new videos are not added to it.
 */
export default function useEventList({ scope, user, watched, idleKey, onReload, onFirstEvent, onAdding, eager = false, find = NO_FIND }) {
    const [clips, setClips] = useState([]);
    const [lastKey, setLastKey] = useState(null); // where the next page starts: { event_ts, capture_date }
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [reachedEnd, setReachedEnd] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [updatedAt, setUpdatedAt] = useState(null);
    // How far a search has got: { backTo, checkedTo }, the times of the oldest
    // video looked at and of the oldest one the detector had checked
    const [searched, setSearched] = useState(null);
    const stepRef = useRef(null); // where the search last started from by request
    // What the clips held are the answer to
    const finding = isFinding(find);
    const key = finding ? `${scope} ${find.objects.join()} ${find.moving}` : scope;
    const [loadedKey, setLoadedKey] = useState(null);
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
        if (finding) {
            options.objects = find.objects.join();
            if (find.moving) options.moving = 1;
            if (!loadMore) stepRef.current = { from: searchAt ?? Date.now(), found: 0, requests: 0 };
        }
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
                    .then(answer => (answer.items || []).filter(clip => !finding || foundOn(clip, find).length))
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

                // A server that has not been updated ignores the search and lists everything
                if (finding && !data.Searched) {
                    setError(CANNOT_SEARCH);
                    return;
                }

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
                if (finding) {
                    const { back_to: backTo, checked_back_to: checkedTo } = data.Searched;
                    stepRef.current.found += items.length;
                    stepRef.current.requests += 1;
                    setSearched(previous => ({
                        backTo: earliest(loadMore && previous?.backTo, backTo),
                        checkedTo: earliest(loadMore && previous?.checkedTo, checkedTo),
                    }));
                }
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
        setSearched(null);
        setLoadedKey(key);
        onReload();
        load();
    };

    useEffect(() => {
        reload();
    }, [key]);

    // A search asks for more by itself while it has little to show for it
    useEffect(() => {
        const step = stepRef.current;
        if (!finding || loading || error || !lastKey || !searched?.backTo) return;
        if (step.requests < STEP_REQUESTS && step.found < STEP_CLIPS && step.from - searched.backTo < STEP_SPAN_MS) load(true);
    }, [loading, searched]);

    // Recent clips on screen that the detector had not looked at, newest first
    const waiting = (age = RECHECK_MS) => clipsRef.current.filter(clip => !isChecked(clip) && clip.event_ts > Date.now() - age);

    // Where to ask from: the newest video, or further back to the oldest still waiting
    const askFrom = (newest) => {
        const oldest = waiting().pop();
        if (!oldest) return newest;
        return { ...newest, ts: oldest.event_ts - 1, day: oldest.capture_date || dayName(oldest.event_ts) };
    };

    // What was asked for: videos not listed yet, and what the detector has since
    // found on ones that are
    const addNew = (items) => {
        const fresh = unlisted(items);
        const checked = new Map(items.filter(isChecked).map(clip => [clip.object_key, clip]));
        let changed = false;
        // Only that is taken: a new link to the video would start it again
        const listed = clipsRef.current.map(clip => {
            const now = !isChecked(clip) && checked.get(clip.object_key);
            if (!now) return clip;
            changed = true;
            return { ...clip, objects: now.objects, objects_model: now.objects_model };
        });
        if (!fresh.length && !changed) return;
        // A video uploaded late belongs further down
        const next = fresh.length ? [...fresh, ...listed].sort((a, b) => b.event_ts - a.event_ts) : listed;
        onAdding(next, clipsRef.current);
        putClips(next);
    };

    // quiet: without saying that it is being done
    const refresh = ({ quiet = false } = {}) => {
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
        const from = askFrom(newest);
        const days = isDaily(view) ? daysToCheck(from, startedAt) : [null];
        if (!days) {
            reload();
            return;
        }

        refreshingRef.current = current;
        if (!quiet) setRefreshing(true);
        const before = watched.watchedHere();

        eventsSince(view, from.ts, days, user && !quiet ? user.email : null)
            .then((answer) => {
                answer.watched?.then(marks => watched.applyAnswer(marks, before));
                if (viewRef.current !== current) return;
                if (!answer.items) {
                    reload();
                    return;
                }
                setUpdatedAt(Date.now());
                const items = inSearch(answer.items);
                newestRef.current = items.length && items[0].event_ts >= newest.ts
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
            // A date search and a search for objects stay as asked for
            if (!isSearch(scope) && !finding) refreshRef.current();
        }, REFRESH_EVERY_MS);
        return () => clearInterval(timer);
    }, [idleKey, key]);

    useEffect(() => {
        if (!eager || isSearch(scope) || finding) return undefined;
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible' && waiting(RECHECK_SOON_MS).length) refreshRef.current({ quiet: true });
        }, RECHECK_EVERY_MS);
        return () => clearInterval(timer);
    }, [eager, scope]);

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
        if (away >= RELOAD_AFTER_AWAY_MS || (!finding && !newestRef.current)) {
            reload();
        } else if (!finding) {
            refresh();
        }
    };
    useEffect(() => {
        const listener = () => visibilityRef.current();
        document.addEventListener('visibilitychange', listener);
        return () => document.removeEventListener('visibilitychange', listener);
    }, []);

    // Until a change of view or search has emptied the list, what is held answers the last one
    const current = loadedKey === key;

    return {
        clips: current ? clips : NO_CLIPS,
        lastKey: current ? lastKey : null,
        searched: current ? searched : null,
        together, loading, error, reachedEnd: current && reachedEnd, refreshing, updatedAt,
        loadOlder: () => load(true),
        // Looks further into the past than a search has so far
        searchFurther: () => {
            stepRef.current = { from: searched.backTo, found: 0, requests: 0 };
            load(true);
        },
        retry: () => load(Boolean(lastKey)),
        // A search is done again from the start
        refresh: () => (finding ? reload() : refresh()),
    };
}
