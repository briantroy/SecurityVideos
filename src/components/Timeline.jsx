import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import EventCard from './EventCard';
import usePullToRefresh from '../hooks/usePullToRefresh';
import { getEvents, markVideoAsViewed as apiMarkVideoAsViewed, markEventAsViewed as apiMarkEventAsViewed } from '../api';
import { isSearch, searchTime } from '../scopes';
import { dayName, daysToCheck, eventsSince, newestOf } from '../newEvents';
import { dayLabel } from '../timeLabels';

const groupEvents = (events) => {
    if (events.length === 0) {
        return [];
    }

    // Assuming events are already sorted by timestamp from the API
    const groupedEvents = [];
    let currentGroup = [events[0]];

    for (let i = 1; i < events.length; i++) {
        const previousEvent = currentGroup[currentGroup.length - 1];
        const currentEvent = events[i];
        const timeDifference = Math.abs(currentEvent.event_ts - previousEvent.event_ts);

        if (timeDifference <= 60000) {
            currentGroup.push(currentEvent);
        } else {
            // Sort the group by event_ts ascending before pushing
            groupedEvents.push([...currentGroup].sort((a, b) => a.event_ts - b.event_ts));
            currentGroup = [currentEvent];
        }
    }

    // Sort the last group as well
    groupedEvents.push([...currentGroup].sort((a, b) => a.event_ts - b.event_ts));
    return groupedEvents;
};



// Fetch the next page once the end of the list is this close to the screen
const LOAD_AHEAD_PX = 600;
// Coming back after longer than this reloads the view; sooner just adds new videos
const RELOAD_AFTER_AWAY_MS = 5 * 60 * 1000;
// Scrolled no further than this, new events are simply shown at the top
const AT_TOP_PX = 8;
// Stored instead of a message when the session has ended, which App reports
const SIGNED_OUT = 'signed-out';

const storedList = (key) => JSON.parse(localStorage.getItem(key) || '[]');
// What this device has as watched, for telling apart marks made later
const watchedHere = () => ({ viewedEvents: storedList('viewedEvents'), viewedVideos: storedList('viewedVideos') });

