import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Sheet from './Sheet';
import useMediaQuery from '../hooks/useMediaQuery';
import { canShareFiles, fetchClip, fileNames, sizeLabel, toFile } from '../shareClips';
import { clipTime } from '../timeLabels';

const MOUSE_QUERY = '(hover: hover) and (pointer: fine)';

const totalSize = (clips) => (clips.every(clip => Number(clip.video_size) > 0)
    ? sizeLabel(clips.reduce((sum, clip) => sum + Number(clip.video_size), 0))
    : '');

const save = (file) => {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // The download has to have started before the address goes away
    setTimeout(() => URL.revokeObjectURL(url), 60000);
};

// Sends the video files themselves, never a link to them. They are fetched as
// soon as a choice is made, because a share sheet can only be opened straight
// from a tap: by then the files have to be here.
// clip: the one on screen. eventClips: the videos of the whole event.
// anchor: the button to hang from, on screens with room for that
function ShareSheet({ clip, eventClips, anchor, onClose }) {
    const [all, setAll] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [job, setJob] = useState({ status: 'loading', progress: 0 });
    // The share sheet would not take them
    const [refused, setRefused] = useState(false);
    // What has already arrived, so that changing the choice does not fetch it again
    const fetched = useRef(new Map());
    const mouse = useMediaQuery(MOUSE_QUERY);

    useEffect(() => {
        const controller = new AbortController();
        const clips = all ? eventClips : [clip];
        const names = fileNames(clips);
        const get = async () => {
            const files = [];
            for (let index = 0; index < clips.length; index++) {
                const wanted = clips[index];
                let blob = fetched.current.get(wanted.object_key);
                if (!blob) {
                    blob = await fetchClip(wanted, {
                        signal: controller.signal,
                        onProgress: (part) => {
                            if (!controller.signal.aborted) setJob({ status: 'loading', progress: (index + part) / clips.length });
                        },
                    });
                    fetched.current.set(wanted.object_key, blob);
                }
                if (controller.signal.aborted) return;
                files.push(toFile(wanted, blob, names[index]));
                setJob({ status: 'loading', progress: (index + 1) / clips.length });
            }
            setJob({ status: 'ready', files });
        };
        get().catch(() => {
            if (!controller.signal.aborted) setJob({ status: 'failed' });
        });
        return () => controller.abort();
    }, [all, attempt, clip, eventClips]);

    const start = () => {
        setJob({ status: 'loading', progress: 0 });
        setRefused(false);
    };
    const choose = (next) => {
        if (next === all) return;
        start();
        setAll(next);
    };

    const ready = job.status === 'ready';
    const failed = job.status === 'failed';
    const shareable = canShareFiles(ready ? job.files : undefined) && !refused;

    const download = () => {
        job.files.forEach(save);
        onClose();
    };

    const send = () => {
        if (failed) {
            start();
            setAttempt(count => count + 1);
        } else if (!ready) {
            return;
        } else if (!shareable) {
            download();
        } else {
            navigator.share({ files: job.files }).then(onClose, (error) => {
                // Closing the share sheet without picking anything is not a fault
                if (error?.name !== 'AbortError') setRefused(true);
            });
        }
    };

    const several = eventClips.length > 1;
    const choices = [
        { value: false, title: 'This clip', picture: clip.thumbnail_uri, detail: [clip.camera_name, clipTime(clip.event_ts), sizeLabel(Number(clip.video_size))] },
        several && { value: true, title: `All ${eventClips.length} clips in this event`, picture: eventClips[0].thumbnail_uri, detail: [totalSize(eventClips)] },
    ].filter(Boolean);

    const what = all ? 'videos' : 'video';
    let label = shareable ? 'Share…' : 'Download';
    if (failed) label = 'Try again';
    else if (!ready) label = `Getting the ${what}… ${Math.round(job.progress * 100)}%`;

    return createPortal(
        <Sheet title="Share video" closeLabel="Cancel" className="share-sheet" anchor={anchor} onClose={onClose}>
            <div className="share-choices">
                {choices.map(({ value, title, picture, detail }) => (
                    <button key={title} type="button" className="share-choice" aria-pressed={all === value} onClick={() => choose(value)}>
                        {picture ? <img src={picture} alt="" /> : <span className="share-blank" />}
                        <span className="share-text">
                            <strong>{title}</strong>
                            <span>{detail.filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className="share-dot" aria-hidden="true" />
                    </button>
                ))}
            </div>
            {failed && <p className="share-problem" role="alert">Couldn’t get the {what}. The list may need a refresh, or a clip may have moved to offline storage.</p>}
            {refused && <p className="share-problem" role="alert">Sharing didn’t work. You can download instead.</p>}
            <button type="button" className={ready || failed ? 'share-send ready' : 'share-send'} aria-disabled={!ready && !failed} onClick={send}>
                {!ready && !failed && <span className="share-progress" style={{ width: `${job.progress * 100}%` }} />}
                <span>{label}</span>
            </button>
            {shareable && mouse && (
                <button type="button" className="text-button share-download" disabled={!ready} onClick={download}>Download</button>
            )}
            <p className="share-note">
                {shareable || refused
                    ? `Sends the video ${all ? 'files themselves' : 'file itself'}, not a link.`
                    : 'This browser can’t share files. Download, then attach.'}
            </p>
        </Sheet>,
        document.body,
    );
}

export default ShareSheet;
