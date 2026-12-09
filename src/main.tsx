import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function Root() {
  const [resetKey, setResetKey] = useState(0);
  return (
    <ErrorBoundary onReset={() => setResetKey((k) => k + 1)}>
      <App key={resetKey} />
    </ErrorBoundary>
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
