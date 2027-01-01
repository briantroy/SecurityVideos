import React, { useState, useEffect } from 'react';
import Avatar from './Avatar';
import { DetectionButton } from './DetectionFilter';
import { ClockIcon, RefreshIcon } from './Icons';
import { isSearch, scopeName } from '../scopes';

const ago = (time) => {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return 'just now';
    return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
};

// Name of the current view, how fresh it is, and the actions that go with it
function ViewHeader({
    scope, updatedAt, refreshing, onRefresh, onOpenViews, onGoToTime, onOpenAccount, user,
    compact, onlyUnwatched, onToggleUnwatched, picks = [], find, onOpenPicks,
}) {
    const [, setTick] = useState(0);
    useEffect(() => {
        const timer = setInterval(() => setTick(n => n + 1), 30000);
        return () => clearInterval(timer);
    }, []);

    const searching = isSearch(scope);
    let status = 'Live';
    if (searching) status = 'Viewing history';
    else if (refreshing) status = 'Checking for new events…';
    else if (updatedAt) status = `Live · updated ${ago(updatedAt)}`;

    return (
        <header className="view-header">
            <div className="view-heading">
                <h1>
                    <button type="button" className="view-title" onClick={onOpenViews}>
                        <span className="view-title-name">{scopeName(scope)}</span><span className="caret" aria-hidden="true"> ▾</span>
                    </button>
                </h1>
                {!compact && <span className="view-subtitle">{status}</span>}
            </div>
            {compact && <DetectionButton picks={picks} find={find} onOpen={onOpenPicks} />}
            {compact && (
                <button type="button" className="unwatched-chip" aria-pressed={Boolean(onlyUnwatched)} onClick={onToggleUnwatched}>
                    <span>Unwatched</span>
                </button>
            )}
            {/* On a touch screen held upright, pulling the list down does this, and the room is wanted */}
            {!searching && (
                <button type="button" className={`icon-button refresh-button${compact ? ' pull-covers' : ''}${refreshing ? ' spinning' : ''}`} aria-label="Get new events" onClick={onRefresh} disabled={refreshing}>
                    <RefreshIcon />
                </button>
            )}
            <button type="button" className="icon-button goto-button" aria-label="Go to time" onClick={onGoToTime}>
                <ClockIcon />
            </button>
            <button type="button" className="account-button header-account" aria-label="Account and appearance" onClick={onOpenAccount}>
                <Avatar user={user} />
            </button>
        </header>
    );
}

export default ViewHeader;
