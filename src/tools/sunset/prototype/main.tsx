/**
 * Entry of the temporary Freeform prototype page (dev/freeform.html). Served by the dev server only;
 * it is not part of the build and never goes live.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../ui/base.css';
import './prototype.css';
import { initTheme } from '../../../ui/theme.ts';
import { FreeformPrototype } from './FreeformPrototype.tsx';

initTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <FreeformPrototype />
  </StrictMode>,
);
