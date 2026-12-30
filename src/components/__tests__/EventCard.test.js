import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import EventCard from '../EventCard';

const mockEventGroup = [
  {
    object_key: 'test-key-1',
    event_ts: Date.now(),
    camera_name: 'Front Door',
    event_type: 'motion',
    thumbnail_uri: 'https://example.com/thumbnail.jpg'
  }
];

const mockMultiEventGroup = [
  ...mockEventGroup,
  {
    object_key: 'test-key-2',
    event_ts: Date.now() + 1000,
    camera_name: 'Back Yard',
    event_type: 'motion',
    thumbnail_uri: 'https://example.com/thumbnail2.jpg'
  }
];

describe('EventCard', () => {
  const defaultProps = {
    event: mockEventGroup,
    onSelectMedia: jest.fn(),
    isSelected: false,
    isSeen: false,
    seenVideos: []
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders event card with basic information', () => {
    render(<EventCard {...defaultProps} />);

    expect(screen.getByText('Front Door')).toBeInTheDocument();
    expect(screen.getByText('motion')).toBeInTheDocument();
    expect(screen.getByAltText('Event thumbnail')).toBeInTheDocument();
  });

  test('shows the time of day, with the full date on hover', () => {
    render(<EventCard {...defaultProps} />);

    const date = new Date(mockEventGroup[0].event_ts);
    const time = screen.getByText(date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
    expect(time).toHaveAttribute('title', date.toLocaleString());
  });

  test('is a button that says when it has not been watched', () => {
    render(<EventCard {...defaultProps} />);
    expect(screen.getByRole('button')).toHaveTextContent('Not watched');
  });

  test('calls onSelectMedia when clicked', () => {
    const onSelectMedia = jest.fn();
    render(<EventCard {...defaultProps} onSelectMedia={onSelectMedia} />);

    fireEvent.click(screen.getByText('Front Door').closest('.event-card'));
    expect(onSelectMedia).toHaveBeenCalledWith(mockEventGroup);
  });

  test('applies selected class when isSelected is true', () => {
    const { container } = render(<EventCard {...defaultProps} isSelected={true} />);

    expect(container.firstChild).toHaveClass('event-card selected');
  });

  test('applies seen class when isSeen is true and not selected', () => {
    const { container } = render(<EventCard {...defaultProps} isSeen={true} />);

    expect(container.firstChild).toHaveClass('event-card seen');
  });

  test('displays video count badge for multiple events', () => {
    render(<EventCard {...defaultProps} event={mockMultiEventGroup} />);

    expect(screen.getByText('2 cams')).toBeInTheDocument();
  });

  test('shows multiple camera names for multi-camera events', () => {
    render(<EventCard {...defaultProps} event={mockMultiEventGroup} />);

    expect(screen.getByText('Front Door')).toBeInTheDocument();
    expect(screen.getByText('Back Yard')).toBeInTheDocument();
  });

  test('displays no thumbnail message when thumbnail_uri is missing', () => {
    const eventWithoutThumbnail = [{
      ...mockEventGroup[0],
      thumbnail_uri: null
    }];

    render(<EventCard {...defaultProps} event={eventWithoutThumbnail} />);

    expect(screen.getByText('No Thumbnail')).toBeInTheDocument();
  });

  test('shows correct viewing status for cameras', () => {
    const { container } = render(
      <EventCard {...defaultProps} event={mockMultiEventGroup} seenVideos={['test-key-1']} />
    );

    const cameraChips = container.querySelectorAll('.camera-chip');
    expect(cameraChips[0]).toHaveClass('camera-chip--fully-viewed');
    expect(cameraChips[1]).toHaveClass('camera-chip--unviewed');
  });

  describe('on a phone held upright', () => {
    const fourCameras = ['Front Door', 'Back Yard', 'Porch', 'Driveway', 'Front Door']
      .map((camera_name, n) => ({ ...mockEventGroup[0], object_key: `k${n}`, camera_name }));

    test('names two cameras, counts the rest and the clips', () => {
      const { container } = render(<EventCard {...defaultProps} compact event={fourCameras} />);

      expect(container.querySelector('.event-card-cameras')).toHaveTextContent('Front DoorBack Yard +2');
      expect(container.querySelector('.event-card-details')).toHaveTextContent('5 clips');
      expect(container.querySelector('.video-count-badge')).toBeNull();
    });

    test('offers the nearby clips beside the row, without selecting it', () => {
      const onOpen = jest.fn();
      const onSelectMedia = jest.fn();
      render(<EventCard {...defaultProps} compact onSelectMedia={onSelectMedia} isSelected nearby={{ count: 3, onOpen }} />);

      const button = screen.getByRole('button', { name: 'Show 3 clips from nearby cameras' });
      fireEvent.click(button);

      expect(onOpen).toHaveBeenCalled();
      expect(onSelectMedia).not.toHaveBeenCalled();
      expect(button.closest('.event-card')).toBeNull(); // buttons must not nest
    });

    test('offers nothing when no other camera was recording', () => {
      render(<EventCard {...defaultProps} compact isSelected nearby={{ count: 0, onOpen: jest.fn() }} />);

      expect(screen.queryByRole('button', { name: /nearby/ })).not.toBeInTheDocument();
    });
  });
});
