import React, { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import MediaViewer from '../MediaViewer';
import Timeline from '../Timeline';
import { getEvents } from '../../api';

vi.mock('../../api', () => ({
  getEvents: vi.fn(),
  markVideoAsViewed: vi.fn(),
  markEventAsViewed: vi.fn(),
}));

const now = Date.now();
const clip = (number) => ({
  object_key: `video-${number}`,
  event_ts: now + number * 1000,
  camera_name: `Camera ${number}`,
  video_name: `video${number}.mp4`,
  uri: `https://example.com/video${number}.mp4`
});

const touch = (x, y) => ({ clientX: x, clientY: y });
const drag = (element, from, to) => {
  fireEvent.touchStart(element, { touches: [touch(...from)] });
  fireEvent.touchMove(element, { touches: [touch(...to)] });
  fireEvent.touchEnd(element, { touches: [], changedTouches: [touch(...to)] });
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

describe('Swiping the video', () => {
  const event = [clip(1), clip(2), clip(3)];
  const playing = (container) => container.querySelector('video').getAttribute('src').match(/video(\d)/)[1];
  const swipe = (container, from, to) => drag(container.querySelector('.media-container'), from, to);
  const left = (container) => swipe(container, [300, 100], [200, 110]);
  const right = (container) => swipe(container, [100, 100], [200, 90]);

  test('left goes on to the next clip and right goes back, stopping at the ends', () => {
    const { container } = render(<MediaViewer event={event} />);

    right(container);
    expect(playing(container)).toBe('1');
    left(container);
    expect(playing(container)).toBe('2');
    left(container);
    left(container);
    expect(playing(container)).toBe('3');
    right(container);
    expect(playing(container)).toBe('2');
  });

  test('ignores a tap, a short drag, a mostly vertical one and two fingers', () => {
    const { container } = render(<MediaViewer event={event} />);
    const picture = container.querySelector('.media-container');

    swipe(container, [300, 100], [300, 100]);
    swipe(container, [300, 100], [260, 100]);
    swipe(container, [300, 100], [230, 200]);
    fireEvent.touchStart(picture, { touches: [touch(300, 100), touch(100, 100)] });
    fireEvent.touchEnd(picture, { changedTouches: [touch(150, 100)] });
    expect(playing(container)).toBe('1');
  });

  test('leaves the scrubber alone once the controls are up', () => {
    const { container } = render(<MediaViewer event={event} />);
    const video = container.querySelector('video');
    Object.defineProperty(video, 'paused', { configurable: true, get: () => false });
    container.querySelector('.media-container').getBoundingClientRect = () => ({ bottom: 225 });
    fireEvent.click(video);
    expect(video).toHaveAttribute('controls');

    swipe(container, [300, 200], [100, 200]);
    expect(playing(container)).toBe('1');
    left(container);
    expect(playing(container)).toBe('2');
    // The next clip is bare again, so the whole picture swipes
    swipe(container, [300, 200], [100, 200]);
    expect(playing(container)).toBe('3');
  });
});

describe('Pulling the list down', () => {
  const items = [1, 2].map(n => ({ ...clip(n), event_ts: now - n * 600000 }));

  function Harness() {
    const [selected, setSelected] = useState(null);
    return (
      <div className="timeline-panel">
        <Timeline scope="latest" selectedMedia={selected} setSelectedMedia={setSelected} user={null} onBackToLive={() => {}} />
      </div>
    );
  }

  const load = async () => {
    getEvents.mockReset();
    getEvents.mockResolvedValue({ Items: items, LastEvaluatedKey: null });
    const rendered = render(<Harness />);
    await screen.findByText('Camera 2');
    await act(async () => {});
    getEvents.mockClear();
    return rendered.container.querySelector('.timeline-panel');
  };
  const askedForNewer = () => getEvents.mock.calls.filter(([, options]) => options.newer_than_ts);

  test('far enough, and letting go, asks for what is new', async () => {
    const panel = await load();
    getEvents.mockResolvedValue({ Items: [{ ...clip(9), event_ts: now }] });

    fireEvent.touchStart(panel, { touches: [touch(100, 100)] });
    fireEvent.touchMove(panel, { touches: [touch(100, 140)] });
    expect(screen.getByRole('status')).toHaveTextContent('Pull for new events');
    fireEvent.touchMove(panel, { touches: [touch(100, 220)] });
    expect(screen.getByRole('status')).toHaveTextContent('Release to check');
    expect(askedForNewer()).toHaveLength(0);

    await act(async () => {
      fireEvent.touchEnd(panel, { touches: [], changedTouches: [touch(100, 220)] });
    });
    // Today, and the day the cameras may already be in
    expect(askedForNewer()).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Checking for new events…');
    expect(screen.getByText('Camera 9')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
  });

  test('a short pull, a drag upward or sideways does not', async () => {
    const panel = await load();

    drag(panel, [100, 100], [100, 160]);
    drag(panel, [100, 300], [100, 100]);
    drag(panel, [100, 100], [300, 200]);
    expect(askedForNewer()).toHaveLength(0);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('does nothing further down the list', async () => {
    const panel = await load();
    panel.scrollTop = 40;

    drag(panel, [100, 100], [100, 300]);
    expect(askedForNewer()).toHaveLength(0);
  });
});
