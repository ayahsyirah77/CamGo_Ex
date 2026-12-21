import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { CamGoSyncProvider } from './context/CamGoSyncProvider';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <CamGoSyncProvider>
    <App />
  </CamGoSyncProvider>
);
