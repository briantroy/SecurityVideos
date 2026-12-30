import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MediaViewer from '../MediaViewer';
import { dayAndTime } from '../../timeLabels';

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
    jest.clearAllMocks();
    // jsdom cannot play media
    jest.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    jest.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  });

  const playing = (container) => container.querySelector('video').getAttribute('src');
  const title = (container) => container.querySelector('.media-camera').textContent;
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
    expect(video).toHaveAttribute('controls');
  });

  test('displays image for non-video events', () => {
    render(<MediaViewer event={mockImageEvent} />);

    const image = screen.getByAltText('Event from Side Gate');
    expect(image).toBeInTheDocument();
    expect(image).toHaveAttribute('src', 'https://example.com/image1.jpg');
  });

  test('shows camera name and timestamp', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);

    expect(title(container)).toBe('Front Door');
    expect(screen.getByText(dayAndTime(mockEventGroup[0].event_ts))).toBeInTheDocument();
  });

  test('offers each clip of a multi-clip event', () => {
    render(<MediaViewer event={mockEventGroup} />);

    expect(screen.getByRole('button', { name: 'Clip 1 of 2: Front Door' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Clip 2 of 2: Back Yard' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('does not offer clips for a single event', () => {
    render(<MediaViewer event={[mockEventGroup[0]]} />);
    expect(screen.queryByRole('button', { name: /Clip/ })).not.toBeInTheDocument();
  });

  test('plays the clip that is picked', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);

    fireEvent.click(screen.getByRole('button', { name: 'Clip 2 of 2: Back Yard' }));

    expect(title(container)).toBe('Back Yard');
    expect(playing(container)).toBe('https://example.com/video2.mp4');
  });

  test('a new event starts at its first clip', () => {
    const { container, rerender } = render(<MediaViewer event={mockEventGroup} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clip 2 of 2: Back Yard' }));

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
    const onPlay = jest.fn();
    const onRelatedPlay = jest.fn();
    const markVideoAsViewed = jest.fn();
    const group = [mockEventGroup[0]];
    Object.assign(group, { onPlay, markVideoAsViewed });
    const { container } = render(<MediaViewer event={group} related={[otherCamera]} onRelatedPlay={onRelatedPlay} />);
    markVideoAsViewed.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'Same moment: Driveway' }));
    fireEvent.play(container.querySelector('video'));

    expect(title(container)).toBe('Driveway');
    expect(onRelatedPlay).toHaveBeenCalledWith(otherCamera);
    expect(onPlay).not.toHaveBeenCalled();
    expect(markVideoAsViewed).not.toHaveBeenCalled();
  });

  test('is controlled from the keyboard', () => {
    const onNewer = jest.fn();
    const onOlder = jest.fn();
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
    const onOlder = jest.fn();
    const { rerender } = render(<><input aria-label="Name" /><MediaViewer event={mockEventGroup} onOlder={onOlder} /></>);
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'ArrowDown' });
    rerender(<><input aria-label="Name" /><MediaViewer event={mockEventGroup} onOlder={onOlder} keysEnabled={false} /></>);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    rerender(<><div role="dialog" /><MediaViewer event={mockEventGroup} onOlder={onOlder} /></>);
    fireEvent.keyDown(document.body, { key: 'ArrowDown' });

    expect(onOlder).not.toHaveBeenCalled();
  });

  test('steps to newer and older events, and disables a direction with nowhere to go', () => {
    const onOlder = jest.fn();
    render(<MediaViewer event={mockEventGroup} onOlder={onOlder} />);

    expect(screen.getByRole('button', { name: 'Newer event' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Older event' }));
    expect(onOlder).toHaveBeenCalled();
  });

  test('reports the clip that is played', () => {
    const onPlay = jest.fn();
    const group = [...mockEventGroup];
    group.onPlay = onPlay;
    const { container } = render(<MediaViewer event={group} />);

    fireEvent.play(container.querySelector('video'));

    expect(onPlay).toHaveBeenCalledWith(mockEventGroup[0]);
  });

  test('calls markVideoAsViewed when provided', () => {
    const markVideoAsViewed = jest.fn();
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

  test('renders video controls correctly', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);

    const video = container.querySelector('video');
    expect(video).toHaveAttribute('controls');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video).toHaveAttribute('playsInline');
  });

  test('says so in place of a clip that will not load, and keeps the controls', () => {
    const onOlder = jest.fn();
    const { container } = render(<MediaViewer event={mockEventGroup} onOlder={onOlder} />);

    fireEvent.error(container.querySelector('video'));

    expect(screen.getByRole('status')).toHaveTextContent('It may have moved to offline storage.');
    expect(container.querySelector('video')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Older event' }));
    expect(onOlder).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(playing(container)).toBe('https://example.com/video1.mp4');
  });

  test('another clip is tried after one that would not load', () => {
    const { container } = render(<MediaViewer event={mockEventGroup} />);
    fireEvent.error(container.querySelector('video'));

    fireEvent.click(screen.getByRole('button', { name: 'Clip 2 of 2: Back Yard' }));

    expect(playing(container)).toBe('https://example.com/video2.mp4');
  });

  describe('clips from the same moment', () => {
    const clip = (key, camera) => ({ ...otherCamera, object_key: key, camera_name: camera, uri: `https://example.com/${key}.mp4` });
    const related = [clip('garage', 'Garage'), clip('drive', 'Driveway')];
    const names = (row) => [...screen.getByRole('group', { name: row }).querySelectorAll('.clip-name')].map(n => n.textContent);
    const inGroup = (camera) => camera !== 'Garage';

    test('puts the cameras of the group being viewed first, and the others below', () => {
      const { container } = render(<MediaViewer event={mockEventGroup} related={related} inGroup={inGroup} />);

      expect(names('In this group')).toEqual(['Front Door', 'Back Yard', 'Driveway']);
      expect(names('Other cameras')).toEqual(['Garage']);

      // The keys step through them in the order shown
      for (const expected of ['video2', 'drive', 'garage']) {
        fireEvent.keyDown(document, { key: ']' });
        expect(playing(container)).toBe(`https://example.com/${expected}.mp4`);
      }
    });

    test('keeps the event apart from the other cameras outside a group', () => {
      render(<MediaViewer event={mockEventGroup} related={related} />);

      expect(names('This event')).toEqual(['Front Door', 'Back Yard']);
      expect(names('Other cameras')).toEqual(['Garage', 'Driveway']);
    });

    test('has one row when every camera is in the group', () => {
      render(<MediaViewer event={mockEventGroup} related={related} inGroup={() => true} />);

      expect(names('In this group')).toEqual(['Front Door', 'Back Yard', 'Garage', 'Driveway']);
      expect(screen.queryByRole('group', { name: 'Other cameras' })).not.toBeInTheDocument();
    });
  });

  describe('other cameras on a small screen', () => {
    const porch = { ...otherCamera, object_key: 'porch', camera_name: 'Porch', uri: 'https://example.com/porch.mp4' };
    const toggle = () => screen.getByRole('button', { name: /other camera/ });
    const strip = (container) => container.querySelector('.media-clips');

    test('are counted on a button, and kept away until asked for', () => {
      const { container } = render(<MediaViewer event={mockEventGroup} related={[otherCamera, porch]} />);

      expect(toggle()).toHaveAccessibleName('Show 2 other cameras');
      expect(toggle()).toHaveAttribute('aria-expanded', 'false');
      expect(strip(container)).not.toHaveClass('show-others');

      fireEvent.click(toggle());
      expect(toggle()).toHaveAccessibleName('Hide 2 other cameras');
      expect(strip(container)).toHaveClass('show-others');
    });

    test('have no button when there are none', () => {
      render(<MediaViewer event={mockEventGroup} />);
      expect(screen.queryByRole('button', { name: /other camera/ })).not.toBeInTheDocument();
    });

    test('are put away again for the next event', () => {
      const { container, rerender } = render(<MediaViewer event={mockEventGroup} related={[porch]} />);
      fireEvent.click(toggle());
      rerender(<MediaViewer event={[...mockEventGroup]} related={[porch]} />);
      expect(strip(container)).not.toHaveClass('show-others');
    });

    test('putting them away while one plays goes back to the event', () => {
      const { container } = render(<MediaViewer event={mockEventGroup} related={[porch]} />);
      fireEvent.click(toggle());
      fireEvent.click(screen.getByRole('button', { name: 'Same moment: Porch' }));
      expect(playing(container)).toBe(porch.uri);

      fireEvent.click(toggle());
      expect(playing(container)).toBe(mockEventGroup[0].uri);
      expect(strip(container)).not.toHaveClass('show-others');
    });

    test('a single clip of the event is marked as not worth a row by itself', () => {
      const { container } = render(<MediaViewer event={[mockEventGroup[0]]} related={[porch]} />);
      expect(container.querySelector('.clip-row')).toHaveClass('solo');
    });
  });

  describe('on a phone held upright', () => {
    const nearbyClip = { ...otherCamera, object_key: 'video-7', camera_name: 'Porch', uri: 'https://example.com/video7.mp4' };
    const inGroup = (camera) => camera !== 'Porch';
    const tiles = (root) => [...root.querySelectorAll('.strip-clip .strip-name')].map(name => name.textContent);
    const tile = (name) => screen.getByRole('button', { name });
    let host;
    beforeEach(() => {
      host = document.createElement('div');
      document.body.appendChild(host);
    });
    afterEach(() => host.remove());

    const show = (props) => render(
      <MediaViewer compact event={mockEventGroup} related={[otherCamera, nearbyClip]} inGroup={inGroup} nearbyHost={host} {...props} />
    );

    test('shows the video and the clips of the event, with no title or arrows', () => {
      const { container } = show();

      expect(tiles(container)).toEqual(['Front Door', 'Back Yard']);
      expect(container.querySelector('.media-camera')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Newer event' })).not.toBeInTheDocument();
      expect(host).toBeEmptyDOMElement();
    });

    test('has the strip even for an event of one clip', () => {
      const { container } = show({ event: mockEventGroup.slice(0, 1) });

      expect(tiles(container)).toEqual(['Front Door']);
    });

    test('switches clip from the strip and ticks the watched ones', () => {
      const { container } = show({ seenVideos: ['video-1'] });

      expect(tile(/^Clip 1 of 2: Front Door .*, watched$/)).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(tile(/^Clip 2 of 2: Back Yard/));

      expect(playing(container)).toBe('https://example.com/video2.mp4');
      expect(tile(/^Clip 2 of 2: Back Yard/)).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelectorAll('.strip-seen')).toHaveLength(1);
    });

    test('lists the nearby cameras apart, the group first', () => {
      show({ nearbyOpen: true });

      const headings = [...host.querySelectorAll('h3')].map(heading => heading.textContent);
      expect(headings).toEqual(['In this group', 'Other cameras']);
      expect(tiles(host)).toEqual(['Driveway', 'Porch']);
    });

    test('plays a nearby clip, and closing goes back to the clip left behind', () => {
      const onCloseNearby = jest.fn();
      const { container } = show({ nearbyOpen: true, onCloseNearby });
      fireEvent.click(tile(/^Clip 2 of 2: Back Yard/));
      fireEvent.click(tile(/^Porch at/));
      expect(playing(container)).toBe('https://example.com/video7.mp4');
      expect(container.querySelector('.strip-clip[aria-pressed="true"]')).toBeNull();

      fireEvent.click(tile('Close ✕'));

      expect(onCloseNearby).toHaveBeenCalled();
      expect(playing(container)).toBe('https://example.com/video2.mp4');
    });

    test('closes the nearby cameras with Escape', () => {
      const onCloseNearby = jest.fn();
      show({ nearbyOpen: true, onCloseNearby });

      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(onCloseNearby).toHaveBeenCalled();
    });
  });
});
