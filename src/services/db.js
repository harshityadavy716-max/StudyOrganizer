/**
 * Study Organizer - IndexedDB Database Service
 * Uses Dexie.js for IndexedDB wrapper
 */

import Dexie from 'dexie';

// Create database instance
export const db = new Dexie('StudyOrganizerDB');

// Define schema - Version 3 with conversions
db.version(3).stores({
    // Subjects table
    subjects: '++id, name, color, icon, createdAt, order',

    // Chapters table
    chapters: '++id, subjectId, name, order, completionPercent, createdAt',

    // Resources table (videos, PDFs, notes, images, links, streams)
    resources: '++id, chapterId, type, title, starred, createdAt, lastOpened, [chapterId+type]',

    // Resource blobs (stored separately for performance)
    resourceBlobs: '++id, resourceId, blob, mimeType',

    // Tests table
    tests: '++id, title, completedAt, score, [scope.subjectIds], [scope.chapterIds]',

    // Mistakes table
    mistakes: '++id, testId, category, revisionCount, lastRevised, createdAt',

    // Study sessions for analytics
    studySessions: '++id, resourceId, date, duration, type',

    // Daily streaks
    streaks: '++id, date',

    // Settings (key-value store)
    settings: 'key, value',

    // Alarms and reminders
    alarms: '++id, type, targetId, scheduledAt, completed, title',

    // Downloads table (for stream video downloads)
    downloads: '++id, url, title, status, progress, speed, eta, fileSize, downloadedSize, localPath, sourceUrl, createdAt, completedAt, error',

    // Conversions table (for M2TS to MP4 conversion jobs)
    conversions: '++id, resourceId, status, progress, speed, createdAt, completedAt, error, originalFileName'
});


// ============================================
// SUBJECTS CRUD
// ============================================

export async function createSubject(subject) {
    const id = await db.subjects.add({
        ...subject,
        createdAt: new Date(),
        order: await db.subjects.count()
    });
    return db.subjects.get(id);
}

export async function getSubjects() {
    return db.subjects.orderBy('order').toArray();
}

export async function getSubject(id) {
    return db.subjects.get(id);
}

export async function updateSubject(id, updates) {
    await db.subjects.update(id, updates);
    return db.subjects.get(id);
}

export async function deleteSubject(id) {
    // Delete all chapters and resources in this subject
    const chapters = await db.chapters.where('subjectId').equals(id).toArray();
    for (const chapter of chapters) {
        await deleteChapter(chapter.id);
    }
    await db.subjects.delete(id);
}

// ============================================
// CHAPTERS CRUD
// ============================================

export async function createChapter(chapter) {
    const count = await db.chapters.where('subjectId').equals(chapter.subjectId).count();
    const id = await db.chapters.add({
        ...chapter,
        completionPercent: 0,
        createdAt: new Date(),
        order: count
    });
    return db.chapters.get(id);
}

export async function getChapters(subjectId) {
    return db.chapters.where('subjectId').equals(subjectId).sortBy('order');
}

export async function getChapter(id) {
    return db.chapters.get(id);
}

export async function updateChapter(id, updates) {
    await db.chapters.update(id, updates);
    return db.chapters.get(id);
}

export async function deleteChapter(id) {
    // Delete all resources in this chapter
    const resources = await db.resources.where('chapterId').equals(id).toArray();
    for (const resource of resources) {
        await deleteResource(resource.id);
    }
    await db.chapters.delete(id);
}

// ============================================
// RESOURCES CRUD
// ============================================

export async function createResource(resource, blob = null) {
    const id = await db.resources.add({
        ...resource,
        starred: false,
        createdAt: new Date(),
        lastOpened: null,
        metadata: resource.metadata || {}
    });

    // Store blob separately if provided
    if (blob) {
        await db.resourceBlobs.add({
            resourceId: id,
            blob,
            mimeType: blob.type
        });
    }

    return db.resources.get(id);
}

