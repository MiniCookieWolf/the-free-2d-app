import '@fontsource-variable/manrope';
import '@fontsource-variable/space-grotesk';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initPwa } from './pwa';
import './styles.css';
import './clean-theme.css';
import './paint-studio.css';

initPwa();

createRoot(document.getElementById('root')!).render(<App />);
