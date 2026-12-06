import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../ui/base.css';
import './sunset.css';
import { SunsetApp } from './SunsetApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SunsetApp />
  </StrictMode>,
);
