import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { ScreenBoundary } from '@/components/app/screen-boundary';
import './styles/globals.css';
import { loadKnownApps } from './lib/known-apps';
import { isE2EMode, installMockEngine } from './e2e/mock-engine';

// In E2E mode, install deterministic mock engine if not already mocked by test harness
if (isE2EMode() && typeof window !== 'undefined' && !(window as any).__ENDSTATE_MOCK_ENGINE__) {
  installMockEngine();
}

void loadKnownApps();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ScreenBoundary>
      <App />
    </ScreenBoundary>
  </React.StrictMode>,
);
