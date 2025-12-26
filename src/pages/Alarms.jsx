import { useState, useEffect } from 'react'
import { Plus, Bell, BellOff, Trash2, Clock } from 'lucide-react'
import { createAlarm, getAlarms, deleteAlarm } from '../services/db'
import {
    requestNotificationPermission, getNotificationPermission,
    showNotification, scheduleNotification
} from '../services/notification'
import './Alarms.css'

const ALARM_TYPES = [
    { id: 'study', label: 'Study Reminder', icon: '📚' },
    { id: 'break', label: 'Break Reminder', icon: '☕' },
    { id: 'test', label: 'Test Reminder', icon: '📝' },
    { id: 'revision', label: 'Revision Time', icon: '🔄' }
];

function Alarms() {
    const [alarms, setAlarms] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showAddModal, setShowAddModal] = useState(false);
    const [notificationPermission, setNotificationPermission] = useState('default');

    // New alarm form
    const [newAlarm, setNewAlarm] = useState({
        type: 'study',
        title: '',
        time: '',
        date: new Date().toISOString().split('T')[0],
        repeat: 'once'
    });

    // Scheduled notification refs
    const [scheduledNotifications, setScheduledNotifications] = useState([]);

    useEffect(() => {
        loadAlarms();
        checkNotificationPermission();
    }, []);

    // Schedule notifications when alarms change
    useEffect(() => {
        scheduleAlarmNotifications();
        return () => {
            // Cancel all scheduled notifications on unmount
            scheduledNotifications.forEach(n => n.cancel && n.cancel());
        };
    }, [alarms]);

    async function checkNotificationPermission() {
        const permission = getNotificationPermission();
        setNotificationPermission(permission);
    }

    async function requestPermission() {
        try {
            const permission = await requestNotificationPermission();
            setNotificationPermission(permission);
            if (permission === 'granted') {
                showNotification('🎉 Notifications Enabled!', {
                    body: 'You will now receive study reminders.'
                });
            }
        } catch (error) {
            alert('Failed to enable notifications: ' + error.message);
        }
    }

    async function loadAlarms() {
        try {
            const data = await getAlarms();
            setAlarms(data);
        } catch (error) {
            console.error('Failed to load alarms:', error);
        } finally {
            setLoading(false);
        }
    }

    function scheduleAlarmNotifications() {
        // Cancel existing
        scheduledNotifications.forEach(n => n.cancel && n.cancel());

        const newScheduled = [];
        const now = Date.now();

        alarms.forEach(alarm => {
            if (alarm.completed) return;

            const alarmTime = new Date(alarm.scheduledAt).getTime();
            const delay = alarmTime - now;

            if (delay > 0 && delay < 24 * 60 * 60 * 1000) { // Within 24 hours
                const scheduled = scheduleNotification(
                    getAlarmEmoji(alarm.type) + ' ' + alarm.title,
                    { body: 'Time for your scheduled activity!', tag: `alarm-${alarm.id}` },
                    delay
                );
                if (scheduled) newScheduled.push(scheduled);
            }
        });

        setScheduledNotifications(newScheduled);
    }

    function getAlarmEmoji(type) {
        const found = ALARM_TYPES.find(t => t.id === type);
        return found?.icon || '⏰';
    }

    function getAlarmLabel(type) {
        const found = ALARM_TYPES.find(t => t.id === type);
        return found?.label || 'Reminder';
    }

    async function handleAddAlarm(e) {
        e.preventDefault();
        if (!newAlarm.title.trim() || !newAlarm.time) return;

        // Combine date and time
        const scheduledAt = new Date(`${newAlarm.date}T${newAlarm.time}`);

        if (scheduledAt <= new Date()) {
            alert('Please select a future time');
            return;
        }

        await createAlarm({
            type: newAlarm.type,
            title: newAlarm.title,
            scheduledAt: scheduledAt.toISOString()
        });

        setShowAddModal(false);
        setNewAlarm({
            type: 'study',
            title: '',
            time: '',
            date: new Date().toISOString().split('T')[0],
            repeat: 'once'
        });
        loadAlarms();
    }

    async function handleDeleteAlarm(id) {
        if (confirm('Delete this reminder?')) {
            await deleteAlarm(id);
            loadAlarms();
        }
    }

    function formatAlarmTime(isoString) {
        const date = new Date(isoString);
        const now = new Date();
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);

        let dateStr = '';
        if (date.toDateString() === now.toDateString()) {
            dateStr = 'Today';
        } else if (date.toDateString() === tomorrow.toDateString()) {
            dateStr = 'Tomorrow';
        } else {
            dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        }

        const timeStr = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        return `${dateStr} at ${timeStr}`;
    }

    function getTimeUntil(isoString) {
        const diff = new Date(isoString).getTime() - Date.now();
        if (diff < 0) return 'Passed';

        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

        if (hours > 24) {
            return `${Math.floor(hours / 24)}d ${hours % 24}h`;
        } else if (hours > 0) {
            return `${hours}h ${minutes}m`;
        } else {
            return `${minutes}m`;
        }
    }

    if (loading) {
        return (
            <div className="alarms-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Reminders</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="skeleton skeleton-card" style={{ height: '100px' }} />
                </div>
            </div>
        );
    }

    return (
        <div className="alarms-page">
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Reminders</h1>
                    <p className="page-header-subtitle">{alarms.length} active</p>
                </div>
                <div className="page-header-actions">
                    <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                        <Plus size={18} />
                        Add
                    </button>
                </div>
            </div>

            <div className="page-content">
                {/* Notification Permission */}
                {notificationPermission !== 'granted' && (
                    <div className="notification-prompt card">
                        <div className="prompt-icon">
                            <BellOff size={24} />
                        </div>
                        <div className="prompt-content">
                            <h3>Enable Notifications</h3>
                            <p>Get reminded about your study schedule</p>
                        </div>
                        <button className="btn btn-primary" onClick={requestPermission}>
                            Enable
                        </button>
                    </div>
                )}

                {/* Alarms List */}
                {alarms.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-state-icon">⏰</div>
                        <h3 className="empty-state-title">No reminders set</h3>
                        <p className="empty-state-text">
                            Create reminders to stay on track with your studies.
                        </p>
                        <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                            <Plus size={18} />
                            Add Reminder
                        </button>
                    </div>
                ) : (
                    <div className="alarms-list">
                        {alarms.map(alarm => (
                            <div key={alarm.id} className="alarm-item card">
                                <div className="alarm-icon">
                                    {getAlarmEmoji(alarm.type)}
                                </div>
                                <div className="alarm-info">
                                    <h3 className="alarm-title">{alarm.title}</h3>
                                    <p className="alarm-time">
                                        <Clock size={14} />
                                        {formatAlarmTime(alarm.scheduledAt)}
                                    </p>
                                    <span className="alarm-countdown">
                                        {getTimeUntil(alarm.scheduledAt)}
                                    </span>
                                </div>
                                <div className="alarm-actions">
                                    <button
                                        className="btn btn-sm btn-ghost"
                                        onClick={() => handleDeleteAlarm(alarm.id)}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Add Alarm Modal */}
            {showAddModal && (
                <div className="modal-overlay" onClick={() => setShowAddModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2 className="modal-title">Add Reminder</h2>
                            <button className="btn btn-icon btn-ghost" onClick={() => setShowAddModal(false)}>×</button>
                        </div>
                        <form onSubmit={handleAddAlarm}>
                            <div className="modal-body">
                                <div className="form-group">
                                    <label className="form-label">Type</label>
                                    <div className="alarm-type-options">
                                        {ALARM_TYPES.map(type => (
                                            <button
                                                key={type.id}
                                                type="button"
                                                className={`type-btn ${newAlarm.type === type.id ? 'active' : ''}`}
                                                onClick={() => setNewAlarm({ ...newAlarm, type: type.id })}
                                            >
                                                {type.icon} {type.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Title</label>
                                    <input
                                        type="text"
                                        className="form-input"
                                        placeholder="e.g., Study Physics Chapter 3"
                                        value={newAlarm.title}
                                        onChange={e => setNewAlarm({ ...newAlarm, title: e.target.value })}
                                        required
                                    />
                                </div>

                                <div className="form-row">
                                    <div className="form-group">
                                        <label className="form-label">Date</label>
                                        <input
                                            type="date"
                                            className="form-input"
                                            value={newAlarm.date}
                                            min={new Date().toISOString().split('T')[0]}
                                            onChange={e => setNewAlarm({ ...newAlarm, date: e.target.value })}
                                            required
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label className="form-label">Time</label>
                                        <input
                                            type="time"
                                            className="form-input"
                                            value={newAlarm.time}
                                            onChange={e => setNewAlarm({ ...newAlarm, time: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="modal-footer">
                                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary">
                                    Set Reminder
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default Alarms;
