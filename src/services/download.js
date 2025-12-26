/**
 * Download Service - Stream Video Download Manager
 * Handles downloading stream videos with progress tracking
 */

import { db } from './db';

// Active downloads map (for tracking in-progress downloads)
const activeDownloads = new Map();

// Download status constants
export const DownloadStatus = {
    PENDING: 'pending',
    DOWNLOADING: 'downloading',
    PAUSED: 'paused',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled'
};

// ============================================
// DOWNLOAD CRUD
// ============================================

export async function createDownload(download) {
    const id = await db.downloads.add({
        ...download,
        status: DownloadStatus.PENDING,
        progress: 0,
        speed: 0,
        eta: null,
        downloadedSize: 0,
        localPath: null,
        createdAt: new Date(),
        completedAt: null,
        error: null
    });
    return db.downloads.get(id);
}

export async function getDownloads() {
    return db.downloads.orderBy('createdAt').reverse().toArray();
}

export async function getDownload(id) {
    return db.downloads.get(id);
}

export async function getDownloadsByStatus(status) {
    return db.downloads.where('status').equals(status).toArray();
}

export async function updateDownload(id, updates) {
    await db.downloads.update(id, updates);
    return db.downloads.get(id);
}

export async function deleteDownload(id) {
    // Cancel if active
    if (activeDownloads.has(id)) {
        activeDownloads.get(id).abort();
        activeDownloads.delete(id);
    }
    await db.downloads.delete(id);
}

export async function getDownloadStats() {
    const downloads = await db.downloads.toArray();
    const totalSize = downloads
        .filter(d => d.status === DownloadStatus.COMPLETED)
        .reduce((acc, d) => acc + (d.fileSize || 0), 0);

    return {
        total: downloads.length,
        completed: downloads.filter(d => d.status === DownloadStatus.COMPLETED).length,
        inProgress: downloads.filter(d => d.status === DownloadStatus.DOWNLOADING).length,
        failed: downloads.filter(d => d.status === DownloadStatus.FAILED).length,
        totalStorageUsed: totalSize
    };
}

// ============================================
// DOWNLOAD FUNCTIONS
// ============================================

/**
 * Start downloading a stream video
 * @param {string} url - Video URL to download
 * @param {string} title - Video title
 * @param {function} onProgress - Progress callback ({ percent, speed, eta, downloaded, total })
 * @returns {Promise<object>} - Download record
 */
