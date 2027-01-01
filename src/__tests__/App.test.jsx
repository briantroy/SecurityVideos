import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';
import * as api from '../api';

// Mock the API module
vi.mock('../api', () => ({
  getCameraList: vi.fn(),
  getLatestTemperatures: vi.fn(),
  getLatestBatteryStatus: vi.fn(),
  onSessionEnded: vi.fn(),
  API_HOST: 'https://api.security-videos.brianandkelly.ws/v4'
}));

// Mock child components to simplify testing
vi.mock('../components/Sidebar', () => ({ default: () => <div data-testid="sidebar" /> }));

vi.mock('../components/SensorSheet', () => ({ default: () => null }));

vi.mock('../components/Timeline', () => ({ default: ({ scope, find, onOpenPicks }) => (
  <div data-testid="timeline">
    Timeline: {scope}
    <button type="button" onClick={(e) => onOpenPicks(e.currentTarget)}>open filter</button>
    <button type="button" onClick={(e) => onOpenPicks(e.currentTarget, { finding: true })}>search for more</button>
    <span data-testid="find">{find?.objects.join()}</span>
  </div>
) }));

vi.mock('../components/MediaViewer', () => ({ default: ({ event }) => (
  <div data-testid="media-viewer">
    {event ? 'Media Selected' : 'No Media'}
  </div>
) }));

describe('App', () => {
  const { getCameraList, getLatestTemperatures, getLatestBatteryStatus } = api;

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
    const { onSessionEnded } = api;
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
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetch.mockResolvedValueOnce({ ok: false, status: 401 }).mockResolvedValueOnce({ ok: false, status: 500 });
    render(<App />);

    fireEvent.click(await screen.findByTestId('google-login'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in didn’t work.');
    expect(screen.getByTestId('google-login')).toBeInTheDocument();
    console.error.mockRestore();
  });

  test('says why when the server gives a reason for refusing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetch.mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: 'Google account must be in domain example.com' }) });
    render(<App />);

    fireEvent.click(await screen.findByTestId('google-login'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign-in didn’t work: Google account must be in domain example.com. Please try again.');
    console.error.mockRestore();
  });

  describe('searching for an object', () => {
    const signedIn = async () => {
      fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ name: 'Test User', email: 't@brianandkelly.ws', picture: 'p' }) });
      getCameraList.mockResolvedValueOnce({ cameras: [], filters: {} });
      render(<App />);
      return screen.findByRole('button', { name: 'open filter' });
    };
    const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
    const box = () => screen.getByRole('searchbox', { name: 'Object to find' });
    const found = () => screen.getByTestId('find').textContent;

    test('is typed for in the filter sheet, and picked', async () => {
      fireEvent.click(await signedIn());
      click('Find an object in all history');

      expect(box()).toHaveFocus();
      fireEvent.change(box(), { target: { value: 'deer' } });
      expect(screen.getByText(/cannot recognise “deer”/)).toBeInTheDocument();
      fireEvent.change(box(), { target: { value: 'tru' } });
      click('Truck');

      expect(found()).toBe('truck');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    test('can be added to, with the box ready to type in', async () => {
      await signedIn();
      click('search for more');
      expect(box()).toHaveFocus();
      fireEvent.change(box(), { target: { value: 'dog' } });
      fireEvent.submit(box().closest('form'));

      expect(found()).toBe('dog');
    });

    test('ends when a kind of thing is picked to fold by', async () => {
      await signedIn();
      click('search for more');
      click('Dog');
      click('open filter');
      expect(screen.getByText('Paused while you are searching:')).toBeInTheDocument();

      click(/^People/);

      expect(found()).toBe('');
      expect(localStorage.getItem('seen-filter')).toBe('["person"]');
    });
  });
});
