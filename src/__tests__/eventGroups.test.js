import { groupClips, rowKey } from '../eventGroups';

const clip = (object_key, seconds, arrival = 0) => ({ object_key, event_ts: seconds * 1000, arrival });
const keys = (events) => events.map(event => event.map(c => c.object_key));

describe('grouping clips into events', () => {
  const clips = [clip('d', 500), clip('c', 150), clip('b', 100), clip('a', 40)];

  test('joins clips within a minute of the one before, oldest first', () => {
    expect(keys(groupClips(clips, true))).toEqual([['d'], ['a', 'b', 'c']]);
  });

  test('keeps every clip apart where events are not grouped', () => {
    expect(keys(groupClips(clips, false))).toEqual([['d'], ['c'], ['b'], ['a']]);
  });

  test('names a row the same after older and newer clips join its event', () => {
    const first = [clip('b', 100), clip('c', 90)];
    const [before] = groupClips(first, true);
    const [after] = groupClips([clip('z', 130, 2), ...first, clip('a', 40, 1)], true);

    expect(after).toHaveLength(4);
    expect(rowKey(after)).toBe(rowKey(before));
  });
});
