// What the app can show: 'latest', 'filter:<group>', a camera name, or 'search:<ms>'

export const isSearch = (scope) => scope.startsWith('search:');

// The view a date search is looking into
export const baseScope = (scope) =>
    isSearch(scope) ? localStorage.getItem('lastNonSearchScope') || 'latest' : scope;

// Whether a camera belongs to a saved group, by the same rules as the server
export const groupHasCamera = ({ operator, value }, camera = '') => {
    if (operator === 'in') return value.includes(camera);
    if (operator === 'contains') return camera.includes(value);
    if (operator === 'not_contains') return !camera.includes(value);
    return true; // the server does not filter on a rule it does not know
};

export const scopeName = (scope) => {
    const base = baseScope(scope);
    if (base === 'latest') return 'All cameras';
    return base.startsWith('filter:') ? base.substring('filter:'.length) : base;
};

export const searchTime = (scope) => new Date(parseInt(scope.replace('search:', ''), 10));
