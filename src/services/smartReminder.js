/**
 * Smart Reminder Service
 * Handles intelligent study notifications with AI-generated schedules
 */

import { getSetting, setSetting } from './db';
import { showNotification, playNotificationSound } from './notification';
import { sendMessage } from './gemini';

// Constants
const MAX_NOTIFICATIONS_WITH_API = 8;
const MAX_NOTIFICATIONS_WITHOUT_API = 5;
const SCHEDULE_DURATION_DAYS = 7;

// Store for scheduled timeouts
let scheduledTimeouts = [];
let alarmAudio = null;

/**
 * Initialize the smart reminder system
 */
export async function initSmartReminders() {
    console.log('Initializing Smart Reminder System...');

    // Check if we need to generate a new schedule
    const schedule = await getSetting('notificationSchedule');
    const lastGenerated = await getSetting('scheduleGeneratedAt');

    if (!schedule || needsNewSchedule(lastGenerated)) {
        await generateNotificationSchedule();
    } else {
        // Load existing schedule
        await scheduleNotifications(schedule);
    }
}

/**
 * Check if we need to generate a new schedule (1 day or less remaining)
 */
function needsNewSchedule(lastGeneratedStr) {
    if (!lastGeneratedStr) return true;

    const lastGenerated = new Date(lastGeneratedStr);
    const expiresAt = new Date(lastGenerated.getTime() + (SCHEDULE_DURATION_DAYS - 1) * 24 * 60 * 60 * 1000);
    const now = new Date();

    return now >= expiresAt;
}

/**
 * Get user study summary for AI context
 */
