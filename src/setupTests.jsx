import '@testing-library/jest-dom/vitest';

// Mock IntersectionObserver
global.IntersectionObserver = class IntersectionObserver {
  constructor() {}
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Mock fetch globally
global.fetch = vi.fn();

// Mock Google OAuth
vi.mock('@react-oauth/google', () => ({
  GoogleOAuthProvider: ({ children }) => children,
  GoogleLogin: ({ onSuccess, onError }) => (
    <button
      data-testid="google-login"
      onClick={() => onSuccess({ credential: 'mock-token' })}
    >
      Sign in with Google
    </button>
  ),
  googleLogout: vi.fn(),
}));