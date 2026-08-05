import { React, ReactDOM, html } from "./react.js";
import { useMotionTracking } from "./useMotionTracking.js";
import { Puppet } from "./Puppet.js";
import { unlockAudio } from "./audioFx.js";

window.addEventListener("click", unlockAudio, { once: true });
window.addEventListener("touchstart", unlockAudio, { once: true });

function App() {
  const { videoRef, angles, tracking, loading, error, clapPulse } =
    useMotionTracking();

  return html`
    <div className="page">
      <header className="header">
        <h1>Tu muñequito 🪄</h1>
        <p className="subtitle">
          Movete frente a la cámara: saludá con una mano, con la otra, o
          aplaudí. ¡El muñeco te copia en tiempo real!
        </p>
      </header>

      <main className="stage">
        <${Puppet} angles=${angles} tracking=${tracking} clapPulse=${clapPulse} />

        <div className="camera-frame">
          <video
            ref=${videoRef}
            className="camera-video"
            playsInline
            muted
          ></video>
          <div className="camera-status">
            <span className="status-dot ${tracking ? "tracking" : ""}"></span>
            ${loading
              ? "Cargando el modelo…"
              : tracking
              ? "¡Te estoy viendo!"
              : "Buscando movimiento…"}
          </div>
        </div>
      </main>

      ${error
        ? html`<div className="error-banner">${error}</div>`
        : null}
    </div>
  `;
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(html`<${App} />`);