export async function getResources(chapterId, type = null) {
    let query = db.resources.where('chapterId').equals(chapterId);
    const resources = await query.toArray();

    if (type) {
        return resources.filter(r => r.type === type);
    }
    return resources;
}

export async function getResource(id) {
    return db.resources.get(id);
}

export async function getResourceBlob(resourceId) {
    const blob = await db.resourceBlobs.where('resourceId').equals(resourceId).first();
    return blob?.blob || null;
}

export async function updateResource(id, updates) {
    await db.resources.update(id, updates);
    return db.resources.get(id);
}

export async function updateResourceBlob(resourceId, blob) {
    const existing = await db.resourceBlobs.where('resourceId').equals(resourceId).first();
    if (existing) {
        await db.resourceBlobs.update(existing.id, { blob, mimeType: blob.type });
    } else {
        await db.resourceBlobs.add({ resourceId, blob, mimeType: blob.type });
    }
}

export async function deleteResource(id) {
    await db.resourceBlobs.where('resourceId').equals(id).delete();
    await db.resources.delete(id);
}

export async function getStarredResources() {
    return db.resources.where('starred').equals(true).toArray();
}

export async function getRecentResources(limit = 10) {
    return db.resources
        .orderBy('lastOpened')
        .reverse()
        .filter(r => r.lastOpened !== null)
        .limit(limit)
        .toArray();
}

export async function searchResources(query) {
    const lowerQuery = query.toLowerCase();
    return db.resources
        .filter(r => r.title.toLowerCase().includes(lowerQuery))
        .toArray();
}

// ============================================
// TESTS CRUD
// ============================================

export async function createTest(test) {
    const id = await db.tests.add({
        ...test,
        completedAt: null,
        score: null
    });
    return db.tests.get(id);
}

export async function getTests() {
    return db.tests.orderBy('completedAt').reverse().toArray();
}

export async function getTest(id) {
    return db.tests.get(id);
}

export async function updateTest(id, updates) {
    await db.tests.update(id, updates);
    return db.tests.get(id);
}

export async function deleteTest(id) {
    // Also delete related mistakes
    await db.mistakes.where('testId').equals(id).delete();
    await db.tests.delete(id);
}

// ============================================
// MISTAKES CRUD
// ============================================

export async function createMistake(mistake) {
    const id = await db.mistakes.add({
        ...mistake,
        revisionCount: 0,
        lastRevised: null,
        createdAt: new Date()
    });
    return db.mistakes.get(id);
}

export async function getMistakes(category = null) {
    if (category) {
        return db.mistakes.where('category').equals(category).toArray();
    }
    return db.mistakes.toArray();
}

export async function updateMistake(id, updates) {
    await db.mistakes.update(id, updates);
    return db.mistakes.get(id);
}

export async function markMistakeRevised(id) {
    const mistake = await db.mistakes.get(id);
    await db.mistakes.update(id, {
        revisionCount: (mistake.revisionCount || 0) + 1,
        lastRevised: new Date()
    });
}

export async function deleteMistake(id) {
    await db.mistakes.delete(id);
}

// ============================================
// STUDY SESSIONS & ANALYTICS
// ============================================

export async function logStudySession(session) {
    return db.studySessions.add({
        ...session,
        date: new Date()
    });
}

export async function getStudySessions(startDate, endDate) {
    return db.studySessions
        .where('date')
        .between(startDate, endDate)
        .toArray();
}

export async function getTodayStudyTime() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const sessions = await db.studySessions
        .where('date')
        .between(today, tomorrow)
        .toArray();

    return sessions.reduce((total, s) => total + (s.duration || 0), 0);
}

export async function recordStreak() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const existing = await db.streaks.where('date').equals(today).first();
    if (!existing) {
        await db.streaks.add({ date: today });
    }
}

