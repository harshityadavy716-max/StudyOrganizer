/**
 * Conversion Queue Service
 * Manages M2TS to MP4 background conversions with progress tracking
 */

import { db } from './db';
import { transmuxToMP4 } from './ffmpeg';
import { showNotification } from './notification';

// Conversion status constants
export const ConversionStatus = {
    PENDING: 'pending',
    CONVERTING: 'converting',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled'
};

// Current conversion state
let isProcessing = false;
let currentConversionId = null;
let progressCallbacks = new Map();

// ============================================
// CONVERSION CRUD
// ============================================

export async function createConversion(conversion) {
    const id = await db.conversions.add({
        ...conversion,
        status: ConversionStatus.PENDING,
        progress: 0,
        speed: 0,
        createdAt: new Date(),
        completedAt: null,
        error: null
    });

    // Auto-start processing if not already running
    if (!isProcessing) {
        processQueue();
    }

    return db.conversions.get(id);
}

export async function getConversions() {
    return db.conversions.orderBy('createdAt').reverse().toArray();
}

export async function getConversion(id) {
    return db.conversions.get(id);
}

export async function getPendingConversions() {
    return db.conversions.where('status').equals(ConversionStatus.PENDING).toArray();
}

export async function getActiveConversions() {
    return db.conversions
        .where('status')
        .anyOf([ConversionStatus.PENDING, ConversionStatus.CONVERTING])
        .toArray();
}

export async function updateConversion(id, updates) {
    await db.conversions.update(id, updates);
    return db.conversions.get(id);
}

export async function deleteConversion(id) {
    // Cancel if currently processing
    if (currentConversionId === id) {
        // Can't really abort FFmpeg mid-conversion, but mark as cancelled
        currentConversionId = null;
    }
    await db.conversions.delete(id);
}

export async function getConversionStats() {
    const conversions = await db.conversions.toArray();
    return {
        total: conversions.length,
        pending: conversions.filter(c => c.status === ConversionStatus.PENDING).length,
        converting: conversions.filter(c => c.status === ConversionStatus.CONVERTING).length,
        completed: conversions.filter(c => c.status === ConversionStatus.COMPLETED).length,
        failed: conversions.filter(c => c.status === ConversionStatus.FAILED).length
    };
}

// ============================================
// QUEUE PROCESSING
// ============================================

/**
 * Queue an M2TS file for conversion
 * @param {File} file - M2TS file to convert
 * @param {number} resourceId - Associated resource ID
 * @param {number} chapterId - Chapter ID for the resource
 * @returns {Promise<object>} - Conversion record
 */
export async function queueConversion(file, resourceId, chapterId) {
    // Store the file blob temporarily
    const tempBlobId = `temp_conversion_${Date.now()}`;
    await db.resourceBlobs.add({
        resourceId: tempBlobId,
        blob: file,
        mimeType: file.type || 'video/mp2t'
    });

    const conversion = await createConversion({
        resourceId,
        chapterId,
        originalFileName: file.name,
        tempBlobId,
        fileSize: file.size
    });

    // Show notification
    showNotification('📥 Conversion Queued', {
        body: `"${file.name}" will be converted to MP4`,
        tag: `conversion-${conversion.id}`
    });

    return conversion;
}

/**
 * Process the conversion queue
 */
export async function processQueue() {
    if (isProcessing) return;

    const pending = await getPendingConversions();
    if (pending.length === 0) {
        isProcessing = false;
        return;
    }

    isProcessing = true;

    for (const conversion of pending) {
        try {
            await processConversion(conversion);
        } catch (error) {
            console.error('Conversion failed:', error);
            await updateConversion(conversion.id, {
                status: ConversionStatus.FAILED,
                error: error.message
            });
        }
    }

    isProcessing = false;
}

/**
 * Process a single conversion
 */
