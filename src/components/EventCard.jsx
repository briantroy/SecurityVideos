import React from 'react';
import { PersonIcon } from './Icons';
import { describe, describeFound } from '../detections';

// Camera names a narrow row has room for before it counts the rest
const COMPACT_NAMES = 2;

// One event in the list: thumbnail, cameras, time, how many clips, what was
// seen in them, and a dot while anything in it is unwatched. What has been
// watched is ticked clip by clip under the video.
// compact: a phone, with less room in the row.
// folded: shown by opening a folded line
// nearby: where the row leads to the other cameras: { count, onOpen }
// find: in a search, what was searched for, which the row names first
const EventCard = ({ event: eventGroup, onSelectMedia, isSelected, isSeen, compact = false, folded = false, nearby, find }) => {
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
    const rowClassName = ['event-row', compact && 'compact', isSelected && 'selected', !isSeen && 'unwatched', folded && 'folded']
        .filter(Boolean).join(' ');
    const found = find ? describeFound(eventGroup, find) : describe(eventGroup);

    const shownCameras = compact ? uniqueCameras.slice(0, COMPACT_NAMES) : uniqueCameras;
    const unshown = uniqueCameras.length - shownCameras.length;
    const clipCount = `${eventGroup.length} ${eventGroup.length === 1 ? 'clip' : 'clips'}`;

    // The nearby button sits beside the row's own, as buttons cannot be nested
    return (
        <div className={rowClassName}>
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
                    {!compact && <span className="video-count-badge">{clipCount}</span>}
                </span>
                <span className="event-card-body">
                    <span className="event-card-cameras">
                        {shownCameras.map((name) => <span key={name} className="camera-chip">{name}</span>)}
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
                    <span className="event-card-found">
                        {found.person && <span className="found-person"><PersonIcon /> Person</span>}
                        {found.hit && <span className="found-hit">{found.hit}</span>}
                        {found.text && <span className={found.known || found.person ? 'found-text' : 'found-text none'}>{found.text}</span>}
                    </span>
                </span>
                {!isSeen && <span className="visually-hidden">Not watched</span>}
            </button>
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
