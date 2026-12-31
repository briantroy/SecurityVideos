import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const testFiles = ['src/**/__tests__/**', 'src/setupTests.jsx'];

export default [
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': hooks },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^React$' }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: testFiles,
    languageOptions: { globals: { ...globals.browser, ...globals.node, ...globals.vitest } },
  },
];