async function processConversion(conversion) {
    currentConversionId = conversion.id;

    // Update status to converting
    await updateConversion(conversion.id, {
        status: ConversionStatus.CONVERTING,
        progress: 0
    });

    // Notify start
    showNotification('⚙️ Converting Video', {
        body: `Converting "${conversion.originalFileName}" to MP4...`,
        tag: `conversion-${conversion.id}`
    });

    // Get the stored file blob
    const blobRecord = await db.resourceBlobs
        .where('resourceId')
        .equals(conversion.tempBlobId)
        .first();

    if (!blobRecord) {
        throw new Error('Source file not found');
    }

    const file = new File([blobRecord.blob], conversion.originalFileName, {
        type: blobRecord.mimeType
    });

    let lastNotifiedProgress = 0;
    let lastDbProgress = 0;

    // Convert using FFmpeg - progress is already 0-100 from FFmpeg
    // Note: Progress callback must be synchronous - we update DB after conversion
    const mp4Blob = await transmuxToMP4(file, (progress) => {
        // progress is 0-100 from FFmpeg
        const progressPercent = Math.round(progress);

        // Store for later DB update (don't await in callback!)
        lastDbProgress = progressPercent;

        // Call any registered callbacks synchronously
        const callback = progressCallbacks.get(conversion.id);
        if (callback) {
            callback(progressPercent / 100);
        }

        // Log progress for debugging
        if (progressPercent % 10 === 0 && progressPercent !== lastNotifiedProgress) {
            console.log(`Conversion ${conversion.id}: ${progressPercent}%`);
            lastNotifiedProgress = progressPercent;
        }
    });

    // Update final progress in DB after conversion completes
    await updateConversion(conversion.id, { progress: 100 });

    // Clean up temp blob
    await db.resourceBlobs.where('resourceId').equals(conversion.tempBlobId).delete();

    // Store the converted MP4 blob
    await db.resourceBlobs.add({
        resourceId: conversion.resourceId,
        blob: mp4Blob,
        mimeType: 'video/mp4'
    });

    // Update resource metadata to mark as MP4
    const { updateResource, getResource } = await import('./db.js');
    const resource = await getResource(conversion.resourceId);
    if (resource) {
        await updateResource(conversion.resourceId, {
            metadata: {
                ...resource.metadata,
                fileFormat: 'mp4',
                wasConverted: true,
                convertedAt: new Date().toISOString()
            }
        });
    }

    // Mark conversion as complete
    await updateConversion(conversion.id, {
        status: ConversionStatus.COMPLETED,
        progress: 100,
        completedAt: new Date()
    });

    // Notify completion
    showNotification('✅ Conversion Complete', {
        body: `"${conversion.originalFileName}" is ready to play!`,
        tag: `conversion-${conversion.id}`
    });

    currentConversionId = null;
}

/**
 * Cancel a pending conversion
 */
export async function cancelConversion(id) {
    const conversion = await getConversion(id);
    if (!conversion) return;

    if (conversion.status === ConversionStatus.PENDING) {
        // Clean up temp blob
        if (conversion.tempBlobId) {
            await db.resourceBlobs.where('resourceId').equals(conversion.tempBlobId).delete();
        }
        await updateConversion(id, {
            status: ConversionStatus.CANCELLED
        });
    }
}

/**
 * Retry a failed conversion
 */
export async function retryConversion(id) {
    const conversion = await getConversion(id);
    if (!conversion || conversion.status !== ConversionStatus.FAILED) return;

    await updateConversion(id, {
        status: ConversionStatus.PENDING,
        progress: 0,
        error: null
    });

    if (!isProcessing) {
        processQueue();
    }
}

/**
 * Register a progress callback for a conversion
 */
export function onConversionProgress(id, callback) {
    progressCallbacks.set(id, callback);
    return () => progressCallbacks.delete(id);
}

/**
 * Check if a conversion is in progress
 */
export function isConversionInProgress() {
    return isProcessing;
}

/**
 * Get the current conversion ID
 */
export function getCurrentConversionId() {
    return currentConversionId;
}

/**
 * Initialize queue processing on app start
 * Resumes any pending conversions
 */
export async function initConversionQueue() {
    const pending = await getPendingConversions();
    if (pending.length > 0) {
        console.log(`Resuming ${pending.length} pending conversions`);
        processQueue();
    }
}

export default {
    ConversionStatus,
    queueConversion,
    getConversions,
    getConversion,
    getPendingConversions,
    getActiveConversions,
    getConversionStats,
    cancelConversion,
    retryConversion,
    onConversionProgress,
    isConversionInProgress,
    getCurrentConversionId,
    initConversionQueue
};
