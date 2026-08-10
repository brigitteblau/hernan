import { React } from "./react.js";
import {
  FilesetResolver,
  PoseLandmarker,
  HandLandmarker,
  FaceLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const { useEffect, useRef, useState } = React;

const WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";
const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task";

// Apagá estos flags si tu máquina rema con los tres modelos a la vez.
const ENABLE_HANDS = true;
const ENABLE_FACE = true;

// --- Índices de landmarks que nos importan ---
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_ELBOW = 13;
const RIGHT_ELBOW = 14;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

// Dedos: [MCP, TIP] por cada uno (orden: pulgar, índice, medio, anular, meñique)
const FINGERS = [
  [2, 4],
  [5, 8],
  [9, 12],
  [13, 16],
  [17, 20],
];
const PALM_WRIST = 0;
const PALM_MIDDLE_MCP = 9;

const RIGHT_EYE_OUTER = 33;
const LEFT_EYE_OUTER = 263;

const REST_ANGLE = Math.PI / 2; // brazos colgando hacia abajo
const SMOOTHING = 0.4;
const VISIBILITY_MIN = 0.4;
const LOST_TRACKING_MS = 800;
const CLAP_PROXIMITY = 0.1;
const CLAP_VELOCITY = 0.035;
const CLAP_COOLDOWN_MS = 500;

function restAngles() {
  return {
    left: { theta1: REST_ANGLE, theta2: REST_ANGLE },
    right: { theta1: REST_ANGLE, theta2: REST_ANGLE },
  };
}

function restFingers() {
  const rest = { rel: 0, len: 0.05 };
  return {
    left: [rest, rest, rest, rest, rest],
    right: [rest, rest, rest, rest, rest],
  };
}

function restFace() {
  return {
    mouthOpen: 0,
    blinkLeft: 0,
    blinkRight: 0,
    browLeft: 0,
    browRight: 0,
    headRoll: 0,
  };
}

export function useMotionTracking() {
  const videoRef = useRef(null);
  const [angles, setAngles] = useState(restAngles);
  const [fingers, setFingers] = useState(restFingers);
  const [face, setFace] = useState(restFace);
  const [tracking, setTracking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stage, setStage] = useState("camera");
  const [error, setError] = useState(null);
  const [clapPulse, setClapPulse] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let stream = null;
    let poseLandmarker = null;
    let handLandmarker = null;
    let faceLandmarker = null;
    let rafId = null;

    const points = {}; // landmarks suavizados, por clave string
    const scalars = {}; // valores escalares suavizados (blendshapes, roll)
    let lastSeenAt = 0;
    let prevWristDist = null;
    let lastClapAt = 0;
    const fingersState = restFingers();

    function smoothPoint(key, x, y, visibility) {
      const prev = points[key];
      if (!prev || visibility < VISIBILITY_MIN) {
        if (!prev) points[key] = { x, y, visibility };
        return points[key];
      }
      const next = {
        x: prev.x + (x - prev.x) * SMOOTHING,
        y: prev.y + (y - prev.y) * SMOOTHING,
        visibility,
      };
      points[key] = next;
      return next;
    }

    function smoothScalar(key, value, alpha) {
      const prev = scalars[key];
      const next = prev == null ? value : prev + (value - prev) * alpha;
      scalars[key] = next;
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
        setStage("vision");
        const vision = await FilesetResolver.forVisionTasks(WASM_BASE);

        setStage("pose");
        try {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numPoses: 1,
          });
        } catch (gpuErr) {
          poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 1,
          });
        }

        if (ENABLE_HANDS) {
          setStage("hands");
          handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numHands: 2,
          });
        }

        if (ENABLE_FACE) {
          setStage("face");
          faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numFaces: 1,
            outputFaceBlendshapes: true,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            "No pude cargar el modelo de seguimiento. Revisá tu conexión a internet."
          );
          setLoading(false);
        }
        return;
      }

      if (cancelled) return;
      setStage("ready");
      setLoading(false);

      const loop = () => {
        if (cancelled) return;
        const v = videoRef.current;
        const now = performance.now();

        if (v && v.readyState >= 2) {
          const vw = v.videoWidth || 640;
          const vh = v.videoHeight || 480;

          // --- Cuerpo (brazos) ---
          if (poseLandmarker) {
            const result = poseLandmarker.detectForVideo(v, now);
            const lm = result.landmarks && result.landmarks[0];

            if (lm) {
              lastSeenAt = now;

              const ls = smoothPoint("p11", lm[LEFT_SHOULDER].x, lm[LEFT_SHOULDER].y, lm[LEFT_SHOULDER].visibility ?? 1);
              const le = smoothPoint("p13", lm[LEFT_ELBOW].x, lm[LEFT_ELBOW].y, lm[LEFT_ELBOW].visibility ?? 1);
              const lw = smoothPoint("p15", lm[LEFT_WRIST].x, lm[LEFT_WRIST].y, lm[LEFT_WRIST].visibility ?? 1);
              const rs = smoothPoint("p12", lm[RIGHT_SHOULDER].x, lm[RIGHT_SHOULDER].y, lm[RIGHT_SHOULDER].visibility ?? 1);
              const re = smoothPoint("p14", lm[RIGHT_ELBOW].x, lm[RIGHT_ELBOW].y, lm[RIGHT_ELBOW].visibility ?? 1);
              const rw = smoothPoint("p16", lm[RIGHT_WRIST].x, lm[RIGHT_WRIST].y, lm[RIGHT_WRIST].visibility ?? 1);

              setAngles({
                left: {
                  theta1: angleBetween(ls, le, vw, vh),
                  theta2: angleBetween(le, lw, vw, vh),
                },
                right: {
                  theta1: angleBetween(rs, re, vw, vh),
                  theta2: angleBetween(re, rw, vw, vh),
                },
              });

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

          // --- Manos (dedos) ---
          if (handLandmarker) {
            const handResult = handLandmarker.detectForVideo(v, now);
            const handList = handResult.landmarks || [];
            const handednesses = handResult.handednesses || [];

            handList.forEach((lm, i) => {
              const label = handednesses[i]?.[0]?.categoryName; // "Left" | "Right"
              const side = label === "Left" ? "left" : label === "Right" ? "right" : null;
              if (!side) return;

              const wrist = smoothPoint(`h_${side}_0`, lm[PALM_WRIST].x, lm[PALM_WRIST].y, 1);
              const palmRef = smoothPoint(`h_${side}_9`, lm[PALM_MIDDLE_MCP].x, lm[PALM_MIDDLE_MCP].y, 1);
              const palmAngle = angleBetween(wrist, palmRef, vw, vh);

              fingersState[side] = FINGERS.map(([mcpIdx, tipIdx], f) => {
                const mcp = smoothPoint(`h_${side}_${mcpIdx}`, lm[mcpIdx].x, lm[mcpIdx].y, 1);
                const tip = smoothPoint(`h_${side}_${tipIdx}`, lm[tipIdx].x, lm[tipIdx].y, 1);
                const fingerAngle = angleBetween(mcp, tip, vw, vh);
                const dx = (mcp.x - tip.x) * vw;
                const dy = (tip.y - mcp.y) * vh;
                const len = Math.hypot(dx, dy) / vw;
                return { rel: fingerAngle - palmAngle, len };
              });
            });

            setFingers({ left: [...fingersState.left], right: [...fingersState.right] });
          }

          // --- Cara ---
          if (faceLandmarker) {
            const faceResult = faceLandmarker.detectForVideo(v, now);
            const flm = faceResult.faceLandmarks && faceResult.faceLandmarks[0];
            const shapes = faceResult.faceBlendshapes && faceResult.faceBlendshapes[0];

            if (flm && shapes) {
              const bs = {};
              shapes.categories.forEach((c) => {
                bs[c.categoryName] = c.score;
              });

              const rightEye = smoothPoint("f33", flm[RIGHT_EYE_OUTER].x, flm[RIGHT_EYE_OUTER].y, 1);
              const leftEye = smoothPoint("f263", flm[LEFT_EYE_OUTER].x, flm[LEFT_EYE_OUTER].y, 1);
              const dx = (rightEye.x - leftEye.x) * vw;
              const dy = (leftEye.y - rightEye.y) * vh;
              const rollDeg = (Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI;

              setFace({
                mouthOpen: smoothScalar("mouthOpen", bs.jawOpen || 0, 0.35),
                blinkLeft: smoothScalar("blinkLeft", bs.eyeBlinkLeft || 0, 0.6),
                blinkRight: smoothScalar("blinkRight", bs.eyeBlinkRight || 0, 0.6),
                browLeft: smoothScalar("browLeft", bs.browOuterUpLeft || 0, 0.3),
                browRight: smoothScalar("browRight", bs.browOuterUpRight || 0, 0.3),
                headRoll: smoothScalar("headRoll", Math.max(-30, Math.min(30, rollDeg)), 0.25),
              });
            } else {
              // Sin cara detectada: relaja todo suavemente hacia neutro.
              setFace({
                mouthOpen: smoothScalar("mouthOpen", 0, 0.15),
                blinkLeft: smoothScalar("blinkLeft", 0, 0.15),
                blinkRight: smoothScalar("blinkRight", 0, 0.15),
                browLeft: smoothScalar("browLeft", 0, 0.15),
                browRight: smoothScalar("browRight", 0, 0.15),
                headRoll: smoothScalar("headRoll", 0, 0.15),
              });
            }
          }
        }

        rafId = requestAnimationFrame(loop);
      };

      rafId = requestAnimationFrame(loop);
    }

    start();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (poseLandmarker) poseLandmarker.close();
      if (handLandmarker) handLandmarker.close();
      if (faceLandmarker) faceLandmarker.close();
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return {
    videoRef,
    angles,
    fingers,
    face,
    tracking,
    loading,
    stage,
    error,
    clapPulse,
  };
}
