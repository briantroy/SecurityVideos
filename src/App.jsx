import React, { useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { GoogleOAuthProvider, GoogleLogin, googleLogout } from '@react-oauth/google';

import Sidebar from './components/Sidebar';
import Timeline from './components/Timeline';
import MediaViewer from './components/MediaViewer';
import Navigation from './components/Navigation';
import ViewHeader from './components/ViewHeader';
import Sheet from './components/Sheet';
import GoToTime from './components/GoToTime';
import AccountSheet from './components/AccountSheet';
import SensorSheet from './components/SensorSheet';
import CamerasScreen from './components/CamerasScreen';
import GroupEditor from './components/GroupEditor';
import SessionEnded from './components/SessionEnded';
import { DetectionSheet } from './components/DetectionFilter';
import { NO_FIND, savedPicks, savePicks } from './detections';
import useSensors, { isBatteryLow } from './hooks/useSensors';
import useLatestFrames from './hooks/useLatestFrames';
import useSameMoment from './hooks/useSameMoment';
import useMediaQuery from './hooks/useMediaQuery';
import { baseScope, groupHasCamera, scopeName } from './scopes';
import { getCameraList, saveCameraConfig, onSessionEnded } from './api';
import { API_HOST } from './api';
import './App.css';

const GOOGLE_CLIENT_ID = "522648161569-735fsdpk8vf40tl854ktv0kg9629hn8d.apps.googleusercontent.com";
const GOOGLE_DOMAIN_ALLOWED = "brianandkelly.ws";
// Give up on the session check after this long and offer to sign in
const AUTH_CHECK_TIMEOUT_MS = 20000;
// 'light' or 'dark' when picked by hand; absent means follow the system
const THEME_KEY = 'theme-choice';

// The width from which App.css keeps the groups and cameras on screen
const SIDEBAR_QUERY = '(min-width: 1200px) and (min-height: 500px)';
// The layouts, by the same queries as App.css: a phone held upright (or a window
// that narrow), a phone held sideways, and the player beside the list
const UPRIGHT_QUERY = '(max-width: 699px) and (min-height: 500px), (max-width: 699px) and (orientation: portrait)';
const SIDEWAYS_QUERY = '(max-height: 499px) and (orientation: landscape)';
const BESIDE_QUERY = '(min-width: 700px) and (min-height: 500px) and (orientation: landscape), (min-width: 1200px) and (min-height: 500px)';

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
    // What is being waited for before knowing who this is: 'checking' the session
    // on load, 'signing-in' after Google has answered, or null. There is no
    // sign-in button meanwhile, to be pressed again.
    const [authWait, setAuthWait] = useState('checking');
    const [signInFailed, setSignInFailed] = useState(false);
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
    // What is open over the page: null, 'cameras', 'manage', 'goto', 'account' or 'picks'
    const [panel, setPanel] = useState(null);
    // The kinds of thing seen that the list is filtered to, and the button the
    // choice of them was opened from
    const [picks, setPicks] = useState(savedPicks);
    const [picksAnchor, setPicksAnchor] = useState(null);
    // What all history is being searched for, and whether the sheet was opened
    // to add to it
    const [find, setFind] = useState(NO_FIND);
    const [findFirst, setFindFirst] = useState(false);
    const [sensorCamera, setSensorCamera] = useState(null);
    // The group being created or changed: null, or { name } (null name for new)
    const [groupEditor, setGroupEditor] = useState(null);
    // Changed to reload the list when the group on screen is edited
    const [viewVersion, setViewVersion] = useState(0);
    // Filled in by the event list, for the header and player controls
    const listNav = useRef({});
    const [listStatus, setListStatus] = useState({});
    const { temperatures, batteries } = useSensors(userToken === 'jwt-set');
    // Lift selectedMedia state to App.js
    const [selectedMedia, setSelectedMedia] = useState(null);
    // The API has stopped accepting the session while the app was open
    const [sessionEnded, setSessionEnded] = useState(false);
    useEffect(() => onSessionEnded(() => setSessionEnded(true)), []);
    // Pictures are only needed while cameras are being chosen between
    const frames = useLatestFrames(cameras, panel === 'cameras' || Boolean(groupEditor));
    const relatedClips = useSameMoment(selectedMedia);
    const isUpright = useMediaQuery(UPRIGHT_QUERY);
    const isSideways = useMediaQuery(SIDEWAYS_QUERY);
    const isBeside = useMediaQuery(BESIDE_QUERY);
    // The event whose nearby cameras were asked for, and where to list them
    const [nearbyFor, setNearbyFor] = useState(null);
    const [nearbyHost, setNearbyHost] = useState(null);
    // The same event, however many clips it has by now
    const selectedEvent = selectedMedia?.id ?? selectedMedia;
    const nearbyOpen = Boolean(selectedMedia) && nearbyFor === selectedEvent && relatedClips.length > 0;
    const openNearby = () => setNearbyFor(selectedEvent);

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
            metaThemeColor.setAttribute('content', isDarkMode ? '#17202a' : '#233140');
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
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), AUTH_CHECK_TIMEOUT_MS);
        (async () => {
            try {
                const res = await fetch(`${API_HOST}/auth/status`, { credentials: 'include', signal: controller.signal });
                if (res.ok) {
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
                    // Last, so the first list of events is loaded knowing who is watching
                    setUserToken('jwt-set');
                } else {
                    setUserToken(null);
                    localStorage.removeItem('user');
                }
            } catch {
                setUserToken(null);
                localStorage.removeItem('user');
            } finally {
                clearTimeout(timeout);
                setAuthWait(null);
            }
        })();
    }, []);

    // Handle successful Google sign-in
    const handleLoginSuccess = async (credentialResponse) => {
        // Send Google credential to backend to set httpOnly JWT cookie
        setSignInFailed(false);
        setAuthWait('signing-in');
        try {
            const res = await fetch(`${API_HOST}/auth/google`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id_token: credentialResponse.credential }),
                credentials: 'include', // allow cookie to be set cross-origin
            });
            if (!res.ok) {
                // The server says why, such as an account outside the allowed domain
                const { error } = await res.json().catch(() => ({}));
                throw Object.assign(new Error('Failed to authenticate with backend'), { reason: error });
            }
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
            setSessionEnded(false);
            setUserToken('jwt-set'); // Just to trigger UI state
        } catch (err) {
            console.error('Login failed:', err);
            setSignInFailed(err.reason || true);
        } finally {
            setAuthWait(null);
        }
    };

    // Handle Google sign-in failure
    const handleLoginError = () => {
        console.error("Login Failed");
        setSignInFailed(true);
    };

    // Handle user sign-out
    const handleSignOut = useCallback(async () => {
        try {
            await fetch(`${API_HOST}/auth/logout`, { method: 'POST', credentials: 'include' });
        } catch (err) {
            console.warn('Logout request failed:', err);
        }
        googleLogout();
        setSessionEnded(false);
        setUserToken(null);
        setUser(null);
        localStorage.removeItem('user');
        // What this person watched is not for the next one. The server keeps it
        // and sends it back when they sign in again.
        ['viewedEvents', 'viewedVideos', 'viewedVideosTimestamp'].forEach(key => localStorage.removeItem(key));
        setCameras([]);
        setFilters({});
        setFilterOrder([]);
        setPanel(null);
        setGroupEditor(null);
        setSensorCamera(null);
        setSelectedMedia(null);
        setFind(NO_FIND);
    }, []);

    // Back to the sign-in page. Unlike signing out, this leaves Google signed in,
    // so that signing in again is quick.
    const signInAgain = () => {
        setSessionEnded(false);
        setUserToken(null);
        setPanel(null);
        setSensorCamera(null);
        setGroupEditor(null);
        setSelectedMedia(null);
    };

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
    }, [userToken]);

    // Save scope to localStorage whenever it changes
    useEffect(() => {
        localStorage.setItem('lastScope', currentScope);
    }, [currentScope]);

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
        setPanel(null);
    };
    const closePanel = useCallback(() => setPanel(null), []);

    const openPicks = (button, { finding = false } = {}) => {
        // At once, so that a box to type in can have the keyboard from this tap
        flushSync(() => {
            setPicksAnchor(button);
            setFindFirst(finding);
            setPanel('picks');
        });
    };
    // Choosing what to fold away ends a search
    const changePicks = (next) => {
        setPicks(next);
        savePicks(next);
        setFind(NO_FIND);
    };
    const findObject = (label) => {
        setFind(({ objects, moving }) => ({ objects: objects.includes(label) ? objects : [...objects, label], moving }));
        closePicks();
    };
    const closePicks = useCallback(() => {
        setPanel(null);
        picksAnchor?.focus();
    }, [picksAnchor]);

    // With the sidebar showing there is no Cameras screen to open, or to leave
    // open (and pausing the player) after the window is widened
    useEffect(() => {
        if (!window.matchMedia) return undefined;
        const sidebar = window.matchMedia(SIDEBAR_QUERY);
        const close = () => {
            if (sidebar?.matches) setPanel(open => (open === 'cameras' || open === 'manage' ? null : open));
        };
        close();
        sidebar?.addEventListener('change', close);
        return () => sidebar?.removeEventListener('change', close);
    }, [panel]);
    const backToLive = () => selectScope(baseScope(currentScope));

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
            return true;
        } catch (error) {
            // Rollback on failure
            setFilters(prevFilters);
            setFilterOrder(prevOrder);
            if (updatedCameras) {
                setCameras(prevCameras);
            }

            console.error('Failed to save configuration:', error);
            // An ended session has its own message
            if (!error.sessionEnded) alert(`Failed to save configuration: ${error.message}`);
            return false;
        }
    }, [cameras, filters, filterOrder]);

    const saveGroup = async ({ name, operator, value }) => {
        const previous = groupEditor.name;
        const definition = { operator, value };
        // A renamed group keeps its place in the list
        const updated = previous && previous !== name
            ? Object.fromEntries(Object.keys(filters).map(key => (key === previous ? [name, definition] : [key, filters[key]])))
            : { ...filters, [name]: definition };
        const onScreen = Boolean(previous) && baseScope(currentScope) === `filter:${previous}`;
        setGroupEditor(null);

        // The server looks groups up by name, so reload only after it has the change
        if ((await handleSaveFilters(updated)) && onScreen) {
            localStorage.setItem('lastNonSearchScope', `filter:${name}`);
            if (previous !== name && currentScope === `filter:${previous}`) setCurrentScope(`filter:${name}`);
            else setViewVersion(version => version + 1);
        }
    };

    if (!userToken && authWait) {
        return (
            <div className="login-container">
                <h2>Security Camera Viewer</h2>
                <div className="login-wait" role="status">
                    <span className="spinner" aria-hidden="true" />
                    <p>{authWait === 'signing-in' ? 'Signing you in…' : 'Checking your sign-in…'}</p>
                </div>
            </div>
        );
    }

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
                    {signInFailed && (
                        <p className="login-error" role="alert">
                            Sign-in didn’t work{typeof signInFailed === 'string' ? `: ${signInFailed}` : ''}. Please try again.
                        </p>
                    )}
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

    // A single camera shows its readings above its events
    const viewedCamera = baseScope(currentScope);
    const temperature = temperatures[viewedCamera];
    const battery = batteries[viewedCamera];
    // In a group view, the player shows the group's cameras ahead of the rest
    const viewedGroup = viewedCamera.startsWith('filter:') ? filters[viewedCamera.slice('filter:'.length)] : undefined;

    return (
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
            <div className="shell">
                <Sidebar
                    cameras={cameras}
                    filters={filters}
                    filterOrder={filterOrder}
                    currentScope={currentScope}
                    onSelectScope={selectScope}
                    onResetScope={() => setCurrentScope('latest')}
                    onSaveFilters={handleSaveFilters}
                    onEditGroup={(name) => setGroupEditor({ name })}
                    temperatures={temperatures}
                    batteries={batteries}
                    onOpenSensors={setSensorCamera}
                    user={user}
                    onOpenAccount={() => setPanel('account')}
                    theme={theme}
                    onSelectTheme={selectTheme}
                    isOpen={panel === 'manage'}
                    onClose={() => setPanel('cameras')}
                />
                {panel === 'manage' && <div className="views-backdrop" onClick={() => setPanel('cameras')} />}
                <Navigation
                    active={panel === 'manage' ? 'cameras' : (panel !== 'picks' && panel) || 'events'}
                    onSelect={(id) => setPanel(id === 'events' ? null : id)}
                    user={user}
                />
                <ViewHeader
                    scope={currentScope}
                    updatedAt={listStatus.updatedAt}
                    refreshing={listStatus.refreshing}
                    onRefresh={() => listNav.current.refresh?.()}
                    compact={isUpright}
                    onlyUnwatched={listStatus.onlyUnwatched}
                    onToggleUnwatched={() => listNav.current.showOnlyUnwatched?.(!listStatus.onlyUnwatched)}
                    onOpenViews={() => setPanel('cameras')}
                    onGoToTime={() => setPanel('goto')}
                    onOpenAccount={() => setPanel('account')}
                    user={user}
                    picks={picks}
                    find={find}
                    onOpenPicks={openPicks}
                />
                <main className={`media-viewer-panel${listStatus.noMatch ? ' no-match' : ''}`}>
                    <MediaViewer
                        event={selectedMedia}
                        onNewer={listStatus.hasNewer ? () => listNav.current.newer() : undefined}
                        onOlder={listStatus.hasOlder ? () => listNav.current.older() : undefined}
                        related={relatedClips}
                        inGroup={viewedGroup && ((camera) => groupHasCamera(viewedGroup, camera))}
                        onRelatedPlay={(clip) => listNav.current.markVideo?.(clip)}
                        keysEnabled={!panel && !sensorCamera && !groupEditor && !sessionEnded}
                        paused={panel === 'cameras' || panel === 'manage'}
                        seenVideos={listStatus.seenVideos}
                        beside={isBeside}
                        find={find}
                        nearbyOpen={nearbyOpen}
                        nearbyHost={nearbyHost}
                        onOpenNearby={openNearby}
                        onCloseNearby={() => setNearbyFor(null)}
                    />
                </main>
                <section className={nearbyOpen && !isBeside ? 'timeline-panel covered' : 'timeline-panel'} aria-label="Events">
                    {(temperature || battery) && (
                        <button
                            type="button"
                            className={`sensor-banner${isBatteryLow(battery) ? ' low' : ''}`}
                            onClick={() => setSensorCamera(viewedCamera)}
                        >
                            <span>
                                {[
                                    temperature && `${temperature.temperature}°${temperature.unit}`,
                                    battery && (isBatteryLow(battery) ? 'Battery low' : 'Battery OK'),
                                ].filter(Boolean).join(' · ')}
                            </span>
                            <span>History ›</span>
                        </button>
                    )}
                    <Timeline
                        key={viewVersion}
                        scope={currentScope}
                        selectedMedia={selectedMedia}
                        setSelectedMedia={setSelectedMedia}
                        user={user}
                        navRef={listNav}
                        onStatus={setListStatus}
                        onBackToLive={backToLive}
                        compact={isUpright || isSideways}
                        nearby={isBeside ? undefined : { count: relatedClips.length, onOpen: openNearby }}
                        picks={picks}
                        onOpenPicks={openPicks}
                        find={find}
                        onFindChange={setFind}
                    />
                </section>
                {!isBeside && <div className="nearby-host" ref={setNearbyHost} />}
            </div>
            {panel === 'cameras' && (
                <CamerasScreen
                    user={user}
                    cameras={cameras}
                    groups={filterOrder}
                    currentScope={currentScope}
                    frames={frames}
                    temperatures={temperatures}
                    batteries={batteries}
                    onSelectScope={selectScope}
                    onOpenSensors={setSensorCamera}
                    onNewGroup={() => setGroupEditor({ name: null })}
                    onEdit={() => setPanel('manage')}
                    onClose={closePanel}
                    onOpenAccount={() => setPanel('account')}
                />
            )}
            {groupEditor && (
                <GroupEditor
                    name={groupEditor.name}
                    filters={filters}
                    cameras={cameras}
                    frames={frames}
                    onSave={saveGroup}
                    onCancel={() => setGroupEditor(null)}
                />
            )}
            {panel === 'goto' && (
                <Sheet title="Go to a time" onClose={closePanel}>
                    <GoToTime scope={currentScope} onSearch={selectScope} onBackToLive={backToLive} />
                </Sheet>
            )}
            {panel === 'picks' && (
                <DetectionSheet
                    picks={picks}
                    onChange={changePicks}
                    find={find}
                    onFind={findObject}
                    seen={listStatus.seenToday?.split(',').filter(Boolean)}
                    scopeName={scopeName(currentScope)}
                    startFinding={findFirst}
                    anchor={picksAnchor}
                    onClose={closePicks}
                />
            )}
            {panel === 'account' && (
                <Sheet title="Account" onClose={closePanel}>
                    <AccountSheet user={user} theme={theme} onSelectTheme={selectTheme} onSignOut={handleSignOut} />
                </Sheet>
            )}
            {sensorCamera && (
                <SensorSheet
                    camera={sensorCamera}
                    temperature={temperatures[sensorCamera]}
                    battery={batteries[sensorCamera]}
                    onClose={() => setSensorCamera(null)}
                />
            )}
            {sessionEnded && <SessionEnded onSignIn={signInAgain} />}
        </GoogleOAuthProvider>
    );
}

export default App;