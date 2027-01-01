import {
    describe as say, describeFound, describeHidden, filterLabel, findLabel, foldRows, foundOn, holds, kindOf,
    LABELS, labelsIn, matches, savedPicks, savePicks, suggestLabels,
} from '../detections';

const seen = (label, moved = true) => ({ label, score: 0.8, frames: 3, moved });
const clip = (...objects) => ({ objects });
const unchecked = {};

describe('what was seen', () => {
  test('a person counts whether or not they moved, anything else only if it did', () => {
    expect(labelsIn([clip(seen('car', false), seen('person', false), seen('dog'))])).toEqual(['person', 'dog']);
  });

  test('sorts everything the detector can name into four kinds', () => {
    expect(['person', 'motorcycle', 'bear', 'fire hydrant'].map(kindOf)).toEqual(['person', 'vehicle', 'animal', 'other']);
  });

  test('has different words for each way of having nothing', () => {
    expect(say([unchecked]).text).toBe('Not checked');
    expect(say([clip()]).text).toBe('Nothing seen');
    expect(say([clip(seen('car', false))]).text).toBe('Nothing moving');
  });

  test('names what was seen, the person apart', () => {
    expect(say([clip(seen('car'), seen('truck'))])).toEqual({ person: false, text: 'Car, Truck', known: true });
    expect(say([clip(seen('car'), seen('person')), clip(seen('dog'))])).toEqual({ person: true, text: 'Car, Dog', known: true });
    expect(say([clip(seen('person'))])).toEqual({ person: true, text: '', known: true });
  });

  test('says how many clips of an event were not looked at', () => {
    expect(say([clip(seen('dog')), unchecked]).text).toBe('Dog · 1 not checked');
    expect(say([clip(), unchecked]).text).toBe('Nothing seen · 1 not checked');
  });

  test('matches only what is known to be there', () => {
    expect(matches([clip(seen('dog'))], ['animal'])).toBe(true);
    expect(matches([clip(seen('dog'))], ['person', 'vehicle'])).toBe(false);
    expect(matches([clip(seen('car', false))], ['vehicle'])).toBe(false);
    expect(matches([unchecked], ['person', 'vehicle', 'animal', 'other'])).toBe(false);
  });

  test('says what is folded away', () => {
    expect(describeHidden([[clip(seen('car'))], [clip(seen('truck'), seen('dog'))], [unchecked], [clip()]]))
      .toBe('4 hidden · car, truck, dog · 1 not checked');
    expect(describeHidden([[unchecked]])).toBe('1 hidden · not checked');
    expect(describeHidden([[clip(seen('car', false))]])).toBe('1 hidden · nothing moving');
  });

  test('names the picks on the button', () => {
    expect(filterLabel([])).toBe('Filter');
    expect(filterLabel(['person'])).toBe('People');
    expect(filterLabel(['person', 'animal'])).toBe('People +1');
    expect(filterLabel(['other'])).toBe('Other');
  });

  test('remembers the picks, and ignores what it does not know', () => {
    localStorage.clear();
    expect(savedPicks()).toEqual([]);
    savePicks(['person', 'animal']);
    expect(savedPicks()).toEqual(['person', 'animal']);
    localStorage.setItem('seen-filter', '["ghost","animal"]');
    expect(savedPicks()).toEqual(['animal']);
    localStorage.setItem('seen-filter', 'not json');
    expect(savedPicks()).toEqual([]);
  });
});

describe('folding the list', () => {
  const row = (key, day, ...objects) => ({ key, group: [{ day, objects }] });
  const dayOf = (group) => group[0].day;
  const rows = [
    row('a', 'Today', seen('car')),
    row('b', 'Today'),
    row('c', 'Today', seen('person')),
    row('d', 'Today'),
    row('e', 'Yesterday'),
  ];
  const shape = (entries) => entries.map(entry => (entry.fold ? entry.fold.rows.map(item => item.key).join('') : entry.row.key));

  test('leaves the list alone with nothing picked', () => {
    expect(shape(foldRows(rows, [], {}, undefined, dayOf))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  test('folds runs of the rest, within a day', () => {
    const entries = foldRows(rows, ['person'], {}, undefined, dayOf);
    expect(shape(entries)).toEqual(['ab', 'c', 'd', 'e']);
    expect(entries.map(entry => Boolean(entry.fold))).toEqual([true, false, true, true]);
  });

  test('opens the line holding the event in the player, until closed', () => {
    expect(shape(foldRows(rows, ['person'], {}, 'b', dayOf))).toEqual(['ab', 'a', 'b', 'c', 'd', 'e']);
    expect(shape(foldRows(rows, ['person'], { a: false, b: false }, 'b', dayOf))).toEqual(['ab', 'c', 'd', 'e']);
  });
});

describe('searching for an object', () => {
    const truck = { objects: ['truck'], moving: false };
    const movingTruck = { objects: ['truck'], moving: true };

    test('knows the detector’s eighty names', () => {
        expect(new Set(LABELS).size).toBe(80);
    });

    test('offers what matches the start of any word, what was seen today first', () => {
        expect(suggestLabels('tr', ['truck'])).toEqual(['truck', 'traffic light', 'train']);
        expect(suggestLabels(' Dog ')).toEqual(['dog', 'hot dog']);
        expect(suggestLabels('deer')).toEqual([]);
        expect(suggestLabels('', ['car', 'person']).slice(0, 3)).toEqual(['person', 'car', 'airplane']);
    });

    test('counts a thing that stayed put unless only moving ones are wanted', () => {
        const parked = clip(seen('truck', false), seen('car'));
        expect(foundOn(parked, truck)).toEqual(['truck']);
        expect(foundOn(parked, movingTruck)).toEqual([]);
        expect(holds([unchecked, parked], truck)).toBe(true);
        expect(holds([unchecked], truck)).toBe(false);
    });

    test('names what was searched for, then the rest', () => {
        expect(describeFound([clip(seen('truck'), seen('car')), clip(seen('person'))], truck))
            .toEqual({ hit: 'Truck', person: true, text: 'Car' });
        expect(describeFound([clip(seen('truck', false))], truck)).toEqual({ hit: 'Truck', person: false, text: 'not moving' });
        // a person searched for is not named twice
        expect(describeFound([clip(seen('person'))], { objects: ['person'], moving: false }))
            .toEqual({ hit: 'Person', person: false, text: '' });
    });

    test('says on the button what is searched for', () => {
        expect(findLabel(truck)).toBe('Truck');
        expect(findLabel({ objects: ['traffic light', 'dog'] })).toBe('Traffic light +1');
    });
});
