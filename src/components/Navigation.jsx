import React from 'react';
import Avatar from './Avatar';
import { EventsIcon, CameraIcon, ClockIcon } from './Icons';

const ITEMS = [
    { id: 'events', label: 'Events', Icon: EventsIcon },
    { id: 'cameras', label: 'Cameras', Icon: CameraIcon },
    { id: 'goto', label: 'Go to time', Icon: ClockIcon },
];

// Bottom tabs on a phone, a rail on small windows, hidden on desktop (CSS)
function Navigation({ active, onSelect, user }) {
    return (
        <nav className="app-nav" aria-label="Main">
            {ITEMS.map(({ id, label, Icon }) => (
                <button
                    key={id}
                    type="button"
                    className="nav-item"
                    aria-current={active === id ? 'page' : undefined}
                    onClick={() => onSelect(id)}
                >
                    <Icon />
                    <span>{label}</span>
                </button>
            ))}
            <button type="button" className="account-button nav-account" aria-label="Account and appearance" onClick={() => onSelect('account')}>
                <Avatar user={user} />
            </button>
        </nav>
    );
}

export default Navigation;
