import { getEvents, onSessionEnded } from '../api';

const answer = (status, body = {}) => Promise.resolve({ ok: status < 300, status, json: async () => body });
// What a browser does with a response its CORS headers do not let it read
const unreadable = () => Promise.reject(new TypeError('Failed to fetch'));

describe('session', () => {
  let ended;
  let stopListening;

  beforeEach(() => {
    ended = jest.fn();
    stopListening = onSessionEnded(ended);
    fetch.mockReset();
  });
  afterEach(() => stopListening());

  const failure = () => getEvents('latest').then(() => { throw new Error('expected a failure'); }, error => error);
  const statusAsks = () => fetch.mock.calls.filter(([url]) => String(url).endsWith('/auth/status')).map(([, options]) => options.credentials);

  test('has ended when the API can be reached but will not answer to the cookie', async () => {
    fetch
      .mockImplementationOnce(unreadable)          // the request
      .mockImplementationOnce(unreadable)          // status with the cookie
      .mockImplementationOnce(() => answer(401))   // status without it
      .mockImplementationOnce(unreadable);         // and with it again

    const error = await failure();

    expect(error.sessionEnded).toBe(true);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(statusAsks()).toEqual(['include', 'omit', 'include']);
  });

  test('has not ended when offline', async () => {
    fetch.mockImplementation(unreadable);

    const error = await failure();

    expect(error.sessionEnded).toBeUndefined();
    expect(ended).not.toHaveBeenCalled();
  });

  test('has not ended when only the request failed', async () => {
    fetch
      .mockImplementationOnce(unreadable)
      .mockImplementationOnce(() => answer(200));

    const error = await failure();

    expect(error.sessionEnded).toBeUndefined();
    expect(ended).not.toHaveBeenCalled();
  });

  test('has not ended when a second try with the cookie works', async () => {
    fetch
      .mockImplementationOnce(unreadable)
      .mockImplementationOnce(unreadable)
      .mockImplementationOnce(() => answer(401))
      .mockImplementationOnce(() => answer(200));

    await failure();

    expect(ended).not.toHaveBeenCalled();
  });

  test('has ended on a refusal that can be read', async () => {
    fetch
      .mockImplementationOnce(() => answer(403))
      .mockImplementationOnce(() => answer(401));

    const error = await failure();

    expect(error.sessionEnded).toBe(true);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  test('has not ended when one request is refused and the session is good', async () => {
    fetch
      .mockImplementationOnce(() => answer(403))
      .mockImplementationOnce(() => answer(200));

    const error = await failure();

    expect(error.message).toBe('API call failed with status: 403');
    expect(ended).not.toHaveBeenCalled();
  });

  test('is checked once for requests that fail together', async () => {
    fetch
      .mockImplementationOnce(unreadable)
      .mockImplementationOnce(unreadable)
      .mockImplementationOnce(unreadable)
      .mockImplementationOnce(() => answer(401))
      .mockImplementationOnce(unreadable);

    await Promise.all([failure(), failure()]);

    expect(statusAsks()).toHaveLength(3);
    expect(ended).toHaveBeenCalledTimes(1);
  });
});