export async function startDownload(url, title, onProgress = null) {
    // Create download record
    const download = await createDownload({
        url,
        title,
        sourceUrl: url,
        fileSize: 0
    });

    try {
        // Create abort controller for cancellation
        const controller = new AbortController();
        activeDownloads.set(download.id, controller);

        // Update status to downloading
        await updateDownload(download.id, { status: DownloadStatus.DOWNLOADING });

        // Start fetch with streaming
        const response = await fetch(url, {
            signal: controller.signal,
            mode: 'cors'
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const contentLength = parseInt(response.headers.get('content-length') || '0');
        await updateDownload(download.id, { fileSize: contentLength });

        const reader = response.body.getReader();
        const chunks = [];
        let downloadedSize = 0;
        let startTime = Date.now();
        let lastUpdate = startTime;

        while (true) {
            const { done, value } = await reader.read();

            if (done) break;

            chunks.push(value);
            downloadedSize += value.length;

            // Calculate progress
            const now = Date.now();
            const elapsed = (now - startTime) / 1000;
            const speed = downloadedSize / elapsed; // bytes per second
            const remaining = contentLength > 0 ? (contentLength - downloadedSize) / speed : 0;
            const percent = contentLength > 0 ? Math.round((downloadedSize / contentLength) * 100) : 0;

            // Update every 500ms to avoid too many DB writes
            if (now - lastUpdate > 500) {
                await updateDownload(download.id, {
                    progress: percent,
                    speed: Math.round(speed),
                    eta: Math.round(remaining),
                    downloadedSize
                });
                lastUpdate = now;
            }

            // Call progress callback
            if (onProgress) {
                onProgress({
                    percent,
                    speed,
                    eta: remaining,
                    downloaded: downloadedSize,
                    total: contentLength
                });
            }
        }

        // Combine chunks into blob
        const blob = new Blob(chunks, { type: 'video/mp4' });

        // Store in IndexedDB (or use File System Access API if available)
        const blobUrl = URL.createObjectURL(blob);

        // Mark as completed
        await updateDownload(download.id, {
            status: DownloadStatus.COMPLETED,
            progress: 100,
            downloadedSize: blob.size,
            fileSize: blob.size,
            localPath: blobUrl, // In browser, we store blob URL; native app would use file path
            completedAt: new Date()
        });

        // Store blob separately
        await db.resourceBlobs.add({
            resourceId: `download_${download.id}`,
            blob,
            mimeType: 'video/mp4'
        });

        activeDownloads.delete(download.id);

        return await getDownload(download.id);

    } catch (error) {
        if (error.name === 'AbortError') {
            await updateDownload(download.id, {
                status: DownloadStatus.CANCELLED,
                error: 'Download cancelled by user'
            });
        } else {
            await updateDownload(download.id, {
                status: DownloadStatus.FAILED,
                error: error.message
            });
        }

        activeDownloads.delete(download.id);
        throw error;
    }
}

/**
 * Pause a download
 */
export async function pauseDownload(id) {
    if (activeDownloads.has(id)) {
        activeDownloads.get(id).abort();
        activeDownloads.delete(id);
        await updateDownload(id, { status: DownloadStatus.PAUSED });
    }
}

/**
 * Resume a paused download
 */
export async function resumeDownload(id, onProgress = null) {
    const download = await getDownload(id);
    if (!download || download.status !== DownloadStatus.PAUSED) {
        throw new Error('Download not found or not paused');
    }

    // Restart download (without range support for simplicity)
    return startDownload(download.url, download.title, onProgress);
}

/**
 * Cancel a download
 */
export async function cancelDownload(id) {
    if (activeDownloads.has(id)) {
        activeDownloads.get(id).abort();
        activeDownloads.delete(id);
    }
    await updateDownload(id, { status: DownloadStatus.CANCELLED });
}

/**
 * Retry a failed download
 */
export async function retryDownload(id, onProgress = null) {
    const download = await getDownload(id);
    if (!download) {
        throw new Error('Download not found');
    }

    // Delete old record and start fresh
    await deleteDownload(id);
    return startDownload(download.url, download.title, onProgress);
}

/**
 * Get downloaded video blob
 */
export async function getDownloadedBlob(downloadId) {
    const blobRecord = await db.resourceBlobs
        .where('resourceId')
        .equals(`download_${downloadId}`)
        .first();
    return blobRecord?.blob || null;
}

/**
 * Move downloaded video to a chapter as a resource
 */
export async function moveDownloadToChapter(downloadId, chapterId) {
    const download = await getDownload(downloadId);
    if (!download || download.status !== DownloadStatus.COMPLETED) {
        throw new Error('Download not completed');
    }

    // Get the blob
    const blob = await getDownloadedBlob(downloadId);
    if (!blob) {
        throw new Error('Downloaded file not found');
    }

    // Import createResource from db
    const { createResource } = await import('./db.js');

    // Create resource in chapter
    const resource = await createResource({
        chapterId,
        type: 'video',
        title: download.title,
        metadata: {
            duration: 0,
            lastPosition: 0,
            watchedPercent: 0,
            sourceUrl: download.sourceUrl,
            downloadedAt: download.completedAt
        }
    }, blob);

    // Delete download record (keep the blob, it's now linked to resource)
    // Actually, we need to move the blob
    await db.resourceBlobs.where('resourceId').equals(`download_${downloadId}`).modify({
        resourceId: resource.id
    });

    await db.downloads.delete(downloadId);

    return resource;
}

/**
 * Format bytes to human readable
 */
export function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/**
 * Format speed to human readable
 */
export function formatSpeed(bytesPerSecond) {
    return formatBytes(bytesPerSecond) + '/s';
}

/**
 * Format ETA to human readable
 */
export function formatETA(seconds) {
    if (!seconds || seconds < 0) return '--:--';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default {
    startDownload,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    retryDownload,
    moveDownloadToChapter,
    getDownloads,
    getDownload,
    getDownloadsByStatus,
    deleteDownload,
    getDownloadStats,
    getDownloadedBlob,
    DownloadStatus,
    formatBytes,
    formatSpeed,
    formatETA
};
