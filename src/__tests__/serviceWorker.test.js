const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '../../public/service-worker.js'), 'utf8');

// Runs the worker with stand-ins, and returns what it answers a request with
const worker = ({ network, saved = {} }) => {
  const handlers = {};
  const cache = {
    match: async (key) => saved[key.url || key],
    put: jest.fn(async (key, value) => { saved[key] = value; }),
    addAll: async () => {},
  };
  const caches = { open: async () => cache, match: cache.match, keys: async () => [], delete: async () => {} };
  const self = { addEventListener: (name, handler) => { handlers[name] = handler; }, skipWaiting: () => {}, clients: { claim: () => {} } };
  // eslint-disable-next-line no-new-func
  new Function('self', 'caches', 'fetch', source)(self, caches, network);
  const ask = (url, mode = 'navigate') => {
    let answer;
    handlers.fetch({ request: { url, mode }, respondWith: (response) => { answer = response; } });
    return answer;
  };
  return { ask, saved };
};

const PAGE = 'https://app.example/';
const response = (body) => ({ ok: true, body, clone: () => ({ ok: true, body }) });

describe('service worker', () => {
  test('takes the page from the network, and saves it', async () => {
    const { ask, saved } = worker({ network: async () => response('new'), saved: { '/index.html': response('old') } });

    expect((await ask(PAGE)).body).toBe('new');
    expect(saved['/index.html'].body).toBe('new');
  });

  test('uses the saved page when offline', async () => {
    const { ask } = worker({ network: () => Promise.reject(new TypeError('offline')), saved: { '/index.html': response('old') } });

    expect((await ask(PAGE)).body).toBe('old');
  });

  test('does not wait long for a slow connection', async () => {
    jest.useFakeTimers();
    const { ask } = worker({ network: () => new Promise(() => {}), saved: { '/index.html': response('old') } });
    const answer = ask(PAGE);

    // Let the worker get as far as starting its wait
    for (let i = 0; i < 5; i += 1) await null;
    jest.advanceTimersByTime(3000);

    expect((await answer).body).toBe('old');
    jest.useRealTimers();
  });

  test('leaves other files saved-first, and never saves them as the page', async () => {
    const icon = `${PAGE}favicon.png`;
    const { ask, saved } = worker({ network: async () => response('icon'), saved: { '/index.html': response('old') } });

    expect((await ask(icon)).body).toBe('icon');
    expect(saved['/index.html'].body).toBe('old');
  });
});
