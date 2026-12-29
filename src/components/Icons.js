import React from 'react';

const Icon = ({ children, className, size = 24 }) => (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {children}
    </svg>
);

export const EventsIcon = (props) => <Icon {...props}><path d="M4 6h16M4 12h16M4 18h10" /></Icon>;
export const CameraIcon = (props) => <Icon {...props}><path d="M3 7h12v10H3zM15 11l6-3v8l-6-3" /></Icon>;
export const ClockIcon = (props) => <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></Icon>;
export const RefreshIcon = (props) => <Icon {...props}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></Icon>;
export const UpIcon = (props) => <Icon {...props}><path d="M6 15l6-6 6 6" /></Icon>;
export const DownIcon = (props) => <Icon {...props}><path d="M6 9l6 6 6-6" /></Icon>;
