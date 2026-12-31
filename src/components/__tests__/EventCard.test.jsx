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
    onSelectMedia: vi.fn(),
    isSelected: false,
    isSeen: false
  };

  beforeEach(() => {
    vi.clearAllMocks();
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
    const onSelectMedia = vi.fn();
    render(<EventCard {...defaultProps} onSelectMedia={onSelectMedia} />);

    fireEvent.click(screen.getByText('Front Door').closest('.event-card'));
    expect(onSelectMedia).toHaveBeenCalledWith(mockEventGroup);
  });

  test('applies selected class when isSelected is true', () => {
    const { container } = render(<EventCard {...defaultProps} isSelected={true} />);

    expect(container.querySelector('.event-card')).toHaveClass('selected');
    expect(container.firstChild).toHaveClass('event-row selected');
  });

  test('applies seen class when isSeen is true and not selected', () => {
    const { container } = render(<EventCard {...defaultProps} isSeen={true} />);

    expect(container.querySelector('.event-card')).toHaveClass('seen');
  });

  test('says how many clips the event has, however many cameras', () => {
    const threeClips = [...mockMultiEventGroup, { ...mockEventGroup[0], object_key: 'test-key-3' }];
    const { container, rerender } = render(<EventCard {...defaultProps} event={threeClips} />);
    expect(container.querySelector('.video-count-badge')).toHaveTextContent('3 clips');

    rerender(<EventCard {...defaultProps} />);
    expect(container.querySelector('.video-count-badge')).toHaveTextContent('1 clip');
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

  describe('on a phone', () => {
    const fourCameras = ['Front Door', 'Back Yard', 'Porch', 'Driveway', 'Front Door']
      .map((camera_name, n) => ({ ...mockEventGroup[0], object_key: `k${n}`, camera_name }));

    test('names two cameras, counts the rest and the clips', () => {
      const { container } = render(<EventCard {...defaultProps} compact event={fourCameras} />);

      expect(container.querySelector('.event-card-cameras')).toHaveTextContent('Front DoorBack Yard +2');
      expect(container.querySelector('.event-card-details')).toHaveTextContent('5 clips');
      expect(container.querySelector('.video-count-badge')).toBeNull();
    });

    test('offers the nearby clips beside the row, without selecting it', () => {
      const onOpen = vi.fn();
      const onSelectMedia = vi.fn();
      render(<EventCard {...defaultProps} compact onSelectMedia={onSelectMedia} isSelected nearby={{ count: 3, onOpen }} />);

      const button = screen.getByRole('button', { name: 'Show 3 clips from nearby cameras' });
      fireEvent.click(button);

      expect(onOpen).toHaveBeenCalled();
      expect(onSelectMedia).not.toHaveBeenCalled();
      expect(button.closest('.event-card')).toBeNull(); // buttons must not nest
    });

    test('offers nothing when no other camera was recording', () => {
      render(<EventCard {...defaultProps} compact isSelected nearby={{ count: 0, onOpen: vi.fn() }} />);

      expect(screen.queryByRole('button', { name: /nearby/ })).not.toBeInTheDocument();
    });
  });

  test('says what was seen, with the person apart', () => {
    const event = [{ ...mockEventGroup[0], objects: [{ label: 'car', moved: true }, { label: 'person', moved: false }] }];
    const { container } = render(<EventCard {...defaultProps} event={event} />);
    expect(container.querySelector('.found-person')).toHaveTextContent('Person');
    expect(container.querySelector('.found-text')).toHaveTextContent('Car');
  });

  test('says when the clips have not been checked', () => {
    const { container } = render(<EventCard {...defaultProps} />);
    expect(container.querySelector('.found-text.none')).toHaveTextContent('Not checked');
    expect(container.querySelector('.found-person')).toBeNull();
  });
});
