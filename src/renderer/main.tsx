import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { MascotPopoutApp } from './components/NekoMascot';
import './styles.css';

const isMascotPopout = window.location.hash === '#mascot';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isMascotPopout ? <MascotPopoutApp /> : <App />}
  </React.StrictMode>
);
