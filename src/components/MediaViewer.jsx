import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import ShareSheet from './ShareSheet';
import { KIND_ICONS } from './DetectionFilter';
import { ShareIcon } from './Icons';
import { foundOn, isFinding, KINDS, kindOf, labelsIn, NO_FIND, title } from '../detections';
import usePlayerKeys from '../hooks/usePlayerKeys';
import { clipTime, clockTime } from '../timeLabels';

const VOLUME_KEY = 'mediaViewerVolume';
const MUTE_KEY = 'mediaViewerMuted';
const NO_CLIPS = [];
// A finger has to go this far sideways, and further than it goes up or down, to be a swipe
const SWIPE_PX = 50;
// The height at the foot of the picture that the scrubber has when the controls are up
const SCRUBBER_PX = 70;

const clipCount = (n) => `${n} ${n === 1 ? 'clip' : 'clips'}`;

// The video and, under it, the clips of the event. Clips from other cameras
// recorded around the same time are not part of it, and are listed on request.
// related: those clips
// inGroup: in a group view, says whether a camera belongs to the group
// beside: the player is beside the list, so it has the button that asks for the
// other cameras and lists them under the event's clips. Otherwise the button is
// on the event's row, and they are drawn into nearbyHost, over the list.
// find: in a search, what was searched for, which the clips holding it are
// tagged with
const MediaViewer = ({
    event: eventGroup, related = NO_CLIPS, inGroup, onNewer, onOlder, onRelatedPlay,
    keysEnabled = true, paused = false,
    seenVideos = NO_CLIPS, beside = false, nearbyOpen = false, nearbyHost, onOpenNearby, onCloseNearby,
    find = NO_FIND,
}) => {
    // The clip picked within an event. A new event starts at its first clip.
    const [picked, setPicked] = useState({ group: null, key: null });
    // The clip that would not load, if any
    const [failed, setFailed] = useState({ group: null, key: null });
    const videoRef = useRef(null);
    const stripRef = useRef(null);
    const nearbyRef = useRef(null);
    // The clip of the event last on screen, to go back to from another camera
    const lastOwnRef = useRef(null);
    // Local state for UI sync
    const [volume, setVolume] = useState(() => {
        const stored = localStorage.getItem(VOLUME_KEY);
        return stored !== null ? parseFloat(stored) : 1;
    });
    const [muted, setMuted] = useState(() => {
        const stored = localStorage.getItem(MUTE_KEY);
        return stored === 'true';
    });

    const own = Array.isArray(eventGroup) ? eventGroup : NO_CLIPS;
    // An event that gains clips while it is on screen is still the same event
    const eventId = eventGroup?.id ?? eventGroup;
    // The group's cameras come before the rest
    const mates = inGroup ? related.filter(clip => inGroup(clip.camera_name)) : NO_CLIPS;
    const others = inGroup ? related.filter(clip => !inGroup(clip.camera_name)) : related;
    const clips = own.length ? [...own, ...mates, ...others] : NO_CLIPS;
    // The clip the event opened on, held on to so that an earlier one joining it
    // does not take its place
    const [opened, setOpened] = useState({ group: null, key: null });
    if (own.length && opened.group !== eventId) setOpened({ group: eventId, key: eventGroup.start || own[0].object_key });
    const indexOf = (key) => clips.findIndex(clip => clip.object_key === key);
    const pickedIndex = picked.group === eventId ? indexOf(picked.key) : -1;
    const openedIndex = opened.group === eventId ? indexOf(opened.key) : -1;
    const currentIndex = Math.max(pickedIndex >= 0 ? pickedIndex : openedIndex, 0);
    const currentEvent = clips[currentIndex];
    const currentKey = currentEvent?.object_key;
    const currentTs = currentEvent?.event_ts;
    const isOwnClip = currentIndex < own.length;
    const unavailable = failed.group === eventId && failed.key === currentKey;

    // The controls cover the picture, and on a motion clip the first seconds are
    // often the ones that matter. So they never come up by themselves: a tap or
    // click on a playing video asks for them. The clip they were asked for on:
    const [controlsFor, setControlsFor] = useState(null);
    const controlsOn = controlsFor === currentKey;

    // What was asked to be shared, as it was when Share was tapped
    const [sharing, setSharing] = useState(null);
    const shareButtonRef = useRef(null);

    const showClip = (clip) => {
        if (clip) setPicked({ group: eventId, key: clip.object_key });
    };
    const lastOwnClip = () => own.find(clip => clip.object_key === lastOwnRef.current) || own[0];
    // The previous or next clip of the event
    const stepClip = (by) => showClip(isOwnClip ? own[currentIndex + by] : lastOwnClip());

    // Another clip, or this one come back to, starts without them
    useEffect(() => {
        setControlsFor(null);
    }, [currentKey, eventId]);

    useEffect(() => {
        // If autoplay is enabled, play the video
        if (eventGroup?.autoplay) {
            const timer = setTimeout(() => {
                videoRef.current?.play().catch(err => {
                    console.log('Autoplay prevented:', err);
                });
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [eventId]);

    // Mark the event's own video as viewed when it's displayed
    useEffect(() => {
        if (eventGroup?.markVideoAsViewed && currentKey && isOwnClip) {
            eventGroup.markVideoAsViewed(currentKey, new Date(currentTs).toISOString());
        }
    }, [currentKey, currentTs, isOwnClip, eventGroup]);

    useEffect(() => {
        if (isOwnClip) lastOwnRef.current = currentKey;
    }, [currentKey, isOwnClip]);

    // Move the strip when the clip playing is out of sight, and otherwise leave
    // it where it was put. Only the strip moves: scrollIntoView would shift the
    // page behind it as well.
    useEffect(() => {
        const strip = stripRef.current;
        const tile = strip?.querySelector('[aria-pressed="true"]');
        if (!tile) return;
        const left = tile.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
        if (left < strip.scrollLeft || left + tile.offsetWidth > strip.scrollLeft + strip.clientWidth) {
            // Leaves the clip before it in sight
            strip.scrollLeft = Math.max(0, left - tile.offsetWidth - 6);
        }
    }, [currentKey, beside]);

    // The list of other cameras can open below the bottom of the window
    useEffect(() => {
        const list = nearbyRef.current;
        const panel = list?.closest('.media-viewer-panel');
        if (!panel) return;
        const hidden = list.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom;
        if (hidden > 0) panel.scrollTop += hidden;
    }, [nearbyOpen, beside]);

    // Something is covering the player
    useEffect(() => {
        if (paused) videoRef.current?.pause();
    }, [paused]);

    // Apply saved volume/mute to video when it loads
    useEffect(() => {
        const video = videoRef.current;
        if (video) {
            video.volume = volume;
            video.muted = muted;
        }
    }, [currentKey, eventId, volume, muted]);

    // Move on to the next video of the event, if there is one
    const handleVideoEnded = () => {
        // At the end they would come back up by themselves
        setControlsFor(null);
        if (isOwnClip && currentIndex < own.length - 1) showClip(own[currentIndex + 1]);
    };

    // Handle time update to check if video is stuck near the end
    const handleTimeUpdate = (e) => {
        const video = e.target;
        // Paused near the end to share it, it is not to move on behind the sheet
        if (!sharing && video.duration > 0 && !isNaN(video.duration)) {
            const timeRemaining = video.duration - video.currentTime;
            // If we're within 1 second of the end, consider it done
            if (timeRemaining < 1 && timeRemaining > 0) {
                // Check if we're actually at the end or stuck
                if (video.paused || video.ended) {
                    handleVideoEnded();
                }
            }
        }
    };

    // Play a clip that was picked, or moved on to
    useEffect(() => {
        if (!picked.key) return undefined;

        // Wait for video element to be ready
        const attemptPlay = () => {
            const video = videoRef.current;
            if (video) {
                video.play().catch(err => {
                    console.log('Autoplay prevented:', err);
                });
            }
        };

        // Try immediately and with a delay as backup
        attemptPlay();
        const timer = setTimeout(attemptPlay, 100);

        return () => clearTimeout(timer);
    }, [picked]);

    // Save volume/mute changes to localStorage
    const handleVolumeChange = (e) => {
        const video = e.target;
        setVolume(video.volume);
        setMuted(video.muted);
        localStorage.setItem(VOLUME_KEY, video.volume);
        localStorage.setItem(MUTE_KEY, video.muted);
    };

    // A video or picture that will not load: archived to offline storage, an old
    // link, or the network. The browser does not say which.
    const handleLoadError = (e) => {
        const { error } = e.target;
        if (error && error.code !== error.MEDIA_ERR_SRC_NOT_SUPPORTED && error.code !== error.MEDIA_ERR_NETWORK) return;
        setFailed({ group: eventId, key: currentKey });
    };

    // A tap on a video that is not playing starts it. On one that is playing it
    // brings up the controls, which from then on behave as they usually do.
    const handleVideoClick = (e) => {
        if (controlsOn) return;
        const video = e.currentTarget;
        if (video.paused) video.play()?.catch(() => {});
        else setControlsFor(currentKey);
    };

    // Swiping the picture moves through the event's clips: left for the next one,
    // as with photographs
    const swipeRef = useRef(null);
    const handleTouchStart = (e) => {
        swipeRef.current = null;
        // A second finger means something else, such as zooming
        if (e.touches.length !== 1) return;
        const { clientX: x, clientY: y } = e.touches[0];
        // Dragging along the scrubber moves through this clip instead
        if (controlsOn && y > e.currentTarget.getBoundingClientRect().bottom - SCRUBBER_PX) return;
        swipeRef.current = { x, y };
    };
    const handleTouchEnd = (e) => {
        const from = swipeRef.current;
        swipeRef.current = null;
        if (!from) return;
        const dx = e.changedTouches[0].clientX - from.x;
        const dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > 1.5 * Math.abs(dy)) stepClip(dx < 0 ? 1 : -1);
    };

    const togglePlay = () => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) video.play().catch(() => {});
        else video.pause();
    };

    const toggleFullScreen = () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else videoRef.current?.requestFullscreen?.();
    };

    const openShare = () => {
        videoRef.current?.pause();
        setSharing({ clip: currentEvent, eventClips: own.filter(clip => clip.video_name) });
    };
    const closeShare = () => {
        setSharing(null);
        shareButtonRef.current?.focus();
    };

    const closeNearby = () => {
        if (!isOwnClip) showClip(lastOwnClip());
        onCloseNearby?.();
    };

    usePlayerKeys(keysEnabled && clips.length > 0, {
        Escape: nearbyOpen ? closeNearby : undefined,
        ArrowUp: onNewer,
        ArrowDown: onOlder,
        ' ': togglePlay,
        f: toggleFullScreen,
        '[': () => stepClip(-1),
        ']': () => stepClip(1),
    });

    if (!currentEvent) return null;
    const chosen = pickedIndex >= 0;

    // A picture with the camera on it, the time of day, a mark for each kind of
    // thing seen, and a tick once watched. In a search, what was searched for is
    // named, and the only other mark is for a person.
    const tile = (clip, index) => {
        const searched = isFinding(find) ? [...new Set(foundOn(clip, find))] : [];
        // The tag says it even of a thing that stayed put
        const found = [...new Set([...searched, ...labelsIn([clip])])];
        const kinds = KINDS.filter(({ id }) => (!isFinding(find) || (id === 'person' && !searched.includes('person')))
            && found.some(label => kindOf(label) === id));
        const camera = clip.camera_name || 'camera';
        const seen = seenVideos.includes(clip.object_key);
        const time = clipTime(clip.event_ts);
        const name = index < own.length ? `Clip ${index + 1} of ${own.length}: ${camera}` : camera;
        return (
            <button
                key={clip.object_key}
                type="button"
                className="strip-clip"
                aria-pressed={index === currentIndex}
                aria-label={`${name} at ${time}${found.map(label => `, ${label}`).join('')}${seen ? ', watched' : ''}`}
                onClick={() => showClip(clip)}
            >
                {clip.thumbnail_uri ? <img src={clip.thumbnail_uri} alt="" /> : <span className="strip-blank" />}
                <span className="strip-name">{clip.camera_name}</span>
                <span className="strip-time">{time}</span>
                {seen && <span className="strip-seen" aria-hidden="true">✓</span>}
                {searched.length > 0 && <span className="strip-tag" aria-hidden="true">{searched.map(title).join(', ')}</span>}
                {kinds.length > 0 && (
                    <span className="strip-marks" aria-hidden="true">
                        {kinds.map(({ id }) => {
                            const Icon = KIND_ICONS[id];
                            return <span key={id} className={`strip-mark ${id}`}><Icon /></span>;
                        })}
                    </span>
                )}
            </button>
        );
    };

    const sections = [
        { name: 'In this group', list: mates, from: own.length },
        { name: 'Other cameras', list: others, from: own.length + mates.length },
    ].filter(section => section.list.length);

    const nearby = nearbyOpen && (
        <section className="nearby-panel" aria-label="Clips from other cameras" ref={nearbyRef}>
            <div className="nearby-header">
                <h2>
                    Not part of this event{' '}
                    <span className="nearby-when">other cameras within 2 minutes of <time>{clockTime(own[0].event_ts)}</time></span>
                </h2>
                <button type="button" className="text-button" onClick={closeNearby}>Close ✕</button>
            </div>
            <div className="nearby-sections">
                {sections.map(({ name, list, from }) => (
                    <div key={name} role="group" aria-label={name}>
                        <h3>{name}</h3>
                        <div className="nearby-grid">{list.map((clip, index) => tile(clip, from + index))}</div>
                    </div>
                ))}
            </div>
        </section>
    );

    return (
        <div className="media-viewer">
            <div className="media-container"
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={() => { swipeRef.current = null; }}
            >
                {unavailable ? (
                    <div className="clip-unavailable" role="status">
                        <p>This clip can’t be played. It may have moved to offline storage.</p>
                        <button type="button" onClick={() => setFailed({ group: null, key: null })}>Try again</button>
                    </div>
                ) : currentEvent.video_name ? (
                    <video
                        ref={videoRef}
                        key={currentKey}
                        src={currentEvent.uri}
                        controls={controlsOn}
                        poster={currentEvent.thumbnail_uri}
                        preload="metadata"
                        autoPlay={eventGroup.autoplay || chosen}
                        className="video-embed"
                        playsInline
                        webkit-playsinline="true"
                        onClick={handleVideoClick}
                        onPlay={() => (isOwnClip ? eventGroup.onPlay : onRelatedPlay)?.(currentEvent)}
                        onVolumeChange={handleVolumeChange}
                        onError={handleLoadError}
                        onEnded={handleVideoEnded}
                        onTimeUpdate={handleTimeUpdate}
                    />
                ) : (
                    <img
                        src={currentEvent.uri}
                        alt={`Event from ${currentEvent.camera_name || 'camera'}`}
                        className="image-embed"
                        onError={handleLoadError}
                    />
                )}
            </div>
            <div className="event-clips">
                <h2 className="clips-heading">This event <span>· {clipCount(own.length)}</span></h2>
                <div className="clips-row">
                    <div className="clip-strip" role="group" aria-label="Clips in this event" ref={stripRef}>
                        {own.map(tile)}
                    </div>
                    {beside && related.length > 0 && (
                        <div className="nearby-more">
                            <button type="button" className="nearby-tile" aria-expanded={nearbyOpen}
                                aria-label={`Show ${clipCount(related.length)} from other cameras, not part of this event`}
                                onClick={nearbyOpen ? closeNearby : onOpenNearby}>
                                <strong>+{related.length} nearby</strong>
                                <span>not in this event</span>
                            </button>
                        </div>
                    )}
                </div>
                {currentEvent.video_name && !unavailable && (
                    <button type="button" className="share-button" ref={shareButtonRef}
                        aria-label="Share video" aria-haspopup="dialog" onClick={openShare}>
                        <ShareIcon size={22} />
                        <span>Share</span>
                    </button>
                )}
                {beside && nearby}
            </div>
            <p className="keys-hint">Keys: ↑ ↓ newer and older · Space play or pause · F full screen · [ ] previous and next clip</p>
            {!beside && nearby && nearbyHost && createPortal(nearby, nearbyHost)}
            {sharing && <ShareSheet {...sharing} anchor={shareButtonRef.current} onClose={closeShare} />}
        </div>
    );
};

export default MediaViewer;
