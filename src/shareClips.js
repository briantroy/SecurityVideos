// Getting clips as files, to hand to the system's share sheet or to save

const TYPES = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };

const extension = (clip) => {
    const found = /\.(\w+)$/.exec(clip.video_name || '')?.[1].toLowerCase();
    return TYPES[found] ? found : 'mp4';
};

const pad = (number) => String(number).padStart(2, '0');

// "Front Door 2026-12-30 10.24.02.mp4", in the viewer's own time
const fileName = (clip) => {
    const at = new Date(clip.event_ts);
    const camera = (clip.camera_name || 'camera').replace(/[\\/:*?"<>|]/g, '-');
    const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
    const time = `${pad(at.getHours())}.${pad(at.getMinutes())}.${pad(at.getSeconds())}`;
    return `${camera} ${day} ${time}.${extension(clip)}`;
};

// Two clips of one camera in the same second still need different names
export const fileNames = (clips) => {
    const used = {};
    return clips.map(clip => {
        const name = fileName(clip);
        used[name] = (used[name] || 0) + 1;
        return used[name] === 1 ? name : name.replace(/(\.\w+)$/, ` (${used[name]})$1`);
    });
};

// Storage calls a clip a plain file, so say that it is a video: without that
// iOS will not offer to save it to Photos or show it in a message
export const toFile = (clip, blob, name) => new File([blob], name, { type: TYPES[extension(clip)] });

// Some browsers have no share sheet, or have one that will not take files
export const canShareFiles = (files) => {
    try {
        const probe = files || [new File([''], 'clip.mp4', { type: 'video/mp4' })];
        return Boolean(navigator.share && navigator.canShare?.({ files: probe }));
    } catch {
        return false;
    }
};

export const sizeLabel = (bytes) => (bytes > 0 ? `${Math.max(bytes / 1e6, 0.1).toFixed(1)} MB` : '');

// onProgress is given how much has arrived, from 0 to 1
export const fetchClip = async (clip, { signal, onProgress } = {}) => {
    // Not from the cache: the player's copy was fetched without permission to
    // read it, and the browser would refuse to hand that one over
    const response = await fetch(clip.uri, { cache: 'no-store', signal });
    if (!response.ok) throw new Error(`Could not get the clip (${response.status})`);
    const total = Number(response.headers.get('Content-Length')) || Number(clip.video_size) || 0;
    if (!total || !response.body?.getReader) return response.blob();

    const reader = response.body.getReader();
    const parts = [];
    let loaded = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return new Blob(parts);
        parts.push(value);
        loaded += value.length;
        onProgress?.(Math.min(loaded / total, 1));
    }
};
