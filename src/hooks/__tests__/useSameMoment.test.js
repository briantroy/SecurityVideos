import { renderHook, act } from '@testing-library/react';
import useSameMoment from '../useSameMoment';
import { getEvents } from '../../api';

vi.mock('../../api', () => ({ getEvents: vi.fn() }));

const at = (time) => new Date(time).getTime();
const clip = (camera, time, day, hour) => ({ object_key: camera, camera_name: camera, event_ts: at(time), capture_date: day, capture_hour: hour });
const asked = () => getEvents.mock.calls.map(([, options]) => [options.video_date, Boolean(options.older_than_ts)]);

describe('other cameras around the same moment', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getEvents.mockReset();
    getEvents.mockResolvedValue({ Items: [] });
  });
  afterEach(() => vi.useRealTimers());

  const look = async (event) => {
    const view = renderHook(({ group }) => useSameMoment(group), { initialProps: { group: event } });
    await act(async () => { vi.advanceTimersByTime(300); });
    return view;
  };

  test('asks about the day the cameras filed the clip under, not this device’s', async () => {
    // Filed on the 9th by a camera where it was still the 9th
    await look([clip('Porch', '2026-03-10T01:30:00', '2026-03-09', '22')]);

    expect(asked()).toEqual([['2026-03-09', true]]);
  });

  test('asks about the next day too in the last hour of one', async () => {
    getEvents
      .mockResolvedValueOnce({ Items: [clip('Door', '2026-03-09T23:58:00')] })
      .mockResolvedValueOnce({ Items: [clip('Gate', '2026-03-10T00:00:30')] });

    const { result } = await look([clip('Porch', '2026-03-09T23:59:00', '2026-03-09', '23')]);

    expect(asked()).toEqual([['2026-03-09', true], ['2026-03-10', false]]);
    expect(result.current.map(c => c.camera_name)).toEqual(['Door', 'Gate']);
  });

  test('keeps what it found while an event that gained a clip is looked into again', async () => {
    const porch = clip('Porch', '2026-03-09T12:00:00', '2026-03-09', '12');
    const door = clip('Door', '2026-03-09T12:00:30', '2026-03-09', '12');
    const gate = clip('Gate', '2026-03-09T12:00:50', '2026-03-09', '12');
    getEvents.mockResolvedValue({ Items: [door, gate] });
    const event = (clips) => Object.assign([...clips], { id: 3 });
    const { result, rerender } = await look(event([porch]));

    // Before the new answer: the camera that joined has left the list
    rerender({ group: event([porch, door]) });

    expect(result.current.map(c => c.camera_name)).toEqual(['Gate']);
  });
});
