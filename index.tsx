import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import {seed} from './services/demo';
seed();
import './index.css'; // Importando estilos globais e Tailwind

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <div className="operator-strip flex items-center justify-between gap-3 px-4 py-2 text-xs">
      <span><strong>Demonstração</strong> · Envios simulados nesta aba, sem Drive.</span>
      <button className="secondary-button" onClick={()=>location.reload()}>Reiniciar</button>
    </div>
    <App />
  </React.StrictMode>
);
