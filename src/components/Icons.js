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
// Three bars when the battery is fine, one when it is low
export const BatteryIcon = ({ low, ...props }) => (
    <Icon {...props}>
        <rect x="2" y="7" width="17" height="10" rx="2" />
        <path d="M22 11v2" />
        <path d={low ? 'M6 10.5v3' : 'M6 10.5v3M10.5 10.5v3M15 10.5v3'} />
    </Icon>
);
export const SettingsIcon = (props) => (
    <Icon {...props}>
        <path d="M10.1 4.9L10.5 2.1L13.5 2.1L13.9 4.9L15.7 5.6L17.9 4L20 6.1L18.4 8.3L19.1 10.1L21.9 10.5L21.9 13.5L19.1 13.9L18.4 15.7L20 17.9L17.9 20L15.7 18.4L13.9 19.1L13.5 21.9L10.5 21.9L10.1 19.1L8.3 18.4L6.1 20L4 17.9L5.6 15.7L4.9 13.9L2.1 13.5L2.1 10.5L4.9 10.1L5.6 8.3L4 6.1L6.1 4L8.3 5.6z" />
        <circle cx="12" cy="12" r="3" />
    </Icon>
);
export const SunIcon = (props) => <Icon {...props}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" /></Icon>;
export const MoonIcon = (props) => <Icon {...props}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></Icon>;
// Half light, half dark: following the system
export const AutoThemeIcon = (props) => <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></Icon>;
