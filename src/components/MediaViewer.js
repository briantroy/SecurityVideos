import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { UpIcon, DownIcon } from './Icons';
import usePlayerKeys from '../hooks/usePlayerKeys';
import { dayAndTime, clipTime, clockTime } from '../timeLabels';

const VOLUME_KEY = 'mediaViewerVolume';
const MUTE_KEY = 'mediaViewerMuted';
const NO_CLIPS = [];
// Left of the playing clip when the strip has to move, so one before it shows
const STRIP_LEAD_PX = 96;

// related: videos from other cameras recorded around the same time
// inGroup: in a group view, says whether a camera belongs to the group
// compact: a phone held upright. The player is the video and the event's clips;
// the other cameras are drawn into nearbyHost while nearbyOpen.
const MediaViewer = ({
    event: eventGroup, related = NO_CLIPS, inGroup, onNewer, onOlder, onRelatedPlay,
    keysEnabled = true, paused = false,
    compact = false, seenVideos = NO_CLIPS, nearbyOpen = false, nearbyHost, onCloseNearby,
}) => {
    // The clip picked within an event. A new event starts at its first clip.
    const [picked, setPicked] = useState({ group: null, key: null });
    // The clip that would not load, if any
    const [failed, setFailed] = useState({ group: null, key: null });
    // The event whose other cameras were asked for, where a small screen keeps them out of the way
    const [revealed, setRevealed] = useState(null);
    const videoRef = useRef(null);
    const clipsRef = useRef(null);
    const stripRef = useRef(null);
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
    // The group's cameras come before the rest
    const mates = inGroup ? related.filter(clip => inGroup(clip.camera_name)) : NO_CLIPS;
    const others = inGroup ? related.filter(clip => !inGroup(clip.camera_name)) : related;
    const clips = own.length ? [...own, ...mates, ...others] : NO_CLIPS;
    const firstOther = own.length + mates.length;
    const pickedIndex = picked.group === eventGroup ? clips.findIndex(clip => clip.object_key === picked.key) : -1;
    const currentIndex = Math.max(pickedIndex, 0);
    const currentEvent = clips[currentIndex];
    const currentKey = currentEvent?.object_key;
    const currentTs = currentEvent?.event_ts;
    const isOwnClip = currentIndex < own.length;
    const unavailable = failed.group === eventGroup && failed.key === currentKey;
    const onOtherCamera = currentIndex >= firstOther;
    const showOthers = others.length > 0 && (revealed === eventGroup || onOtherCamera);
    const otherCount = `${others.length} other ${others.length === 1 ? 'camera' : 'cameras'}`;

    const showClip = (clip) => {
        if (clip) setPicked({ group: eventGroup, key: clip.object_key });
    };

    const toggleOthers = () => {
        if (!showOthers) {
            setRevealed(eventGroup);
            return;
        }
        // Putting them away goes back to the event
        if (onOtherCamera) showClip(own[0]);
        setRevealed(null);
    };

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
    }, [eventGroup]);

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
    // it where it was swiped to
    useEffect(() => {
        const strip = stripRef.current;
        const tile = strip?.querySelector('[aria-pressed="true"]');
        if (!tile) return;
        const left = tile.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
        if (left < strip.scrollLeft || left + tile.offsetWidth > strip.scrollLeft + strip.clientWidth) {
            strip.scrollLeft = Math.max(0, left - STRIP_LEAD_PX);
        }
    }, [currentKey, compact]);

    // Keep the picture of the video on screen in view. Only its own box is moved:
    // scrollIntoView would shift the page behind it as well.
    useEffect(() => {
        const box = clipsRef.current;
        const current = box?.querySelector('[aria-pressed="true"]');
        if (!current) return;
        const outer = box.getBoundingClientRect();
        const inner = current.getBoundingClientRect();
        if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top;
        else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom;
        if (inner.left < outer.left) box.scrollLeft -= outer.left - inner.left;
        else if (inner.right > outer.right) box.scrollLeft += inner.right - outer.right;
    }, [currentKey, showOthers, compact]);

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
    }, [currentKey, eventGroup, volume, muted]);

    // Move on to the next video of the event, if there is one
    const handleVideoEnded = () => {
        if (isOwnClip && currentIndex < own.length - 1) showClip(own[currentIndex + 1]);
    };

    // Handle time update to check if video is stuck near the end
    const handleTimeUpdate = (e) => {
        const video = e.target;
        if (video.duration > 0 && !isNaN(video.duration)) {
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
        setFailed({ group: eventGroup, key: currentKey });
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

    const closeNearby = () => {
        if (!isOwnClip) showClip(own.find(clip => clip.object_key === lastOwnRef.current) || own[0]);
        onCloseNearby?.();
    };

    usePlayerKeys(keysEnabled && clips.length > 0, {
        Escape: compact && nearbyOpen ? closeNearby : undefined,
        ArrowUp: onNewer,
        ArrowDown: onOlder,
        ' ': togglePlay,
        f: toggleFullScreen,
        '[': () => showClip(clips[currentIndex - 1]),
        ']': () => showClip(clips[currentIndex + 1]),
    });

    if (!currentEvent) return null;
    const eventDate = currentEvent.event_ts ? new Date(currentEvent.event_ts) : null;
    const chosen = pickedIndex >= 0;

    const clipLabel = (clip, index) => {
        const camera = clip.camera_name || 'camera';
        if (index >= own.length) return `Same moment: ${camera}`;
        return own.length > 1 ? `Clip ${index + 1} of ${own.length}: ${camera}` : `This event: ${camera}`;
    };
    const rowName = inGroup ? 'In this group' : 'This event';

    const clipButton = (clip, index) => (
        <button
            key={clip.object_key}
            type="button"
            className={index < own.length ? 'clip' : 'clip related'}
            aria-pressed={index === currentIndex}
            aria-label={clipLabel(clip, index)}
            title={clip.camera_name}
            onClick={() => showClip(clip)}
        >
            <span className="clip-picture">{clip.thumbnail_uri ? <img src={clip.thumbnail_uri} alt="" /> : index + 1}</span>
            <span className="clip-name">{clip.camera_name}</span>
        </button>
    );

    // A picture with the camera on it and the time of day
    const tile = (clip, index) => {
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
                aria-label={`${name} at ${time}${seen ? ', watched' : ''}`}
                onClick={() => showClip(clip)}
            >
                {clip.thumbnail_uri ? <img src={clip.thumbnail_uri} alt="" /> : <span className="strip-blank" />}
                <span className="strip-name">{clip.camera_name}</span>
                <span className="strip-time">{time}</span>
                {seen && <span className="strip-seen" aria-hidden="true">✓</span>}
            </button>
        );
    };

    const sections = [
        { name: 'In this group', list: mates, from: own.length },
        { name: 'Other cameras', list: others, from: firstOther },
    ].filter(section => section.list.length);

    const nearby = compact && nearbyOpen && nearbyHost && createPortal(
        <section className="nearby-panel" aria-label="Clips from nearby cameras">
            <div className="nearby-header">
                <h2>Around {clockTime(own[0].event_ts)}, within 2 minutes</h2>
                <button type="button" className="text-button" onClick={closeNearby}>Close ✕</button>
            </div>
            {sections.map(({ name, list, from }) => (
                <div key={name} role="group" aria-label={name}>
                    <h3>{name}</h3>
                    <div className="nearby-grid">{list.map((clip, index) => tile(clip, from + index))}</div>
                </div>
            ))}
        </section>,
        nearbyHost,
    );

    return (
        <div className="media-viewer">
            <div className="media-container">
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
                        controls
                        preload="metadata"
                        autoPlay={eventGroup.autoplay || chosen}
                        className="video-embed"
                        playsInline
                        webkit-playsinline="true"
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
            {compact ? (
                <div className="clip-strip" role="group" aria-label="Clips in this event" ref={stripRef}>
                    {own.map(tile)}
                </div>
            ) : (
                <div className="media-info">
                    <div className="media-title">
                        <span className="media-camera">{currentEvent.camera_name || ''}</span>
                        <span className="media-time" title={eventDate?.toLocaleString()}>{eventDate ? dayAndTime(currentEvent.event_ts) : ''}</span>
                    </div>
                    {others.length > 0 && (
                        <button type="button" className="others-toggle" aria-expanded={showOthers}
                            aria-label={`${showOthers ? 'Hide' : 'Show'} ${otherCount}`} onClick={toggleOthers}>
                            <strong>+{others.length}</strong>
                            <span>{others.length === 1 ? 'camera' : 'cameras'}</span>
                        </button>
                    )}
                    <div className="media-step">
                        <button type="button" className="step-button" aria-label="Newer event" disabled={!onNewer} onClick={onNewer}>
                            <UpIcon size={20} /><span className="step-label">Newer</span>
                        </button>
                        <button type="button" className="step-button" aria-label="Older event" disabled={!onOlder} onClick={onOlder}>
                            <DownIcon size={20} /><span className="step-label">Older</span>
                        </button>
                    </div>
                    <div className={showOthers ? 'media-clips show-others' : 'media-clips'} ref={clipsRef}
                        role={clips.length > 1 ? 'group' : undefined} aria-label={clips.length > 1 ? 'Clips and cameras' : undefined}>
                        {clips.length > 1 && (
                            <div className={['clip-row', related.length > 0 && 'labelled', firstOther === 1 && 'solo'].filter(Boolean).join(' ')}
                                role="group" aria-label={rowName}>
                                {related.length > 0 && <h3>{rowName}</h3>}
                                {clips.slice(0, firstOther).map(clipButton)}
                            </div>
                        )}
                        {clips.length > 1 && others.length > 0 && (
                            <div className="clip-row others labelled" role="group" aria-label="Other cameras">
                                <h3>Other cameras (within 2 minutes)</h3>
                                {others.map((clip, index) => clipButton(clip, firstOther + index))}
                            </div>
                        )}
                    </div>
                </div>
            )}
            {!compact && <p className="keys-hint">Keys: ↑ ↓ newer and older · Space play or pause · F full screen · [ ] switch camera</p>}
            {nearby}
        </div>
    );
};

export default MediaViewer;