import React from 'react';

const Icon = ({ children, className, size = 24 }) => (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {children}
    </svg>
);

export const EventsIcon = (props) => <Icon {...props}><path d="M4 6h16M4 12h16M4 18h10" /></Icon>;
export const CameraIcon = (props) => <Icon {...props}><path d="M3 7h12v10H3zM15 11l6-3v8l-6-3" /></Icon>;
export const SearchIcon = (props) => <Icon {...props}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Icon>;
export const ClockIcon = (props) => <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></Icon>;
export const RefreshIcon = (props) => <Icon {...props}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></Icon>;
export const UpIcon = (props) => <Icon {...props}><path d="M6 15l6-6 6 6" /></Icon>;
export const DownIcon = (props) => <Icon {...props}><path d="M6 9l6 6 6-6" /></Icon>;
export const ShareIcon = (props) => <Icon {...props}><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1" /></Icon>;
// Three bars when the battery is fine, one when it is low
export const BatteryIcon = ({ low, ...props }) => (
    <Icon {...props}>
        <rect x="2" y="7" width="17" height="10" rx="2" />
        <path d="M22 11v2" />
        <path d={low ? 'M6 10.5v3' : 'M6 10.5v3M10.5 10.5v3M15 10.5v3'} />
    </Icon>
);
export const SunIcon = (props) => <Icon {...props}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" /></Icon>;
export const MoonIcon = (props) => <Icon {...props}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" /></Icon>;
// Half light, half dark: following the system
export const AutoThemeIcon = (props) => <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></Icon>;

// What was seen on a clip, small and solid so that they read on a picture
const Mark = ({ children, size = 12 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
        {children}
    </svg>
);

export const PersonIcon = (props) => <Mark {...props}><circle cx="12" cy="7" r="5" /><path d="M3 22c0-5 4-8 9-8s9 3 9 8z" /></Mark>;
export const VehicleIcon = (props) => <Mark {...props}><path d="M2 18v-6l3-7h14l3 7v6h-3v3h-3v-3H8v3H5v-3zM6 11h12l-1.5-4h-9z" /></Mark>;
export const AnimalIcon = (props) => (
    <Mark {...props}>
        <circle cx="4.5" cy="11" r="2.8" /><circle cx="9" cy="5.5" r="2.8" /><circle cx="15" cy="5.5" r="2.8" /><circle cx="19.5" cy="11" r="2.8" />
        <path d="M12 10c-4 0-8 7-5 10 2 2 3 0 5 0s3 2 5 0c3-3-1-10-5-10z" />
    </Mark>
);
export const ThingIcon = (props) => <Mark {...props}><path d="M12 2l9 5v10l-9 5-9-5V7z" /></Mark>;
