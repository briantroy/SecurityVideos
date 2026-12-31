# Testing Guide

This React application uses **Vitest** and **React Testing Library** for comprehensive testing.

## Test Structure

```
src/
├── __tests__/              # App, API, refresh and service worker tests
│   └── utils/testUtils.js  # Testing utilities and helpers
├── components/__tests__/   # One file per component
└── setupTests.jsx          # Global test configuration
```

## Test Coverage

### Core Components
- **App.jsx**: Authentication flow, routing, state management
- **EventCard.jsx**: Event display, user interactions, viewing states
- **MediaViewer.jsx**: Video/image playback, navigation controls
- **api.js**: API calls, error handling, data fetching

### Test Types

1. **Unit Tests**: Individual component behavior
2. **Integration Tests**: Component interactions
3. **API Tests**: Network request mocking and validation

## Running Tests

```bash
# Run all tests once
npm test

# Run tests as files change
npx vitest

# Run one file
npx vitest run EventCard

# Lint
npm run lint
```

GitHub runs the lint, the tests, a build, and the tests of the Lambda deploy script on every pull request (`.github/workflows/checks.yml`).

## Key Testing Features

### Mocked Dependencies
- **IntersectionObserver**: Mocked for infinite scroll testing
- **fetch**: Global mock for API call testing
- **Google OAuth**: Simplified mock for authentication tests

### Test Utilities
- `createMockEvent()`: Generate realistic event data
- `createMockEventGroup()`: Create multi-event groups
- `mockFetchResponse()`: Easy API response mocking

### Component Testing Patterns

#### EventCard Tests
```javascript
// Basic rendering
expect(screen.getByText('Front Door')).toBeInTheDocument();

// User interactions
fireEvent.click(screen.getByText('Front Door').closest('.event-card'));

// State changes
expect(container.firstChild).toHaveClass('event-card selected');
```

#### MediaViewer Tests
```javascript
// Video element testing
const video = container.querySelector('video');
expect(video).toHaveAttribute('controls');

// Navigation testing
fireEvent.click(screen.getByText('Next'));
expect(screen.getByText('2 of 2')).toBeInTheDocument();
```

#### API Tests
```javascript
// Mock API response
fetch.mockResolvedValueOnce({
  ok: true,
  json: async () => mockResponse
});

// Verify API calls
expect(fetch).toHaveBeenCalledWith(
  expect.stringContaining('/v4/cameras'),
  expect.objectContaining({ method: 'GET' })
);
```

## Best Practices

### Test Organization
- Group related tests with `describe()` blocks
- Use descriptive test names that explain behavior
- Keep tests focused on single behaviors

### Mocking Strategy
- Mock external dependencies (APIs, localStorage, etc.)
- Use minimal mocks that preserve essential behavior
- Mock child components in integration tests

### Assertions
- Test user-visible behavior, not implementation details
- Use semantic queries (`getByRole`, `getByText`)
- Verify both positive and negative cases

### Async Testing
```javascript
// Wait for async operations
await waitFor(() => {
  expect(screen.getByText('Loaded')).toBeInTheDocument();
});

// Handle promise-based APIs
await expect(apiFunction()).rejects.toThrow('Error message');
```

## Test Configuration

The settings are in `vite.config.mjs` under `test`. Every stand-in is reset before each test (`mockReset`), so set its answers in `beforeEach` or in the test.

`src/setupTests.jsx` adds:
- Jest DOM matchers (`@testing-library/jest-dom`)
- IntersectionObserver stand-in
- A global `fetch` stand-in
- A Google sign-in stand-in

A stand-in module lists its exports, so a default export is written `vi.mock('../components/Sidebar', () => ({ default: ... }))`.

## Adding New Tests

1. **Component Tests**: Create `ComponentName.test.jsx` in `src/components/__tests__/`
2. **API Tests**: Add to `src/__tests__/api.test.js`
3. **Integration Tests**: Create in `src/__tests__/`
4. **Utilities**: Export helpers from `src/__tests__/utils/testUtils.js`

### Example Test Template
```javascript
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import ComponentName from '../ComponentName';

describe('ComponentName', () => {
  const defaultProps = {
    prop1: 'value1',
    onAction: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('renders correctly', () => {
    render(<ComponentName {...defaultProps} />);
    expect(screen.getByText('Expected Text')).toBeInTheDocument();
  });

  test('handles user interaction', () => {
    render(<ComponentName {...defaultProps} />);
    fireEvent.click(screen.getByRole('button'));
    expect(defaultProps.onAction).toHaveBeenCalled();
  });
});
```

## Debugging Tests

```bash
# Show each test by name
npx vitest run EventCard --reporter=verbose

# Run tests matching a name
npx vitest run -t "sign out"
```
