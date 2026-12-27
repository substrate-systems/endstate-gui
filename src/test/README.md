# Test Utilities

This directory contains reusable test utilities for React Testing Library + Vitest testing in endstate-gui.

## Files

### `test-utils.tsx`
Core testing utilities with provider wrappers.

**Key exports:**
- `renderWithProviders(ui, options?)` - Renders components with all runtime providers
  - `options.initialRoute` - Set initial route for testing navigation
- Re-exports all `@testing-library/react` utilities
- `userEvent` - User interaction simulation from `@testing-library/user-event`

**Example:**
```tsx
import { renderWithProviders, screen, userEvent } from './test/test-utils';

it('renders with providers', () => {
  renderWithProviders(<MyComponent />, { initialRoute: '/dashboard' });
  expect(screen.getByRole('button')).toBeTruthy();
});
```

### `localStorage-helpers.ts`
Deterministic localStorage testing utilities.

**Key exports:**
- `seedLocalStorage(data)` - Seed localStorage before render
- `getLocalStorageKeys()` - Get all current keys
- `getLocalStorageSnapshot()` - Capture all localStorage data
- `assertLocalStorageKey(key, expectedValue?)` - Assert key exists/has value
- `clearLocalStorage()` - Clear all localStorage

**Example:**
```tsx
import { seedLocalStorage, assertLocalStorageKey } from './test/localStorage-helpers';

it('persists settings', () => {
  seedLocalStorage({ 'app-settings': { theme: 'dark' } });
  
  // Component interaction...
  
  assertLocalStorageKey('app-settings', { theme: 'dark' });
});
```

### `tauri-bridge-mock.ts`
Mock Tauri bridge for tests running outside Tauri runtime.

**Key exports:**
- `createTauriBridgeMock(overrides?)` - Create mock with custom implementations
- `mockTauriBridge(mockImplementation?)` - Mock the entire tauri-bridge module
- `setupTauriMockForTests()` - Install `window.__TAURI__` mock
- `clearTauriMock()` - Remove `window.__TAURI__` mock

**Example:**
```tsx
import { mockTauriBridge } from './test/tauri-bridge-mock';
import { vi } from 'vitest';

vi.mock('../lib/tauri-bridge', () => mockTauriBridge({
  invoke: vi.fn().mockResolvedValue({ success: true }),
}));
```

### `engine-codes.json`, `engine-codes-read.json` and `engine-sentences.test.tsx`
Every code of the engine with its sentences, and the version of the engine, as `scripts/engine-codes.mjs` reads them from its source. Do not change the list by hand. `engine-codes-read.json` has the sentences that somebody held beside the words of the app, and `node scripts/engine-codes.mjs --read CODE` writes it. `worded-codes.ts` searches the source of the app for the codes with words. `src/lib/engine-codes.test.ts` notices a difference between the two. `engine-sentences.test.tsx` gives each code to each place that shows a reason or a warning, and holds the place to words about this code or to the sentence of the engine.

### `save-page.ts` and `save-engine/`
The Save screen, read and pressed as a person does, with an engine that answers for invented computers.

- `save-page.ts` - Reads the rendered tiles, a card, the lines and the receipt, and presses their controls. It knows nothing of the code of the screen.
- `save-engine/stand-in.ts` - `capture --exclude` on an invented computer. It decides by itself what a file has, and it imports only types.
- `engine-answers/capture.json` - What the real engine answered for some of these computers. `stand-in.test.ts` checks that the stand-in says the same.
- `save-engine/computers.ts` - Random computers, and the same computer a little later.
- `save-engine/walk.tsx` - `openOn(computer, engine?)` opens the screen. Without an engine it gives the recorded answers, and a request that was not recorded fails the test.

Do not let the stand-in import the code of the screen: then a wrong rule would be on both sides. When the engine changes a rule, record its answers again, and change the stand-in until it agrees.

More random walks than the usual run has:
```bash
SAVE_WALKS=100-200 npx vitest run save-model.generated
```

### `stand-in-engine.ts`
The one engine that answers for invented things. `engineAnswer({ computer, setup }, command, args)` gives a capture of the
computer (`save-engine/stand-in.ts`), and a plan, a run or a check of the setup (`fake-setup-engine.ts`). `setup-app.tsx`
puts it below the whole app, and `e2e/helpers/stand-in-engine.ts` below the app in a browser. The recorded answers of the
real engine are in `engine-answers/`. `engine-answers/first-start.json` has every answer to a whole visit of Set up, for
four saves whose app was never started. `setup-app.tsx` gives them to the app with `recorded`.

Two checks keep an invented answer to a shape that the engine gives:
- `answer-rules.ts` - `brokenRules(answer, …)` names each rule of a look or a run that an answer breaks. The fake engines of Set up refuse such an answer, and the recorded ones have to pass.
- `src/e2e/mock-shapes.test.ts` - Each field of the fake `install-updates`, `saves` and `schedule set` is in a sample of the contract (`contract-samples/`), with the same kind of value.

### `sentences.ts`
The tables of what Save (`save-sentences.ts`) and Set up (`setup-sentences.ts`) say, and when it is true. The random walks
read both screens with them, and `docs/ux-language.md` has the same rows.

### `save-answer.ts`
Parts of an answer of `capture`, for the tests of `src/lib/save-*.ts`.

### `test-foundation.test.tsx`
Comprehensive test suite demonstrating all test utilities.

## Configuration

### `vitest.config.ts`
- Environment: `jsdom` (DOM APIs available)
- Includes: `src/**/*.test.ts` and `src/**/*.test.tsx`
- Setup file: `vitest.setup.ts`
- Path alias: `@` → `./src`

### `vitest.setup.ts`
- Imports `@testing-library/jest-dom/vitest` for DOM matchers
- Configures localStorage mock with full Storage API
- Automatic cleanup after each test via `@testing-library/react`

## Running Tests

```bash
npm run test        # Run all tests once
npm run test:unit   # Alias for npm run test
```

## Best Practices

1. **Query Priority**: Prefer queries by role/label/text over test IDs
   ```tsx
   // Good
   screen.getByRole('button', { name: /submit/i })
   screen.getByLabelText('Email address')
   
   // Avoid unless necessary
   screen.getByTestId('submit-button')
   ```

2. **No Snapshots**: Avoid snapshot tests unless absolutely necessary

3. **Deterministic localStorage**: Always seed localStorage in tests
   ```tsx
   beforeEach(() => {
     seedLocalStorage({ key: 'value' });
   });
   ```

4. **Mock Tauri Bridge**: Use `vi.mock()` for components importing tauri-bridge
   ```tsx
   vi.mock('../lib/tauri-bridge', () => mockTauriBridge());
   ```

5. **User Interactions**: Use `userEvent` for realistic interactions
   ```tsx
   import { userEvent } from './test/test-utils';
   
   const user = userEvent.setup();
   await user.click(screen.getByRole('button'));
   ```

## Adding New Tests

1. Create `*.test.tsx` or `*.test.ts` file in `src/`
2. Import utilities from `./test/test-utils`
3. Use `renderWithProviders` for component tests
4. Mock Tauri bridge if component uses it
5. Run `npm run test` to verify

## Troubleshooting

**Tests fail with "Cannot find module"**: Check path aliases in `vitest.config.ts`

**localStorage not working**: Ensure `vitest.setup.ts` is in setupFiles

**Tauri APIs fail**: Mock the tauri-bridge module with `mockTauriBridge()`

**DOM matchers not available**: Import from `./test/test-utils` not `@testing-library/react`
