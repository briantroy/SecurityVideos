import React from 'react';
import Avatar from './Avatar';

export const THEMES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];

function AccountSheet({ user, theme, onSelectTheme, onSignOut }) {
    return (
        <>
            <div className="account-user">
                <Avatar user={user} />
                <div>
                    <strong>{user?.name || 'Signed in'}</strong>
                    {user?.email && <span>{user.email}</span>}
                </div>
            </div>
            <h3>Appearance</h3>
            <div className="theme-choice" role="group" aria-label="Theme">
                {THEMES.map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={theme === value} onClick={() => onSelectTheme(value)}>
                        {label}
                    </button>
                ))}
            </div>
            <button type="button" className="signout-button" onClick={onSignOut}>Sign Out</button>
        </>
    );
}

export default AccountSheet;
