import { useState, useEffect, useLayoutEffect, useRef } from 'react';

// Scrolled no further than this, new events are simply shown at the top
const AT_TOP_PX = 8;

// Events added above the part of the list being read do not move it. They are
// counted, and offered instead.
export default function useHeldPlace(listRef) {
    const [newCount, setNewCount] = useState(0);
    const anchorRef = useRef(null); // the row to hold still while they are added

    const scrollPanel = () => listRef.current?.closest('.timeline-panel');

    // Before events are added at the top: if the viewer is further down, note
    // where a row on screen is, so that it can be put back there
    const holdPlace = (added) => {
        const panel = scrollPanel();
        if (!panel || panel.scrollTop <= AT_TOP_PX) return;
        const top = panel.getBoundingClientRect().top;
        // The selected row can be stuck to an edge of the list, so hold another
        const cards = [...listRef.current.querySelectorAll('.event-card')];
        const onScreen = (card) => card.getBoundingClientRect().bottom > top;
        const row = cards.find(card => onScreen(card) && !card.classList.contains('selected')) || cards.find(onScreen);
        if (row) anchorRef.current = { row, top: row.getBoundingClientRect().top };
        setNewCount(count => count + added);
    };

    useLayoutEffect(() => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        anchorRef.current = null;
        const panel = scrollPanel();
        if (panel && anchor.row.isConnected) panel.scrollTop += anchor.row.getBoundingClientRect().top - anchor.top;
    });

    // Scrolling up to them does the same as pressing the button
    useEffect(() => {
        const panel = scrollPanel();
        if (!newCount || !panel) return undefined;
        const onScroll = () => {
            if (panel.scrollTop <= AT_TOP_PX) setNewCount(0);
        };
        panel.addEventListener('scroll', onScroll, { passive: true });
        return () => panel.removeEventListener('scroll', onScroll);
    }, [newCount]);

    const showNew = () => {
        setNewCount(0);
        const panel = scrollPanel();
        if (panel.scrollTo) panel.scrollTo({ top: 0, behavior: 'smooth' });
        else panel.scrollTop = 0;
    };

    return { newCount, holdPlace, showNew, clearNew: () => setNewCount(0) };
}
