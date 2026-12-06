import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../ui/base.css';
// The homepage headline uses Inter Light; the tools only need 400 to 600 (see base.css).
import '@fontsource/inter/300.css';
import './home.css';
import { Home } from './Home';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Home />
  </StrictMode>,
);
