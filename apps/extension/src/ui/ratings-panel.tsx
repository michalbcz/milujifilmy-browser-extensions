import { useState } from "react";
import { browser } from "wxt/browser";
import { bestCandidate } from "../matching.js";
import type { TabState, TitleStatus } from "../tab-state.js";
import type { DetectedTitle, RatingCandidate } from "../types.js";

const STATUS: Record<TitleStatus, string> = {
  ready: "", missing: "nenalezeno", loading: "načítám…", queued: "ve frontě", idle: "zatím nenačteno", unavailable: "nedostupné",
};

type Actions = { onRefresh: () => void; onLoad: (title: DetectedTitle) => void };

export function RatingsPanel({ state, onHide, ...actions }: { state: TabState; onHide?: () => void } & Actions) {
  const primary = state.titles.find((title) => title.pageRole === "primary");
  const related = state.titles.filter((title) => title !== primary);
  return <main>
    <header><div><h1>MilujuFilmy</h1><p>Hodnocení z ČSFD</p></div>{onHide && <button className="hide" aria-label="Skrýt panel MilujuFilmy" onClick={onHide}>×</button>}</header>
    {state.error && <p role="alert" className="error">{state.error} Zkuste <a href="https://www.csfd.cz/" target="_blank" rel="noreferrer">otevřít ČSFD</a> a potom hodnocení načíst znovu.</p>}
    {!state.titles.length && <p role="status">{state.loading ? "Rozpoznávám titul…" : "Na této stránce zatím nebyl rozpoznán žádný titul."}</p>}
    {primary && <TitleCard key={primary.requestId} title={primary} state={state} primary {...actions} />}
    {related.length > 0 && <div className="related"><h2 className="related-heading">Další nalezené filmy na stránce <span>({related.length})</span></h2>{related.map((title) => <TitleCard key={title.requestId} title={title} state={state} {...actions} />)}</div>}
    <footer>Osobní nekomerční použití. Hodnocení jsou odkazy na ČSFD.</footer>
  </main>;
}

function TitleCard({ title, state, primary, onRefresh, onLoad }: { title: DetectedTitle; state: TabState; primary?: boolean } & Actions) {
  const [notice, setNotice] = useState("");
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const result = state.results.find((item) => item.requestId === title.requestId);
  const candidates = result?.candidates ?? [];
  const status = result?.status ?? "loading";
  const match = bestCandidate(title, candidates);
  const rating = match?.candidate.rating;
  const save = async (selected?: RatingCandidate) => {
    setSaving(true); setNotice("");
    try {
      const response = await browser.runtime.sendMessage({ type: "save-match", detected: title, selected, url }) as { error?: string };
      if (response?.error) throw new Error(response.error);
      setNotice("Shoda byla uložena."); onRefresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Uložení se nezdařilo."); }
    finally { setSaving(false); }
  };
  return <section className={primary ? "title-card primary" : "title-card"} aria-label={primary ? "Hlavní titul" : title.title}>
    {primary && title.titlePage && <div className="eyebrow">Právě otevřený titul</div>}
    <h2>{title.title}</h2><small>{[title.year ?? match?.candidate.year, title.kind === "series" ? "Seriál" : title.kind === "episode" ? `Epizoda S${title.season}E${title.episode}` : "Film"].filter(Boolean).join(" · ")}</small>
    {match ? <div className="rating">
      <a href={match.candidate.sourceUrl} target="_blank" rel="noreferrer">ČSFD</a>
      <strong>{rating ? `${rating.value} %` : "bez hodnocení"}</strong>
      {rating?.votes !== undefined && <small>{rating.votes.toLocaleString("cs-CZ")} hlasů</small>}
      {rating && <small>Aktualizováno {new Date(rating.fetchedAt).toLocaleString("cs-CZ")}</small>}
      {match.uncertain && <small className="warning">Možná chybná shoda: {match.candidate.canonicalTitle} {match.candidate.year ?? ""}</small>}
    </div> : <p className="missing">ČSFD: {STATUS[status]}</p>}
    {(status === "unavailable" || (!match && status !== "loading")) && <button aria-label={`Načíst hodnocení: ${title.title}`} onClick={() => onLoad(title)}>{status === "queued" || status === "idle" ? "Načíst hned" : "Zkusit znovu"}</button>}
    <details><summary>Změnit shodu</summary>
      {candidates.map((candidate) => <button disabled={saving} className="candidate" key={candidate.sourceId} onClick={() => void save(candidate)}>Potvrdit: {candidate.canonicalTitle} {candidate.year ?? ""}</button>)}
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}><label>Odkaz na ČSFD<input aria-label={`ČSFD odkaz pro ${title.title}`} type="url" placeholder="https://www.csfd.cz/film/…" required value={url} onChange={(event) => setUrl(event.target.value)} /></label><button disabled={saving}>{saving ? "Ukládám…" : "Použít odkaz"}</button></form>
      {notice && <p role="status">{notice}</p>}
    </details>
  </section>;
}
