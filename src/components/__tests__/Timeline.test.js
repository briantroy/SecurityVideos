import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Timeline from '../Timeline';
import { getEvents } from '../../api';

jest.mock('../../api', () => ({
  getEvents: jest.fn(),
  markVideoAsViewed: jest.fn(),
  markEventAsViewed: jest.fn(),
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
    const onStatus = jest.fn();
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
});
