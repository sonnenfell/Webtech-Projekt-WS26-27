import { useRef } from 'react';
import type { PflegeListe } from '../types/pflege';
import { PlusIcon } from './Icons';
import { ListenKopf } from './ListenKopf';
import { PflegeKarte } from './PflegeKarte';
import './Startseite.css';

interface StartseiteProps {
  aktiveListe: PflegeListe;
  verfuegbareListen: PflegeListe[];
  istAngemeldet: boolean;
  onListeWaehlen: (listeId: string) => void;
  onNeuerEintrag: () => void;
  onEinstellungenOeffnen: () => void;
  onErledigt: (eintragId: string) => void;
  onAnmeldenOeffnen: () => void;
}

/**
 * Hauptansicht der aktiven Pflege-Liste.
 * Auf Mobilgeraeten kann bei mehreren Listen per Wischgeste nach links oder rechts gewechselt werden.
 */
export function Startseite({
  aktiveListe,
  verfuegbareListen,
  istAngemeldet,
  onListeWaehlen,
  onNeuerEintrag,
  onEinstellungenOeffnen,
  onErledigt,
  onAnmeldenOeffnen,
}: StartseiteProps) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const hatMehrereListen = istAngemeldet && verfuegbareListen.length > 1;

  function beiTouchStart(event: React.TouchEvent<HTMLElement>) {
    if (!hatMehrereListen || event.touches.length !== 1) return;
    const t = event.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }

  function beiTouchEnd(event: React.TouchEvent<HTMLElement>) {
    if (!hatMehrereListen || !touchStart.current || event.changedTouches.length !== 1) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    touchStart.current = null;

    // Nur horizontales Wischen werten, damit vertikales Scrollen nicht gestoert wird
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const aktuellerIndex = verfuegbareListen.findIndex((l) => l.id === aktiveListe.id);
    if (aktuellerIndex === -1) return;

    const naechsterIndex =
      dx < 0
        ? (aktuellerIndex + 1) % verfuegbareListen.length
        : (aktuellerIndex - 1 + verfuegbareListen.length) % verfuegbareListen.length;

    onListeWaehlen(verfuegbareListen[naechsterIndex].id);
  }

  return (
    <section
      className="startseite-bereich"
      onTouchStart={beiTouchStart}
      onTouchEnd={beiTouchEnd}
    >
      {istAngemeldet ? (
        <div className="startseite-aktion-leiste">
          <button type="button" className="neuer-eintrag-knopf" onClick={onNeuerEintrag}>
            <PlusIcon size={19} />
            <span>Neuer Eintrag</span>
          </button>
        </div>
      ) : (
        <div className="gast-hinweis" role="region" aria-label="Anmeldehinweis">
          <p>Melde dich an, um Aufgaben abzuhaken, neue Einträge anzulegen oder Listen zu verwalten.</p>
          <button type="button" className="gast-hinweis-knopf" onClick={onAnmeldenOeffnen}>
            Zur Anmeldung
          </button>
        </div>
      )}

      <ListenKopf
        aktiveListe={aktiveListe}
        verfuegbareListen={verfuegbareListen}
        istAngemeldet={istAngemeldet}
        onListeWaehlen={onListeWaehlen}
        onEinstellungenOeffnen={onEinstellungenOeffnen}
      />

      {hatMehrereListen && (
        <div className="wisch-leiste">
          <span>Wischen zum Listenwechsel</span>
          <div className="wisch-punkte" role="group" aria-label="Verfügbare Listen">
            {verfuegbareListen.map((liste) => {
              const aktiv = liste.id === aktiveListe.id;
              return (
                <button
                  key={liste.id}
                  type="button"
                  aria-current={aktiv ? 'true' : undefined}
                  aria-label={`Zu Liste ${liste.name} wechseln`}
                  className={`wisch-punkt${aktiv ? ' wisch-punkt--aktiv' : ''}`}
                  onClick={() => onListeWaehlen(liste.id)}
                />
              );
            })}
          </div>
        </div>
      )}

      {aktiveListe.eintraege.length > 0 ? (
        <div className="pflege-liste">
          {aktiveListe.eintraege.map((eintrag) => (
            <PflegeKarte
              key={eintrag.id}
              eintrag={eintrag}
              istAngemeldet={istAngemeldet}
              onErledigt={onErledigt}
            />
          ))}
        </div>
      ) : (
        <div className="leere-liste-karte">
          <p>In dieser Liste sind noch keine Pflanzen oder Haustiere eingetragen.</p>
        </div>
      )}
    </section>
  );
}
