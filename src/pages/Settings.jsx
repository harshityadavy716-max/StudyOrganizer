import { useState, useEffect } from 'react'
import {
    Moon, Sun, Palette, Lock, Download, Upload, Key,
    Globe, Bell, Video, FileText, Shield, Info, ExternalLink, Cpu, BellRing, RefreshCw
} from 'lucide-react'
import { useTheme } from '../App'
import { getSetting, setSetting, getAllSettings, exportDatabase, importDatabase } from '../services/db'
import { GEMINI_MODELS } from '../services/gemini'
import { regenerateSchedule, getUserStudySummary } from '../services/smartReminder'
import { getNotificationPermission, requestNotificationPermission } from '../services/notification'
import './Settings.css'

function Settings() {
    const { theme, setTheme } = useTheme();
    const [settings, setSettings] = useState({
        autoTheme: false,
        autoResume: true,
        defaultPlaybackSpeed: 1,
        pdfDarkMode: false,
        trustedDomain: '',
        geminiApiKey: '',
        geminiModel: 'gemini-2.0-flash',
        appLockEnabled: false,
        appLockPin: ''
    });
    const [loading, setLoading] = useState(true);
    const [showApiKey, setShowApiKey] = useState(false);
    const [showPin, setShowPin] = useState(false);
    const [testingApi, setTestingApi] = useState(false);
    const [apiTestResult, setApiTestResult] = useState(null);
    const [regeneratingSchedule, setRegeneratingSchedule] = useState(false);
    const [notificationPermission, setNotificationPermission] = useState('default');

    useEffect(() => {
        loadSettings();
        // Check notification permission
        setNotificationPermission(getNotificationPermission());
    }, []);

    async function loadSettings() {
        try {
            const allSettings = await getAllSettings();
            setSettings(prev => ({ ...prev, ...allSettings }));
        } catch (error) {
            console.error('Failed to load settings:', error);
        } finally {
            setLoading(false);
        }
    }

    async function handleRegenerateSchedule() {
        setRegeneratingSchedule(true);
        try {
            await regenerateSchedule();
            alert('✅ Smart reminders regenerated! New schedule created for the next 7 days.');
        } catch (error) {
            alert('Failed to regenerate: ' + error.message);
        } finally {
            setRegeneratingSchedule(false);
        }
    }

    async function handleRequestNotificationPermission() {
        const result = await requestNotificationPermission();
        setNotificationPermission(result);
    }

    async function updateSetting(key, value) {
        setSettings(prev => ({ ...prev, [key]: value }));
        await setSetting(key, value);
        setApiTestResult(null); // Clear test result on change
    }

    async function testApiKey() {
        if (!settings.geminiApiKey) {
            setApiTestResult({ success: false, message: 'Please enter an API key first' });
            return;
        }

        setTestingApi(true);
        setApiTestResult(null);

        try {
            const response = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${settings.geminiModel}:generateContent?key=${settings.geminiApiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: 'Say "API working!" in 3 words max.' }] }]
                    })
                }
            );

            if (response.ok) {
                setApiTestResult({ success: true, message: '✅ API key is working!' });
            } else {
                const error = await response.json().catch(() => ({}));
                if (response.status === 401 || response.status === 403) {
                    setApiTestResult({ success: false, message: '❌ Invalid API key' });
                } else if (response.status === 404) {
                    setApiTestResult({ success: false, message: `❌ Model "${settings.geminiModel}" not available` });
                } else {
                    setApiTestResult({ success: false, message: `❌ Error: ${error.error?.message || response.status}` });
                }
            }
        } catch (error) {
            setApiTestResult({ success: false, message: `❌ Connection error: ${error.message}` });
        } finally {
            setTestingApi(false);
        }
    }

    async function handleExport() {
        try {
            const data = await exportDatabase();
            const blob = new Blob([data], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `study-organizer-backup-${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Export failed:', error);
            alert('Failed to export data');
        }
    }

    async function handleImport(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        if (confirm('This will replace all existing data. Continue?')) {
            try {
                const text = await file.text();
                await importDatabase(text);
                alert('Import successful! Refreshing...');
                window.location.reload();
            } catch (error) {
                console.error('Import failed:', error);
                alert('Failed to import data. Invalid file format.');
            }
        }

        e.target.value = '';
    }

    if (loading) {
        return (
            <div className="settings-page">
                <div className="page-header">
                    <div className="page-header-content">
                        <h1 className="page-header-title">Settings</h1>
                    </div>
                </div>
                <div className="page-content">
                    <div className="skeleton skeleton-card" style={{ height: '200px' }} />
                </div>
            </div>
        );
    }

    return (
        <div className="settings-page">
            <div className="page-header">
                <div className="page-header-content">
                    <h1 className="page-header-title">Settings</h1>
                </div>
            </div>

            <div className="page-content">
                {/* Appearance */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Palette size={18} />
                        Appearance
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Theme</span>
                                <span className="setting-desc">Choose your preferred theme</span>
                            </div>
                            <div className="theme-options">
                                <button
                                    className={`theme-btn ${theme === 'light' ? 'active' : ''}`}
                                    onClick={() => setTheme('light')}
                                >
                                    <Sun size={16} />
                                    Light
                                </button>
                                <button
                                    className={`theme-btn ${theme === 'dark' ? 'active' : ''}`}
                                    onClick={() => setTheme('dark')}
                                >
                                    <Moon size={16} />
                                    Dark
                                </button>
                                <button
                                    className={`theme-btn study ${theme === 'study' ? 'active' : ''}`}
                                    onClick={() => setTheme('study')}
                                >
                                    📖
                                    Study
                                </button>
                            </div>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Auto Theme</span>
                                <span className="setting-desc">Switch theme based on time of day</span>
                            </div>
                            <label className="toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.autoTheme}
                                    onChange={e => updateSetting('autoTheme', e.target.checked)}
                                />
                                <span className="toggle-slider" />
                            </label>
                        </div>
                    </div>
                </section>

                {/* Video */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Video size={18} />
                        Video
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Auto Resume</span>
                                <span className="setting-desc">Resume videos from last position</span>
                            </div>
                            <label className="toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.autoResume}
                                    onChange={e => updateSetting('autoResume', e.target.checked)}
                                />
                                <span className="toggle-slider" />
                            </label>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Default Playback Speed</span>
                            </div>
                            <select
                                className="form-input form-select"
                                value={settings.defaultPlaybackSpeed}
                                onChange={e => updateSetting('defaultPlaybackSpeed', parseFloat(e.target.value))}
                            >
                                {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map(speed => (
                                    <option key={speed} value={speed}>{speed}x</option>
                                ))}
                            </select>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Controls Auto-Hide Delay</span>
                                <span className="setting-desc">How long controls stay visible after tap</span>
                            </div>
                            <select
                                className="form-input form-select"
                                value={settings.videoControlsTimeout || 3}
                                onChange={e => updateSetting('videoControlsTimeout', parseInt(e.target.value))}
                            >
                                {[2, 3, 4, 5, 6, 8, 10].map(timeout => (
                                    <option key={timeout} value={timeout}>{timeout}s</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </section>

                {/* AI */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Cpu size={18} />
                        AI (Gemini)
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item column">
                            <div className="setting-info">
                                <span className="setting-label">Gemini API Key</span>
                                <span className="setting-desc">
                                    Required for AI tests and analytics.{' '}
                                    <a
                                        href="https://aistudio.google.com/app/apikey"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="api-link"
                                    >
                                        Get free API key <ExternalLink size={12} />
                                    </a>
                                </span>
                            </div>
                            <div className="api-key-input">
                                <input
                                    type={showApiKey ? 'text' : 'password'}
                                    className="form-input"
                                    placeholder="AIzaSy..."
                                    value={settings.geminiApiKey || ''}
                                    onChange={e => updateSetting('geminiApiKey', e.target.value)}
                                />
                                <button
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setShowApiKey(!showApiKey)}
                                >
                                    {showApiKey ? 'Hide' : 'Show'}
                                </button>
                            </div>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">AI Model</span>
                                <span className="setting-desc">Select Gemini model to use</span>
                            </div>
                            <select
                                className="form-input form-select"
                                value={settings.geminiModel || 'gemini-2.0-flash'}
                                onChange={e => updateSetting('geminiModel', e.target.value)}
                            >
                                {GEMINI_MODELS.map(model => (
                                    <option key={model.id} value={model.id}>
                                        {model.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Test API Connection</span>
                                {apiTestResult && (
                                    <span className={`api-result ${apiTestResult.success ? 'success' : 'error'}`}>
                                        {apiTestResult.message}
                                    </span>
                                )}
                            </div>
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={testApiKey}
                                disabled={testingApi || !settings.geminiApiKey}
                            >
                                {testingApi ? 'Testing...' : 'Test API'}
                            </button>
                        </div>
                    </div>
                </section>

                {/* Smart Reminders */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <BellRing size={18} />
                        Smart Reminders
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Notification Permission</span>
                                <span className="setting-desc">
                                    {notificationPermission === 'granted'
                                        ? '✅ Notifications enabled'
                                        : notificationPermission === 'denied'
                                            ? '❌ Notifications blocked'
                                            : '⚠️ Permission not granted'}
                                </span>
                            </div>
                            {notificationPermission !== 'granted' && (
                                <button
                                    className="btn btn-primary btn-sm"
                                    onClick={handleRequestNotificationPermission}
                                >
                                    Enable
                                </button>
                            )}
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Smart Schedule</span>
                                <span className="setting-desc">
                                    {settings.geminiApiKey
                                        ? '🤖 AI generates 8 personalized reminders per day'
                                        : '📊 5 randomized reminders per day based on habits'}
                                </span>
                            </div>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Regenerate Schedule</span>
                                <span className="setting-desc">Create new 7-day notification schedule</span>
                            </div>
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={handleRegenerateSchedule}
                                disabled={regeneratingSchedule}
                            >
                                <RefreshCw size={14} className={regeneratingSchedule ? 'spinning' : ''} />
                                {regeneratingSchedule ? 'Generating...' : 'Regenerate'}
                            </button>
                        </div>
                    </div>
                </section>

                {/* Live Streams */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Globe size={18} />
                        Live Streams
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item column">
                            <div className="setting-info">
                                <span className="setting-label">Trusted Domain</span>
                                <span className="setting-desc">Only allow streaming from this domain</span>
                            </div>
                            <input
                                type="text"
                                className="form-input"
                                placeholder="e.g., example.com"
                                value={settings.trustedDomain}
                                onChange={e => updateSetting('trustedDomain', e.target.value)}
                            />
                        </div>
                    </div>
                </section>

                {/* Security */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Shield size={18} />
                        Security
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">App Lock</span>
                                <span className="setting-desc">Require PIN to open app</span>
                            </div>
                            <label className="toggle">
                                <input
                                    type="checkbox"
                                    checked={settings.appLockEnabled}
                                    onChange={e => updateSetting('appLockEnabled', e.target.checked)}
                                />
                                <span className="toggle-slider" />
                            </label>
                        </div>

                        {settings.appLockEnabled && (
                            <>
                                <div className="setting-item column">
                                    <div className="setting-info">
                                        <span className="setting-label">PIN</span>
                                        <span className="setting-desc">Your current PIN: {settings.appLockPin || 'Not set'}</span>
                                    </div>
                                    <div className="api-key-input">
                                        <input
                                            type={showPin ? 'text' : 'password'}
                                            inputMode="numeric"
                                            pattern="[0-9]*"
                                            maxLength={6}
                                            className="form-input"
                                            placeholder="Enter 4-6 digit PIN"
                                            value={settings.appLockPin}
                                            onChange={e => updateSetting('appLockPin', e.target.value.replace(/\D/g, ''))}
                                        />
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => setShowPin(!showPin)}
                                        >
                                            {showPin ? 'Hide' : 'Show'}
                                        </button>
                                    </div>
                                </div>
                                <div className="setting-item">
                                    <div className="setting-info">
                                        <span className="setting-label">Reset Lock</span>
                                        <span className="setting-desc">Disable lock and clear PIN</span>
                                    </div>
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => {
                                            updateSetting('appLockEnabled', false);
                                            updateSetting('appLockPin', '');
                                            alert('App lock disabled and PIN cleared!');
                                        }}
                                    >
                                        Reset
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </section>

                {/* Backup */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Download size={18} />
                        Backup & Restore
                    </h2>

                    <div className="settings-group card">
                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Export Data</span>
                                <span className="setting-desc">Download all data as JSON</span>
                            </div>
                            <button className="btn btn-secondary" onClick={handleExport}>
                                <Download size={16} />
                                Export
                            </button>
                        </div>

                        <div className="setting-item">
                            <div className="setting-info">
                                <span className="setting-label">Import Data</span>
                                <span className="setting-desc">Restore from backup file</span>
                            </div>
                            <label className="btn btn-secondary">
                                <Upload size={16} />
                                Import
                                <input
                                    type="file"
                                    accept=".json"
                                    onChange={handleImport}
                                    style={{ display: 'none' }}
                                />
                            </label>
                        </div>
                    </div>
                </section>

                {/* About */}
                <section className="settings-section">
                    <h2 className="settings-section-title">
                        <Info size={18} />
                        About
                    </h2>

                    <div className="settings-group card">
                        <div className="about-info">
                            <h3>Study Organizer</h3>
                            <p>Version 1.0.0</p>
                            <p className="about-note">
                                AI-powered offline-first study app for students.
                                No ads, no tracking. Your data stays on your device.
                            </p>
                        </div>
                    </div>
                </section>
            </div>
        </div>
    );
}

export default Settings;
