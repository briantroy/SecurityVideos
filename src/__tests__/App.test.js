import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';

// Mock the API module
jest.mock('../api', () => ({
  getCameraList: jest.fn(),
  getLatestTemperatures: jest.fn(),
  getLatestBatteryStatus: jest.fn(),
  onSessionEnded: jest.fn(),
  API_HOST: 'https://api.security-videos.brianandkelly.ws/v4'
}));

// Mock child components to simplify testing
jest.mock('../components/Sidebar', () => () => <div data-testid="sidebar" />);

jest.mock('../components/SensorSheet', () => () => null);

jest.mock('../components/Timeline', () => ({ scope }) => (
  <div data-testid="timeline">Timeline: {scope}</div>
));

jest.mock('../components/MediaViewer', () => ({ event }) => (
  <div data-testid="media-viewer">
    {event ? 'Media Selected' : 'No Media'}
  </div>
));

describe('App', () => {
  const { getCameraList, getLatestTemperatures, getLatestBatteryStatus } = require('../api');

  beforeEach(() => {
    localStorage.clear();
    fetch.mockClear();
    getCameraList.mockClear();
    getLatestTemperatures.mockResolvedValue({ cameras: {} });
    getLatestBatteryStatus.mockResolvedValue({ cameras: {} });
  });

  test('shows login screen when not authenticated', async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 401
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Security Camera Viewer')).toBeInTheDocument();
      expect(screen.getByText('Please sign in to continue.')).toBeInTheDocument();
    });
  });

  test('shows main app when authenticated', async () => {
    const mockUserData = {
      name: 'Test User',
      email: 'test@brianandkelly.ws',
      picture: 'https://example.com/pic.jpg'
    };

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockUserData
    });

    getCameraList.mockResolvedValueOnce({
      cameras: ['Front Door'],
      filters: {}
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('sidebar')).toBeInTheDocument();
      expect(screen.getByTestId('timeline')).toBeInTheDocument();
      expect(screen.getByTestId('media-viewer')).toBeInTheDocument();
    });
  });

  test('handles successful Google login', async () => {
    const mockUserData = {
      name: 'Test User',
      email: 'test@brianandkelly.ws',
      picture: 'https://example.com/pic.jpg'
    };

    fetch
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => mockUserData
      });

    getCameraList.mockResolvedValueOnce({
      cameras: ['Front Door'],
      filters: {}
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('google-login')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('google-login'));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'https://api.security-videos.brianandkelly.ws/v4/auth/google',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ id_token: 'mock-token' })
        })
      );
    });
  });

  test('handles sign out', async () => {
    const mockUserData = {
      name: 'Test User',
      email: 'test@brianandkelly.ws',
      picture: 'https://example.com/pic.jpg'
    };

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => mockUserData
    });

    getCameraList.mockResolvedValueOnce({
      cameras: ['Front Door'],
      filters: {}
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    });

    fetch.mockResolvedValueOnce({ ok: true });
    const history = ['viewedEvents', 'viewedVideos', 'viewedVideosTimestamp'];
    history.forEach(key => localStorage.setItem(key, '["seen"]'));

    fireEvent.click(screen.getAllByRole('button', { name: 'Account and appearance' })[0]);
    fireEvent.click(screen.getByText('Sign Out'));

    await waitFor(() => {
      expect(screen.getByText('Please sign in to continue.')).toBeInTheDocument();
    });
    // What this person watched does not stay for the next one
    history.forEach(key => expect(localStorage.getItem(key)).toBeNull());
  });

  test('shows one message when the session ends, leading to sign-in', async () => {
    const { onSessionEnded } = require('../api');
    onSessionEnded.mockReturnValue(() => {});
    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ name: 'Test User', email: 'test@brianandkelly.ws', picture: 'https://example.com/pic.jpg' })
    });
    getCameraList.mockResolvedValueOnce({ cameras: ['Front Door'], filters: {} });

    render(<App />);
    await waitFor(() => expect(screen.getByTestId('timeline')).toBeInTheDocument());

    React.act(() => onSessionEnded.mock.calls[0][0]());
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Your session ended.');

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Please sign in to continue.')).toBeInTheDocument();
  });

  const signedInUser = { name: 'Test User', email: 'test@brianandkelly.ws', picture: 'https://example.com/pic.jpg' };
  const later = () => {
    let settle;
    const promise = new Promise((resolve) => { settle = resolve; });
    return { promise, settle };
  };

  test('offers no sign-in button while the session is being checked', async () => {
    const status = later();
    fetch.mockReturnValueOnce(status.promise);

    render(<App />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking your sign-in…');
    expect(screen.queryByTestId('google-login')).not.toBeInTheDocument();
    await React.act(async () => status.settle({ ok: false, status: 401 }));
    expect(screen.getByTestId('google-login')).toBeInTheDocument();
  });

  test('takes the button away while signing in', async () => {
    const signIn = later();
    fetch.mockResolvedValueOnce({ ok: false, status: 401 }).mockReturnValueOnce(signIn.promise);
    getCameraList.mockResolvedValueOnce({ cameras: ['Front Door'], filters: {} });
    render(<App />);

    fireEvent.click(await screen.findByTestId('google-login'));

    expect(screen.getByRole('status')).toHaveTextContent('Signing you in…');
    expect(screen.queryByTestId('google-login')).not.toBeInTheDocument();
    await React.act(async () => signIn.settle({ ok: true, json: async () => signedInUser }));
    expect(screen.getByTestId('timeline')).toBeInTheDocument();
  });

  test('brings the button back, and says so, when signing in fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    fetch.mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: false, status: 500 });
    render(<App />);

    fireEvent.click(await screen.findByTestId('google-login'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in didn’t work.');
    expect(screen.getByTestId('google-login')).toBeInTheDocument();
    console.error.mockRestore();
  });
});
