import React from 'react';

const VIEW_LABELS = {
    'unviewed': 'Not watched',
    'partially-viewed': 'Partly watched',
    'fully-viewed': 'Watched',
};

// One row of the event list: thumbnail, camera, time, and a dot while unwatched
const EventCard = ({ event: eventGroup, onSelectMedia, isSelected, isSeen, seenVideos = [] }) => {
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

    return (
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
                {badge && <span className="video-count-badge">{badge}</span>}
            </span>
            <span className="event-card-body">
                <span className="event-card-cameras">
                    {uniqueCameras.map((name) => {
                        const viewStatus = getCameraViewStatus(name);
                        return (
                            <span key={name} className={`camera-chip camera-chip--${viewStatus}`} title={VIEW_LABELS[viewStatus]}>
                                {name}
                            </span>
                        );
                    })}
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
                </span>
            </span>
            <span className="unwatched-dot">
                {!isSeen && <span className="visually-hidden">Not watched</span>}
            </span>
        </button>
    );
};

export default EventCard;
