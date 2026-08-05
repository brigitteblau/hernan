# Tu muñequito 🪄

Un avatar animado en SVG que copia tus movimientos de brazos y detecta
aplausos usando la cámara web, directamente en el navegador (nada se sube
a ningún servidor — todo el procesamiento de video es local).

- **React** (vía ES modules desde CDN, sin paso de build/npm).
- **MediaPipe Tasks Vision — PoseLandmarker** para detectar hombros, codos
  y muñecas en tiempo real.
- Los ángulos de cada brazo se recalculan cuadro a cuadro (con suavizado)
  y mueven el muñeco por cinemática directa: brazo derecho tuyo → brazo
  derecho del muñeco, izquierdo → izquierdo.
- Si juntás las dos manos rápido a la altura del pecho, dispara un efecto
  de aplauso (chispitas + sonido).

## Cómo correrlo

Los navegadores no permiten cámara ni `import` de módulos ES sobre
`file://`, así que hay que servir la carpeta con un servidor estático
simple. Cualquiera de estos funciona:

```bash
# Opción 1: Python (ya viene instalado en la mayoría de los sistemas)
cd avatar-app
python3 -m http.server 8080

# Opción 2: Node, sin instalar nada extra
npx serve avatar-app
```

Después abrí `http://localhost:8080` en Chrome, Edge o Firefox y dale
permiso a la cámara. La primera carga tarda unos segundos porque baja el
modelo de MediaPipe (~ pocos MB) desde la CDN.

> Nota: necesita conexión a internet (para bajar React y el modelo de
> MediaPipe la primera vez) aunque el procesamiento de video en sí es 100%
> local — el video de tu cámara nunca sale de tu máquina.

## Estructura

```
avatar-app/
├── index.html              punto de entrada
├── style.css                estilos y animaciones (idle, parpadeo, aplauso)
└── src/
    ├── react.js              importa React/ReactDOM/htm una sola vez
    ├── useMotionTracking.js  cámara + PoseLandmarker + cálculo de ángulos
    ├── Puppet.js             el muñequito en SVG (cinemática de brazos)
    ├── audioFx.js            sonido de aplauso sintetizado
    └── main.js               arma la app
```

## Personalizar

- Colores del muñeco: variables CSS al inicio de `style.css`.
- Forma / proporciones: constantes `SHOULDER_L`, `SHOULDER_R`,
  `UPPER_LEN`, `FORE_LEN` en `Puppet.js`.
- Sensibilidad del aplauso: `CLAP_PROXIMITY`, `CLAP_VELOCITY` en
  `useMotionTracking.js`.
