// How days and times are written around the app

const clock = (timestamp) => new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export const dayLabel = (timestamp) => {
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    const options = { weekday: 'short', month: 'short', day: 'numeric' };
    if (date.getFullYear() !== today.getFullYear()) options.year = 'numeric';
    return date.toLocaleDateString(undefined, options);
};

// "Today 2:14 PM"
export const dayAndTime = (timestamp) => {
    const day = dayLabel(timestamp);
    return `${day}${day === 'Today' || day === 'Yesterday' ? '' : ','} ${clock(timestamp)}`;
};

// "12 min ago" for the last hour, then the day and time
export const sinceLabel = (timestamp) => {
    const minutes = Math.floor((Date.now() - timestamp) / 60000);
    if (minutes < 1) return 'just now';
    return minutes < 60 ? `${minutes} min ago` : dayAndTime(timestamp);
};

// "10:24:02", to tell apart the clips of one event
export const clipTime = (timestamp) => new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(timestamp))
    .filter(part => part.type !== 'dayPeriod')
    .map(part => part.value)
    .join('')
    .trim();

export const clockTime = clock;
