import { React, ReactDOM, html } from "./react.js";
import { useMotionTracking } from "./useMotionTracking.js";
import { Puppet } from "./Puppet.js";
import { Loader } from "./Loader.js";
import { unlockAudio } from "./audioFx.js";

window.addEventListener("click", unlockAudio, { once: true });
window.addEventListener("touchstart", unlockAudio, { once: true });

function App() {
  const {
    videoRef,
    angles,
    fingers,
    face,
    tracking,
    loading,
    stage,
    error,
    clapPulse,
  } = useMotionTracking();

  return html`
    <div className="page">
      <header className="header">
        <h1>Tu muñequito 🪄</h1>
        <p className="subtitle">
          Movete frente a la cámara: saludá, mové los dedos, poné caras o
          aplaudí. ¡El muñeco te copia en tiempo real!
        </p>
      </header>

      <main className="stage">
        ${loading
          ? html`<${Loader} stage=${stage} />`
          : html`
              <div className="stage-reveal">
                <${Puppet}
                  angles=${angles}
                  fingers=${fingers}
                  face=${face}
                  tracking=${tracking}
                  clapPulse=${clapPulse}
                />
              </div>
            `}

        <div className="camera-frame ${loading ? "camera-frame-hidden" : ""}">
          <video ref=${videoRef} className="camera-video" playsInline muted></video>
          <div className="camera-status">
            <span className="status-dot ${tracking ? "tracking" : ""}"></span>
            ${tracking ? "¡Te estoy viendo!" : "Buscando movimiento…"}
          </div>
        </div>
      </main>

      ${error ? html`<div className="error-banner">${error}</div>` : null}
    </div>
  `;
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(html`<${App} />`);
