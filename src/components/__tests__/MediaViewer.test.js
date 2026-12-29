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
    jest.clearAllMocks();
    // jsdom cannot play media
    jest.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  });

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
    render(<MediaViewer event={mockEventGroup} />);

    expect(screen.getByText('Front Door')).toBeInTheDocument();

    const expectedDate = new Date(mockEventGroup[0].event_ts).toLocaleString();
    expect(screen.getByText(expectedDate)).toBeInTheDocument();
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

    expect(screen.getByText('Back Yard')).toBeInTheDocument();
    expect(container.querySelector('video')).toHaveAttribute('src', 'https://example.com/video2.mp4');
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
});