import { NavLink, useLocation } from 'react-router-dom'
import { Home, BookOpen, FileText, BarChart3, Settings, Bell, Download } from 'lucide-react'
import './AppShell.css'

function AppShell({ children }) {
    const location = useLocation();

    // Navigation items for bottom nav - 7 items max for mobile
    const navItems = [
        { path: '/', icon: Home, label: 'Home' },
        { path: '/subjects', icon: BookOpen, label: 'Subjects' },
        { path: '/tests', icon: FileText, label: 'Tests' },
        { path: '/analytics', icon: BarChart3, label: 'Stats' },
        { path: '/downloads', icon: Download, label: 'Downloads' },
        { path: '/alarms', icon: Bell, label: 'Alarms' },
        { path: '/settings', icon: Settings, label: 'Settings' },
    ];

    return (
        <div className="app-shell">
            {/* Main Content */}
            <main className="app-main">
                {children}
            </main>

            {/* Bottom Navigation (Mobile) */}
            <nav className="bottom-nav">
                {navItems.map(({ path, icon: Icon, label }) => (
                    <NavLink
                        key={path}
                        to={path}
                        className={({ isActive }) =>
                            `nav-item ${isActive ? 'active' : ''}`
                        }
                    >
                        <Icon size={22} strokeWidth={1.5} />
                        <span>{label}</span>
                    </NavLink>
                ))}
            </nav>
        </div>
    );
}

export default AppShell;
