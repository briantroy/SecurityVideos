import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Timeline from '../Timeline';
import { getEvents } from '../../api';

vi.mock('../../api', () => ({
  getEvents: vi.fn(),
  markVideoAsViewed: vi.fn(),
  markEventAsViewed: vi.fn(),
}));

const now = Date.now();
const video = (n, camera) => ({ object_key: `v${n}`, camera_name: camera, event_ts: now - n * 600000, video_name: `v${n}.mp4`, uri: `v${n}.mp4` });
const items = [video(1, 'One'), video(2, 'Two'), video(3, 'Three'), video(4, 'Four')];

const nav = { current: {} };
function Harness({ scope = 'latest' }) {
  const [selected, setSelected] = useState(null);
  return (
    <div className="timeline-panel">
      <Timeline scope={scope} selectedMedia={selected} setSelectedMedia={setSelected} user={null} navRef={nav} onBackToLive={() => {}} />
    </div>
  );
}

const rows = () => [...document.querySelectorAll('.event-card .camera-chip')].map(chip => chip.textContent);
const selectedRow = () => document.querySelector('.event-card.selected .camera-chip').textContent;

describe('Timeline', () => {
  beforeEach(() => {
    // Two and Three have been watched
    localStorage.clear();
    localStorage.setItem('viewedVideos', JSON.stringify(['v2', 'v3']));
    getEvents.mockResolvedValue({ Items: items, LastEvaluatedKey: null });
  });

  const load = async () => {
    render(<Harness />);
    await screen.findByText('Four');
    await React.act(async () => {});
  };
  const onlyUnwatched = () => fireEvent.click(screen.getByRole('button', { name: 'Not watched' }));

  test('can show only the events not watched', async () => {
    await load();
    onlyUnwatched();
    expect(rows()).toEqual(['One', 'Four']);

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(rows()).toEqual(['One', 'Two', 'Three', 'Four']);
  });

  test('keeps an event on screen once it is watched, and steps over hidden ones', async () => {
    await load();
    onlyUnwatched();

    fireEvent.click(screen.getByRole('button', { name: /Four/ }));
    expect(rows()).toEqual(['One', 'Four']);
    expect(selectedRow()).toBe('Four');

    React.act(() => nav.current.newer());
    expect(selectedRow()).toBe('One');
  });

  test('lets the header filter the list, and tells it what has been watched', async () => {
    const onStatus = vi.fn();
    render(<Timeline scope="latest" selectedMedia={null} setSelectedMedia={() => {}} navRef={nav} onStatus={onStatus} />);
    await screen.findByText('Four');
    await React.act(async () => {});

    React.act(() => nav.current.showOnlyUnwatched(true));

    expect(rows()).toEqual(['One', 'Four']);
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ onlyUnwatched: true, seenVideos: ['v2', 'v3'] }));
  });

  test('does not page through history by itself while filtering', async () => {
    getEvents.mockResolvedValue({ Items: items, LastEvaluatedKey: { event_ts: items[3].event_ts } });
    await load();
    onlyUnwatched();
    getEvents.mockClear();

    expect(screen.getByText('Checked the 4 events loaded.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load older events' }));
    expect(getEvents).toHaveBeenCalledTimes(1);
    await React.act(async () => {});
  });

  // jsdom has no layout, so say how far down the list is
  const scrolledTo = (scrollTop) => {
    const panel = document.querySelector('.timeline-panel');
    Object.defineProperty(panel, 'scrollTop', { configurable: true, writable: true, value: scrollTop });
    return panel;
  };
  const arrive = async (...videos) => {
    getEvents.mockResolvedValueOnce({ Items: videos, LastEvaluatedKey: null });
    await React.act(async () => { nav.current.refresh(); });
  };

  test('offers events that arrive while the viewer is further down', async () => {
    await load();
    const panel = scrolledTo(500);

    await arrive(video(-1, 'Five'));
    await arrive(video(-2, 'Six'));

    expect(rows()).toEqual(['Six', 'Five', 'One', 'Two', 'Three', 'Four']);
    fireEvent.click(screen.getByRole('button', { name: '↑ 2 new events' }));
    expect(panel.scrollTop).toBe(0);
    expect(screen.queryByRole('button', { name: /new event/ })).not.toBeInTheDocument();
  });

  test('drops the offer once the viewer scrolls to the top', async () => {
    await load();
    const panel = scrolledTo(500);
    await arrive(video(-1, 'Five'));
    expect(screen.getByRole('button', { name: '↑ 1 new event' })).toBeInTheDocument();

    panel.scrollTop = 0;
    fireEvent.scroll(panel);

    expect(screen.queryByRole('button', { name: /new event/ })).not.toBeInTheDocument();
  });

  test('just shows new events at the top of the list', async () => {
    await load();
    await arrive(video(-1, 'Five'));

    expect(rows()[0]).toBe('Five');
    expect(screen.queryByRole('button', { name: /new event/ })).not.toBeInTheDocument();
  });

  describe('watched history, which arrives after the list', () => {
    const user = { email: 'someone@example.com' };
    let answer; // hands over the watched history
    beforeEach(() => {
      localStorage.clear();
      const watched = new Promise(resolve => { answer = (value) => React.act(async () => resolve(value)); });
      getEvents.mockResolvedValue({ Items: items, LastEvaluatedKey: null, watched });
    });
    const complete = (viewedVideos) => ({ viewedEvents: [], viewedVideos, timestamp: '2026-01-01T00:00:00Z', isIncremental: false });
    const show = async () => {
      render(<Timeline scope="latest" selectedMedia={null} setSelectedMedia={() => {}} navRef={nav} user={user} />);
      await screen.findByText('Four');
    };

    test('the events show at once, and the marks fill in', async () => {
      await show();
      expect(rows()).toEqual(['One', 'Two', 'Three', 'Four']);
      React.act(() => nav.current.showOnlyUnwatched(true));
      expect(rows()).toEqual(['One', 'Two', 'Three', 'Four']);

      await answer(complete(['v2', 'v3']));

      // Including in the "Not watched" list, which was already showing them
      expect(rows()).toEqual(['One', 'Four']);
      expect(localStorage.getItem('viewedVideosTimestamp')).toBe('2026-01-01T00:00:00Z');
    });

    test('a video watched while waiting stays watched', async () => {
      localStorage.setItem('viewedVideos', JSON.stringify(['old']));
      await show();
      React.act(() => nav.current.markVideo(items[0]));

      await answer(complete(['v2']));

      // The complete answer replaced the old mark, and kept the new one
      expect(JSON.parse(localStorage.getItem('viewedVideos')).sort()).toEqual(['v1', 'v2']);
    });

    test('an answer that arrives after signing out is left alone', async () => {
      const { unmount } = render(<Timeline scope="latest" selectedMedia={null} setSelectedMedia={() => {}} navRef={nav} user={user} />);
      await screen.findByText('Four');
      unmount();

      await answer(complete(['v2']));

      expect(localStorage.getItem('viewedVideos')).toBeNull();
      expect(localStorage.getItem('viewedVideosTimestamp')).toBeNull();
    });
  });

  describe('checking for new events', () => {
    const at = (time) => new Date(time).getTime();
    const clip = (name, time, date) => ({ object_key: name, camera_name: name, event_ts: at(time), capture_date: date, video_name: `${name}.mp4`, uri: `${name}.mp4`, objects: [] });
    const late = clip('Late', '2026-03-09T23:50:00', '2026-03-09');
    const missed = clip('Missed', '2026-03-09T23:58:00', '2026-03-09');
    const after = clip('After', '2026-03-10T00:05:00', '2026-03-10');
    const answers = (...pages) => pages.forEach(Items => getEvents.mockResolvedValueOnce({ Items, LastEvaluatedKey: null }));
    const asked = () => getEvents.mock.calls.map(([, options]) => [options.video_date, options.newer_than_ts]);

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-03-09T23:55:00'));
      getEvents.mockReset();
    });
    afterEach(() => vi.useRealTimers());

    const open = async (...first) => {
      answers(first);
      render(<Harness />);
      await React.act(async () => {});
      getEvents.mockClear();
    };

    test('asks for every day since the newest video', async () => {
      await open(late);
      vi.setSystemTime(new Date('2026-03-10T00:10:00'));
      answers([missed], [after], []);

      await React.act(async () => { nav.current.refresh(); });

      // And the day after today, which the cameras may have reached
      expect(asked()).toEqual([['2026-03-09', late.event_ts], ['2026-03-10', late.event_ts], ['2026-03-11', late.event_ts]]);
      expect(rows()).toEqual(['After', 'Missed', 'Late']);
    });

    test('by itself, asks from the newest video it has by then', async () => {
      await open(late);
      answers([missed], [], []); // by then it is the next day, so three days are asked about
      await React.act(async () => { vi.advanceTimersByTime(300000); });
      expect(rows()).toEqual(['Missed', 'Late']);
      getEvents.mockClear();
      answers([], [], []);

      await React.act(async () => { vi.advanceTimersByTime(300000); });

      expect(asked()[0]).toEqual(['2026-03-09', missed.event_ts]);
    });
  });

  describe('in a group, where an event has several videos', () => {
    // Two cameras within a minute of each other make one event
    const event = [
      { ...video(1, 'Porch'), event_ts: now - 600000 },
      { ...video(2, 'Door'), event_ts: now - 620000 },
    ];
    const loadGroup = async (watched) => {
      localStorage.setItem('viewedVideos', JSON.stringify(watched));
      getEvents.mockResolvedValue({ Items: event, LastEvaluatedKey: null });
      render(<Harness scope="filter:Front" />);
      await screen.findByText('Porch');
      await React.act(async () => {});
    };

    test('it is not watched while any one of them is not', async () => {
      await loadGroup(['v2']);

      // Opening it is not enough: the player records each video as it is shown
      fireEvent.click(screen.getByRole('button', { name: /Porch/ }));
      onlyUnwatched();

      expect(document.querySelectorAll('.event-card')).toHaveLength(1);
      expect(document.querySelector('.event-card')).toHaveTextContent('Not watched');
    });

    test('it is watched once all of them are', async () => {
      await loadGroup(['v1', 'v2']);
      onlyUnwatched();

      expect(document.querySelectorAll('.event-card')).toHaveLength(0);
      expect(screen.getByText('Nothing unwatched')).toBeInTheDocument();
    });
  });

  describe('the cameras being in another time zone', () => {
    const at = (time) => new Date(time).getTime();
    const clip = (name, time) => ({ object_key: name, camera_name: name, event_ts: at(time), video_name: `${name}.mp4`, uri: `${name}.mp4` });
    const page = (...Items) => ({ Items, LastEvaluatedKey: null });
    const asked = () => getEvents.mock.calls.map(([, options]) => options);

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-03-09T22:30:00'));
      getEvents.mockReset();
    });
    afterEach(() => vi.useRealTimers());

    test('the list is read back from the day after this device’s', async () => {
      getEvents.mockResolvedValue(page());
      render(<Harness />);
      await React.act(async () => {});

      expect(asked()[0].video_date).toBe('2026-03-10');
    });

    test('a date search looks at the next day too, and shows nothing after the time', async () => {
      const search = at('2026-03-09T21:00:00');
      getEvents.mockImplementation(async (_, options) => (options.newer_than_ts
        ? page(clip('NextDay', '2026-03-09T20:59:00'), clip('TooLate', '2026-03-09T21:05:00'))
        : page(clip('Later', '2026-03-09T21:10:00'), clip('Earlier', '2026-03-09T20:00:00'))));

      render(<Harness scope={`search:${search}`} />);
      await React.act(async () => {});

      expect(asked().map(options => [options.video_date, options.older_than_ts])).toEqual(
        expect.arrayContaining([['2026-03-09', search], ['2026-03-10', undefined]]));
      expect(rows()).toEqual(['NextDay', 'Earlier']);
    });

    test('checking a date search in the past asks for nothing', async () => {
      getEvents.mockResolvedValue(page(clip('Earlier', '2026-03-09T20:00:00')));
      render(<Harness scope={`search:${at('2026-03-09T21:00:00')}`} />);
      await React.act(async () => {});
      getEvents.mockClear();

      await React.act(async () => { nav.current.refresh(); });

      expect(getEvents).not.toHaveBeenCalled();
    });
  });

  describe('an event that arrives in two answers', () => {
    const at = (seconds, camera) => ({ object_key: camera, camera_name: camera, event_ts: now - seconds * 1000, video_name: `${camera}.mp4`, uri: `${camera}.mp4` });
    const porch = at(600, 'Porch');
    const door = at(620, 'Door');
    const gate = at(580, 'Gate');
    const cards = () => [...document.querySelectorAll('.event-card')].map(card =>
      [...card.querySelectorAll('.camera-chip')].map(chip => chip.textContent));

    let player; // what the player has been given
    function Watching() {
      const [selected, setSelected] = useState(null);
      player = selected;
      return (
        <div className="timeline-panel">
          <Timeline scope="filter:Front" selectedMedia={selected} setSelectedMedia={setSelected} user={null} navRef={nav} />
        </div>
      );
    }

    beforeEach(() => {
      localStorage.clear();
      getEvents.mockReset();
    });

    test('is one event when a page ends in the middle of it', async () => {
      getEvents
        .mockResolvedValueOnce({ Items: [porch], LastEvaluatedKey: { event_ts: porch.event_ts } })
        .mockResolvedValueOnce({ Items: [door], LastEvaluatedKey: null });
      render(<Watching />);
      await screen.findByText('Porch');
      // jsdom has no layout to scroll, so the older page is asked for by button
      fireEvent.click(screen.getByRole('button', { name: 'Not watched' }));
      await React.act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load older events' })); });

      expect(cards()).toEqual([['Door', 'Porch']]);
    });

    test('reaches the player when a clip joins the event on screen', async () => {
      getEvents.mockResolvedValueOnce({ Items: [porch, door], LastEvaluatedKey: null });
      render(<Watching />);
      await screen.findByText('Porch');
      const first = player;

      getEvents.mockResolvedValue({ Items: [], LastEvaluatedKey: null });
      getEvents.mockResolvedValueOnce({ Items: [gate], LastEvaluatedKey: null });
      await React.act(async () => { nav.current.refresh(); });

      expect(cards()).toEqual([['Door', 'Porch', 'Gate']]);
      expect(document.querySelector('.event-card.selected')).not.toBeNull();
      expect(player.map(clip => clip.camera_name)).toEqual(['Door', 'Porch', 'Gate']);
      // The same event still, not another one picked
      expect(player.id).toBe(first.id);
      expect(player.autoplay).toBe(first.autoplay);
    });
  });

  describe('what was seen', () => {
    const found = (...labels) => labels.map(label => ({ label, score: 0.8, frames: 3, moved: true }));
    const seenOn = [
      { ...video(1, 'One'), objects: found('car') },
      { ...video(2, 'Two'), objects: found('person', 'dog') },
      video(3, 'Three'),
      { ...video(4, 'Four'), objects: found('person') },
    ];
    const page = (Items, key) => ({ Items, LastEvaluatedKey: key ? { event_ts: key } : null });
    const fold = () => [...document.querySelectorAll('.fold-row span:last-child')].map(line => line.textContent);

    let player; // what the player has been given
    let pick; // changes the picks
    function Filtering({ initial = ['person'] }) {
      const [selected, setSelected] = useState(null);
      const [picks, setPicks] = useState(initial);
      player = selected;
      pick = (next) => React.act(() => setPicks(next));
      return (
        <div className="timeline-panel">
          <Timeline scope="latest" selectedMedia={selected} setSelectedMedia={setSelected} user={null} navRef={nav} picks={picks} />
        </div>
      );
    }
    const show = async (props) => {
      render(<Filtering {...props} />);
      await React.act(async () => {});
    };

    beforeEach(() => {
      localStorage.clear();
      getEvents.mockReset();
      getEvents.mockResolvedValue(page(seenOn));
    });

    test('folds the events with nothing picked, and opens them on request', async () => {
      await show();
      expect(rows()).toEqual(['Two', 'Four']);
      expect(fold()).toEqual(['1 hidden · car', '1 hidden · not checked']);

      fireEvent.click(screen.getByRole('button', { name: /not checked/ }));
      expect(rows()).toEqual(['Two', 'Three', 'Four']);
    });

    test('opens on the newest match, and steps over what is folded', async () => {
      await show();
      expect(selectedRow()).toBe('Two');

      React.act(() => nav.current.older());
      expect(selectedRow()).toBe('Four');
    });

    test('keeps the event in the player in sight when the picks change', async () => {
      await show({ initial: [] });
      expect(selectedRow()).toBe('One');

      pick(['person']);
      expect(rows()).toEqual(['One', 'Two', 'Four']);
      expect(selectedRow()).toBe('One');
    });

    test('taking the filter off with nothing in the player puts the newest there', async () => {
      await show({ initial: ['animal'] });
      getEvents.mockResolvedValue(page([video(1, 'One')]));
      pick(['other']);
      expect(player).not.toBeNull();

      pick([]);
      expect(rows()).toEqual(['One', 'Two', 'Three', 'Four']);
    });

    test('shows nothing in the player while nothing matches', async () => {
      await show({ initial: ['vehicle', 'other'] });
      expect(selectedRow()).toBe('One');

      getEvents.mockResolvedValue(page([video(1, 'One')]));
      pick([]);
      expect(player).not.toBeNull();
    });

    test('picks up what the detector finds later, without reloading the video', async () => {
      getEvents.mockResolvedValue(page([video(1, 'One'), video(2, 'Two')]));
      await show({ initial: [] });
      const first = player;
      getEvents.mockClear();
      getEvents.mockResolvedValueOnce(page([
        { ...video(1, 'One'), uri: 'signed-again.mp4', objects: found('person') },
        { ...video(2, 'Two'), objects: [] },
      ]));

      await React.act(async () => { nav.current.refresh(); });

      // Asked from before the oldest clip still waiting to be looked at
      expect(getEvents.mock.calls[0][1].newer_than_ts).toBe(video(2, 'Two').event_ts - 1);
      expect(rows()).toEqual(['One', 'Two']);
      expect(player[0].objects).toEqual(found('person'));
      expect(player[0].uri).toBe('v1.mp4');
      expect(player.id).toBe(first.id);
    });

    // jsdom has no layout: say that the end of the list is on screen
    const withEndInSight = async (run) => {
      const spy = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
      try {
        await run();
      } finally {
        spy.mockRestore();
      }
    };

    test('looks again each minute while filtering, for clips just recorded', async () => {
      vi.useFakeTimers();
      try {
        const fresh = { ...video(0, 'Zero'), event_ts: Date.now() - 60000 };
        getEvents.mockResolvedValue(page([fresh]));
        await show();
        expect(rows()).toEqual([]);
        getEvents.mockClear();
        getEvents.mockResolvedValue(page([{ ...fresh, objects: found('person') }]));

        await React.act(async () => { vi.advanceTimersByTime(60000); });

        // Once for each day that may hold videos
        const asked = getEvents.mock.calls.length;
        expect(asked).toBeGreaterThan(0);
        expect(rows()).toEqual(['Zero']);
        expect(selectedRow()).toBe('Zero');

        // Nothing is waiting now
        await React.act(async () => { vi.advanceTimersByTime(60000); });
        expect(getEvents).toHaveBeenCalledTimes(asked);
      } finally {
        vi.useRealTimers();
      }
    });

    test('keeps reading back while there is nothing at all to show', () => withEndInSight(async () => {
      let n = 0;
      getEvents.mockImplementation(async () => {
        n += 1;
        if (n < 7) return page([], now - n * 1000);
        return page([{ ...video(20, 'Old'), objects: found('person') }]);
      });
      await show();
      for (let i = 0; i < 10; i += 1) await React.act(async () => {});

      expect(rows()).toEqual(['Old']);
    }));

    test('stops paging back by itself when page after page has nothing picked', () => withEndInSight(async () => {
      let n = 0;
      getEvents.mockImplementation(async () => {
        n += 1;
        return page([{ ...video(n + 10, `Cam${n}`), objects: [] }], now - n * 1000);
      });
      await show();
      for (let i = 0; i < 10; i += 1) await React.act(async () => {});

      expect(getEvents).toHaveBeenCalledTimes(4);
      expect(screen.getByText('No people in the 4 events loaded.')).toBeInTheDocument();
      expect(player).toBeNull();

      // Asking for more gets another few
      await React.act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Load older events' })); });
      for (let i = 0; i < 10; i += 1) await React.act(async () => {});
      expect(getEvents).toHaveBeenCalledTimes(8);
    }));
  });

  describe('searching all history', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const found = (label, moved = true) => [{ label, score: 0.8, frames: 3, moved }];
    const truck = { ...video(1, 'One'), objects: found('truck') };
    const parked = { ...video(2, 'Two'), objects: found('truck', false) };
    const answer = (Items, { next = null, backTo = now - 8 * DAY, checkedTo = backTo } = {}) => ({
      Items,
      LastEvaluatedKey: next,
      Searched: { objects: ['truck'], moving: false, back_to: backTo, checked_back_to: checkedTo },
    });
    const asked = () => getEvents.mock.calls.map(([, options]) => options);
    const hits = () => [...document.querySelectorAll('.event-card-found')].map(line => line.textContent);

    let player;
    function Searching() {
      const [selected, setSelected] = useState(null);
      const [find, setFind] = useState({ objects: ['truck'], moving: false });
      player = selected;
      return (
        <div className="timeline-panel">
          <Timeline scope="latest" selectedMedia={selected} setSelectedMedia={setSelected} user={null} navRef={nav}
            picks={['person']} find={find} onFindChange={setFind} />
        </div>
      );
    }
    const show = async () => {
      render(<Searching />);
      for (let i = 0; i < 4; i += 1) await React.act(async () => {});
    };

    beforeEach(() => {
      localStorage.clear();
      getEvents.mockReset();
      getEvents.mockResolvedValue(answer([truck, parked]));
    });

    test('lists what was found, whatever the filter would fold, and opens the newest', async () => {
      await show();

      expect(asked()).toEqual([expect.objectContaining({ objects: 'truck', num_results: 50 })]);
      expect(asked()[0].moving).toBeUndefined();
      expect(rows()).toEqual(['One', 'Two']);
      expect(hits()).toEqual(['Truck', 'Trucknot moving']);
      expect(document.querySelector('.fold-row')).toBeNull();
      expect(selectedRow()).toBe('One');
      expect(player.start).toBe('v1');
      expect(screen.getByText('2 events · searched back to', { exact: false })).toBeInTheDocument();
      expect(screen.getByText('That is everything.')).toBeInTheDocument();
    });

    test('asks for moving things only, and again without the search once it is dropped', async () => {
      await show();
      getEvents.mockClear();
      getEvents.mockResolvedValue(answer([truck]));

      await React.act(async () => { fireEvent.click(screen.getByRole('radio', { name: 'Moving only' })); });
      expect(asked()[0]).toEqual(expect.objectContaining({ objects: 'truck', moving: 1 }));
      expect(rows()).toEqual(['One']);

      getEvents.mockClear();
      getEvents.mockResolvedValue({ Items: items, LastEvaluatedKey: null });
      await React.act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop searching for truck' })); });
      expect(asked()[0].objects).toBeUndefined();
      expect(document.querySelector('.find-bar')).toBeNull();
    });

    test('goes on by itself for about a week, then waits to be asked', async () => {
      const first = { capture_date: '2026-01-02', event_ts: 222 };
      const second = { capture_date: '2026-01-01', event_ts: 111 };
      getEvents
        .mockResolvedValueOnce(answer([], { next: first, backTo: now - DAY }))
        .mockResolvedValueOnce(answer([truck], { next: second, backTo: now - 8 * DAY }));
      await show();

      expect(asked()).toHaveLength(2);
      expect(asked()[1]).toEqual(expect.objectContaining({ objects: 'truck', older_than_ts: 222, video_date: '2026-01-02' }));
      expect(rows()).toEqual(['One']);

      getEvents.mockResolvedValueOnce(answer([parked], { backTo: now - 20 * DAY }));
      await React.act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Search further back' })); });

      expect(asked()[2]).toEqual(expect.objectContaining({ older_than_ts: 111, video_date: '2026-01-01' }));
      expect(rows()).toEqual(['One', 'Two']);
      expect(screen.queryByRole('button', { name: 'Search further back' })).toBeNull();
    });

    test('says so when what it looked through had not been checked', async () => {
      getEvents.mockResolvedValue(answer([], { backTo: now - 30 * DAY, checkedTo: now - DAY }));
      await show();
      expect(screen.getByText('No truck found back to', { exact: false })).toBeInTheDocument();
      expect(screen.getByText('Clips from before yesterday were never checked.')).toBeInTheDocument();
    });

    test('says when the server cannot search, and lists nothing', async () => {
      getEvents.mockResolvedValue({ Items: items, LastEvaluatedKey: null });
      await show();
      expect(screen.getByRole('alert')).toHaveTextContent('The server can’t search by object yet.');
      expect(rows()).toEqual([]);
    });

    test('is not added to while it is on screen', async () => {
      vi.useFakeTimers();
      try {
        await show();
        getEvents.mockClear();
        await React.act(async () => { vi.advanceTimersByTime(11 * 60 * 1000); });
        expect(getEvents).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