export async function getUserStudySummary() {
    try {
        // Import db functions
        const { getStudySessions, getSubjects, getChapters, getResources } = await import('./db');

        const sessions = await getStudySessions();
        const subjects = await getSubjects();

        // Analyze study patterns
        const hourlyActivity = new Array(24).fill(0);
        const dailyActivity = new Array(7).fill(0); // 0 = Sunday
        const subjectFrequency = {};

        sessions.forEach(session => {
            const date = new Date(session.startTime || session.date);
            hourlyActivity[date.getHours()]++;
            dailyActivity[date.getDay()]++;

            // Track subject frequency if available
            if (session.subjectId) {
                subjectFrequency[session.subjectId] = (subjectFrequency[session.subjectId] || 0) + 1;
            }
        });

        // Find peak study hours
        const peakHours = hourlyActivity
            .map((count, hour) => ({ hour, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 3)
            .map(h => h.hour);

        // Find preferred days
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const preferredDays = dailyActivity
            .map((count, day) => ({ day: dayNames[day], count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 3)
            .map(d => d.day);

        // Get favorite subjects
        const favoriteSubjects = subjects
            .filter(s => subjectFrequency[s.id])
            .sort((a, b) => (subjectFrequency[b.id] || 0) - (subjectFrequency[a.id] || 0))
            .slice(0, 3)
            .map(s => s.name);

        return {
            totalSessions: sessions.length,
            peakHours,
            preferredDays,
            favoriteSubjects,
            averageSessionLength: sessions.length > 0
                ? Math.round(sessions.reduce((sum, s) => sum + (s.duration || 0), 0) / sessions.length)
                : 30
        };
    } catch (error) {
        console.error('Failed to get study summary:', error);
        return {
            totalSessions: 0,
            peakHours: [9, 14, 19],
            preferredDays: ['Monday', 'Wednesday', 'Friday'],
            favoriteSubjects: [],
            averageSessionLength: 30
        };
    }
}

/**
 * Generate notification schedule using AI or locally
 */
export async function generateNotificationSchedule() {
    console.log('Generating new notification schedule...');

    const apiKey = await getSetting('geminiApiKey');
    const summary = await getUserStudySummary();

    let schedule;

    if (apiKey) {
        schedule = await generateAISchedule(summary, apiKey);
    } else {
        schedule = generateLocalSchedule(summary);
    }

    // Save schedule
    await setSetting('notificationSchedule', schedule);
    await setSetting('scheduleGeneratedAt', new Date().toISOString());

    // Schedule the notifications
    await scheduleNotifications(schedule);

    return schedule;
}

/**
 * Generate schedule using Gemini AI
 */
async function generateAISchedule(summary, apiKey) {
    const prompt = `You are a study reminder assistant. Generate a week of study reminder notifications based on this user's study patterns:

- Peak study hours: ${summary.peakHours.join(', ')}:00
- Preferred days: ${summary.preferredDays.join(', ')}
- Favorite subjects: ${summary.favoriteSubjects.join(', ') || 'General studies'}
- Average session: ${summary.averageSessionLength} minutes

Generate exactly ${MAX_NOTIFICATIONS_WITH_API} notifications per day for the next 7 days.
For each notification, provide:
1. Day offset (0-6, where 0 is today)
2. Hour (0-23)
3. Minute (0-59)
4. A short, motivational message (max 50 chars)

IMPORTANT: Vary the times around the peak hours. Include some reminders outside peak hours to encourage consistency.

Respond ONLY with a valid JSON array in this exact format:
[
  {"day": 0, "hour": 9, "minute": 0, "message": "Time to study! You've got this! 💪"},
  {"day": 0, "hour": 14, "minute": 30, "message": "Quick revision break? 📚"}
]`;

    try {
        const response = await sendMessage([{ role: 'user', content: prompt }]);

        // Parse JSON from response
        const jsonMatch = response.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
            const notifications = JSON.parse(jsonMatch[0]);
            return notifications.map(n => ({
                ...n,
                scheduledFor: calculateScheduledTime(n.day, n.hour, n.minute)
            }));
        }
    } catch (error) {
        console.error('AI schedule generation failed:', error);
    }

    // Fallback to local generation
    return generateLocalSchedule(summary);
}

/**
 * Generate schedule locally without AI
 */
function generateLocalSchedule(summary) {
    const schedule = [];
    const messages = [
        "📚 Time to study! Your future self will thank you.",
        "🎯 Quick study session? Just 15 minutes!",
        "💪 You're doing great! Keep the momentum going.",
        "🧠 Feed your brain! Time for some learning.",
        "⏰ Study reminder: Small steps, big results!",
        "📖 Open those books! Knowledge awaits.",
        "🌟 Make today count with a study session!",
        "🚀 Level up your skills! Study time.",
        "✨ Your dedication inspires! Time to learn.",
        "🎓 Future goals need present actions. Study now!",
        "💡 Spark your genius! Study session time.",
        "🏆 Champions study consistently. You're one!",
        "📝 Note-taking time! Capture that knowledge.",
        "🔥 Keep your streak alive! Quick revision.",
        "🌈 Learning is your superpower. Use it!"
    ];

    const peakHours = summary.peakHours.length > 0 ? summary.peakHours : [9, 14, 19];

    for (let day = 0; day < SCHEDULE_DURATION_DAYS; day++) {
        const notificationsForDay = [];
        const usedHours = new Set();

        // Add notifications around peak hours
        peakHours.forEach(hour => {
            if (notificationsForDay.length < MAX_NOTIFICATIONS_WITHOUT_API) {
                const minute = Math.floor(Math.random() * 60);
                notificationsForDay.push({
                    day,
                    hour,
                    minute,
                    message: messages[Math.floor(Math.random() * messages.length)],
                    scheduledFor: calculateScheduledTime(day, hour, minute)
                });
                usedHours.add(hour);
            }
        });

        // Fill remaining slots with random times
        while (notificationsForDay.length < MAX_NOTIFICATIONS_WITHOUT_API) {
            let hour;
            do {
                hour = 8 + Math.floor(Math.random() * 14); // 8 AM to 10 PM
            } while (usedHours.has(hour));

            const minute = Math.floor(Math.random() * 60);
            notificationsForDay.push({
                day,
                hour,
                minute,
                message: messages[Math.floor(Math.random() * messages.length)],
                scheduledFor: calculateScheduledTime(day, hour, minute)
            });
            usedHours.add(hour);
        }

        schedule.push(...notificationsForDay);
    }

    return schedule;
}

/**
 * Calculate the actual scheduled time for a notification
 */
function calculateScheduledTime(dayOffset, hour, minute) {
    const date = new Date();
    date.setDate(date.getDate() + dayOffset);
    date.setHours(hour, minute, 0, 0);
    return date.toISOString();
}

/**
 * Schedule all notifications from the schedule
 */
async function scheduleNotifications(schedule) {
    // Clear existing timeouts
    scheduledTimeouts.forEach(timeout => clearTimeout(timeout));
    scheduledTimeouts = [];

    const now = Date.now();

    schedule.forEach(notification => {
        const scheduledTime = new Date(notification.scheduledFor).getTime();
        const delay = scheduledTime - now;

        if (delay > 0) {
            const timeout = setTimeout(() => {
                showStudyNotification(notification.message);
            }, delay);

            scheduledTimeouts.push(timeout);
        }
    });

    console.log(`Scheduled ${scheduledTimeouts.length} notifications`);
}

/**
 * Show a study notification with sound
 */
export function showStudyNotification(message) {
    // Play alarm sound
    playAlarmSound();

    // Show notification
    showNotification('📚 Study Reminder', {
        body: message,
        tag: 'study-reminder-' + Date.now(),
        requireInteraction: true,
        vibrate: [300, 100, 300, 100, 300]
    });
}

/**
 * Play alarm sound for mobile
 */
export function playAlarmSound(duration = 3000) {
    try {
        // Create audio context
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();

        // Create multiple oscillators for a richer alarm sound
        const playTone = (freq, startTime, endTime) => {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();

            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);

            oscillator.frequency.setValueAtTime(freq, audioContext.currentTime);
            oscillator.type = 'sine';

            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.5, startTime + 0.1);
            gainNode.gain.setValueAtTime(0.5, endTime - 0.1);
            gainNode.gain.linearRampToValueAtTime(0, endTime);

            oscillator.start(startTime);
            oscillator.stop(endTime);
        };

        // Play ascending alarm pattern
        const startTime = audioContext.currentTime;
        const beepDuration = 0.3;
        const patterns = [
            { freq: 523.25, delay: 0 },      // C5
            { freq: 659.25, delay: 0.4 },    // E5
            { freq: 783.99, delay: 0.8 },    // G5
            { freq: 1046.50, delay: 1.2 },   // C6
            { freq: 783.99, delay: 1.6 },    // G5
            { freq: 1046.50, delay: 2.0 },   // C6
            { freq: 783.99, delay: 2.4 },    // G5
            { freq: 1046.50, delay: 2.8 }    // C6
        ];

        patterns.forEach(p => {
            if (p.delay * 1000 < duration) {
                playTone(p.freq, startTime + p.delay, startTime + p.delay + beepDuration);
            }
        });

    } catch (error) {
        console.error('Failed to play alarm sound:', error);
        // Fallback to basic notification sound
        playNotificationSound();
    }
}

/**
 * Create a user alarm with loud wake-up sound
 */
export async function createUserAlarm(title, scheduledAt, type = 'study') {
    const { createAlarm } = await import('./db');

    const alarm = await createAlarm({
        title,
        type,
        scheduledAt: scheduledAt.toISOString()
    });

    // Schedule the alarm
    const delay = scheduledAt.getTime() - Date.now();
    if (delay > 0) {
        const timeout = setTimeout(() => {
            triggerAlarm(alarm);
        }, delay);
        scheduledTimeouts.push(timeout);
    }

    return alarm;
}

/**
 * Trigger an alarm with loud sound
 */
function triggerAlarm(alarm) {
    // Play loud alarm sound
    playAlarmSound(5000);

    // Show persistent notification
    showNotification(`⏰ ${alarm.title}`, {
        body: 'Tap to dismiss',
        tag: `alarm-${alarm.id}`,
        requireInteraction: true,
        vibrate: [500, 200, 500, 200, 500, 200, 500]
    });

    // Also vibrate the device if supported
    if ('vibrate' in navigator) {
        navigator.vibrate([500, 200, 500, 200, 500, 200, 500, 200, 500]);
    }
}

/**
 * Force regenerate schedule (for settings page)
 */
export async function regenerateSchedule() {
    await setSetting('scheduleGeneratedAt', null);
    return generateNotificationSchedule();
}

/**
 * Get current schedule for display
 */
export async function getCurrentSchedule() {
    return getSetting('notificationSchedule') || [];
}

/**
 * Clear all scheduled notifications
 */
export function clearAllScheduledNotifications() {
    scheduledTimeouts.forEach(timeout => clearTimeout(timeout));
    scheduledTimeouts = [];
}

export default {
    initSmartReminders,
    generateNotificationSchedule,
    regenerateSchedule,
    getCurrentSchedule,
    showStudyNotification,
    playAlarmSound,
    createUserAlarm,
    getUserStudySummary,
    clearAllScheduledNotifications
};
