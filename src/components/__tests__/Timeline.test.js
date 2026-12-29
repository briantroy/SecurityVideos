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
function Harness() {
  const [selected, setSelected] = useState(null);
  return <Timeline scope="latest" selectedMedia={selected} setSelectedMedia={setSelected} user={null} navRef={nav} onBackToLive={() => {}} />;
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
});
