import { useEffect, useRef } from 'react';

// Keyboard control of the player. actions maps a key to a function; a key with
// no function keeps its usual behaviour.
export default function usePlayerKeys(enabled, actions) {
    const actionsRef = useRef(actions);
    actionsRef.current = actions;

    useEffect(() => {
        if (!enabled) return undefined;

        const onKeyDown = (event) => {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            const target = event.target;
            // Not while typing, or with something open over the page
            if (target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
            if (document.querySelector('[role="dialog"], [role="alertdialog"], .modal-overlay')) return;

            const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
            if (key === ' ') {
                // The video and ordinary buttons already use Space themselves.
                // On an event row it plays or pauses; Enter still opens it.
                if (event.repeat || target.tagName === 'VIDEO') return;
                if (target.closest?.('button, a') && !target.closest('.event-card')) return;
            }
            const action = actionsRef.current[key];
            if (!action) return;
            event.preventDefault();
            action();
        };
        // Some browsers click a button when Space is released
        const onKeyUp = (event) => {
            if (event.key === ' ' && event.target.closest?.('.event-card')) event.preventDefault();
        };

        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('keyup', onKeyUp);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('keyup', onKeyUp);
        };
    }, [enabled]);
}
