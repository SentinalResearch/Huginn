/**
 * UI entry point: loads Monaco's setup, then draws the App into index.html's #root.
 *
 * StrictMode is left out on purpose: in development it mounts every component twice, which
 * would start and stop an extra shell each time the terminal panel appears.
 */
import ReactDOM from "react-dom/client";
// Must run before any editor is shown: points Monaco at the local copy instead of a CDN.
import "./modules/editor/monacoSetup";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
