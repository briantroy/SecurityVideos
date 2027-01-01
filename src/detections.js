// What the detector recorded on clips, and what the filter does with it.
//
// A clip's `objects` is a list of { label, score, frames, moved }. An empty list
// means the clip was looked at and nothing was there; no list at all means it
// was not looked at.

export const KINDS = [
    { id: 'person', name: 'People', detail: 'Anyone, moving or still' },
    { id: 'vehicle', name: 'Vehicles', detail: 'Car, truck, bicycle… that moved' },
    { id: 'animal', name: 'Animals', detail: 'Dog, cat, bird… that moved' },
    { id: 'other', name: 'Other things', short: 'Other', detail: 'Anything else that moved' },
];

const VEHICLES = ['bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat'];
const ANIMALS = ['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe'];

// Every name the detector can give. Searching is for one of these.
export const LABELS = [
    'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat',
    'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog',
    'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'backpack', 'umbrella',
    'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball', 'kite',
    'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket', 'bottle',
    'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich',
    'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch',
    'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote',
    'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book',
    'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush',
];

// The names to offer for what has been typed, matching the start of any word:
// those seen today first, people before the rest
export const suggestLabels = (typed, seen = []) => {
    const wanted = typed.trim().toLowerCase();
    const rank = (label) => (seen.includes(label) ? 0 : 2) + (label === 'person' ? 0 : 1);
    return LABELS
        .filter(label => label.startsWith(wanted) || label.split(' ').some(word => word.startsWith(wanted)))
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};

export const kindOf = (label) => {
    if (label === 'person') return 'person';
    if (VEHICLES.includes(label)) return 'vehicle';
    return ANIMALS.includes(label) ? 'animal' : 'other';
};

export const isChecked = (clip) => Array.isArray(clip.objects);

// A person always counts. Anything else only if it moved, which leaves out the
// parked car and the chair that are in every clip.
const counts = ({ label, moved }) => label === 'person' || moved !== false;

// What was seen in some clips, each thing named once, people first
export const labelsIn = (clips) => {
    const labels = [...new Set(clips.flatMap(clip => (isChecked(clip) ? clip.objects.filter(counts) : []).map(found => found.label)))];
    return labels.sort((a, b) => (b === 'person') - (a === 'person'));
};

export const title = (label) => label.charAt(0).toUpperCase() + label.slice(1);

export const isFiltering = (picks) => picks.length > 0;

// Whether an event holds something of a kind that was picked. A clip that was
// not looked at holds nothing that is known of.
export const matches = (clips, picks) => labelsIn(clips).some(label => picks.includes(kindOf(label)));

/**
 * What an event's row says, with different words for each way of having nothing.
 * @returns {{person: boolean, text: string, known: boolean}} - known: something
 * in it was seen, so the words name it
 */
export const describe = (clips) => {
    const checked = clips.filter(isChecked);
    if (!checked.length) return { person: false, text: 'Not checked', known: false };

    const labels = labelsIn(checked);
    const rest = labels.filter(label => label !== 'person').map(title).join(', ');
    let text = rest;
    if (!labels.length) text = checked.every(clip => !clip.objects.length) ? 'Nothing seen' : 'Nothing moving';
    const unchecked = clips.length - checked.length;
    if (unchecked) text = [text, `${unchecked} not checked`].filter(Boolean).join(' · ');

    return { person: labels.includes('person'), text, known: labels.length > 0 };
};

// The line that stands for a run of events with nothing picked in them
export const describeHidden = (events) => {
    const clips = events.flat();
    const labels = labelsIn(clips);
    const unchecked = events.filter(event => !event.every(isChecked)).length;
    const parts = [`${events.length} hidden`];
    if (clips.some(isChecked)) parts.push(labels.length ? labels.join(', ') : 'nothing moving');
    if (unchecked) parts.push(clips.some(isChecked) ? `${unchecked} not checked` : 'not checked');
    return parts.join(' · ');
};

// The words on the filter's button
export const filterLabel = (picks) => {
    const names = KINDS.filter(kind => picks.includes(kind.id)).map(kind => kind.short || kind.name);
    if (!names.length) return 'Filter';
    return names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0];
};

// A search through all history for things by name: { objects, moving }, where
// moving leaves out what stayed put. It is not kept: the app opens on what is new.
export const NO_FIND = { objects: [], moving: false };

export const isFinding = (find) => find.objects.length > 0;

// What was searched for that is on a clip
export const foundOn = (clip, { objects, moving }) => (clip.objects || [])
    .filter(found => objects.includes(found.label) && (!moving || found.moved !== false))
    .map(found => found.label);

export const holds = (clips, find) => clips.some(clip => foundOn(clip, find).length > 0);

export const findLabel = ({ objects }) => `${title(objects[0])}${objects.length > 1 ? ` +${objects.length - 1}` : ''}`;

/**
 * What an event's row says in a search: what was searched for, then the rest.
 * @returns {{hit: string, person: boolean, text: string}}
 */
export const describeFound = (clips, find) => {
    const got = [...new Set(clips.flatMap(clip => foundOn(clip, find)))];
    const still = got.length > 0 && !holds(clips, { ...find, moving: true });
    const others = labelsIn(clips).filter(label => !find.objects.includes(label));
    return {
        hit: got.map(title).join(', '),
        person: others.includes('person'),
        text: [still && 'not moving', ...others.filter(label => label !== 'person').map(title)].filter(Boolean).join(' · '),
    };
};

// The picks are remembered on each device
const PICKS_KEY = 'seen-filter';

export const savedPicks = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(PICKS_KEY) || '[]');
        return KINDS.map(kind => kind.id).filter(id => saved.includes(id));
    } catch {
        return [];
    }
};

export const savePicks = (picks) => {
    if (picks.length) localStorage.setItem(PICKS_KEY, JSON.stringify(picks));
    else localStorage.removeItem(PICKS_KEY);
};

/**
 * The list with each run of events that have nothing picked folded into a line.
 * @param {Array} rows - { key, group }, newest first
 * @param {object} opened - by event key, whether its line has been opened or closed
 * @param {string} [playingKey] - the event in the player, whose line starts open
 * @param {function} dayOf - a line does not reach from one day into another
 * @returns {Array} - { row, folded } for a row to show, { fold: { rows, open } } for a line
 */
export const foldRows = (rows, picks, opened, playingKey, dayOf) => {
    if (!isFiltering(picks)) return rows.map(row => ({ row }));

    const entries = [];
    let run = [];
    const endRun = () => {
        if (!run.length) return;
        const marks = run.map(row => opened[row.key]).filter(mark => mark !== undefined);
        const open = marks.length ? marks.includes(true) : run.some(row => row.key === playingKey);
        entries.push({ fold: { rows: run, open } });
        if (open) entries.push(...run.map(row => ({ row, folded: true })));
        run = [];
    };

    for (const row of rows) {
        if (matches(row.group, picks)) {
            endRun();
            entries.push({ row });
            continue;
        }
        if (run.length && dayOf(run[0].group) !== dayOf(row.group)) endRun();
        run.push(row);
    }
    endRun();
    return entries;
};
