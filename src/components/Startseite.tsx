import { useRef } from 'react';
import type { PflegeListe } from '../types/pflege';
import { PlusIcon } from './Icons';
import { ListenKopf } from './ListenKopf';
import { PflegeKarte } from './PflegeKarte';
import styles from './Startseite.module.css';

interface StartseiteProps {
  aktiveListe: PflegeListe;
  verfuegbareListen: PflegeListe[];
  jetzt: Date;
  speichert?: boolean;
  onListeWaehlen: (listeId: string) => void;
  onNeuerEintrag: () => void;
  onEinstellungenOeffnen: () => void;
  onErledigt: (eintragId: string) => void;
}

/**
 * Hauptansicht der aktiven Pflege-Liste.
 * Auf Mobilgeraeten kann bei mehreren Listen per Wischgeste nach links oder rechts gewechselt werden.
 */
export function Startseite({
  aktiveListe,
  verfuegbareListen,
  jetzt,
  speichert = false,
  onListeWaehlen,
  onNeuerEintrag,
  onEinstellungenOeffnen,
  onErledigt,
}: StartseiteProps) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const hatMehrereListen = verfuegbareListen.length > 1;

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
      className={styles.bereich}
      data-testid="startseite-bereich"
      aria-label="Aktive Pflegeliste"
      onTouchStart={beiTouchStart}
      onTouchEnd={beiTouchEnd}
    >
      <div className={styles.aktionLeiste}>
        <button type="button" className={styles.neuerEintragKnopf} onClick={onNeuerEintrag}>
          <PlusIcon size={19} />
          <span>Neuer Eintrag</span>
        </button>
      </div>

      <ListenKopf
        aktiveListe={aktiveListe}
        verfuegbareListen={verfuegbareListen}
        onListeWaehlen={onListeWaehlen}
        onEinstellungenOeffnen={onEinstellungenOeffnen}
      />

      {hatMehrereListen && (
        <div className={styles.wischLeiste}>
          <span>Wischen zum Listenwechsel</span>
          <div className={styles.wischPunkte} role="group" aria-label="Verfügbare Listen">
            {verfuegbareListen.map((liste) => {
              const aktiv = liste.id === aktiveListe.id;
              return (
                <button
                  key={liste.id}
                  type="button"
                  aria-current={aktiv ? 'true' : undefined}
                  aria-label={`Zu Liste ${liste.name} wechseln`}
                  className={`${styles.wischPunkt}${aktiv ? ` ${styles.wischPunktAktiv}` : ''}`}
                  onClick={() => onListeWaehlen(liste.id)}
                />
              );
            })}
          </div>
        </div>
      )}

      {aktiveListe.eintraege.length > 0 ? (
        <div className={styles.pflegeListe}>
          {aktiveListe.eintraege.map((eintrag) => (
            <PflegeKarte
              key={eintrag.id}
              eintrag={eintrag}
              jetzt={jetzt}
              speichert={speichert}
              onErledigt={onErledigt}
            />
          ))}
        </div>
      ) : (
        <div className={styles.leereListeKarte}>
          <p>In dieser Liste sind noch keine Pflanzen oder Haustiere eingetragen.</p>
        </div>
      )}
    </section>
  );
}
