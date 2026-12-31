import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SensorSheet from '../SensorSheet';
import { getTemperatureHistory, getBatteryHistory } from '../../api';

vi.mock('../../api', () => ({
  getTemperatureHistory: vi.fn(),
  getBatteryHistory: vi.fn(),
}));

// jsdom has no layout for the chart to measure
let chartBroken = false;
vi.mock('../SensorChart', () => ({
  default: ({ points }) => {
    if (chartBroken) throw new Error('no such file');
    return <div data-testid="chart">{points.length} points</div>;
  },
}));

const temperature = { temperature: 52, unit: 'F', timestamp: Date.now() / 1000 };
const lowBattery = { battery: 'low', battery_voltage: 150, timestamp: Date.now() / 1000 };
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('SensorSheet', () => {
  beforeEach(() => {
    chartBroken = false;
    getTemperatureHistory.mockResolvedValue({ readings: [] });
    getBatteryHistory.mockResolvedValue({ readings: [] });
  });

  test('opens on a low battery and does not call the reading volts', async () => {
    render(<SensorSheet camera="Porch" temperature={temperature} battery={lowBattery} onClose={() => {}} />);

    expect(screen.getByRole('dialog', { name: 'Porch sensors' })).toBeInTheDocument();
    expect(screen.getByText('Replace soon')).toBeInTheDocument();
    expect(screen.getByText('Updated just now · reading 150')).toBeInTheDocument();
    expect(await screen.findByText('No readings in this period.')).toBeInTheDocument();
    expect(getBatteryHistory).toHaveBeenCalledWith('Porch', 24);
  });

  test('switches reading and period', async () => {
    render(<SensorSheet camera="Porch" temperature={temperature} battery={lowBattery} onClose={() => {}} />);

    press('Temperature');
    expect(screen.getByText('52°F')).toBeInTheDocument();
    press('7d');

    await screen.findByText('No readings in this period.');
    expect(getTemperatureHistory).toHaveBeenLastCalledWith('Porch', 168);
  });

  test('tries again after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getTemperatureHistory.mockRejectedValueOnce(new Error('no'));
    render(<SensorSheet camera="Porch" temperature={temperature} onClose={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No readings in this period.')).toBeInTheDocument();
    expect(getTemperatureHistory).toHaveBeenCalledTimes(2);
  });

  const readings = { readings: [{ timestamp: 1, temperature: 50 }, { timestamp: 2, temperature: 51 }] };

  test('draws the history', async () => {
    getTemperatureHistory.mockResolvedValue(readings);
    render(<SensorSheet camera="Porch" temperature={temperature} onClose={() => {}} />);

    expect(await screen.findByTestId('chart')).toHaveTextContent('2 points');
  });

  test('offers a reload when the chart itself will not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    chartBroken = true;
    getTemperatureHistory.mockResolvedValue(readings);
    render(<SensorSheet camera="Porch" temperature={temperature} onClose={() => {}} />);

    expect(await screen.findByRole('button', { name: 'Reload' })).toBeInTheDocument();
    // The rest of the sheet is still there
    expect(screen.getByText('52°F')).toBeInTheDocument();
    console.error.mockRestore();
  });
});
