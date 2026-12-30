import { useState, useEffect } from 'react';

const matches = (query) => Boolean(window.matchMedia?.(query)?.matches);

// Whether a CSS media query applies, kept up to date
export default function useMediaQuery(query) {
    const [result, setResult] = useState(() => matches(query));

    useEffect(() => {
        const list = window.matchMedia?.(query);
        if (!list) return undefined;
        const update = () => setResult(list.matches);
        update();
        list.addEventListener('change', update);
        return () => list.removeEventListener('change', update);
    }, [query]);

    return result;
}
