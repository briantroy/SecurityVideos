import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import EventCard from './EventCard';
import FindBar from './FindBar';
import { DetectionButton } from './DetectionFilter';
import usePullToRefresh from '../hooks/usePullToRefresh';
import useWatched from '../hooks/useWatched';
import useEventList, { SIGNED_OUT } from '../hooks/useEventList';
import useHeldPlace from '../hooks/useHeldPlace';
import useLoadAhead from '../hooks/useLoadAhead';
import { describeHidden, foldRows, foundOn, holds, isChecked, isFiltering, isFinding, KINDS, matches, NO_FIND } from '../detections';
import { groupClips, rowKey } from '../eventGroups';
import { baseScope, isSearch, searchTime } from '../scopes';
import { dayLabel } from '../timeLabels';

// Each event picked gets a number, which it keeps if more clips join it
let selections = 0;

const NO_PICKS = [];
// Pages in a row with nothing picked in them before older ones have to be asked for
const BARREN_PAGES = 4;

const dayOf = (group) => dayLabel(group[0].event_ts);

// A day as written in the middle of a sentence
const dayInText = (timestamp) => {
    const day = dayLabel(timestamp);
    return day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day;
};
// Unchecked videos this much older than the oldest checked one are worth saying
const UNCHECKED_GAP_MS = 2 * 24 * 60 * 60 * 1000;

