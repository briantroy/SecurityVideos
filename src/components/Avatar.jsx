import React from 'react';

const initials = (name = '') =>
    name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('') || '?';

function Avatar({ user }) {
    return user?.picture
        ? <img className="avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
        : <span className="avatar" aria-hidden="true">{initials(user?.name)}</span>;
}

export default Avatar;
