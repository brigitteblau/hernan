import { React, html } from "./react.js";
import { playClapSound } from "./audioFx.js";

const { useEffect, useState, useRef } = React;

const SHOULDER_L = { x: 96, y: 172 };
const SHOULDER_R = { x: 204, y: 172 };
const UPPER_LEN = 66;
const FORE_LEN = 60;
const HAND_R = 15;

const FINGER_BASE_SPREAD_DEG = [-46, -18, 0, 18, 40]; // pulgar..meñique
const FINGER_LEN_SCALE = 260;
const FINGER_LEN_MIN = 9;
const FINGER_LEN_MAX = 32;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function armPoints(shoulder, theta1, theta2) {
  const elbow = {
    x: shoulder.x + UPPER_LEN * Math.cos(theta1),
    y: shoulder.y + UPPER_LEN * Math.sin(theta1),
  };
  const wrist = {
    x: elbow.x + FORE_LEN * Math.cos(theta2),
    y: elbow.y + FORE_LEN * Math.sin(theta2),
  };
  return { elbow, wrist };
}

function Fingers({ wrist, orientation, fingers }) {
  return html`
    <g className="fingers">
      ${fingers.map((f, i) => {
        const baseAngle = orientation + toRad(FINGER_BASE_SPREAD_DEG[i]);
        const attach = {
          x: wrist.x + HAND_R * 0.7 * Math.cos(baseAngle),
          y: wrist.y + HAND_R * 0.7 * Math.sin(baseAngle),
        };
        const dir = baseAngle + f.rel * 0.6;
        const len = Math.max(
          FINGER_LEN_MIN,
          Math.min(FINGER_LEN_MAX, f.len * FINGER_LEN_SCALE)
        );
        const tip = {
          x: attach.x + len * Math.cos(dir),
          y: attach.y + len * Math.sin(dir),
        };
        return html`
          <line
            key=${i}
            x1=${attach.x}
            y1=${attach.y}
            x2=${tip.x}
            y2=${tip.y}
            className="finger"
          />
        `;
      })}
    </g>
  `;
}

function Arm({ shoulder, theta1, theta2, side, fingers }) {
  const { elbow, wrist } = armPoints(shoulder, theta1, theta2);
  return html`
    <g className="arm arm-${side}">
      <line x1=${shoulder.x} y1=${shoulder.y} x2=${elbow.x} y2=${elbow.y} className="limb" />
      <line x1=${elbow.x} y1=${elbow.y} x2=${wrist.x} y2=${wrist.y} className="limb" />
      <circle cx=${elbow.x} cy=${elbow.y} r="11" className="joint" />
      <circle cx=${shoulder.x} cy=${shoulder.y} r="13" className="joint" />
      <${Fingers} wrist=${wrist} orientation=${theta2} fingers=${fingers} />
      <circle cx=${wrist.x} cy=${wrist.y} r=${HAND_R} className="hand" />
    </g>
  `;
}

function Sparkles({ x, y }) {
  const offsets = [
    [-30, -20], [0, -34], [30, -18], [-16, 10], [18, 12],
  ];
  return html`
    <g className="sparkle-burst">
      ${offsets.map(
        ([dx, dy], i) => html`
          <text
            key=${i}
            x=${x + dx}
            y=${y + dy}
            className="sparkle"
            style=${{ animationDelay: `${i * 40}ms` }}
          >✦</text>
        `
      )}
    </g>
  `;
}

export function Puppet({ angles, fingers, face, tracking, clapPulse }) {
  const [fx, setFx] = useState(false);
  const firstRun = useRef(true);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setFx(true);
    playClapSound();
    const t = setTimeout(() => setFx(false), 700);
    return () => clearTimeout(t);
  }, [clapPulse]);

  const midHandX = (SHOULDER_L.x + SHOULDER_R.x) / 2;
  const midHandY = SHOULDER_L.y + 40;

  const mouthOpen = Math.max(0, Math.min(1, face.mouthOpen));
  const eyelidStyle = (blink) =>
    tracking
      ? { animation: "none", transform: `scaleY(${Math.max(0, Math.min(1, blink))})` }
      : undefined;

  return html`
    <svg
      className="puppet ${tracking ? "is-tracking" : "is-idle"}"
      viewBox="0 0 300 380"
      role="img"
      aria-label="Muñequito animado que copia tus movimientos"
    >
      <g className="puppet-body">
        <ellipse cx="150" cy="330" rx="26" ry="10" className="shadow" />
        <ellipse cx="128" cy="338" rx="20" ry="11" className="foot" />
        <ellipse cx="172" cy="338" rx="20" ry="11" className="foot" />

        <ellipse cx="150" cy="238" rx="76" ry="92" className="torso" />

        <g className="head-group" style=${{ transform: `rotate(${face.headRoll}deg)`, transformOrigin: "150px 112px" }}>
          <circle cx="150" cy="112" r="56" className="head" />

          <ellipse cx="112" cy="128" rx="11" ry="6" className="cheek" />
          <ellipse cx="188" cy="128" rx="11" ry="6" className="cheek" />

          <path
            d="M 113 84 Q 126 ${78 - face.browLeft * 10} 139 84"
            className="eyebrow"
          />
          <path
            d="M 161 84 Q 174 ${78 - face.browRight * 10} 187 84"
            className="eyebrow"
          />

          <g className="eye eye-left">
            <circle cx="126" cy="104" r="13" className="eye-white" />
            <circle cx="127" cy="106" r="6" className="eye-pupil" />
            <rect x="112" y="88" width="28" height="18" className="eyelid" style=${eyelidStyle(face.blinkLeft)} />
          </g>
          <g className="eye eye-right">
            <circle cx="174" cy="104" r="13" className="eye-white" />
            <circle cx="175" cy="106" r="6" className="eye-pupil" />
            <rect x="160" y="88" width="28" height="18" className="eyelid" style=${eyelidStyle(face.blinkRight)} />
          </g>

          <path d="M 132 132 Q 150 146 168 132" className="mouth" style=${{ opacity: 1 - mouthOpen }} />
          <ellipse cx="150" cy="137" rx="13" ry=${4 + mouthOpen * 22} className="mouth-open" style=${{ opacity: mouthOpen }} />
        </g>

        <${Arm} shoulder=${SHOULDER_L} theta1=${angles.left.theta1} theta2=${angles.left.theta2} side="left" fingers=${fingers.left} />
        <${Arm} shoulder=${SHOULDER_R} theta1=${angles.right.theta1} theta2=${angles.right.theta2} side="right" fingers=${fingers.right} />
      </g>

      ${fx ? html`<${Sparkles} x=${midHandX} y=${midHandY} />` : null}
      ${fx
        ? html`<text x="150" y="60" className="clap-bubble">¡clap!</text>`
        : null}
    </svg>
  `;
}
