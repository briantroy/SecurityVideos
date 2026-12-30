import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import ViewHeader from '../ViewHeader';

const props = { scope: 'latest', updatedAt: Date.now(), refreshing: false, onRefresh: () => {}, onOpenViews: () => {}, onGoToTime: () => {}, onOpenAccount: () => {}, user: null };

describe('ViewHeader', () => {
  test('says how fresh the list is where there is room', () => {
    render(<ViewHeader {...props} />);

    expect(screen.getByText('Live · updated just now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unwatched' })).not.toBeInTheDocument();
  });

  test('has the unwatched filter instead on a phone held upright', () => {
    const onToggleUnwatched = jest.fn();
    render(<ViewHeader {...props} compact onlyUnwatched onToggleUnwatched={onToggleUnwatched} />);

    const chip = screen.getByRole('button', { name: 'Unwatched' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(chip);
    expect(onToggleUnwatched).toHaveBeenCalled();
    expect(screen.queryByText(/Live/)).not.toBeInTheDocument();
  });
});
