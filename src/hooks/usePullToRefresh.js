import { useState, useEffect, useRef } from 'react';

// How far the indicator has to open before letting go refreshes, and how far it goes
const ARMED_PX = 44;
const MAX_PX = 64;
// The finger travels twice as far as the indicator opens, so a pull is deliberate
const RESISTANCE = 2;
// Long enough to be seen when the answer comes at once
const SHOWN_AT_LEAST_MS = 600;

// Dragging down on a list that is already at its top asks for what is new.
// listRef: something inside the scrolling .timeline-panel
export default function usePullToRefresh(listRef, refresh, refreshing) {
    // How far the finger has opened the indicator
    const [pulled, setPulled] = useState(0);
    // When it was let go, while the check is showing
    const [since, setSince] = useState(null);
    const latest = useRef({});
    latest.current = { refresh, refreshing };

    useEffect(() => {
        const panel = listRef.current?.closest('.timeline-panel');
        if (!panel) return undefined;
        let from = null;
        let pulling = false;
        let distance = 0;
        const reset = () => {
            from = null;
            pulling = false;
            distance = 0;
            setPulled(0);
        };
        const onStart = (event) => {
            reset();
            if (event.touches.length !== 1 || panel.scrollTop > 0) return;
            from = { x: event.touches[0].clientX, y: event.touches[0].clientY };
        };
        const onMove = (event) => {
            if (!from) return;
            if (event.touches.length !== 1) {
                reset();
                return;
            }
            const dx = event.touches[0].clientX - from.x;
            const dy = event.touches[0].clientY - from.y;
            // The first movement says whether this is a pull or ordinary scrolling
            if (!pulling) {
                if (!dx && !dy) return;
                if (dy <= 0 || Math.abs(dx) > dy) {
                    from = null;
                    return;
                }
                pulling = true;
            }
            // Or the list would stretch, or scroll, under the finger
            if (event.cancelable) event.preventDefault();
            distance = Math.min(Math.max(dy / RESISTANCE, 0), MAX_PX);
            setPulled(distance);
        };
        const onEnd = () => {
            if (distance >= ARMED_PX) {
                setSince(Date.now());
                if (!latest.current.refreshing) latest.current.refresh();
            }
            reset();
        };
        panel.addEventListener('touchstart', onStart, { passive: true });
        panel.addEventListener('touchmove', onMove, { passive: false });
        panel.addEventListener('touchend', onEnd);
        panel.addEventListener('touchcancel', reset);
        return () => {
            panel.removeEventListener('touchstart', onStart);
            panel.removeEventListener('touchmove', onMove);
            panel.removeEventListener('touchend', onEnd);
            panel.removeEventListener('touchcancel', reset);
        };
    }, [listRef]);

    useEffect(() => {
        if (since === null || refreshing) return undefined;
        const timer = setTimeout(() => setSince(null), Math.max(0, SHOWN_AT_LEAST_MS - (Date.now() - since)));
        return () => clearTimeout(timer);
    }, [since, refreshing]);

    const pulling = pulled > 0;
    const checking = !pulling && since !== null;
    return { height: checking ? ARMED_PX : pulled, pulling, checking, armed: pulled >= ARMED_PX };
}
