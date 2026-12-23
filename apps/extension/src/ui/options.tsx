import { useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { RatingStore, type StorageArea } from "../csfd/store.js";
import "../../entrypoints/ui.css";

function App() {
  const [cleared, setCleared] = useState(false);
  const clear = () => new RatingStore(browser.storage.local as unknown as StorageArea).clearCache().then(() => setCleared(true));
  return <main><header><h1>MilujuFilmy</h1></header>
    <p>Hodnocení z ČSFD se ukládají jen v tomto prohlížeči a po dni se obnovují.</p>
    <button onClick={() => void clear()}>Vymazat uložená hodnocení</button>
    {cleared && <p role="status">Vymazáno. Vaše ruční opravy zůstaly zachované.</p>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<App />);
