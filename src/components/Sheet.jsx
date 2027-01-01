import React, { useEffect, useLayoutEffect, useRef } from 'react';

// Screens with room to hang a panel from a button
const ROOMY_QUERY = '(min-width: 700px) and (min-height: 500px)';
const GAP = 8;

// A panel over the page: from the bottom on a phone, centred on larger screens,
// where one given an anchor hangs from it
function Sheet({ title, onClose, closeLabel = 'Done', className = '', anchor, children }) {
    const dialogRef = useRef(null);
    // Below the anchor if it fits there, otherwise above
    useLayoutEffect(() => {
        if (!anchor) return undefined;
        const dialog = dialogRef.current;
        const place = () => {
            const roomy = Boolean(window.matchMedia?.(ROOMY_QUERY)?.matches);
            dialog.parentElement.classList.toggle('anchored', roomy);
            const style = dialog.style;
            style.top = style.bottom = style.right = style.maxHeight = '';
            if (!roomy) return;
            const from = anchor.getBoundingClientRect();
            const below = window.innerHeight - from.bottom - GAP * 2;
            const above = from.top - GAP * 2;
            const downwards = dialog.scrollHeight <= below || below >= above;
            style.right = `${Math.max(GAP, window.innerWidth - from.right)}px`;
            if (downwards) style.top = `${from.bottom + GAP}px`;
            else style.bottom = `${window.innerHeight - from.top + GAP}px`;
            style.maxHeight = `${downwards ? below : above}px`;
        };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [anchor]);
    // Unless something inside has taken the focus, as a box to type in does
    useEffect(() => {
        if (!dialogRef.current.contains(document.activeElement)) dialogRef.current.focus();
    }, []);

    useEffect(() => {
        const onKey = (event) => {
            if (event.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="sheet-backdrop" onClick={onClose}>
            <div className={`sheet ${className}`.trim()} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
                <div className="sheet-header">
                    <h2>{title}</h2>
                    <button type="button" className="text-button" onClick={onClose}>{closeLabel}</button>
                </div>
                {children}
            </div>
        </div>
    );
}

export default Sheet;
