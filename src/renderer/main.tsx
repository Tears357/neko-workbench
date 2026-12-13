// 猫猫工作台 · Tears357 · 仅限非商业使用，分发及修改条件见项目根目录 LICENSE。
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { MascotPopoutApp } from './components/NekoMascot';
import './styles.css';
import './crystal-evolution.css';

const isMascotPopout = window.location.hash === '#mascot';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isMascotPopout ? <MascotPopoutApp /> : <App />}
  </React.StrictMode>
);
