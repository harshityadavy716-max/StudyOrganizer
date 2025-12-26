/**
 * FFmpeg Service - M2TS to MP4 Transmux
 * Uses ffmpeg.wasm for browser-based video conversion
 */

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpeg = null;
let isLoaded = false;

/**
 * Initialize FFmpeg instance
 * @param {function} onProgress - Progress callback (0-100)
 * @returns {Promise<FFmpeg>}
 */
export async function initFFmpeg(onProgress = null) {
    if (ffmpeg && isLoaded) {
        return ffmpeg;
    }

    ffmpeg = new FFmpeg();

    // Set up progress handler
    ffmpeg.on('progress', ({ progress }) => {
        if (onProgress) {
            onProgress(Math.round(progress * 100));
        }
    });

    // Log messages for debugging
    ffmpeg.on('log', ({ message }) => {
        console.log('[FFmpeg]', message);
    });

    // Load FFmpeg core from CDN
    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';

    try {
        await ffmpeg.load({
            coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
            wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        });
        isLoaded = true;
        return ffmpeg;
    } catch (error) {
        console.error('Failed to load FFmpeg:', error);
        throw new Error('Failed to initialize video converter. Please try again.');
    }
}

/**
 * Check if a file is M2TS format
 * @param {File} file 
 * @returns {boolean}
 */
export function isM2TSFile(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    return extension === 'm2ts' || extension === 'mts';
}

/**
 * Transmux M2TS to MP4 (no re-encoding)
 * Uses stream copy for zero quality loss
 * @param {File} file - Input M2TS file
 * @param {function} onProgress - Progress callback (0-100)
 * @returns {Promise<Blob>} - Output MP4 blob
 */
export async function transmuxToMP4(file, onProgress = null) {
    // Validate file type
    if (!isM2TSFile(file)) {
        throw new Error('Only .m2ts files are supported for conversion');
    }

    // Report initial progress
    if (onProgress) onProgress(0);

    // Initialize FFmpeg
    const ff = await initFFmpeg((p) => {
        // Scale progress: 10-90% for actual conversion
        if (onProgress) onProgress(10 + Math.round(p * 0.8));
    });

    const inputName = 'input.m2ts';
    const outputName = 'output.mp4';

    try {
        // Write input file to FFmpeg virtual filesystem
        if (onProgress) onProgress(5);
        await ff.writeFile(inputName, await fetchFile(file));

        if (onProgress) onProgress(10);

        // Re-encode to H.264 - stream copy often fails with M2TS
        // Using ultrafast preset for maximum speed
        await ff.exec([
            '-i', inputName,
            '-c:v', 'libx264',
            '-preset', 'ultrafast',    // Fastest encoding
            '-tune', 'fastdecode',     // Optimize for fast decoding
            '-crf', '23',              // Good quality (lower = better, 18-28 range)
            '-c:a', 'aac',
            '-b:a', '128k',
            '-movflags', '+faststart', // Optimize for web playback
            '-y',                      // Overwrite output
            outputName
        ]);

        if (onProgress) onProgress(95);

        // Read output file
        const data = await ff.readFile(outputName);

        // Clean up
        await ff.deleteFile(inputName);
        await ff.deleteFile(outputName);

        if (onProgress) onProgress(100);

        // Create blob from output
        return new Blob([data.buffer], { type: 'video/mp4' });

    } catch (error) {
        console.error('Transmux failed:', error);

        // Try to clean up on error
        try {
            await ff.deleteFile(inputName);
            await ff.deleteFile(outputName);
        } catch { }

        throw new Error('Video conversion failed. The file may be corrupted or in an unsupported format.');
    }
}

/**
 * Get video duration from a file
 * @param {Blob} blob - Video blob
 * @returns {Promise<number>} - Duration in seconds
 */
export function getVideoDuration(blob) {
    return new Promise((resolve, reject) => {
        const video = document.createElement('video');
        video.preload = 'metadata';

        video.onloadedmetadata = () => {
            URL.revokeObjectURL(video.src);
            resolve(video.duration);
        };

        video.onerror = () => {
            URL.revokeObjectURL(video.src);
            reject(new Error('Failed to read video metadata'));
        };

        video.src = URL.createObjectURL(blob);
    });
}

/**
 * Create a thumbnail from video
 * @param {Blob} blob - Video blob
 * @param {number} time - Time in seconds to capture
 * @returns {Promise<Blob>} - Thumbnail image blob
 */
export function createVideoThumbnail(blob, time = 1) {
    return new Promise((resolve, reject) => {
        const video = document.createElement('video');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        video.preload = 'metadata';
        video.muted = true;

        video.onloadedmetadata = () => {
            video.currentTime = Math.min(time, video.duration);
        };

        video.onseeked = () => {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);

            canvas.toBlob((thumbnailBlob) => {
                URL.revokeObjectURL(video.src);
                resolve(thumbnailBlob);
            }, 'image/jpeg', 0.8);
        };

        video.onerror = () => {
            URL.revokeObjectURL(video.src);
            reject(new Error('Failed to create thumbnail'));
        };

        video.src = URL.createObjectURL(blob);
    });
}

export default {
    initFFmpeg,
    isM2TSFile,
    transmuxToMP4,
    getVideoDuration,
    createVideoThumbnail
};
