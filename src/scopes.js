// What the app can show: 'latest', 'filter:<group>', a camera name, or 'search:<ms>'

export const isSearch = (scope) => scope.startsWith('search:');

// The view a date search is looking into
export const baseScope = (scope) =>
    isSearch(scope) ? localStorage.getItem('lastNonSearchScope') || 'latest' : scope;

export const scopeName = (scope) => {
    const base = baseScope(scope);
    if (base === 'latest') return 'All cameras';
    return base.startsWith('filter:') ? base.substring('filter:'.length) : base;
};

export const searchTime = (scope) => new Date(parseInt(scope.replace('search:', ''), 10));
