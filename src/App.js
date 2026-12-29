import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GoogleOAuthProvider, GoogleLogin, googleLogout } from '@react-oauth/google';

import Sidebar from './components/Sidebar';
import Timeline from './components/Timeline';
import MediaViewer from './components/MediaViewer';
import { getCameraList, saveCameraConfig } from './api';
import { API_HOST } from './api';
import './App.css';

// Offline Video Popup Component
const OfflineVideoPopup = ({ isVisible, onClose }) => {
    if (!isVisible) return null;

    return (
        <div className="popup-overlay" onClick={onClose}>
            <div className="popup-content" onClick={(e) => e.stopPropagation()}>
                <div className="popup-header">
                    <h3>Video Not Available</h3>
                    <button className="popup-close" onClick={onClose}>×</button>
                </div>
                <div className="popup-body">
                    <p>This video has been moved to offline storage and is no longer available for online viewing.</p>
                    <p>Please try searching for a more recent date or contact your administrator if you need access to this content.</p>
                </div>
                <div className="popup-footer">
                    <button className="popup-button" onClick={onClose}>OK</button>
                </div>
            </div>
        </div>
    );
};

const GOOGLE_CLIENT_ID = "522648161569-735fsdpk8vf40tl854ktv0kg9629hn8d.apps.googleusercontent.com";
const GOOGLE_DOMAIN_ALLOWED = "brianandkelly.ws";
// Up to this width the menu opens over the page (keep in step with App.css)
const MENU_OVERLAY_MAX_WIDTH = 1024;
// 'light' or 'dark' when picked by hand; absent means follow the system
const THEME_KEY = 'theme-choice';

const systemPrefersDark = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);


