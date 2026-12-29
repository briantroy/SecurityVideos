import React, { useEffect, useRef } from 'react';

// A panel over the page: from the bottom on a phone, centred on larger screens
function Sheet({ title, onClose, closeLabel = 'Done', className = '', children }) {
    const dialogRef = useRef(null);
    useEffect(() => {
        dialogRef.current.focus();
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
