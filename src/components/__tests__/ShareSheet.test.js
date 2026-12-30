import React from 'react';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import MediaViewer from '../MediaViewer';
import { fileNames } from '../../shareClips';

const at = new Date(2026, 11, 30, 10, 24, 2).getTime();

const clip = (number, camera, more = {}) => ({
  object_key: `video-${number}`,
  event_ts: at + number * 1000,
  camera_name: camera,
  video_name: `video${number}.mp4`,
  uri: `https://example.com/video${number}.mp4`,
  video_size: 1500000,
  ...more
});

const event = [clip(0, 'Front Door'), clip(1, 'Back Yard', { video_size: 2000000 })];

const response = () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  blob: () => Promise.resolve(new Blob(['moving pictures'], { type: 'binary/octet-stream' }))
});

describe('Sharing a clip', () => {
  let saved;

  const canShare = (answer) => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: jest.fn(() => Promise.resolve()) });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: jest.fn(() => answer) });
  };
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'Share video' }));
  const sheet = () => screen.getByRole('dialog', { name: 'Share video' });
  const button = (name) => within(sheet()).getByRole('button', { name });
  const ready = (name = 'Share…') => within(sheet()).findByRole('button', { name });

  beforeEach(() => {
    localStorage.clear();
    jest.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    jest.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    global.fetch = jest.fn(() => Promise.resolve(response()));
    saved = [];
    jest.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      saved.push(this.download);
    });
    URL.createObjectURL = jest.fn(() => 'blob:clip');
    URL.revokeObjectURL = jest.fn();
    canShare(true);
  });

  afterEach(() => {
    delete global.fetch;
    delete navigator.share;
    delete navigator.canShare;
  });

  test('pauses the video and fetches the clip on screen, past the cache', async () => {
    render(<MediaViewer event={event} />);
    open();

    expect(window.HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(button(/^Getting the video… \d+%$/)).toHaveAttribute('aria-disabled', 'true');
    await ready();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith('https://example.com/video0.mp4', expect.objectContaining({ cache: 'no-store' }));
    expect(button(/^This clip/)).toHaveTextContent('Front Door · 10:24:02 · 1.5 MB');
    expect(button(/^All 2 clips in this event/)).toHaveTextContent('3.5 MB');
  });

  test('hands the file itself to the share sheet, named and marked as a video', async () => {
    render(<MediaViewer event={event} />);
    open();
    fireEvent.click(await ready());

    expect(navigator.share).toHaveBeenCalledTimes(1);
    const { files, url, text } = navigator.share.mock.calls[0][0];
    expect(url).toBeUndefined();
    expect(text).toBeUndefined();
    expect(files.map(file => [file.name, file.type])).toEqual([['Front Door 2026-12-30 10.24.02.mp4', 'video/mp4']]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('shares every clip of the event, fetching each once', async () => {
    render(<MediaViewer event={event} />);
    open();
    await ready();
    fireEvent.click(button(/^All 2 clips in this event/));
    fireEvent.click(await ready());

    expect(navigator.share.mock.calls[0][0].files.map(file => file.name))
      .toEqual(['Front Door 2026-12-30 10.24.02.mp4', 'Back Yard 2026-12-30 10.24.03.mp4']);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('offers only the one clip when the event has only one', async () => {
    render(<MediaViewer event={[event[0]]} />);
    open();
    await ready();
    expect(within(sheet()).queryByRole('button', { name: /^All / })).not.toBeInTheDocument();
  });

  test('stays open when the share sheet is closed without sharing', async () => {
    render(<MediaViewer event={event} />);
    open();
    await ready();
    navigator.share.mockImplementation(() => Promise.reject(Object.assign(new Error(), { name: 'AbortError' })));
    await act(async () => { fireEvent.click(button('Share…')); });

    expect(button('Share…')).toBeInTheDocument();
    expect(within(sheet()).queryByRole('alert')).not.toBeInTheDocument();
  });

  test('offers a download instead when sharing fails', async () => {
    render(<MediaViewer event={event} />);
    open();
    await ready();
    navigator.share.mockImplementation(() => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' })));
    await act(async () => { fireEvent.click(button('Share…')); });

    expect(within(sheet()).getByRole('alert')).toHaveTextContent('Sharing didn’t work');
    fireEvent.click(button('Download'));
    expect(saved).toEqual(['Front Door 2026-12-30 10.24.02.mp4']);
  });

  test('downloads where the browser cannot share files', async () => {
    canShare(false);
    render(<MediaViewer event={event} />);
    open();
    fireEvent.click(await ready('Download'));

    expect(saved).toEqual(['Front Door 2026-12-30 10.24.02.mp4']);
    expect(navigator.share).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('says so when the clip cannot be fetched, and tries again', async () => {
    global.fetch = jest.fn()
      .mockImplementationOnce(() => Promise.resolve({ ok: false, status: 403 }))
      .mockImplementation(() => Promise.resolve(response()));
    render(<MediaViewer event={event} />);
    open();

    expect(await within(sheet()).findByRole('alert')).toHaveTextContent('Couldn’t get the video');
    fireEvent.click(button('Try again'));
    await ready();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('stops fetching when cancelled', () => {
    let signal;
    global.fetch = jest.fn((url, options) => {
      signal = options.signal;
      return new Promise(() => {});
    });
    render(<MediaViewer event={event} />);
    open();
    fireEvent.click(button('Cancel'));

    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share video' })).toHaveFocus();
  });

  test('has no Share button on a picture', () => {
    render(<MediaViewer event={[clip(0, 'Side Gate', { video_name: undefined, uri: 'https://example.com/a.jpg' })]} />);
    expect(screen.queryByRole('button', { name: 'Share video' })).not.toBeInTheDocument();
  });

  test('gives two clips of the same second different names', () => {
    expect(fileNames([clip(0, 'Gate / East'), clip(0, 'Gate / East')])).toEqual([
      'Gate - East 2026-12-30 10.24.02.mp4',
      'Gate - East 2026-12-30 10.24.02 (2).mp4'
    ]);
  });
});
