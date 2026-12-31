import { useEffect, useRef } from 'react';

// Fetch the next page once the end of the list is this close to the screen
const LOAD_AHEAD_PX = 600;

// Infinite scroll. Measuring the marker under the list works whichever element
// is scrolling, and whether or not the last page added anything.
export default function useLoadAhead(markerRef, { lastKey, loading, error, hold, loadMore }) {
    const loadMoreRef = useRef(loadMore);
    loadMoreRef.current = loadMore;

    useEffect(() => {
        if (!lastKey || loading || error || hold) return undefined;
        const check = () => {
            const marker = markerRef.current;
            if (!marker || marker.offsetParent === null) return;
            if (marker.getBoundingClientRect().top < window.innerHeight + LOAD_AHEAD_PX) {
                loadMoreRef.current();
            }
        };
        check();
        document.addEventListener('scroll', check, { capture: true, passive: true });
        window.addEventListener('resize', check);
        return () => {
            document.removeEventListener('scroll', check, { capture: true });
            window.removeEventListener('resize', check);
        };
    }, [lastKey, loading, error, hold]);
}
