import React, { useState, useEffect, useRef } from 'react';
import { UpIcon, DownIcon } from './Icons';
import usePlayerKeys from '../hooks/usePlayerKeys';
import { dayAndTime } from '../timeLabels';

const VOLUME_KEY = 'mediaViewerVolume';
const MUTE_KEY = 'mediaViewerMuted';
const NO_CLIPS = [];

// related: videos from other cameras recorded around the same time
const MediaViewer = ({
    event: eventGroup, related = NO_CLIPS, onOfflineVideoError, onNewer, onOlder, onRelatedPlay,
    keysEnabled = true, paused = false,
}) => {
    // The clip picked within an event. A new event starts at its first clip.
    const [picked, setPicked] = useState({ group: null, key: null });
    const videoRef = useRef(null);
    const clipsRef = useRef(null);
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
    const clips = own.length ? [...own, ...related] : NO_CLIPS;
    const pickedIndex = picked.group === eventGroup ? clips.findIndex(clip => clip.object_key === picked.key) : -1;
    const currentIndex = Math.max(pickedIndex, 0);
    const currentEvent = clips[currentIndex];
    const currentKey = currentEvent?.object_key;
    const currentTs = currentEvent?.event_ts;
    const isOwnClip = currentIndex < own.length;

    const showClip = (clip) => {
        if (clip) setPicked({ group: eventGroup, key: clip.object_key });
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

    // Keep the picture of the video on screen visible in its strip
    useEffect(() => {
        clipsRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }, [currentKey]);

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

    // Handle video load errors (403 = offline storage)
    const handleVideoError = (e) => {
        const video = e.target;
        // Check if the error is likely a 403 (forbidden) - indicating offline storage
        if (video.error && (video.error.code === video.error.MEDIA_ERR_SRC_NOT_SUPPORTED || video.error.code === video.error.MEDIA_ERR_NETWORK)) {
            // Make a test request to check the actual HTTP status
            fetch(video.src, { method: 'HEAD' })
                .then(response => {
                    if (response.status === 403) {
                        if (onOfflineVideoError) {
                            onOfflineVideoError();
                        }
                    }
                })
                .catch(() => {
                    // If fetch fails, also assume it might be a 403 and show popup
                    if (onOfflineVideoError) {
                        onOfflineVideoError();
                    }
                });
        }
    };

    // Handle image load errors
    const handleImageError = (e) => {
        const img = e.target;
        // Make a test request to check the actual HTTP status
        fetch(img.src, { method: 'HEAD' })
            .then(response => {
                if (response.status === 403) {
                    if (onOfflineVideoError) {
                        onOfflineVideoError();
                    }
                }
            })
            .catch(() => {
                // If fetch fails, also assume it might be a 403 and show popup
                if (onOfflineVideoError) {
                    onOfflineVideoError();
                }
            });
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

    usePlayerKeys(keysEnabled && clips.length > 0, {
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

    return (
        <div className="media-viewer">
            <div className="media-container">
                {currentEvent.video_name ? (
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
                        onError={handleVideoError}
                        onEnded={handleVideoEnded}
                        onTimeUpdate={handleTimeUpdate}
                    />
                ) : (
                    <img
                        src={currentEvent.uri}
                        alt={`Event from ${currentEvent.camera_name || 'camera'}`}
                        className="image-embed"
                        onError={handleImageError}
                    />
                )}
            </div>
            <div className="media-info">
                <div className="media-title">
                    <span className="media-camera">{currentEvent.camera_name || ''}</span>
                    <span className="media-time" title={eventDate?.toLocaleString()}>{eventDate ? dayAndTime(currentEvent.event_ts) : ''}</span>
                </div>
                {/* Always here, so the row keeps its shape when other cameras are found */}
                <div className="media-clips" ref={clipsRef} role={clips.length > 1 ? 'group' : undefined} aria-label={clips.length > 1 ? 'Clips and cameras' : undefined}>
                    {clips.length > 1 && related.length > 0 && <h3>Same moment, other cameras (within 2 minutes)</h3>}
                    {clips.length > 1 && clips.map((clip, index) => (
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
                    ))}
                </div>
                <div className="media-step">
                    <button type="button" className="step-button" aria-label="Newer event" disabled={!onNewer} onClick={onNewer}>
                        <UpIcon size={20} /><span className="step-label">Newer</span>
                    </button>
                    <button type="button" className="step-button" aria-label="Older event" disabled={!onOlder} onClick={onOlder}>
                        <DownIcon size={20} /><span className="step-label">Older</span>
                    </button>
                </div>
            </div>
            <p className="keys-hint">Keys: ↑ ↓ newer and older · Space play or pause · F full screen · [ ] switch camera</p>
        </div>
    );
};

export default MediaViewer;