export async function getCurrentStreak() {
    const streaks = await db.streaks.orderBy('date').reverse().toArray();
    if (streaks.length === 0) return 0;

    let count = 0;
    let expectedDate = new Date();
    expectedDate.setHours(0, 0, 0, 0);

    for (const streak of streaks) {
        const streakDate = new Date(streak.date);
        streakDate.setHours(0, 0, 0, 0);

        if (streakDate.getTime() === expectedDate.getTime()) {
            count++;
            expectedDate.setDate(expectedDate.getDate() - 1);
        } else if (streakDate.getTime() === expectedDate.getTime() - 86400000) {
            count++;
            expectedDate = streakDate;
            expectedDate.setDate(expectedDate.getDate() - 1);
        } else {
            break;
        }
    }

    return count;
}

// ============================================
// SETTINGS
// ============================================

export async function getSetting(key, defaultValue = null) {
    const setting = await db.settings.get(key);
    return setting?.value ?? defaultValue;
}

export async function setSetting(key, value) {
    await db.settings.put({ key, value });
}

export async function getAllSettings() {
    const settings = await db.settings.toArray();
    return settings.reduce((acc, s) => {
        acc[s.key] = s.value;
        return acc;
    }, {});
}

// ============================================
// BACKUP & RESTORE
// ============================================

export async function exportDatabase() {
    const data = {
        subjects: await db.subjects.toArray(),
        chapters: await db.chapters.toArray(),
        resources: await db.resources.toArray(),
        tests: await db.tests.toArray(),
        mistakes: await db.mistakes.toArray(),
        settings: await db.settings.toArray(),
        alarms: await db.alarms.toArray(),
        streaks: await db.streaks.toArray(),
        exportedAt: new Date().toISOString()
    };

    // Note: Blobs are not exported (too large)
    // User should backup video/PDF files separately

    return JSON.stringify(data, null, 2);
}

export async function importDatabase(jsonData) {
    const data = JSON.parse(jsonData);

    await db.transaction('rw',
        [db.subjects, db.chapters, db.resources, db.tests, db.mistakes, db.settings, db.alarms, db.streaks],
        async () => {
            // Clear existing data
            await db.subjects.clear();
            await db.chapters.clear();
            await db.resources.clear();
            await db.tests.clear();
            await db.mistakes.clear();
            await db.settings.clear();
            await db.alarms.clear();
            await db.streaks.clear();

            // Import new data
            if (data.subjects) await db.subjects.bulkAdd(data.subjects);
            if (data.chapters) await db.chapters.bulkAdd(data.chapters);
            if (data.resources) await db.resources.bulkAdd(data.resources);
            if (data.tests) await db.tests.bulkAdd(data.tests);
            if (data.mistakes) await db.mistakes.bulkAdd(data.mistakes);
            if (data.settings) await db.settings.bulkAdd(data.settings);
            if (data.alarms) await db.alarms.bulkAdd(data.alarms);
            if (data.streaks) await db.streaks.bulkAdd(data.streaks);
        }
    );
}

// ============================================
// CALCULATE CHAPTER COMPLETION
// ============================================

export async function calculateChapterCompletion(chapterId) {
    const resources = await getResources(chapterId);

    // Only count videos for progress
    const videos = resources.filter(r => r.type === 'video');
    if (videos.length === 0) return 0;

    let totalProgress = 0;
    for (const video of videos) {
        totalProgress += video.metadata?.watchedPercent || 0;
    }

    const completion = Math.round(totalProgress / videos.length);
    await updateChapter(chapterId, { completionPercent: completion });
    return completion;
}

// ============================================
// ALARMS CRUD
// ============================================

export async function createAlarm(alarm) {
    const id = await db.alarms.add({
        ...alarm,
        completed: false,
        createdAt: new Date()
    });
    return db.alarms.get(id);
}

export async function getAlarms() {
    return db.alarms.filter(a => !a.completed).toArray();
}

export async function getAlarm(id) {
    return db.alarms.get(id);
}

export async function updateAlarm(id, updates) {
    await db.alarms.update(id, updates);
    return db.alarms.get(id);
}

export async function deleteAlarm(id) {
    return db.alarms.delete(id);
}

export async function completeAlarm(id) {
    return db.alarms.update(id, { completed: true });
}

export default db;