// navRef receives { refresh, newer, older, markVideo } for the header and the
// player; onStatus reports what those controls should show
// picks: the kinds of thing an event must hold to be listed; the rest fold
// find: what to search all history for. The list is then what was found, and
// the picks wait.
const Timeline = ({
    scope, selectedMedia, setSelectedMedia, user, navRef, onStatus, onBackToLive, compact, nearby,
    picks = NO_PICKS, onOpenPicks, find = NO_FIND, onFindChange,
}) => {
    const listRef = useRef(null);
    const sentinelRef = useRef(null);
    const scrollToSelected = useRef(false);
    const markPlayedRef = useRef(null);
    const rowsRef = useRef([]); // the events loaded, for use outside rendering
    const [onlyUnwatched, setOnlyUnwatched] = useState(false);
    // Videos of events that were unwatched while that filter was on. Watching one
    // does not remove it from under the viewer.
    const keptRef = useRef(new Set());
    const finding = isFinding(find);
    const picking = !finding && isFiltering(picks);
    // For use when a request is answered, by which time these may differ
    const picksRef = useRef(picks);
    picksRef.current = picks;
    const findRef = useRef(find);
    findRef.current = find;
    // The search's bar stays at the top of the list, over what pins itself there
    const findBarRef = useRef(null);
    const [findBarHeight, setFindBarHeight] = useState(0);
    // Folded lines opened or closed by hand, by the events in them
    const [opened, setOpened] = useState({});
    // How things stood when the last page came: how many events had something
    // picked, and how many pages in a row had brought no more
    const [paging, setPaging] = useState({ lastKey: null, matched: 0, barren: 0 });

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
        // In a search, the event opens on the first video with what was searched for
        if (isFinding(findRef.current)) media.start = group.find(clip => foundOn(clip, findRef.current).length)?.object_key;
        return media;
    };

    const place = useHeldPlace(listRef);
    // How many events a list of clips puts on screen
    const listedIn = (clips) => groupClips(clips, baseScope(scope) !== 'latest')
        .filter(group => !isFiltering(picksRef.current) || matches(group, picksRef.current)).length;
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
        // Shown but not watched until the viewer plays it. With a filter or a
        // search on, the first one is picked below.
        onFirstEvent: (group) => {
            if (!isFinding(findRef.current) && !isFiltering(picksRef.current)) setSelectedMedia(toPlayer(group, { id: ++selections }));
        },
        // Count the events that are about to appear in the list
        onAdding: (next, before) => place.holdPlace(Math.max(0, listedIn(next) - listedIn(before))),
        eager: picking,
        find,
    });

    useEffect(() => {
        setOnlyUnwatched(false);
    }, [scope]);

    useEffect(() => {
        setOpened({});
        setPaging({ lastKey: null, matched: 0, barren: 0 });
    }, [scope, find]);

    const grouped = groupClips(list.clips, list.together).map(group => ({ key: rowKey(group), group }));
    const rows = finding ? grouped.filter(({ group }) => holds(group, find)) : grouped;
    rowsRef.current = rows;

    // The selected event is the one holding the player's clips, however many it has now
    const selectedClips = new Set((selectedMedia || []).map(clip => clip.object_key));
    const selectedIndex = rows.findIndex(({ group }) => group.some(clip => selectedClips.has(clip.object_key)));
    const selectedRow = rows[selectedIndex];

    // Hand the player what has changed in the event on screen: clips that have
    // joined it, or that the detector has since looked at
    useEffect(() => {
        if (!selectedRow) return;
        const unchecked = new Set(selectedMedia.filter(clip => !isChecked(clip)).map(clip => clip.object_key));
        if (selectedRow.group.length > selectedMedia.length
            || selectedRow.group.some(clip => isChecked(clip) && unchecked.has(clip.object_key))) {
            setSelectedMedia(toPlayer(selectedRow.group, selectedMedia));
        }
    }, [list.clips]);

    // With a filter on, the player opens on the newest event with something
    // picked; in a search, on the newest one found
    let firstMatch;
    if (finding) firstMatch = rows[0];
    else if (picking) firstMatch = rows.find(row => matches(row.group, picks));
    useEffect(() => {
        if (firstMatch && !selectedMedia) setSelectedMedia(toPlayer(firstMatch.group, { id: ++selections }));
    }, [firstMatch?.key, selectedMedia]);

    // A change of picks starts the folded lines afresh
    const picksKey = picks.join();
    const matched = picking ? rows.filter(row => matches(row.group, picks)).length : 0;
    useEffect(() => {
        setOpened({});
        setPaging(previous => ({ ...previous, matched, barren: 0 }));
        if (!picking && !selectedMedia && rows.length) setSelectedMedia(toPlayer(rows[0].group, { id: ++selections }));
    }, [picksKey]);

    // Count the pages that brought nothing picked. They add no rows, so asking
    // for more on reaching the end of the list would not stop. Counted while
    // rendering, so that it is known before the next page is asked for.
    if (paging.lastKey !== list.lastKey) {
        const barren = !list.lastKey || !list.clips.length || matched > paging.matched ? 0 : paging.barren + 1;
        setPaging({ lastKey: list.lastKey, matched, barren });
    }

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
    // What is on screen: events, and the lines the others fold into
    const entries = foldRows(shownList, picking ? picks : NO_PICKS, opened, selectedRow?.key, dayOf);
    const setFold = (fold) => setOpened(previous => ({
        ...previous,
        ...Object.fromEntries(fold.rows.map(row => [row.key, !fold.open])),
    }));
    const showOnlyUnwatched = (only) => {
        keptRef.current = new Set();
        place.clearNew();
        setOnlyUnwatched(only);
    };

    // Newer / Older in the player step through the events in the list, from the
    // selected one's place in time
    const shownKeys = new Set(entries.filter(entry => entry.row).map(entry => entry.row.key));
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
    // Events are here and none has what was picked, or a search has found nothing
    const noMatch = finding ? !loading && !rows.length : picking && rows.length > 0 && !matched;
    // What has been seen today, to offer first when searching
    const seenToday = [...new Set(list.clips
        .filter(clip => dayLabel(clip.event_ts) === 'Today')
        .flatMap(clip => (clip.objects || []).map(found => found.label)))].sort().join();
    useEffect(() => {
        onStatus?.({ updatedAt, refreshing, hasNewer, hasOlder, onlyUnwatched, seenVideos: watched.seenVideos, noMatch, seenToday });
    }, [updatedAt, refreshing, hasNewer, hasOlder, onlyUnwatched, watched.seenVideos, noMatch, seenToday, onStatus]);

    useLayoutEffect(() => {
        const bar = findBarRef.current;
        if (!bar) return undefined;
        const measure = () => setFindBarHeight(bar.offsetHeight);
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(bar);
        return () => observer.disconnect();
    }, [finding]);

    const pull = usePullToRefresh(listRef, list.refresh, refreshing);

    // Filtering to unwatched shortens the list, which must not page through all of
    // history by itself; older events are then asked for with a button
    // A search is only taken further back by its button
    const held = finding || (onlyUnwatched && rows.length > 0) || (picking && paging.barren >= BARREN_PAGES);
    useLoadAhead(sentinelRef, {
        lastKey, loading, error,
        hold: held,
        loadMore: list.loadOlder,
    });
    const loadOlder = () => {
        setPaging(previous => ({ ...previous, barren: 0 }));
        list.loadOlder();
    };

    let checked = `Checked the ${rows.length} events loaded.`;
    if (onlyUnwatched && !shownList.length) {
        checked = `Nothing unwatched in the ${rows.length} events loaded.`;
    } else if (picking && !matched) {
        const names = KINDS.filter(kind => picks.includes(kind.id)).map(kind => kind.name.toLowerCase());
        checked = `No ${names.join(' or ')} in the ${rows.length} events loaded.`;
    }

    // Under the results of a search: how far back it has looked, and what of that
    // it could not have found anything in
    let found;
    let unchecked;
    const { backTo, checkedTo } = list.searched || {};
    if (finding && backTo) {
        const back = dayInText(backTo);
        const what = `${find.moving ? 'moving ' : ''}${find.objects.join(' or ')}`;
        const count = `${shownList.length} ${shownList.length === 1 ? 'event' : 'events'}`;
        found = shownList.length ? `${count} · searched back to ${back}` : `No ${onlyUnwatched ? 'unwatched ' : ''}${what} found back to ${back}`;
        if (!checkedTo) unchecked = 'None of the clips searched have been checked, so nothing can be found in them.';
        else if (checkedTo - backTo > UNCHECKED_GAP_MS) {
            unchecked = lastKey
                ? `From ${dayInText(checkedTo)} back to ${back}, no clips had been checked.`
                : `Clips from before ${dayInText(checkedTo)} were never checked.`;
        }
    } else if (finding) {
        found = 'No clips to search';
    }

    let lastDay = null;

    return (
        <div className="timeline" ref={listRef} style={finding ? { '--find-height': `${findBarHeight}px` } : undefined}>
            <div className={pull.pulling ? 'pull-indicator' : 'pull-indicator settling'} style={{ height: pull.height }} role="status">
                {pull.pulling && <span>{pull.armed ? `↑ Release to ${finding ? 'search again' : 'check'}` : `↓ Pull ${finding ? 'to search again' : 'for new events'}`}</span>}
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
                <DetectionButton picks={picks} find={find} onOpen={onOpenPicks} />
            </div>
            {finding && (
                <FindBar ref={findBarRef} find={find} onChange={onFindChange} onAdd={(button) => onOpenPicks(button, { finding: true })} />
            )}
            <div className="new-events" aria-live="polite">
                {place.newCount > 0 && (
                    <button type="button" onClick={place.showNew}>↑ {place.newCount} new {place.newCount === 1 ? 'event' : 'events'}</button>
                )}
            </div>
            {entries.map(({ row: item, folded, fold }) => {
                const day = dayOf((fold ? fold.rows[0] : item).group);
                const heading = day !== lastDay ? <h2 className="day-heading">{day}</h2> : null;
                lastDay = day;

                if (fold) {
                    return (
                        <React.Fragment key={`fold-${fold.rows[0].key}`}>
                            {heading}
                            <button type="button" className="fold-row" aria-expanded={fold.open} onClick={() => setFold(fold)}>
                                <span aria-hidden="true">{fold.open ? '▾' : '▸'}</span>
                                <span>{describeHidden(fold.rows.map(row => row.group))}</span>
                            </button>
                        </React.Fragment>
                    );
                }

                return (
                    <React.Fragment key={item.key}>
                        {heading}
                        <EventCard
                            event={item.group}
                            onSelectMedia={handleSelectMedia}
                            isSelected={item === selectedRow}
                            isSeen={isSeen(item)}
                            compact={compact}
                            folded={folded}
                            find={finding ? find : undefined}
                            nearby={item === selectedRow ? nearby : undefined}
                        />
                    </React.Fragment>
                );
            })}
            {loading && (
                <div className="loading-indicator" role="status">
                    <span className="spinner" aria-hidden="true" />
                    {finding
                        ? <span className="find-progress">Searching{backTo ? `… back to ${dayInText(backTo)} so far` : ' all history…'}</span>
                        : <span className="visually-hidden">Loading events</span>}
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
            {finding && !loading && !error && found && (
                <div className="timeline-end find-end">
                    <p>{found}</p>
                    {unchecked && <p>{unchecked}</p>}
                    {lastKey
                        ? <button type="button" className="retry-button" onClick={list.searchFurther}>Search further back</button>
                        : <p>That is everything.</p>}
                </div>
            )}
            {held && !finding && !loading && !error && lastKey && rows.length > 0 && (
                <div className="timeline-end">
                    <p>{checked}</p>
                    <button type="button" className="retry-button" onClick={loadOlder}>Load older events</button>
                </div>
            )}
            {!finding && !loading && !error && reachedEnd && (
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
