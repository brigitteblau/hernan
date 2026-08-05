// Punto único de importación de React para que toda la app comparta
// exactamente la misma instancia (evita el clásico bug de "dos Reacts"
// al mezclar CDNs). Todo lo demás importa desde acá, nunca directo de esm.sh.
import ReactLib from "https://esm.sh/react@18.3.1";
import ReactDOMLib from "https://esm.sh/react-dom@18.3.1/client?deps=react@18.3.1";
import htmLib from "https://esm.sh/htm@3.1.1";

export const React = ReactLib;
export const ReactDOM = ReactDOMLib;
export const html = htmLib.bind(ReactLib.createElement);
