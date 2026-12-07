import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../ui/base.css';
import '../../ui/kit.css';
import '../../ui/explore.css';
import './sunset.css';
import { initTheme } from '../../ui/theme.ts';
import { SunsetApp } from './SunsetApp';

initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SunsetApp />
  </StrictMode>,
);
