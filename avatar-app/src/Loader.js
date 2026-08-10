import { React, html } from "./react.js";

const { useEffect, useRef, useState } = React;

const STAGES = [
  { key: "camera", label: "Pidiendo permiso de cámara…" },
  { key: "vision", label: "Preparando el motor de visión…" },
  { key: "pose", label: "Aprendiendo a mover el cuerpo…" },
  { key: "hands", label: "Contando los deditos…" },
  { key: "face", label: "Ensayando caras…" },
  { key: "ready", label: "¡Listo!" },
];

const EMOJIS = ["✨", "⭐", "🫧", "🎈"];
const MAX_BUBBLES = 14;

function stageProgress(stage) {
  const idx = STAGES.findIndex((s) => s.key === stage);
  if (idx < 0) return 0;
  return Math.round((idx / (STAGES.length - 1)) * 100);
}

function stageLabel(stage) {
  return STAGES.find((s) => s.key === stage)?.label ?? "Cargando…";
}

export function Loader({ stage }) {
  const [bubbles, setBubbles] = useState([]);
  const [score, setScore] = useState(0);
  const nextId = useRef(0);

  useEffect(() => {
    const spawn = setInterval(() => {
      setBubbles((prev) => {
        if (prev.length >= MAX_BUBBLES) return prev;
        const bubble = {
          id: nextId.current++,
          left: 6 + Math.random() * 88,
          duration: 3.2 + Math.random() * 2.2,
          emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
        };
        return [...prev, bubble];
      });
    }, 550);
    return () => clearInterval(spawn);
  }, []);

  function pop(id) {
    setBubbles((prev) => prev.filter((b) => b.id !== id));
    setScore((s) => s + 1);
  }

  function expire(id) {
    setBubbles((prev) => prev.filter((b) => b.id !== id));
  }

  return html`
    <div className="loader">
      <p className="loader-hint">Mientras carga, reventá las burbujitas ✦</p>

      <div className="loader-game">
        ${bubbles.map(
          (b) => html`
            <button
              key=${b.id}
              className="bubble"
              style=${{
                left: `${b.left}%`,
                animationDuration: `${b.duration}s`,
              }}
              onClick=${() => pop(b.id)}
              onAnimationEnd=${() => expire(b.id)}
              aria-label="Burbuja"
            >
              ${b.emoji}
            </button>
          `
        )}
      </div>

      <div className="loader-score">✨ ${score}</div>

      <div className="loader-progress">
        <div className="loader-progress-bar" style=${{ width: `${stageProgress(stage)}%` }}></div>
      </div>
      <p className="loader-stage">${stageLabel(stage)}</p>
    </div>
  `;
}
