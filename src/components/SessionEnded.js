import React from 'react';

// The one message for a session that has run out, whatever request found it
function SessionEnded({ onSignIn }) {
    return (
        <div className="session-backdrop">
            <div className="session-card" role="alertdialog" aria-modal="true" aria-labelledby="session-ended">
                <p id="session-ended">Your session ended.</p>
                <button type="button" className="retry-button" autoFocus onClick={onSignIn}>Sign in</button>
            </div>
        </div>
    );
}

export default SessionEnded;
