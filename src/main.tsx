import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Only the Latin letters of the font. Its Japanese part is hundreds of files; the few
// Japanese labels use the computer's own Japanese font instead.
import '@fontsource/m-plus-1p/latin-500.css';
import '@fontsource/m-plus-1p/latin-700.css';
import '@fontsource/m-plus-1p/latin-800.css';
import '@fontsource/m-plus-1p/latin-900.css';
import '@fontsource/m-plus-1p/latin-ext-500.css';
import '@fontsource/m-plus-1p/latin-ext-700.css';
import '@fontsource/m-plus-1p/latin-ext-800.css';
import '@fontsource/m-plus-1p/latin-ext-900.css';
import { App } from './App';
import './styles.css';

// Spotify doesn't accept "localhost" as a login return address, only 127.0.0.1.
// So if the app is opened on localhost, switch to 127.0.0.1 before anything else.
if (window.location.hostname === 'localhost') {
  window.location.replace(window.location.href.replace('//localhost', '//127.0.0.1'));
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
