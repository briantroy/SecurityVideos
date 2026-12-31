import { daysToCheck, eventsSince } from '../newEvents';
import { getEvents } from '../api';

vi.mock('../api', () => ({ getEvents: vi.fn() }));

const at = (time) => new Date(time).getTime();

describe('the days to check for new videos', () => {
  const now = at('2026-03-10T09:00:00');

  // Tomorrow is always last, as the cameras may already be there
  test.each([
    ['today and tomorrow, when the newest video is from today', '2026-03-10', '2026-03-10T08:55:00', ['2026-03-10', '2026-03-11']],
    ['from yesterday after midnight', '2026-03-09', '2026-03-10T08:55:00', ['2026-03-09', '2026-03-10', '2026-03-11']],
    ['no further back than the last check needs, on a quiet view', '2026-02-20', '2026-03-10T08:55:00', ['2026-03-09', '2026-03-10', '2026-03-11']],
    ['every day since the last check', '2026-03-07', '2026-03-08T12:00:00', ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10', '2026-03-11']],
    ['from the cameras’ day, when theirs is ahead of this device', '2026-03-11', '2026-03-10T08:55:00', ['2026-03-11']],
  ])('%s', (_, day, checked, days) => {
    expect(daysToCheck({ day, checkedAt: at(checked) }, now)).toEqual(days);
  });

  test('gives up when too far behind', () => {
    expect(daysToCheck({ day: '2026-02-01', checkedAt: at('2026-02-01T09:00:00') }, now)).toBeNull();
  });
});

describe('asking for new videos', () => {
  const page = (times, next) => ({ Items: times.map(event_ts => ({ event_ts })), LastEvaluatedKey: next ? { event_ts: next } : null });

  beforeEach(() => getEvents.mockReset());

  test('follows the pages of each day, and gives the newest first', async () => {
    getEvents
      .mockResolvedValueOnce({ ...page([110, 120], 120), watched: 'history' })
      .mockResolvedValueOnce(page([130]))
      .mockResolvedValueOnce(page([140]));

    const { items, watched } = await eventsSince('filter:Outside', 100, ['2026-03-09', '2026-03-10'], 'someone');

    expect(items.map(item => item.event_ts)).toEqual([140, 130, 120, 110]);
    expect(watched).toBe('history');
    expect(getEvents.mock.calls.map(([, options, user]) => [options.video_date, options.newer_than_ts, user])).toEqual([
      ['2026-03-09', 100, 'someone'],
      ['2026-03-09', 120, null],
      ['2026-03-10', 100, null],
    ]);
  });

  test('asks for one camera without a day', async () => {
    getEvents.mockResolvedValue(page([]));

    await eventsSince('Porch', 100, [null], null);

    expect(getEvents).toHaveBeenCalledWith('Porch', { num_results: 50, newer_than_ts: 100 }, null);
  });

  test('says when there is too much to add piece by piece', async () => {
    let time = 100;
    getEvents.mockImplementation(async () => page([time += 1], time));

    const { items } = await eventsSince('latest', 100, ['2026-03-10'], null);

    expect(items).toBeNull();
    expect(getEvents).toHaveBeenCalledTimes(10);
  });
});
