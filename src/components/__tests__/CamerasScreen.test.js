import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import CamerasScreen from '../CamerasScreen';

const noop = () => {};
const show = (props = {}) => render(
  <CamerasScreen
    user={{ name: 'Test User' }}
    cameras={['Front Door', 'Back Yard', 'Porch']}
    groups={['Outside']}
    currentScope="latest"
    frames={{ 'Front Door': { event_ts: Date.now() - 3 * 60000, thumbnail_uri: 'thumb.jpg' }, 'Back Yard': null }}
    temperatures={{ 'Back Yard': { temperature: 38, unit: 'F' } }}
    batteries={{ 'Back Yard': { battery: 'low', battery_voltage: 150 } }}
    onSelectScope={noop}
    onOpenSensors={noop}
    onNewGroup={noop}
    onEdit={noop}
    onClose={noop}
    onOpenAccount={noop}
    {...props}
  />
);

describe('CamerasScreen', () => {
  test('shows when each camera was last seen, and its sensors', () => {
    show();

    expect(screen.getByText('3 min ago')).toBeInTheDocument();
    expect(screen.getByText('No videos yet')).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.getByText('3 cameras · 1 needs a battery')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back Yard: Low battery · 38°F. Show history' })).toBeInTheDocument();
    expect(screen.getAllByText('No sensors')).toHaveLength(2);
  });

  test('opens a camera, a group or the sensor history', () => {
    const onSelectScope = jest.fn();
    const onOpenSensors = jest.fn();
    show({ onSelectScope, onOpenSensors });

    fireEvent.click(screen.getByRole('button', { name: /^Front Door/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Outside' }));
    fireEvent.click(screen.getByRole('button', { name: /Show history/ }));

    expect(onSelectScope.mock.calls).toEqual([['Front Door'], ['filter:Outside']]);
    expect(onOpenSensors).toHaveBeenCalledWith('Back Yard');
  });

  test('closes with Escape', () => {
    const onClose = jest.fn();
    show({ onClose });

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });
});
