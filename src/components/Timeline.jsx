import React, { useState, useEffect, useRef } from 'react';
import EventCard from './EventCard';
import usePullToRefresh from '../hooks/usePullToRefresh';
import useWatched from '../hooks/useWatched';
import useEventList, { SIGNED_OUT } from '../hooks/useEventList';
import useHeldPlace from '../hooks/useHeldPlace';
import useLoadAhead from '../hooks/useLoadAhead';
import { groupClips, rowKey } from '../eventGroups';
import { isSearch, searchTime } from '../scopes';
import { dayLabel } from '../timeLabels';

// Each event picked gets a number, which it keeps if more clips join it
let selections = 0;

// navRef receives { refresh, newer, older, markVideo } for the header and the
// player; onStatus reports what those controls should show
const Timeline = ({ scope, selectedMedia, setSelectedMedia, user, navRef, onStatus, onBackToLive, compact, nearby }) => {
    const listRef = useRef(null);
    const sentinelRef = useRef(null);
    const scrollToSelected = useRef(false);
    const markPlayedRef = useRef(null);
    const rowsRef = useRef([]); // the events loaded, for use outside rendering
    const [onlyUnwatched, setOnlyUnwatched] = useState(false);
    // Videos of events that were unwatched while that filter was on. Watching one
    // does not remove it from under the viewer.
    const keptRef = useRef(new Set());

    // With "Not watched" on, drop what turns out to have been watched elsewhere
    const watched = useWatched(user, (elsewhere, known) => {
        rowsRef.current.forEach(({ group }) => {
            if (group.some(e => elsewhere.has(e.object_key)) && group.every(e => known.has(e.object_key))) {
                group.forEach(e => keptRef.current.delete(e.object_key));
            }
        });
    });
    // Through a ref: the preselected event is set up before the user has loaded
    markPlayedRef.current = watched.markPlayed;

    // What the player is given: the event's clips, and how to record what is watched
    const toPlayer = (group, { id, autoplay, markVideoAsViewed }) => {
        const media = [...group];
        media.id = id;
        media.autoplay = autoplay;
        media.markVideoAsViewed = markVideoAsViewed;
        media.onPlay = (clip) => markPlayedRef.current(group, clip);
        return media;
    };

    const place = useHeldPlace(listRef);
    const list = useEventList({
        scope,
        user,
        watched,
        idleKey: selectedMedia,
        onReload: () => {
            setSelectedMedia(null);
            keptRef.current = new Set();
            place.clearNew();
        },
        // Shown but not watched until the viewer plays it
        onFirstEvent: (group) => setSelectedMedia(toPlayer(group, { id: ++selections })),
        onAdding: place.holdPlace,
    });

    useEffect(() => {
        setOnlyUnwatched(false);
    }, [scope]);

    const rows = groupClips(list.clips, list.together).map(group => ({ key: rowKey(group), group }));
    rowsRef.current = rows;

    // The selected event is the one holding the player's clips, however many it has now
    const selectedClips = new Set((selectedMedia || []).map(clip => clip.object_key));
    const selectedIndex = rows.findIndex(({ group }) => group.some(clip => selectedClips.has(clip.object_key)));
    const selectedRow = rows[selectedIndex];

    // Hand the player clips that have joined the event on screen
    useEffect(() => {
        if (selectedRow && selectedRow.group.length > selectedMedia.length) {
            setSelectedMedia(toPlayer(selectedRow.group, selectedMedia));
        }
    }, [list.clips]);

    const handleSelectMedia = (group) => {
        watched.markEvent(group);
        setSelectedMedia(toPlayer(group, { id: ++selections, autoplay: true, markVideoAsViewed: watched.markVideo }));
    };

    // An event is watched once every video in it has been
    const isSeen = ({ group }) => group.every(event => watched.seenVideos.includes(event.object_key));

    if (onlyUnwatched) {
        rows.filter(item => !isSeen(item)).forEach(item => item.group.forEach(e => keptRef.current.add(e.object_key)));
    }
    const shownList = onlyUnwatched ? rows.filter(({ group }) => group.some(e => keptRef.current.has(e.object_key))) : rows;
    const showOnlyUnwatched = (only) => {
        keptRef.current = new Set();
        place.clearNew();
        setOnlyUnwatched(only);
    };

    // Newer / Older in the player step through the events in the list, from the
    // selected one's place in time
    const shownKeys = new Set(shownList.map(item => item.key));
    const isShown = (item) => shownKeys.has(item.key);
    const newerItem = selectedIndex < 0 ? undefined : rows.slice(0, selectedIndex).reverse().find(isShown);
    const olderItem = selectedIndex < 0 ? undefined : rows.slice(selectedIndex + 1).find(isShown);
    const hasNewer = Boolean(newerItem);
    const hasOlder = Boolean(olderItem);

    const step = (item) => {
        if (!item) return;
        scrollToSelected.current = true;
        handleSelectMedia(item.group);
    };
    if (navRef) {
        navRef.current = {
            refresh: list.refresh,
            newer: () => step(newerItem),
            older: () => step(olderItem),
            markVideo: (clip) => watched.markVideo(clip.object_key, new Date(clip.event_ts).toISOString()),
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

    const { updatedAt, refreshing, loading, error, lastKey, reachedEnd } = list;
    useEffect(() => {
        onStatus?.({ updatedAt, refreshing, hasNewer, hasOlder, onlyUnwatched, seenVideos: watched.seenVideos });
    }, [updatedAt, refreshing, hasNewer, hasOlder, onlyUnwatched, watched.seenVideos, onStatus]);

    const pull = usePullToRefresh(listRef, list.refresh, refreshing);

    // Filtering to unwatched shortens the list, which must not page through all of
    // history by itself; older events are then asked for with a button
    useLoadAhead(sentinelRef, {
        lastKey, loading, error,
        hold: onlyUnwatched && rows.length > 0,
        loadMore: list.loadOlder,
    });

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
                {place.newCount > 0 && (
                    <button type="button" onClick={place.showNew}>↑ {place.newCount} new {place.newCount === 1 ? 'event' : 'events'}</button>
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
                            isSelected={item === selectedRow}
                            isSeen={isSeen(item)}
                            compact={compact}
                            nearby={item === selectedRow ? nearby : undefined}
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
                    <button type="button" className="retry-button" onClick={list.retry}>
                        Try again
                    </button>
                </div>
            )}
            {onlyUnwatched && !loading && !error && lastKey && rows.length > 0 && (
                <div className="timeline-end">
                    <p>{shownList.length ? 'Checked' : 'Nothing unwatched in'} the {rows.length} events loaded.</p>
                    <button type="button" className="retry-button" onClick={list.loadOlder}>Load older events</button>
                </div>
            )}
            {!loading && !error && reachedEnd && (
                <div className="timeline-end">
                    {!rows.length && 'No events found'}
                    {rows.length > 0 && (shownList.length ? 'End of list' : 'Nothing unwatched')}
                </div>
            )}
            <div ref={sentinelRef} style={{ height: 1 }} />
        </div>
    );
};

export default Timeline;
