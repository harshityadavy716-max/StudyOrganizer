/**
 * Notification Service
 * Handles browser push notifications for study reminders
 */

// Check if notifications are supported
export function isNotificationSupported() {
    return 'Notification' in window;
}

// Get current permission status
export function getNotificationPermission() {
    if (!isNotificationSupported()) return 'unsupported';
    return Notification.permission; // 'granted', 'denied', or 'default'
}

// Request notification permission
export async function requestNotificationPermission() {
    if (!isNotificationSupported()) {
        throw new Error('Notifications are not supported in this browser');
    }

    const permission = await Notification.requestPermission();
    return permission;
}

// Show a notification with optional sound
export function showNotification(title, options = {}) {
    if (!isNotificationSupported()) {
        console.warn('Notifications not supported');
        return null;
    }

    if (Notification.permission !== 'granted') {
        console.warn('Notification permission not granted');
        return null;
    }

    // Play sound if enabled
    if (options.playSound !== false) {
        playNotificationSound();
    }

    const defaultOptions = {
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-72.png',
        vibrate: [200, 100, 200, 100, 200],
        tag: 'study-organizer',
        renotify: true,
        requireInteraction: options.requireInteraction || false,
        silent: false,
        ...options
    };

    try {
        const notification = new Notification(title, defaultOptions);

        notification.onclick = () => {
            window.focus();
            notification.close();
            if (options.onClick) options.onClick();
        };

        return notification;
    } catch (error) {
        console.error('Failed to show notification:', error);
        return null;
    }
}

// Play notification sound
export function playNotificationSound() {
    try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.frequency.setValueAtTime(880, audioContext.currentTime); // A5 note
        oscillator.type = 'sine';

        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);

        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.5);
    } catch (e) {
        console.log('Could not play notification sound:', e);
    }
}

// Show study reminder notification
export function showStudyReminder(subject, chapter) {
    return showNotification('📚 Time to Study!', {
        body: `Continue learning: ${subject}${chapter ? ` - ${chapter}` : ''}`,
        tag: 'study-reminder',
        requireInteraction: true
    });
}

// Show break reminder notification
export function showBreakReminder() {
    return showNotification('☕ Take a Break!', {
        body: "You've been studying for a while. Rest your eyes!",
        tag: 'break-reminder'
    });
}

// Show test reminder notification
export function showTestReminder(testName) {
    return showNotification('📝 Test Reminder', {
        body: `Don't forget: ${testName}`,
        tag: 'test-reminder',
        requireInteraction: true
    });
}

// Show streak notification
export function showStreakNotification(days) {
    return showNotification('🔥 Streak Maintained!', {
        body: `Amazing! You're on a ${days}-day study streak!`,
        tag: 'streak'
    });
}

// Schedule a notification (using setTimeout for browser)
export function scheduleNotification(title, options, delayMs) {
    if (delayMs <= 0) {
        return showNotification(title, options);
    }

    const timeoutId = setTimeout(() => {
        showNotification(title, options);
    }, delayMs);

    return {
        cancel: () => clearTimeout(timeoutId),
        timeoutId
    };
}

// Format time for display
export function formatNotificationTime(date) {
    return new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
    }).format(date);
}

export default {
    isNotificationSupported,
    getNotificationPermission,
    requestNotificationPermission,
    showNotification,
    playNotificationSound,
    showStudyReminder,
    showBreakReminder,
    showTestReminder,
    showStreakNotification,
    scheduleNotification
};

