import React from 'react';

const VIEW_LABELS = {
    'unviewed': 'Not watched',
    'partially-viewed': 'Partly watched',
    'fully-viewed': 'Watched',
};

// Camera names a narrow row has room for before it counts the rest
const COMPACT_NAMES = 2;

// One row of the event list: thumbnail, camera, time, and a dot while unwatched.
// compact: a phone held upright, where the row also says how many clips it has
// and offers the clips from nearby cameras: nearby is { count, onOpen }.
const EventCard = ({ event: eventGroup, onSelectMedia, isSelected, isSeen, seenVideos = [], compact = false, nearby }) => {
    const firstEvent = eventGroup[0];
    const eventDate = new Date(firstEvent.event_ts);
    const uniqueCameras = Array.from(new Set(eventGroup.map(e => e.camera_name))).filter(Boolean);
    const cardClassName = [
        'event-card',
        isSelected && 'selected',
        isSeen && !isSelected && 'seen',
        !isSeen && 'unwatched',
        uniqueCameras.length > 1 && 'multi-camera',
    ].filter(Boolean).join(' ');

    let badge = null;
    if (uniqueCameras.length > 1) badge = `${uniqueCameras.length} cams`;
    else if (eventGroup.length > 1) badge = `${eventGroup.length} clips`;

    // Analyze viewing status per camera
    const getCameraViewStatus = (cameraName) => {
        const cameraEvents = eventGroup.filter(e => e.camera_name === cameraName);
        const viewedCount = cameraEvents.filter(e => seenVideos.includes(e.object_key)).length;

        if (viewedCount === 0) return 'unviewed';
        if (viewedCount === cameraEvents.length) return 'fully-viewed';
        return 'partially-viewed';
    };

    const shownCameras = compact ? uniqueCameras.slice(0, COMPACT_NAMES) : uniqueCameras;
    const unshown = uniqueCameras.length - shownCameras.length;
    const clipCount = `${eventGroup.length} ${eventGroup.length === 1 ? 'clip' : 'clips'}`;

    const card = (
        <button
            type="button"
            className={cardClassName}
            aria-current={isSelected ? 'true' : undefined}
            onClick={() => onSelectMedia(eventGroup)}
        >
            <span className="event-card-thumbnail">
                {firstEvent.thumbnail_uri ? (
                    <img src={firstEvent.thumbnail_uri} alt="Event thumbnail" className="thumbnail-image" loading="lazy" />
                ) : (
                    <span className="no-thumbnail">No Thumbnail</span>
                )}
                {!compact && badge && <span className="video-count-badge">{badge}</span>}
            </span>
            <span className="event-card-body">
                <span className="event-card-cameras">
                    {shownCameras.map((name) => {
                        const viewStatus = getCameraViewStatus(name);
                        return (
                            <span key={name} className={`camera-chip camera-chip--${viewStatus}`} title={VIEW_LABELS[viewStatus]}>
                                {name}
                            </span>
                        );
                    })}
                    {unshown > 0 && <span className="more-cameras"> +{unshown}</span>}
                </span>
                <span className="event-card-details">
                    {firstEvent.event_type && (
                        <>
                            <span className="event-type">{firstEvent.event_type}</span>
                            <span aria-hidden="true"> · </span>
                        </>
                    )}
                    <span className="timestamp" title={eventDate.toLocaleString()}>
                        {eventDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </span>
                    {compact && <span> · {clipCount}</span>}
                </span>
            </span>
            <span className="unwatched-dot">
                {!isSeen && <span className="visually-hidden">Not watched</span>}
            </span>
        </button>
    );

    if (!compact) return card;

    // The second button sits beside the row's own, as buttons cannot be nested
    return (
        <div className={['event-row', isSelected && 'selected', !isSeen && 'unwatched'].filter(Boolean).join(' ')}>
            {card}
            {nearby?.count > 0 && (
                <button type="button" className="nearby-button" onClick={nearby.onOpen}
                    aria-label={`Show ${nearby.count} ${nearby.count === 1 ? 'clip' : 'clips'} from nearby cameras`}>
                    +{nearby.count} nearby
                </button>
            )}
            <span className="row-dot" aria-hidden="true" />
        </div>
    );
};

export default EventCard;