// navRef receives { refresh, newer, older, markVideo } for the header and the
// player; onStatus reports what those controls should show
const Timeline = ({ scope, selectedMedia, setSelectedMedia, user, navRef, onStatus, onBackToLive, compact, nearby }) => {
    const [events, setEvents] = useState([]);
    const [groupedEvents, setGroupedEvents] = useState([]);
    // Events opened, which are recorded but no longer decide what counts as watched
    const [, setSeenGroups] = useState(() => {
        const saved = localStorage.getItem('viewedEvents');
        return saved ? JSON.parse(saved) : [];
    });
    const [seenVideos, setSeenVideos] = useState(() => {
        const saved = localStorage.getItem('viewedVideos');
        return saved ? JSON.parse(saved) : [];
    });
    const [nextToken, setNextToken] = useState(null); // legacy: event_ts only (kept for minimal changes)
    const [lastKey, setLastKey] = useState(null); // full LastEvaluatedKey from API { event_ts, video_date }
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [videoDate, setVideoDate] = useState(new Date());
    const videoDateRef = useRef(videoDate);
    const [zeroEntryCount, setZeroEntryCount] = useState(0);
    const [reachedEnd, setReachedEnd] = useState(false);
    // The newest video on screen and when the view was last up to date
    const newestRef = useRef(null);
    const refreshingRef = useRef(null); // number of the view being checked for new events
    const refreshRef = useRef(null);
    const mountedRef = useRef(false);
    const rowsRef = useRef([]); // the events loaded, for use outside rendering
    const [refreshing, setRefreshing] = useState(false);
    const [updatedAt, setUpdatedAt] = useState(null);
    const autoRefreshTimer = useRef(null);
    const listRef = useRef(null);
    const scrollToSelected = useRef(false);
    const markPlayedRef = useRef(null);
    const [onlyUnwatched, setOnlyUnwatched] = useState(false);
    // Events that were unwatched while that filter was on. Watching one does not
    // remove it from under the viewer.
    const keptRef = useRef(new Set());
    // Events added above the part of the list being read
    const [newCount, setNewCount] = useState(0);
    const anchorRef = useRef(null); // the row to hold still while they are added
    // Each (re)load of a view gets a number, so late answers for an old view are ignored
    const viewRef = useRef(0);
    const loadingRef = useRef(null); // number of the view with a request in flight
    const sentinelRef = useRef(null);
    const loadMoreRef = useRef(null);
    const hiddenAtRef = useRef(null);
    const visibilityRef = useRef(null);
    const groupKeySetRef = useRef(new Set()); // Track rendered group keys to prevent duplicates

    // Initial load, scope change, and coming back after a while
    const resetAndLoad = () => {
        viewRef.current += 1;
        setSelectedMedia(null);
        setEvents([]);
        setGroupedEvents([]);
        setNextToken(null);
        setLastKey(null);
        setReachedEnd(false);
        setRefreshing(false);
        setUpdatedAt(null);
        setVideoDate(new Date());
        videoDateRef.current = new Date();
        setZeroEntryCount(0);
        groupKeySetRef.current = new Set();
        keptRef.current = new Set();
        newestRef.current = null;
        setNewCount(0);
        loadEvents(false, new Date(), 0);
    };

    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
    }, []);

    useEffect(() => {
        setOnlyUnwatched(false);
        resetAndLoad();
    }, [scope]);

    // Watched marks arrive after the events do. `before` is what was marked when
    // they were asked for, so that marks made while waiting are not lost.
    const applyWatched = (watched, before) => {
        // Signed out, or this list has been replaced: leave them for the next ask
        if (!watched || !mountedRef.current) return;

        const merge = (key, setList) => setList(() => {
            const here = storedList(key);
            // A complete answer replaces what was here when it was asked for
            const kept = watched.isIncremental ? here : here.filter(id => !before[key].includes(id));
            const next = [...new Set([...kept, ...watched[key]])];
            localStorage.setItem(key, JSON.stringify(next));
            return next;
        });
        merge('viewedEvents', setSeenGroups);
        merge('viewedVideos', setSeenVideos);
        if (watched.timestamp) localStorage.setItem('viewedVideosTimestamp', watched.timestamp);

        // With "Not watched" on, drop what turns out to have been watched elsewhere
        const known = new Set([...before.viewedVideos, ...watched.viewedVideos]);
        const elsewhere = new Set(watched.viewedVideos.filter(id => !before.viewedVideos.includes(id)));
        rowsRef.current.forEach(({ key, group }) => {
            if (group.some(e => elsewhere.has(e.object_key)) && group.every(e => known.has(e.object_key))) {
                keptRef.current.delete(key);
            }
        });
    };

    // Main event loading logic
    const loadEvents = (loadMore = false, dateArg, zeroTriesArg) => {
        const view = viewRef.current;
        if (loadingRef.current === view) return; // one request per view at a time
        loadingRef.current = view;
        setLoading(true);
        setError(null);

        let date = dateArg !== undefined ? dateArg : videoDate;
        let zeroTries = zeroTriesArg !== undefined ? zeroTriesArg : zeroEntryCount;
        if (scope.startsWith('filter:') || scope.startsWith('search:')) {
            videoDateRef.current = date;
        }

        // Handle search scope
        let actualScope = scope;
        let searchDateTime = null;
        if (scope.startsWith('search:')) {
            const timestamp = parseInt(scope.replace('search:', ''));
            searchDateTime = new Date(timestamp);
            // For search, determine the actual scope based on current scope or default to 'latest'
            const storedScope = localStorage.getItem('lastNonSearchScope');
            actualScope = storedScope || 'latest';
        } else {
            // Store non-search scope for later use
            localStorage.setItem('lastNonSearchScope', scope);
        }

        // Always use local date in YYYY-MM-DD
        const formattedDate = (searchDateTime || date).toLocaleDateString('en-CA');
        const options = {
            num_results: actualScope.startsWith('filter:') ? 50 : 50,
        };

        // After first request, ALWAYS use values from last response
        if (loadMore && lastKey) {
            if (lastKey.event_ts) options.older_than_ts = lastKey.event_ts;
            if (lastKey.capture_date) options.video_date = lastKey.capture_date;
        } else {
            // For search, use the search date and time
            if (searchDateTime) {
                // Only send video_date for latest/filter, NEVER for single cameras
                if (actualScope === 'latest' || actualScope.startsWith('filter:')) {
                    options.video_date = formattedDate;
                }
                options.older_than_ts = searchDateTime.getTime();
            } else {
                // Initial request can optionally provide today's date for latest/filter
                if (actualScope === 'latest' || actualScope.startsWith('filter:')) {
                    options.video_date = formattedDate;
                }
            }
        }

        // Pass userId to fetch viewed data from server
        const userId = user ? user.email : null;
        const before = watchedHere();
        const startedAt = Date.now();

        getEvents(actualScope, options, userId)
            .then(data => {
                // Before the view check: what has been watched is not tied to a view
                data.watched?.then(watched => applyWatched(watched, before));
                if (viewRef.current !== view) return;

                if (!loadMore) setUpdatedAt(Date.now());
                const count = data.Items.length;
                // Update paging key from response in ALL cases
                let lek = data.LastEvaluatedKey || null;
                // Getting back the key we just sent means asking again would never end
                if (loadMore && lek && lastKey && lek.event_ts === lastKey.event_ts && lek.capture_date === lastKey.capture_date) {
                    lek = null;
                }
                setLastKey(lek);
                setNextToken(lek && lek.event_ts ? lek.event_ts : null);
                setReachedEnd(!lek);

                // 1. Handle 0 results: with a next page key, the effect below asks again
                if (count === 0) return;

                // 2. Handle >0 results
                setZeroEntryCount(0);


                // 3. LEK already handled; no manual date paging needed

                // 4. Always append new events
                const firstOnScreen = !loadMore || groupKeySetRef.current.size === 0;
                setEvents(prevEvents => loadMore ? [...prevEvents, ...data.Items] : data.Items);
                const incomingGroupsRaw = (actualScope === 'latest')
                    ? data.Items.map(event => [event])
                    : groupEvents(data.Items);

                // Dedup within the same batch, then against already-rendered groups
                const batchSeen = new Set();
                const incomingGroups = [];
                for (const g of incomingGroupsRaw) {
                    const k = makeGroupKey(g);
                    if (batchSeen.has(k)) continue; // drop duplicates within this batch
                    batchSeen.add(k);
                    if (groupKeySetRef.current.has(k)) continue; // drop duplicates already rendered
                    incomingGroups.push(g);
                }

                if (loadMore) {
                    if (incomingGroups.length > 0) {
                        for (const g of incomingGroups) {
                            groupKeySetRef.current.add(makeGroupKey(g));
                        }
                        setGroupedEvents(prevGroups => [...prevGroups, ...incomingGroups]);
                    }
                } else {
                    groupKeySetRef.current = new Set(incomingGroups.map(g => makeGroupKey(g)));
                    setGroupedEvents(incomingGroups);
                }
                // Where checking for newer videos starts from
                if (firstOnScreen) newestRef.current = newestOf(data.Items[0], startedAt);
                if (firstOnScreen && incomingGroups.length > 0) {
                    // Shown but not watched until the viewer plays it
                    const preselected = [...incomingGroups[0]];
                    preselected.onPlay = (clip) => markPlayedRef.current(incomingGroups[0], clip);
                    setSelectedMedia(preselected);
                }
            })
            .catch(err => {
                if (viewRef.current !== view) return;
                console.error("Failed to fetch events:", err);
                setError(err.sessionEnded ? SIGNED_OUT : "Couldn’t load events.");
            })
            .finally(() => {
                if (viewRef.current !== view) return;
                setLoading(false);
                loadingRef.current = null;
            });
    };

    const makeGroupKey = useCallback((group) => group.map(e => e.object_key).sort().join('|'), []);

    const markVideoAsViewed = useCallback((objectKey, timestamp) => {
        setSeenVideos(prevSeenVideos => {
            if (!prevSeenVideos.includes(objectKey)) {
                const newSeenVideos = [...prevSeenVideos, objectKey];
                localStorage.setItem('viewedVideos', JSON.stringify(newSeenVideos));

                // Call API to mark video as viewed
                if (user && user.email) {
                    apiMarkVideoAsViewed(user.email, objectKey, timestamp);
                }

                return newSeenVideos;
            }
            return prevSeenVideos;
        });
    }, [user]); // Add user dependency

    const markEventSeen = (eventGroup) => {
        const key = makeGroupKey(eventGroup);
        setSeenGroups(previous => {
            if (previous.includes(key)) return previous;
            const next = [...previous, key];
            localStorage.setItem('viewedEvents', JSON.stringify(next));

            // Call API to mark event as viewed, using the time of its first video
            if (user && user.email && eventGroup.length > 0) {
                apiMarkEventAsViewed(user.email, key, new Date(eventGroup[0].event_ts).toISOString());
            }
            return next;
        });
    };

    const markPlayed = (eventGroup, clip) => {
        markVideoAsViewed(clip.object_key, new Date(clip.event_ts).toISOString());
        markEventSeen(eventGroup);
    };
    // Through a ref: the preselected event is set up before the user has loaded
    markPlayedRef.current = markPlayed;

    const handleSelectMedia = (eventGroup) => {
        markEventSeen(eventGroup);
        // Always create a new array to trigger re-render even if same event is clicked
        const newSelectedMedia = [...eventGroup];
        newSelectedMedia.autoplay = true;
        newSelectedMedia.markVideoAsViewed = markVideoAsViewed;
        newSelectedMedia.onPlay = (clip) => markPlayedRef.current(eventGroup, clip);
        // Add a unique timestamp to force re-render when clicking the same event
        newSelectedMedia._clickTime = Date.now();
        setSelectedMedia(newSelectedMedia);
    };

    const scrollPanel = () => listRef.current?.closest('.timeline-panel');

    // Before events are added at the top: if the viewer is further down, note
    // where a row on screen is, so that it can be put back there
    const holdPlace = (added) => {
        const panel = scrollPanel();
        if (!panel || panel.scrollTop <= AT_TOP_PX) return;
        const top = panel.getBoundingClientRect().top;
        // The selected row can be stuck to an edge of the list, so hold another
        const cards = [...listRef.current.querySelectorAll('.event-card')];
        const onScreen = (card) => card.getBoundingClientRect().bottom > top;
        const row = cards.find(card => onScreen(card) && !card.classList.contains('selected')) || cards.find(onScreen);
        if (row) anchorRef.current = { row, top: row.getBoundingClientRect().top };
        setNewCount(count => count + added);
    };

    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        anchorRef.current = null;
        const panel = scrollPanel();
        if (panel && anchor.row.isConnected) panel.scrollTop += anchor.row.getBoundingClientRect().top - anchor.top;
    }, [groupedEvents]);

    // Scrolling up to them does the same as pressing the button
    useEffect(() => {
        const panel = scrollPanel();
        if (!newCount || !panel) return undefined;
        const onScroll = () => {
            if (panel.scrollTop <= AT_TOP_PX) setNewCount(0);
        };
        panel.addEventListener('scroll', onScroll, { passive: true });
        return () => panel.removeEventListener('scroll', onScroll);
    }, [newCount]);

    const showNewEvents = () => {
        setNewCount(0);
        const panel = scrollPanel();
        if (panel.scrollTo) panel.scrollTo({ top: 0, behavior: 'smooth' });
        else panel.scrollTop = 0;
    };

    // Events recorded since the newest on screen, newest first
    const addNewEvents = (items, actualScope) => {
        setEvents(prev => [...items, ...prev]);
        const incomingGroupsRaw = (actualScope === 'latest')
            ? items.map(event => [event])
            : groupEvents(items);
        const batchSeen = new Set();
        const uniqueIncoming = [];
        for (const g of incomingGroupsRaw) {
            const k = makeGroupKey(g);
            if (batchSeen.has(k)) continue; // drop duplicates within batch
            batchSeen.add(k);
            if (groupKeySetRef.current.has(k)) continue; // drop duplicates already rendered
            groupKeySetRef.current.add(k);
            uniqueIncoming.push(g);
        }
        if (uniqueIncoming.length > 0) {
            holdPlace(uniqueIncoming.length);
            setGroupedEvents(prev => [...uniqueIncoming, ...prev]);
        }
    };

    // Pull-to-refresh handler
    const handlePullDown = () => {
        const newest = newestRef.current;
        if (!newest) {
            // Only reload when there is nothing on screen to lose
            if (!groupKeySetRef.current.size) resetAndLoad();
            return;
        }
        const view = viewRef.current;
        if (refreshingRef.current === view) return; // already checking

        // Handle search scope
        let actualScope = scope;
        let searchDate = null;
        if (scope.startsWith('search:')) {
            const timestamp = parseInt(scope.replace('search:', ''));
            searchDate = new Date(timestamp);
            const storedScope = localStorage.getItem('lastNonSearchScope');
            actualScope = storedScope || 'latest';
        }

        // The all-camera list is filed by day, so every day since the newest
        // video is asked for. One camera's history is not.
        const startedAt = Date.now();
        let days = [null];
        if (actualScope === 'latest' || actualScope.startsWith('filter:')) {
            days = searchDate ? [dayName(searchDate)] : daysToCheck(newest, startedAt);
            if (!days) {
                resetAndLoad();
                return;
            }
        }

        refreshingRef.current = view;
        setRefreshing(true);
        const userId = user ? user.email : null;
        const before = watchedHere();

        eventsSince(actualScope, newest.ts, days, userId)
            .then(({ items, watched }) => {
                watched?.then(answer => applyWatched(answer, before));
                if (viewRef.current !== view) return;
                if (!items) {
                    resetAndLoad();
                    return;
                }
                setUpdatedAt(Date.now());
                newestRef.current = items.length
                    ? newestOf(items[0], startedAt)
                    : { ...newest, checkedAt: startedAt };
                if (items.length) addNewEvents(items, actualScope);
            })
            .catch(err => {
                console.error('Failed to fetch new events:', err);
            })
            .finally(() => {
                if (viewRef.current !== view) return;
                refreshingRef.current = null;
                setRefreshing(false);
            });
    };
    // The timer below outlives the render that started it
    refreshRef.current = handlePullDown;

    // Auto-refresh every 5 minutes if not watching a video
    useEffect(() => {
        autoRefreshTimer.current = setInterval(() => {
            // A date search stays as asked for
            if (!scope.startsWith('search:')) refreshRef.current();
        }, 300000); // 5 minutes
        return () => {
            if (autoRefreshTimer.current) {
                clearInterval(autoRefreshTimer.current);
            }
        };
    }, [selectedMedia, scope]);

    // Infinite scroll. Measuring the marker under the list works whichever
    // element is scrolling, and whether or not the last page added anything.
    loadMoreRef.current = () => loadEvents(true);
    // Filtering to unwatched shortens the list, which must not page through all of
    // history by itself; older events are then asked for with a button
    const holdPaging = onlyUnwatched && groupedEvents.length > 0;
    useEffect(() => {
        if (!lastKey || loading || error || holdPaging) return undefined;
        const check = () => {
            const marker = sentinelRef.current;
            if (!marker || marker.offsetParent === null) return;
            if (marker.getBoundingClientRect().top < window.innerHeight + LOAD_AHEAD_PX) {
                loadMoreRef.current();
            }
        };
        check();
        document.addEventListener('scroll', check, { capture: true, passive: true });
        window.addEventListener('resize', check);
        return () => {
            document.removeEventListener('scroll', check, { capture: true });
            window.removeEventListener('resize', check);
        };
    }, [lastKey, loading, error, holdPaging]);

    // Coming back to the app should show what happened while it was away
    visibilityRef.current = () => {
        if (document.visibilityState === 'hidden') {
            hiddenAtRef.current = Date.now();
            return;
        }
        const away = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        hiddenAtRef.current = null;
        // A date search is a fixed point in the past, so leave it alone
        if (!away || scope.startsWith('search:')) return;
        if (away >= RELOAD_AFTER_AWAY_MS || !newestRef.current) {
            resetAndLoad();
        } else {
            handlePullDown();
        }
    };
    useEffect(() => {
        const listener = () => visibilityRef.current();
        document.addEventListener('visibilitychange', listener);
        return () => document.removeEventListener('visibilitychange', listener);
    }, []);

    // Ensure unique keys at render time as a final guard
    const renderList = (() => {
        const seen = new Set();
        const list = [];
        for (const g of groupedEvents) {
            const k = makeGroupKey(g);
            if (seen.has(k)) continue;
            seen.add(k);
            list.push({ key: k, group: g });
        }
        return list;
    })();
    rowsRef.current = renderList;

    // An event is watched once every video in it has been
    const isSeen = ({ group }) => group.every(event => seenVideos.includes(event.object_key));

    if (onlyUnwatched) {
        renderList.filter(item => !isSeen(item)).forEach(item => keptRef.current.add(item.key));
    }
    const shownList = onlyUnwatched ? renderList.filter(item => keptRef.current.has(item.key)) : renderList;
    const showOnlyUnwatched = (only) => {
        keptRef.current = new Set();
        setNewCount(0);
        setOnlyUnwatched(only);
    };

    // Newer / Older in the player step through the events in the list, from the
    // selected one's place in time
    const selectedKey = Array.isArray(selectedMedia) && selectedMedia.length ? makeGroupKey(selectedMedia) : null;
    const selectedIndex = renderList.findIndex(item => item.key === selectedKey);
    const shownKeys = new Set(shownList.map(item => item.key));
    const isShown = (item) => shownKeys.has(item.key);
    const newerItem = selectedIndex < 0 ? undefined : renderList.slice(0, selectedIndex).reverse().find(isShown);
    const olderItem = selectedIndex < 0 ? undefined : renderList.slice(selectedIndex + 1).find(isShown);
    const hasNewer = Boolean(newerItem);
    const hasOlder = Boolean(olderItem);

    const step = (item) => {
        if (!item) return;
        scrollToSelected.current = true;
        handleSelectMedia(item.group);
    };
    if (navRef) {
        navRef.current = {
            refresh: handlePullDown,
            newer: () => step(newerItem),
            older: () => step(olderItem),
            markVideo: (clip) => markVideoAsViewed(clip.object_key, new Date(clip.event_ts).toISOString()),
            showOnlyUnwatched,
        };
    }

    useEffect(() => {
        if (!scrollToSelected.current) return;
        scrollToSelected.current = false;
        const row = listRef.current?.querySelector('.event-card.selected');
        // The selected row is pinned in sight, which would leave the list where
        // it was. Unpinned for a moment, the list moves to where the row really is.
        const pinned = row?.parentElement;
        if (pinned) pinned.style.position = 'static';
        row?.scrollIntoView?.({ block: 'nearest' });
        if (pinned) pinned.style.position = '';
        // Keep the keyboard focus with the selection
        if (document.activeElement?.classList.contains('event-card')) row?.focus({ preventScroll: true });
    }, [selectedMedia]);

    useEffect(() => {
        onStatus?.({ updatedAt, refreshing, hasNewer, hasOlder, onlyUnwatched, seenVideos });
    }, [updatedAt, refreshing, hasNewer, hasOlder, onlyUnwatched, seenVideos, onStatus]);

    const pull = usePullToRefresh(listRef, handlePullDown, refreshing);

    let lastDay = null;

    return (
        <div className="timeline" ref={listRef}>
            <div className={pull.pulling ? 'pull-indicator' : 'pull-indicator settling'} style={{ height: pull.height }} role="status">
                {pull.pulling && <span>{pull.armed ? '↑ Release to check' : '↓ Pull for new events'}</span>}
                {pull.checking && (
                    <>
                        <span className="spinner" aria-hidden="true" />
                        <span>Checking for new events…</span>
                    </>
                )}
            </div>
            {isSearch(scope) && (
                <div className="search-banner">
                    <span>Events before <strong>{searchTime(scope).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</strong></span>
                    <button type="button" className="text-button" onClick={onBackToLive}>Back to live</button>
                </div>
            )}
            <div className="list-filter" role="group" aria-label="Show">
                <button type="button" aria-pressed={!onlyUnwatched} onClick={() => showOnlyUnwatched(false)}>All</button>
                <button type="button" aria-pressed={onlyUnwatched} onClick={() => showOnlyUnwatched(true)}>Not watched</button>
            </div>
            <div className="new-events" aria-live="polite">
                {newCount > 0 && (
                    <button type="button" onClick={showNewEvents}>↑ {newCount} new {newCount === 1 ? 'event' : 'events'}</button>
                )}
            </div>
            {shownList.map((item) => {
                const { key, group } = item;
                const day = dayLabel(group[0].event_ts);
                const heading = day !== lastDay ? <h2 className="day-heading">{day}</h2> : null;
                lastDay = day;

                return (
                    <React.Fragment key={key}>
                        {heading}
                        <EventCard
                            event={group}
                            onSelectMedia={handleSelectMedia}
                            isSelected={key === selectedKey}
                            isSeen={isSeen(item)}
                            compact={compact}
                            nearby={key === selectedKey ? nearby : undefined}
                        />
                    </React.Fragment>
                );
            })}
            {loading && (
                <div className="loading-indicator" role="status">
                    <span className="spinner" aria-hidden="true" />
                    <span className="visually-hidden">Loading events</span>
                </div>
            )}
            {error && error !== SIGNED_OUT && (
                <div className="error-indicator" role="alert">
                    {error}{' '}
                    <button type="button" className="retry-button" onClick={() => loadEvents(Boolean(lastKey), new Date())}>
                        Try again
                    </button>
                </div>
            )}
            {onlyUnwatched && !loading && !error && lastKey && renderList.length > 0 && (
                <div className="timeline-end">
                    <p>{shownList.length ? 'Checked' : 'Nothing unwatched in'} the {renderList.length} events loaded.</p>
                    <button type="button" className="retry-button" onClick={() => loadEvents(true)}>Load older events</button>
                </div>
            )}
            {!loading && !error && reachedEnd && (
                <div className="timeline-end">
                    {!renderList.length && 'No events found'}
                    {renderList.length > 0 && (shownList.length ? 'End of list' : 'Nothing unwatched')}
                </div>
            )}
            <div ref={sentinelRef} style={{ height: 1 }} />
        </div>
    );
};

export default Timeline;