function App() {
    // Auto-refresh views list (cameras/groups) every 12 hours
    const viewsRefreshTimer = useRef();

    const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'auto');
    const [systemDark, setSystemDark] = useState(systemPrefersDark);
    const isDarkMode = theme === 'auto' ? systemDark : theme === 'dark';

    // JWT token is not stored in JS, but we track login state
    const [userToken, setUserToken] = useState(null); // Used only for UI state, not for API calls
    const [user, setUser] = useState(() => {
        // Load user data from localStorage on initialization
        const savedUser = localStorage.getItem('user');
        return savedUser ? JSON.parse(savedUser) : null;
    });
    const [cameras, setCameras] = useState([]);
    const [filters, setFilters] = useState({});  // Full filter objects
    const [filterOrder, setFilterOrder] = useState([]);  // Ordered filter names
    // Load last scope from localStorage if available
    // Always open on live events, so a saved date search is not restored
    const [currentScope, setCurrentScope] = useState(() => {
        const saved = localStorage.getItem('lastScope') || 'latest';
        return saved.startsWith('search:') ? localStorage.getItem('lastNonSearchScope') || 'latest' : saved;
    });
    const [isSidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > MENU_OVERLAY_MAX_WIDTH);
    // Lift selectedMedia state to App.js
    const [selectedMedia, setSelectedMedia] = useState(null);
    // Offline video popup state
    const [showOfflineVideoPopup, setShowOfflineVideoPopup] = useState(false);

    // Dark mode: Apply class to root element and update meta theme-color
    useEffect(() => {
        const root = document.documentElement;
        if (isDarkMode) {
            root.classList.add('dark-mode');
        } else {
            root.classList.remove('dark-mode');
        }

        // Update PWA theme-color meta tag
        const metaThemeColor = document.querySelector('meta[name="theme-color"]');
        if (metaThemeColor) {
            metaThemeColor.setAttribute('content', isDarkMode ? '#1c2833' : '#2c3e50');
        }

        // Older versions saved a theme on every visit, which is not a real choice
        localStorage.removeItem('theme-preference');
    }, [isDarkMode]);

    // Dark mode: follow the system theme as it changes
    useEffect(() => {
        if (!window.matchMedia) return undefined;
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleChange = (e) => setSystemDark(e.matches);

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, []);

    // Check for JWT cookie on app load
    useEffect(() => {
        (async () => {
            try {
                const res = await fetch(`${API_HOST}/auth/status`, { credentials: 'include' });
                if (res.ok) {
                    setUserToken('jwt-set');
                    const data = await res.json();
                    
                    // Only set user data if it's actually present
                    if ((data.name || data.username) && data.email && data.picture) {
                        const userData = {
                            name: data.name || data.username,
                            email: data.email,
                            picture: data.picture,
                        };
                        setUser(userData);
                        localStorage.setItem('user', JSON.stringify(userData));
                    } else {
                        
                        // Keep existing localStorage user data if available
                    }
                } else {
                    setUserToken(null);
                    localStorage.removeItem('user');
                }
            } catch {
                setUserToken(null);
                localStorage.removeItem('user');
            }
        })();
    }, []);

    // Handle successful Google sign-in
    const handleLoginSuccess = async (credentialResponse) => {
        // Send Google credential to backend to set httpOnly JWT cookie
        try {
            const res = await fetch(`${API_HOST}/auth/google`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id_token: credentialResponse.credential }),
                credentials: 'include', // allow cookie to be set cross-origin
            });
            if (!res.ok) throw new Error('Failed to authenticate with backend');
            // Optionally, get user info from backend response
            const data = await res.json();
            
            // Only set user data if it's actually present
            if ((data.name || data.username) && data.email && data.picture) {
                const userData = {
                    name: data.name || data.username,
                    email: data.email,
                    picture: data.picture,
                };
                setUser(userData);
                localStorage.setItem('user', JSON.stringify(userData));
            } else {
                
            }
            setUserToken('jwt-set'); // Just to trigger UI state
        } catch (err) {
            console.error('Login failed:', err);
        }
    };

    // Handle Google sign-in failure
    const handleLoginError = () => {
        console.error("Login Failed");
    };

    // Handle user sign-out
    const handleSignOut = useCallback(async () => {
        try {
            await fetch(`${API_HOST}/auth/logout`, { method: 'POST', credentials: 'include' });
        } catch (err) {
            console.warn('Logout request failed:', err);
        }
        googleLogout();
        setUserToken(null);
        setUser(null);
        localStorage.removeItem('user');
        setCameras([]);
        setFilters({});
        setFilterOrder([]);
    }, []);

    // Fetch camera and group lists after successful login and every 12 hours
    useEffect(() => {
        function fetchViewsList() {
            getCameraList()
                .then(data => {
                    setCameras(data.cameras || []);
                    const filterData = data.filters || {};
                    setFilters(filterData);
                    // Extract keys in order (JavaScript preserves insertion order)
                    setFilterOrder(Object.keys(filterData));
                })
                .catch(err => {
                    console.error("Failed to fetch camera list:", err);
                    if (err.status === 401 || err.status === 403) {
                        alert("Session expired or unauthorized. Please log in again.");
                        handleSignOut();
                    }
                });
        }
        if (userToken === 'jwt-set') {
            fetchViewsList(); // Initial fetch
            if (viewsRefreshTimer.current) clearInterval(viewsRefreshTimer.current);
            viewsRefreshTimer.current = setInterval(() => {
                fetchViewsList();
            }, 12 * 60 * 60 * 1000); // 12 hours
        }
        return () => {
            if (viewsRefreshTimer.current) clearInterval(viewsRefreshTimer.current);
        };
    }, [userToken, handleSignOut]);

    // Save scope to localStorage whenever it changes
    useEffect(() => {
        localStorage.setItem('lastScope', currentScope);
    }, [currentScope]);

    const toggleSidebar = () => {
        setSidebarOpen(!isSidebarOpen);
    };

    const selectTheme = (choice) => {
        setTheme(choice);
        if (choice === 'auto') {
            localStorage.removeItem(THEME_KEY);
        } else {
            localStorage.setItem(THEME_KEY, choice);
        }
    };

    const selectScope = (scope) => {
        setCurrentScope(scope);
        // Where the menu lies over the page, get it out of the way
        if (window.innerWidth <= MENU_OVERLAY_MAX_WIDTH) {
            setSidebarOpen(false);
        }
    };

    // Handler to save filters and/or cameras after any modification (create/update/delete/reorder)
    const handleSaveFilters = useCallback(async (updatedFilters, updatedCameras = null) => {
        // Store previous state for rollback
        const prevFilters = filters;
        const prevOrder = filterOrder;
        const prevCameras = cameras;

        // Determine what to update
        const camerasToSave = updatedCameras || cameras;

        // Optimistic update
        setFilters(updatedFilters);
        setFilterOrder(Object.keys(updatedFilters));
        if (updatedCameras) {
            setCameras(updatedCameras);
        }

        try {
            // Save both cameras and filters
            await saveCameraConfig(camerasToSave, updatedFilters);
            // Success - optimistic update was correct
            console.log('Configuration saved successfully');
        } catch (error) {
            // Rollback on failure
            setFilters(prevFilters);
            setFilterOrder(prevOrder);
            if (updatedCameras) {
                setCameras(prevCameras);
            }

            console.error('Failed to save configuration:', error);
            alert(`Failed to save configuration: ${error.message}`);
        }
    }, [cameras, filters, filterOrder]);

    if (!userToken) {
        return (
            <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID} 
                                 state_cookie_domain={GOOGLE_DOMAIN_ALLOWED}
                                 allowed_parent_origin="https://security-videos.brianandkelly.ws, https://sec-vid-dev.brianandkelly.ws, http://localhost:3000"
                                 auto_prompt="true"
                                 auto_select="true">
                <div className="login-container">
                    <h2>Security Camera Viewer</h2>
                    <p>Please sign in to continue.</p>
                    <GoogleLogin
                        hosted_domain={GOOGLE_DOMAIN_ALLOWED}
                        onSuccess={handleLoginSuccess}
                        onError={handleLoginError}
                        useOneTap
                    />
                </div>
            </GoogleOAuthProvider>
        );
    }

    return (
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
            <div className="app-container">
                <Sidebar
                    user={user}
                    cameras={cameras}
                    filters={filters}
                    filterOrder={filterOrder}
                    onSelectScope={selectScope}
                    onSignOut={handleSignOut}
                    isOpen={isSidebarOpen}
                    onToggle={toggleSidebar}
                    currentScope={currentScope}
                    userToken={userToken}
                    theme={theme}
                    onSelectTheme={selectTheme}
                    onSaveFilters={handleSaveFilters}
                />
                {isSidebarOpen && <div className="sidebar-scrim" onClick={toggleSidebar} />}
                <main className={`main-content ${isSidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
                    <header className="main-header">
                        <h1>
                            {currentScope.startsWith('search:') ? (() => {
                                const searchDate = new Date(parseInt(currentScope.replace('search:', '')));
                                const lastScope = localStorage.getItem('lastNonSearchScope') || 'latest';
                                const scopeLabel = lastScope.startsWith('filter:') ? `Group: ${lastScope.substring(7)}` :
                                                  lastScope === 'latest' ? 'Latest Events' : `Camera: ${lastScope}`;
                                return `${scopeLabel} - Search: ${searchDate.toLocaleString()}`;
                            })() :
                             currentScope.startsWith('filter:') ? `Group: ${currentScope.substring(7)}` :
                             currentScope === 'latest' ? 'Latest Events' : `Camera: ${currentScope}`}
                        </h1>
                    </header>
                    <div className="responsive-panels">
                        <div className="timeline-panel">
                            <Timeline 
                                scope={currentScope} 
                                selectedMedia={selectedMedia}
                                setSelectedMedia={setSelectedMedia}
                                user={user}
                            />
                        </div>
                        <div className="media-viewer-panel">
                            <MediaViewer
                                event={selectedMedia}
                                onOfflineVideoError={() => setShowOfflineVideoPopup(true)}
                            />
                        </div>
                    </div>
                </main>
            </div>
            <OfflineVideoPopup
                isVisible={showOfflineVideoPopup}
                onClose={() => setShowOfflineVideoPopup(false)}
            />
        </GoogleOAuthProvider>
    );
}

export default App;