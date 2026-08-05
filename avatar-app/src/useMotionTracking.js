import { React } from "./react.js";
import {
  FilesetResolver,
  PoseLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const { useEffect, useRef, useState } = React;

const WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";

// Índices de MediaPipe Pose que nos importan (brazos).
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_ELBOW = 13;
const RIGHT_ELBOW = 14;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

const REST_ANGLE = Math.PI / 2; // brazos colgando hacia abajo
const SMOOTHING = 0.4; // peso del valor nuevo en el promedio móvil
const VISIBILITY_MIN = 0.4;
const LOST_TRACKING_MS = 800;
const CLAP_PROXIMITY = 0.10; // distancia normalizada (corregida por aspecto) entre muñecas
const CLAP_VELOCITY = 0.035; // acercamiento mínimo entre frames para disparar el evento
const CLAP_COOLDOWN_MS = 500;

function restAngles() {
  return {
    left: { theta1: REST_ANGLE, theta2: REST_ANGLE },
    right: { theta1: REST_ANGLE, theta2: REST_ANGLE },
  };
}

export function useMotionTracking() {
  const videoRef = useRef(null);
  const [angles, setAngles] = useState(restAngles);
  const [tracking, setTracking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [clapPulse, setClapPulse] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let stream = null;
    let landmarker = null;
    let rafId = null;

    // Estado suavizado entre frames (vive en refs, no dispara renders por sí solo).
    const smoothed = {};
    let lastSeenAt = 0;
    let prevWristDist = null;
    let lastClapAt = 0;

    function smooth(index, x, y, visibility) {
      const prev = smoothed[index];
      if (!prev || visibility < VISIBILITY_MIN) {
        if (!prev) smoothed[index] = { x, y, visibility };
        return smoothed[index];
      }
      const next = {
        x: prev.x + (x - prev.x) * SMOOTHING,
        y: prev.y + (y - prev.y) * SMOOTHING,
        visibility,
      };
      smoothed[index] = next;
      return next;
    }

    function angleBetween(a, b, videoW, videoH) {
      // Espacio espejado: x' = 1 - x, entonces (b.mx - a.mx) = (a.x - b.x).
      const dx = (a.x - b.x) * videoW;
      const dy = (b.y - a.y) * videoH;
      return Math.atan2(dy, dx);
    }

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
      } catch (err) {
        if (!cancelled) {
          setError(
            "No pude acceder a la cámara. Revisá los permisos del navegador."
          );
          setLoading(false);
        }
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();

      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
        try {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numPoses: 1,
          });
        } catch (gpuErr) {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            "No pude cargar el modelo de seguimiento corporal. Revisá tu conexión a internet."
          );
          setLoading(false);
        }
        return;
      }

      if (cancelled) return;
      setLoading(false);

      const loop = () => {
        if (cancelled) return;
        const v = videoRef.current;
        if (v && v.readyState >= 2 && landmarker) {
          const result = landmarker.detectForVideo(v, performance.now());
          const lm = result.landmarks && result.landmarks[0];
          const now = performance.now();

          if (lm) {
            lastSeenAt = now;

            const ls = smooth(LEFT_SHOULDER, lm[LEFT_SHOULDER].x, lm[LEFT_SHOULDER].y, lm[LEFT_SHOULDER].visibility ?? 1);
            const le = smooth(LEFT_ELBOW, lm[LEFT_ELBOW].x, lm[LEFT_ELBOW].y, lm[LEFT_ELBOW].visibility ?? 1);
            const lw = smooth(LEFT_WRIST, lm[LEFT_WRIST].x, lm[LEFT_WRIST].y, lm[LEFT_WRIST].visibility ?? 1);
            const rs = smooth(RIGHT_SHOULDER, lm[RIGHT_SHOULDER].x, lm[RIGHT_SHOULDER].y, lm[RIGHT_SHOULDER].visibility ?? 1);
            const re = smooth(RIGHT_ELBOW, lm[RIGHT_ELBOW].x, lm[RIGHT_ELBOW].y, lm[RIGHT_ELBOW].visibility ?? 1);
            const rw = smooth(RIGHT_WRIST, lm[RIGHT_WRIST].x, lm[RIGHT_WRIST].y, lm[RIGHT_WRIST].visibility ?? 1);

            const vw = v.videoWidth || 640;
            const vh = v.videoHeight || 480;

            // Landmarks anatómicos "left/right" del usuario, espejados,
            // controlan el brazo del muñeco del mismo lado de pantalla.
            const next = {
              left: {
                theta1: angleBetween(ls, le, vw, vh),
                theta2: angleBetween(le, lw, vw, vh),
              },
              right: {
                theta1: angleBetween(rs, re, vw, vh),
                theta2: angleBetween(re, rw, vw, vh),
              },
            };
            setAngles(next);

            // Detección de aplauso: muñecas acercándose rápido y quedando cerca,
            // a la altura del pecho (no de la cadera).
            const wristDx = (lw.x - rw.x) * vw;
            const wristDy = (rw.y - lw.y) * vh;
            const dist = Math.hypot(wristDx, wristDy) / vw;
            const chestLevel = rw.y < rs.y + 0.18 && lw.y < ls.y + 0.18;

            if (prevWristDist != null) {
              const closingSpeed = prevWristDist - dist;
              if (
                dist < CLAP_PROXIMITY &&
                closingSpeed > CLAP_VELOCITY &&
                chestLevel &&
                now - lastClapAt > CLAP_COOLDOWN_MS
              ) {
                lastClapAt = now;
                setClapPulse((n) => n + 1);
              }
            }
            prevWristDist = dist;
          }

          setTracking(now - lastSeenAt < LOST_TRACKING_MS);
        }
        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    }

    start();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (landmarker) landmarker.close();
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return { videoRef, angles, tracking, loading, error, clapPulse };
}
