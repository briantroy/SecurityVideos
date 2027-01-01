import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MediaViewer from '../MediaViewer';

const mockEventGroup = [
  {
    object_key: 'video-1',
    event_ts: Date.now(),
    camera_name: 'Front Door',
    video_name: 'video1.mp4',
    uri: 'https://example.com/video1.mp4'
  },
  {
    object_key: 'video-2',
    event_ts: Date.now() + 1000,
    camera_name: 'Back Yard',
    video_name: 'video2.mp4',
    uri: 'https://example.com/video2.mp4'
  }
];

const mockImageEvent = [{
  object_key: 'image-1',
  event_ts: Date.now(),
  camera_name: 'Side Gate',
  uri: 'https://example.com/image1.jpg'
}];

describe('MediaViewer', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    // jsdom cannot play media
    vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });

  const playing = (container) => container.querySelector('video').getAttribute('src');
  const tile = (name) => screen.getByRole('button', { name });
  const tiles = (root) => [...root.querySelectorAll('.strip-clip .strip-name')].map(name => name.textContent);
  const otherCamera = {
    object_key: 'video-9',
    event_ts: Date.now() + 5000,
    camera_name: 'Driveway',
    video_name: 'video9.mp4',
    uri: 'https://example.com/video9.mp4'
  };

  test('renders nothing when no event group provided', () => {
    const { container } = render(<MediaViewer event={null} />);
    expect(container.firstChild).toBeNull();
  });

  test('renders nothing when empty event group provided', () => {
    const { container } = render(<MediaViewer event={[]} />);
    expect(container.firstChild).toBeNull();
  });

  test('displays video player for video events', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);

    const video = container.querySelector('video');
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute('src', 'https://example.com/video1.mp4');
  });

  test('displays image for non-video events', () => {
    render(<MediaViewer event={mockImageEvent} />);

    const image = screen.getByAltText('Event from Side Gate');
    expect(image).toBeInTheDocument();
    expect(image).toHaveAttribute('src', 'https://example.com/image1.jpg');
  });

  test('shows the clips of the event under the video, saying how many', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);

    expect(screen.getByRole('heading', { name: 'This event · 2 clips' })).toBeInTheDocument();
    expect(tiles(container)).toEqual(['Front Door', 'Back Yard']);
    expect(tile(/^Clip 1 of 2: Front Door at /)).toHaveAttribute('aria-pressed', 'true');
    expect(tile(/^Clip 2 of 2: Back Yard at /)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: /Newer|Older/ })).not.toBeInTheDocument();
  });

  test('has the clip even for an event of one', () => {
    const { container } = render(<MediaViewer event={[mockEventGroup[0]]} />);

    expect(screen.getByRole('heading', { name: 'This event · 1 clip' })).toBeInTheDocument();
    expect(tiles(container)).toEqual(['Front Door']);
  });

  test('plays the clip that is picked, and ticks the watched ones', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} seenVideos={['video-1']} />);
    expect(tile(/^Clip 1 of 2: .*, watched$/)).toBeInTheDocument();

    fireEvent.click(tile(/^Clip 2 of 2: Back Yard/));

    expect(playing(container)).toBe('https://example.com/video2.mp4');
    expect(tile(/^Clip 2 of 2: Back Yard/)).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelectorAll('.strip-seen')).toHaveLength(1);
  });

  test('goes on with the same video when clips join the event', () => {
    vi.useFakeTimers();
    const event = (clips) => Object.assign([...clips], { id: 7, autoplay: true });
    const earlier = { ...otherCamera, object_key: 'video-0', camera_name: 'Porch', uri: 'https://example.com/video0.mp4' };
    const { container, rerender } = render(<MediaViewer event={event(mockEventGroup)} />);
    const video = container.querySelector('video');
    React.act(() => { vi.advanceTimersByTime(200); });
    window.HTMLMediaElement.prototype.play.mockClear();

    rerender(<MediaViewer event={event([earlier, ...mockEventGroup])} />);
    React.act(() => { vi.advanceTimersByTime(200); });

    expect(container.querySelector('video')).toBe(video);
    expect(playing(container)).toBe('https://example.com/video1.mp4');
    expect(tiles(container.querySelector('.clip-strip'))).toEqual(['Porch', 'Front Door', 'Back Yard']);
    // Nor is a video that was paused started again
    expect(window.HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  test('a new event starts at its first clip', () => {
    const { container, rerender } = render(<MediaViewer event={mockEventGroup} />);
    fireEvent.click(tile(/^Clip 2 of 2: Back Yard/));

    rerender(<MediaViewer event={[...mockEventGroup]} />);

    expect(playing(container)).toBe('https://example.com/video1.mp4');
  });

  test('moves to the next clip of the event, but not on to other cameras', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} related={[otherCamera]} />);

    fireEvent.ended(container.querySelector('video'));
    expect(playing(container)).toBe('https://example.com/video2.mp4');
    fireEvent.ended(container.querySelector('video'));
    expect(playing(container)).toBe('https://example.com/video2.mp4');
  });

  test('plays another camera from the same moment without marking the event watched', () => {
    const onPlay = vi.fn();
    const onRelatedPlay = vi.fn();
    const markVideoAsViewed = vi.fn();
    const group = [mockEventGroup[0]];
    Object.assign(group, { onPlay, markVideoAsViewed });
    const { container } = render(<MediaViewer event={group} related={[otherCamera]} beside nearbyOpen onRelatedPlay={onRelatedPlay} />);
    markVideoAsViewed.mockClear();

    fireEvent.click(tile(/^Driveway at /));
    fireEvent.play(container.querySelector('video'));

    expect(playing(container)).toBe(otherCamera.uri);
    expect(onRelatedPlay).toHaveBeenCalledWith(otherCamera);
    expect(onPlay).not.toHaveBeenCalled();
    expect(markVideoAsViewed).not.toHaveBeenCalled();
  });

  test('is controlled from the keyboard', () => {
    const onNewer = vi.fn();
    const onOlder = vi.fn();
    const { container } = render(<MediaViewer event={mockEventGroup} onNewer={onNewer} onOlder={onOlder} />);

    fireEvent.keyDown(document.body, { key: 'ArrowUp' });
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    fireEvent.keyDown(document.body, { key: ' ' });
    fireEvent.keyDown(document.body, { key: ']' });

    expect(onNewer).toHaveBeenCalledTimes(1);
    expect(onOlder).toHaveBeenCalledTimes(1);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(playing(container)).toBe('https://example.com/video2.mp4');
  });

  test('leaves the keyboard alone while typing or when something covers the player', () => {
    const onOlder = vi.fn();
    const { rerender } = render(<><input aria-label="Name" /><MediaViewer event={mockEventGroup} onOlder={onOlder} /></>);
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'ArrowDown' });
    rerender(<><input aria-label="Name" /><MediaViewer event={mockEventGroup} onOlder={onOlder} keysEnabled={false} /></>);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    rerender(<><div role="dialog" /><MediaViewer event={mockEventGroup} onOlder={onOlder} /></>);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });

    expect(onOlder).not.toHaveBeenCalled();
  });

  test('reports the clip that is played', () => {
    const onPlay = vi.fn();
    const group = [...mockEventGroup];
    group.onPlay = onPlay;
    const { container } = render(<MediaViewer event={group} />);

    fireEvent.play(container.querySelector('video'));

    expect(onPlay).toHaveBeenCalledWith(mockEventGroup[0]);
  });

  test('calls markVideoAsViewed when provided', () => {
    const markVideoAsViewed = vi.fn();
    const eventGroupWithCallback = [...mockEventGroup];
    eventGroupWithCallback.markVideoAsViewed = markVideoAsViewed;

    render(<MediaViewer event={eventGroupWithCallback} />);

    expect(markVideoAsViewed).toHaveBeenCalledWith('video-1', new Date(mockEventGroup[0].event_ts).toISOString());
  });

  test('applies autoplay when specified', () => {
    const eventGroupWithAutoplay = [...mockEventGroup];
    eventGroupWithAutoplay.autoplay = true;

    const { container } = render(<MediaViewer event={eventGroupWithAutoplay} />);

    const video = container.querySelector('video');
    expect(video).toHaveAttribute('autoPlay');
  });

  test('plays inline, loading only what it needs to start', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);

    const video = container.querySelector('video');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video).toHaveAttribute('playsInline');
  });

  test('says so in place of a clip that will not load, and keeps the controls', () => {
    const onOlder = vi.fn();
    const { container } = render(<MediaViewer event={mockEventGroup} onOlder={onOlder} />);

    fireEvent.error(container.querySelector('video'));

    expect(screen.getByRole('status')).toHaveTextContent('It may have moved to offline storage.');
    expect(container.querySelector('video')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    expect(onOlder).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(playing(container)).toBe('https://example.com/video1.mp4');
  });

  test('another clip is tried after one that would not load', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);
    fireEvent.error(container.querySelector('video'));

    fireEvent.click(tile(/^Clip 2 of 2: Back Yard/));

    expect(playing(container)).toBe('https://example.com/video2.mp4');
  });

  describe('video controls, which cover the start of a clip', () => {
    const picked = () => Object.assign([...mockEventGroup], { autoplay: true });
    const video = (container) => container.querySelector('video');
    // jsdom does not play anything, so say whether this one is playing
    const playingNow = (element, playing = true) => Object.defineProperty(element, 'paused', { configurable: true, value: !playing });
    const bare = (container) => expect(video(container)).not.toHaveAttribute('controls');

    test('never come up by themselves', () => {
      const { container } = render(<MediaViewer event={mockEventGroup} />);
      bare(container);

      for (const happens of ['play', 'pause', 'pointerMove', 'mouseOver']) {
        fireEvent[happens](video(container));
        bare(container);
      }
    });

    test('come up for a tap on a playing video, and the next clip starts without them', () => {
      const { container } = render(<MediaViewer event={picked()} />);
      bare(container);

      playingNow(video(container));
      fireEvent.click(video(container));
      expect(video(container)).toHaveAttribute('controls');

      fireEvent.click(tile(/^Clip 2 of 2/));
      bare(container);
      fireEvent.click(tile(/^Clip 1 of 2/));
      bare(container);
    });

    test('are not brought up by a tap on a video that is not playing, which starts it', () => {
      const { container } = render(<MediaViewer event={mockEventGroup} />);
      window.HTMLMediaElement.prototype.play.mockClear();

      fireEvent.click(video(container));

      expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
      bare(container);
    });

    test('are put away when the clip ends', () => {
      const { container } = render(<MediaViewer event={[mockEventGroup[0]]} />);
      playingNow(video(container));
      fireEvent.click(video(container));

      fireEvent.ended(video(container));

      bare(container);
    });

    test('leave the thumbnail to show what is waiting to be played', () => {
      const clip = { ...mockEventGroup[0], thumbnail_uri: 'https://example.com/thumb1.jpg' };
      const { container } = render(<MediaViewer event={[clip]} />);

      expect(video(container)).toHaveAttribute('poster', clip.thumbnail_uri);
    });
  });

  describe('other cameras from the same moment', () => {
    const clip = (key, camera) => ({ ...otherCamera, object_key: key, camera_name: camera, uri: `https://example.com/${key}.mp4` });
    const related = [clip('garage', 'Garage'), clip('drive', 'Driveway')];
    const inGroup = (camera) => camera !== 'Garage';
    const headings = (root) => [...root.querySelectorAll('h3')].map(heading => heading.textContent);

    let host;
    beforeEach(() => {
      host = document.createElement('div');
      document.body.appendChild(host);
    });
    afterEach(() => host.remove());

    // Where the list has the button, the player draws them into nearbyHost
    const overList = (props) => render(
      <MediaViewer event={mockEventGroup} related={related} inGroup={inGroup} nearbyHost={host} {...props} />
    );

    test('are not mixed with the clips of the event', () => {
      const { container } = overList();

      expect(tiles(container)).toEqual(['Front Door', 'Back Yard']);
      expect(host).toBeEmptyDOMElement();
      expect(screen.queryByRole('button', { name: /nearby|other cameras/ })).not.toBeInTheDocument();
    });

    test('are listed when asked for, as not part of the event, the group first', () => {
      overList({ nearbyOpen: true });

      expect(host.querySelector('h2')).toHaveTextContent(/^Not part of this event other cameras within 2 minutes of /);
      expect(headings(host)).toEqual(['In this group', 'Other cameras']);
      expect(tiles(host)).toEqual(['Driveway', 'Garage']);
    });

    test('are all other cameras outside a group', () => {
      overList({ nearbyOpen: true, inGroup: undefined });

      expect(headings(host)).toEqual(['Other cameras']);
      expect(tiles(host)).toEqual(['Garage', 'Driveway']);
    });

    test('closing goes back to the clip of the event left behind', () => {
      const onCloseNearby = vi.fn();
      const { container } = overList({ nearbyOpen: true, onCloseNearby });
      fireEvent.click(tile(/^Clip 2 of 2: Back Yard/));
      fireEvent.click(tile(/^Garage at /));
      expect(playing(container)).toBe(related[0].uri);
      expect(container.querySelector('.strip-clip[aria-pressed="true"]')).toBeNull();

      fireEvent.click(tile('Close ✕'));

      expect(onCloseNearby).toHaveBeenCalled();
      expect(playing(container)).toBe('https://example.com/video2.mp4');
    });

    test('closes with Escape', () => {
      const onCloseNearby = vi.fn();
      overList({ nearbyOpen: true, onCloseNearby });

      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(onCloseNearby).toHaveBeenCalled();
    });

    test('the bracket keys step through the clips of the event only', () => {
      const { container } = overList({ nearbyOpen: true });

      fireEvent.keyDown(document.body, { key: ']' });
      fireEvent.keyDown(document.body, { key: ']' });
      expect(playing(container)).toBe('https://example.com/video2.mp4');

      fireEvent.click(tile(/^Garage at /));
      fireEvent.keyDown(document.body, { key: '[' });
      expect(playing(container)).toBe('https://example.com/video2.mp4');
    });

    test('are behind a button beside the clips where the player is beside the list', () => {
      const onOpenNearby = vi.fn();
      const onCloseNearby = vi.fn();
      const props = { event: mockEventGroup, related, inGroup, beside: true, onOpenNearby, onCloseNearby };
      const { container, rerender } = render(<MediaViewer {...props} />);
      const button = () => tile('Show 2 clips from other cameras, not part of this event');

      expect(button()).toHaveTextContent('+2 nearbynot in this event');
      expect(container.querySelector('.nearby-panel')).toBeNull();
      fireEvent.click(button());
      expect(onOpenNearby).toHaveBeenCalled();

      rerender(<MediaViewer {...props} nearbyOpen />);
      expect(tiles(container.querySelector('.nearby-panel'))).toEqual(['Driveway', 'Garage']);
      fireEvent.click(button());
      expect(onCloseNearby).toHaveBeenCalled();
    });

    test('have no button when there are none', () => {
      render(<MediaViewer event={mockEventGroup} beside />);

      expect(screen.queryByRole('button', { name: /other cameras/ })).not.toBeInTheDocument();
    });
  });

  test('marks on each clip the kinds of thing seen in it', () => {
    const found = (label) => ({ label, moved: true });
    const event = [
      { ...mockEventGroup[0], objects: [found('person'), found('car'), found('truck')] },
      { ...mockEventGroup[1], objects: [{ label: 'car', moved: false }] },
    ];
    const { container } = render(<MediaViewer event={event} />);
    const [first, second] = container.querySelectorAll('.strip-clip');

    expect([...first.querySelectorAll('.strip-mark')].map(mark => mark.className)).toEqual(['strip-mark person', 'strip-mark vehicle']);
    expect(first).toHaveAttribute('aria-label', expect.stringContaining('person, car, truck'));
    expect(second.querySelector('.strip-mark')).toBeNull();
  });

  test('in a search, opens on the first clip with what was searched for and tags it', () => {
    const event = [
      { ...mockEventGroup[0], objects: [{ label: 'car', moved: true }] },
      { ...mockEventGroup[1], objects: [{ label: 'truck', moved: false }, { label: 'person', moved: false }] },
    ];
    event.start = 'video-2';
    const { container } = render(<MediaViewer event={event} find={{ objects: ['truck'], moving: false }} />);

    expect(playing(container)).toBe('https://example.com/video2.mp4');
    expect([...container.querySelectorAll('.strip-tag')].map(tag => tag.textContent)).toEqual(['Truck']);
    // a person is still marked; the car is not
    expect(container.querySelectorAll('.strip-mark')).toHaveLength(1);
    expect(tile(/Back Yard .*truck, person/)).toBeInTheDocument();
  });
});
