/**
 * mpegts.js Service
 * Handles MPEG-TS stream playback for m2ts files
 */

import mpegts from 'mpegts.js';

/**
 * Check if mpegts.js is supported in the current browser
 * @returns {boolean}
 */
export function isMpegtsSupported() {
    return mpegts.getFeatureList().mseLivePlayback;
}

/**
 * Check if a file/URL is m2ts format
 * @param {string} url - File URL or name
 * @returns {boolean}
 */
export function isM2TSFile(url) {
    if (!url) return false;
    const lowerUrl = url.toLowerCase();
    return lowerUrl.endsWith('.m2ts') || lowerUrl.endsWith('.mts') ||
        lowerUrl.includes('.m2ts?') || lowerUrl.includes('.mts?');
}

/**
 * Create and initialize mpegts player for local file playback
 * @param {HTMLVideoElement} videoElement - Video element to attach player to
 * @param {string} url - URL of the m2ts file (blob URL)
 * @param {Object} config - Optional configuration
 * @returns {Object} - mpegts player instance
 */
export function createMpegtsPlayer(videoElement, url, config = {}) {
    if (!videoElement) {
        throw new Error('Video element is required');
    }

    if (!isMpegtsSupported()) {
        throw new Error('Your browser does not support MPEG-TS playback');
    }

    // Configuration optimized for LOCAL file playback (not streaming)
    // Key settings for full seeking support:
    // - isLive: false - indicates this is NOT a live stream
    // - lazyLoad: false - loads entire file for seeking to work
    // - enableStashBuffer: true with large buffer for smooth playback
    const defaultConfig = {
        type: 'mse',           // Use Media Source Extensions
        isLive: false,         // NOT a live stream - enables seeking
        lazyLoad: false,       // Load entire file immediately for seeking
        lazyLoadMaxDuration: 0, // No lazy load limit
        lazyLoadRecoverDuration: 0,
        enableWorker: true,    // Use web worker for better performance
        enableStashBuffer: true,
        stashInitialSize: 1024 * 1024, // 1MB initial buffer
        autoCleanupSourceBuffer: false, // Don't auto-cleanup for better seeking
        autoCleanupMaxBackwardDuration: 300, // Keep 5 minutes backward
        autoCleanupMinBackwardDuration: 180, // Minimum 3 minutes
        fixAudioTimestampGap: true,
        accurateSeek: true,    // Enable accurate seeking
        seekType: 'range',     // Use range seeking for local files
        reuseRedirectedURL: true,
        ...config
    };

    try {
        const player = mpegts.createPlayer({
            type: 'mpegts',
            url: url,
            isLive: false,     // Explicitly set on media config too
            hasAudio: true,
            hasVideo: true
        }, defaultConfig);

        player.attachMediaElement(videoElement);

        // Set up error handling
        player.on(mpegts.Events.ERROR, (errorType, errorDetail, errorInfo) => {
            console.error('mpegts.js error:', errorType, errorDetail, errorInfo);
        });

        // Log when metadata is loaded
        player.on(mpegts.Events.METADATA_ARRIVED, (metadata) => {
            console.log('mpegts.js metadata loaded:', metadata);
        });

        return player;
    } catch (error) {
        console.error('Failed to create mpegts player:', error);
        throw error;
    }
}

/**
 * Destroy mpegts player and clean up resources
 * @param {Object} player - mpegts player instance
 */
export function destroyMpegtsPlayer(player) {
    if (player) {
        try {
            player.pause();
            player.unload();
            player.detachMediaElement();
            player.destroy();
        } catch (error) {
            console.error('Error destroying mpegts player:', error);
        }
    }
}

/**
 * Load and play a video with mpegts player
 * @param {Object} player - mpegts player instance
 */
export function loadAndPlay(player) {
    if (player) {
        try {
            player.load();
        } catch (error) {
            console.error('Error loading mpegts stream:', error);
            throw error;
        }
    }
}

export default {
    isMpegtsSupported,
    isM2TSFile,
    createMpegtsPlayer,
    destroyMpegtsPlayer,
    loadAndPlay
};
