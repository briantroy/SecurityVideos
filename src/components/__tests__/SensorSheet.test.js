import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SensorSheet from '../SensorSheet';
import { getTemperatureHistory, getBatteryHistory } from '../../api';

jest.mock('../../api', () => ({
  getTemperatureHistory: jest.fn(),
  getBatteryHistory: jest.fn(),
}));

// jsdom has no layout for the chart to measure
jest.mock('recharts', () => {
  const Nothing = () => null;
  return { LineChart: Nothing, Line: Nothing, XAxis: Nothing, YAxis: Nothing, CartesianGrid: Nothing, Tooltip: Nothing, ResponsiveContainer: Nothing };
});

const temperature = { temperature: 52, unit: 'F', timestamp: Date.now() / 1000 };
const lowBattery = { battery: 'low', battery_voltage: 150, timestamp: Date.now() / 1000 };
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('SensorSheet', () => {
  beforeEach(() => {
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
    jest.spyOn(console, 'error').mockImplementation(() => {});
    getTemperatureHistory.mockRejectedValueOnce(new Error('no'));
    render(<SensorSheet camera="Porch" temperature={temperature} onClose={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No readings in this period.')).toBeInTheDocument();
    expect(getTemperatureHistory).toHaveBeenCalledTimes(2);
  });
});
