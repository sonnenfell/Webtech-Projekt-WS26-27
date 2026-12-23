import { useEffect, useRef, useState } from 'react';
import type {
  Benutzer,
  CodeEinstellungen,
  ListenMitglied,
  MitgliedRolle,
  PflegeListe,
} from '../types/pflege';
import { formatiereRestgueltigkeit, gueltigeCodesFiltern } from '../../shared/codes';
import { BestaetigungsDialog } from './BestaetigungsDialog';
import { PlusIcon } from './Icons';
import { ZurueckButton } from './ZurueckButton';
import styles from './ListenEinstellungen.module.css';

interface ListenEinstellungenProps {
  liste: PflegeListe;
  aktuellerBenutzer: Benutzer;
  speichert?: boolean;
  onNameSpeichern: (neuerName: string) => Promise<void>;
  onMitgliedRolleAendern: (userId: string, rolle: MitgliedRolle) => Promise<void>;
  onMitgliedEntfernen: (userId: string) => Promise<void>;
  onListeLoeschen: () => Promise<void>;
  onCodeEinstellungenAendern: (neu: CodeEinstellungen) => Promise<void>;
  onCodeGenerieren: () => Promise<void>;
  onCodeEntfernen: (codeId: string) => Promise<void>;
  onZurueck: () => void;
}

/**
 * Listeneinstellungen samt rollenbasierter Nutzer-, Zugangs- und Listenverwaltung:
 * - Verwaltung (admin): Listenname ändern, Rollen übertragen, Mitglieder entfernen, Codes verwalten, Liste löschen
 * - Reguläres Mitglied: Nur-Lesen-Ansicht und Möglichkeit, die Liste selbst zu verlassen
 */
export function ListenEinstellungen({
  liste,
  aktuellerBenutzer,
  speichert = false,
  onNameSpeichern,
  onMitgliedRolleAendern,
  onMitgliedEntfernen,
  onListeLoeschen,
  onCodeEinstellungenAendern,
  onCodeGenerieren,
  onCodeEntfernen,
  onZurueck,
}: ListenEinstellungenProps) {
  const [listenName, setListenName] = useState(liste.name);
  const [nameMeldung, setNameMeldung] = useState('');
  const [nameFehler, setNameFehler] = useState('');
  const [fehler, setFehler] = useState('');
  const [kopiertId, setKopiertId] = useState('');
  const [entfernenKandidat, setEntfernenKandidat] = useState<ListenMitglied | null>(null);
  const [listeLoeschenOffen, setListeLoeschenOffen] = useState(false);
  const [lokalBeschaeftigt, setLokalBeschaeftigt] = useState(false);
  const [jetzt, setJetzt] = useState(() => new Date());
  const kopiertTimerRef = useRef<number | null>(null);

  const aktuelleMitgliedschaft = liste.mitglieder.find(
    (m) => m.userId === aktuellerBenutzer.id,
  );
  const istAdmin = aktuelleMitgliedschaft?.rolle === 'admin';
  const anzahlAdmins = liste.mitglieder.filter((m) => m.rolle === 'admin').length;
  const beschaeftigt = speichert || lokalBeschaeftigt;

  // Verbleibende Code-Gültigkeit regelmäßig aktualisieren
  useEffect(() => {
    const timer = window.setInterval(() => setJetzt(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (kopiertTimerRef.current !== null) {
        window.clearTimeout(kopiertTimerRef.current);
      }
    };
  }, []);

  const gueltigeCodes = gueltigeCodesFiltern(
    liste.zugangscodes,
    liste.codeEinstellungen,
    jetzt,
  );

  async function fuehreAktionAus(aktion: () => Promise<void>, fallbackFehler: string) {
    setFehler('');
    setLokalBeschaeftigt(true);
    try {
      await aktion();
    } catch (err) {
      setFehler(err instanceof Error && err.message ? err.message : fallbackFehler);
    } finally {
      setLokalBeschaeftigt(false);
    }
  }

  async function beiNameAbsenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!istAdmin) return;
    if (!listenName.trim()) {
      setNameMeldung('');
      setNameFehler('Bitte gib einen Namen für die Liste ein.');
      return;
    }
    setNameFehler('');
    setNameMeldung('');
    setFehler('');
    setLokalBeschaeftigt(true);
    try {
      await onNameSpeichern(listenName.trim());
      setNameMeldung('Listenname wurde gespeichert.');
    } catch (err) {
      setNameFehler(
        err instanceof Error && err.message
          ? err.message
          : 'Der Listenname konnte nicht gespeichert werden.',
      );
    } finally {
      setLokalBeschaeftigt(false);
    }
  }

  async function codeKopieren(codeId: string, codeText: string) {
    try {
      await navigator.clipboard.writeText(codeText);
      setKopiertId(codeId);
      if (kopiertTimerRef.current !== null) {
        window.clearTimeout(kopiertTimerRef.current);
      }
      kopiertTimerRef.current = window.setTimeout(() => {
        setKopiertId('');
        kopiertTimerRef.current = null;
      }, 2000);
    } catch {
      // Zwischenablage ist z. B. ohne HTTPS oder Berechtigung nicht verfügbar
    }
  }

  const entferntSichSelbst = entfernenKandidat?.userId === aktuellerBenutzer.id;

  return (
    <section className={styles.seite}>
      <h1 className="seiten-titel">Listeneinstellungen</h1>

      {fehler && (
        <p className={`formular-fehlerbox ${styles.fehlerAbstand}`} role="alert">
          {fehler}
        </p>
      )}

      <div className={styles.stapel}>
        <section className={styles.sektion} aria-labelledby="sektion-allgemein">
          <h2 id="sektion-allgemein">Listenname</h2>
          {istAdmin ? (
            <form onSubmit={beiNameAbsenden} noValidate>
              <label className="feld-label" htmlFor="liste-name-eingabe">
                Name der Liste
              </label>
              <div className={styles.nameSpeichernZeile}>
                <input
                  id="liste-name-eingabe"
                  type="text"
                  className={`feld-eingabe${nameFehler ? ' feld-eingabe--fehler' : ''}`}
                  required
                  disabled={beschaeftigt}
                  value={listenName}
                  onChange={(event) => {
                    setListenName(event.target.value);
                    setNameMeldung('');
                    setNameFehler('');
                  }}
                  aria-invalid={Boolean(nameFehler)}
                  aria-describedby={nameFehler ? 'liste-name-fehler' : undefined}
                />
                <button type="submit" className="knopf-primaer" disabled={beschaeftigt}>
                  Speichern
                </button>
              </div>
              {nameFehler && (
                <p id="liste-name-fehler" className="formular-fehlerbox" role="alert">
                  {nameFehler}
                </p>
              )}
              <div role="status" aria-live="polite" aria-atomic="true">
                {nameMeldung && <p className={styles.lokalMeldung}>{nameMeldung}</p>}
              </div>
            </form>
          ) : (
            <>
              <p className={styles.nameLesend}>{liste.name}</p>
              <p className={styles.rollenHinweis}>
                Nur die Listenverwaltung kann den Listennamen, Mitglieder und Zugangscodes ändern.
              </p>
            </>
          )}
        </section>

        <section className={styles.sektion} aria-labelledby="sektion-mitglieder">
          <h2 id="sektion-mitglieder">Nutzerverwaltung ({liste.mitglieder.length})</h2>
          <p className="sektion-erklaerung">
            Neue Mitglieder werden nicht manuell eingetragen, sondern treten per Zugangscode bei.
            Name und E-Mail-Adresse stammen automatisch aus dem jeweiligen Konto.
          </p>

          <ul className={styles.mitgliederListe}>
            {liste.mitglieder.map((mitglied) => {
              // Dieselben Schutzregeln wie im Backend: Eine Liste darf weder leer
              // zurückbleiben noch ohne Verwaltungsperson sein.
              const istLetztesMitglied = liste.mitglieder.length <= 1;
              const istEigenesKonto = mitglied.userId === aktuellerBenutzer.id;
              const istEinzigerAdmin = mitglied.rolle === 'admin' && anzahlAdmins <= 1;
              const istEinzigerAdminMitWeiteren =
                istEinzigerAdmin && liste.mitglieder.length > 1;
              const entfernenGesperrt = istLetztesMitglied || istEinzigerAdminMitWeiteren;

              let sperrGrund: string | undefined;
              if (istLetztesMitglied) {
                sperrGrund = 'Das letzte Mitglied kann nicht entfernt werden.';
              } else if (istEinzigerAdminMitWeiteren) {
                sperrGrund =
                  'Die einzige Verwaltungsperson kann nicht entfernt werden, solange weitere Mitglieder vorhanden sind.';
              }

              const naechsteRolle: MitgliedRolle =
                mitglied.rolle === 'admin' ? 'mitglied' : 'admin';
              const rolleHerabstufenGesperrt =
                mitglied.rolle === 'admin' && istEinzigerAdmin;

              return (
                <li key={mitglied.userId} className={styles.mitgliedEintrag}>
                  <div className={styles.mitgliedInfo}>
                    <span className={styles.mitgliedName}>
                      <span>
                        {mitglied.name}
                        {istEigenesKonto ? ' (Du)' : ''}
                      </span>
                      <span className={styles.rolleBadge}>
                        {mitglied.rolle === 'admin' ? 'Verwaltung' : 'Mitglied'}
                      </span>
                    </span>
                    <span className={styles.mitgliedEmail}>{mitglied.email}</span>
                  </div>

                  {istAdmin ? (
                    <div className={styles.mitgliedAktionen}>
                      <button
                        type="button"
                        className={styles.knopfKlein}
                        disabled={beschaeftigt || rolleHerabstufenGesperrt}
                        title={
                          rolleHerabstufenGesperrt
                            ? 'Mindestens eine Verwaltungsperson muss in der Liste verbleiben.'
                            : undefined
                        }
                        aria-label={
                          mitglied.rolle === 'admin'
                            ? `${mitglied.name} als Mitglied einstufen`
                            : `${mitglied.name} zur Verwaltung machen`
                        }
                        onClick={() => {
                          void fuehreAktionAus(
                            () => onMitgliedRolleAendern(mitglied.userId, naechsteRolle),
                            'Die Rolle konnte nicht geändert werden.',
                          );
                        }}
                      >
                        {mitglied.rolle === 'admin'
                          ? 'Als Mitglied einstufen'
                          : 'Zur Verwaltung machen'}
                      </button>
                      <button
                        type="button"
                        className={`${styles.knopfKlein} ${styles.knopfKleinGefahr}`}
                        disabled={beschaeftigt || entfernenGesperrt}
                        title={sperrGrund}
                        onClick={() => setEntfernenKandidat(mitglied)}
                      >
                        {istEigenesKonto ? 'Liste verlassen' : 'Entfernen'}
                      </button>
                    </div>
                  ) : (
                    istEigenesKonto && (
                      <button
                        type="button"
                        className={`${styles.knopfKlein} ${styles.knopfKleinGefahr}`}
                        disabled={beschaeftigt || istLetztesMitglied}
                        title={
                          istLetztesMitglied
                            ? 'Das letzte Mitglied kann die Liste nicht verlassen.'
                            : undefined
                        }
                        onClick={() => setEntfernenKandidat(mitglied)}
                      >
                        Liste verlassen
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.sektion} aria-labelledby="sektion-codes">
          <h2 id="sektion-codes">Zugangscodes verwalten</h2>

          {istAdmin ? (
            <>
              <p className="sektion-erklaerung">
                Diese Einstellungen gelten gleichzeitig für alle bestehenden und neuen Codes dieser
                Liste.
              </p>

              <div className={styles.checkboxGruppe}>
                <label className={styles.checkboxZeile}>
                  <input
                    type="checkbox"
                    disabled={beschaeftigt}
                    checked={liste.codeEinstellungen.einmalig}
                    onChange={(event) => {
                      const neuerWert = event.target.checked;
                      void fuehreAktionAus(
                        () =>
                          onCodeEinstellungenAendern({
                            ...liste.codeEinstellungen,
                            einmalig: neuerWert,
                          }),
                        'Code-Einstellungen konnten nicht gespeichert werden.',
                      );
                    }}
                  />
                  <span className={styles.checkboxText}>
                    <strong>Einmalcodes aktivieren</strong>
                    <span>Codes werden nach einmaliger Nutzung automatisch direkt ungültig.</span>
                  </span>
                </label>

                <label className={styles.checkboxZeile}>
                  <input
                    type="checkbox"
                    disabled={beschaeftigt}
                    checked={liste.codeEinstellungen.begrenztAuf24h}
                    onChange={(event) => {
                      const neuerWert = event.target.checked;
                      void fuehreAktionAus(
                        () =>
                          onCodeEinstellungenAendern({
                            ...liste.codeEinstellungen,
                            begrenztAuf24h: neuerWert,
                          }),
                        'Code-Einstellungen konnten nicht gespeichert werden.',
                      );
                    }}
                  />
                  <span className={styles.checkboxText}>
                    <strong>Gültigkeit auf 24 Stunden begrenzen</strong>
                    <span>Codes laufen 24 Stunden nach Erstellung automatisch ab.</span>
                  </span>
                </label>
              </div>

              <button
                type="button"
                className={styles.codeGenerierenKnopf}
                disabled={beschaeftigt}
                onClick={() => {
                  void fuehreAktionAus(
                    () => onCodeGenerieren(),
                    'Zugangscode konnte nicht generiert werden.',
                  );
                }}
              >
                <PlusIcon size={18} />
                <span>Neuen Zugangscode generieren</span>
              </button>

              {gueltigeCodes.length > 0 ? (
                <ul className={styles.codesListe} aria-label="Aktuell gültige Zugangscodes">
                  {gueltigeCodes.map((eintrag) => (
                    <li key={eintrag.id} className={styles.codeEintrag}>
                      <div className={styles.codeInfo}>
                        <span className={styles.codeWert}>{eintrag.code}</span>
                        <span className={styles.codeGueltigkeit}>
                          {liste.codeEinstellungen.begrenztAuf24h &&
                          Number.isFinite(Date.parse(eintrag.erstelltAm)) ? (
                            <time
                              dateTime={new Date(
                                Date.parse(eintrag.erstelltAm) + 24 * 60 * 60 * 1000,
                              ).toISOString()}
                            >
                              {formatiereRestgueltigkeit(eintrag, liste.codeEinstellungen, jetzt)}
                            </time>
                          ) : (
                            formatiereRestgueltigkeit(eintrag, liste.codeEinstellungen, jetzt)
                          )}{' '}
                          (erstellt von {eintrag.erstelltVonName})
                        </span>
                      </div>
                      <div className={styles.codeAktionen}>
                        <button
                          type="button"
                          className={styles.knopfKlein}
                          onClick={() => {
                            void codeKopieren(eintrag.id, eintrag.code);
                          }}
                        >
                          {kopiertId === eintrag.id ? 'Kopiert!' : 'Kopieren'}
                        </button>
                        <button
                          type="button"
                          className={`${styles.knopfKlein} ${styles.knopfKleinGefahr}`}
                          disabled={beschaeftigt}
                          aria-label={`Zugangscode ${eintrag.code} entfernen`}
                          onClick={() => {
                            void fuehreAktionAus(
                              () => onCodeEntfernen(eintrag.id),
                              'Zugangscode konnte nicht entfernt werden.',
                            );
                          }}
                        >
                          Entfernen
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={styles.leerBox}>
                  Aktuell sind keine gültigen Zugangscodes für diese Liste vorhanden.
                </div>
              )}
            </>
          ) : (
            <p className={styles.rollenHinweis}>
              Nur die Listenverwaltung darf Zugangscodes einsehen und verwalten.
            </p>
          )}
        </section>

        {istAdmin && (
          <section className={styles.sektion} aria-labelledby="sektion-liste-loeschen">
            <h2 id="sektion-liste-loeschen">Liste löschen</h2>
            <p className="sektion-erklaerung">
              Entfernt diese Liste inklusive aller Pflegeeinträge, Fotos und Zugangscodes dauerhaft
              für alle Mitglieder.
            </p>
            <button
              type="button"
              className={`${styles.knopfKlein} ${styles.knopfKleinGefahr}`}
              disabled={beschaeftigt}
              onClick={() => setListeLoeschenOffen(true)}
            >
              Liste dauerhaft löschen
            </button>
          </section>
        )}
      </div>

      {entfernenKandidat && (
        <BestaetigungsDialog
          titel={entferntSichSelbst ? 'Liste wirklich verlassen?' : 'Nutzer wirklich entfernen?'}
          beschreibung={
            entferntSichSelbst
              ? `Möchtest du die Liste "${liste.name}" wirklich verlassen? Du benötigst danach einen neuen Zugangscode, um wieder beizutreten.`
              : `Möchtest du "${entfernenKandidat.name}" (${entfernenKandidat.email}) wirklich aus der Liste "${liste.name}" entfernen?`
          }
          bestaetigenText={entferntSichSelbst ? 'Ja, verlassen' : 'Ja, entfernen'}
          disabled={beschaeftigt}
          onBestaetigen={() => {
            const id = entfernenKandidat.userId;
            setEntfernenKandidat(null);
            void fuehreAktionAus(
              () => onMitgliedEntfernen(id),
              entferntSichSelbst
                ? 'Die Liste konnte nicht verlassen werden.'
                : 'Das Mitglied konnte nicht entfernt werden.',
            );
          }}
          onAbbrechen={() => setEntfernenKandidat(null)}
        />
      )}

      {listeLoeschenOffen && (
        <BestaetigungsDialog
          titel="Liste wirklich löschen?"
          beschreibung={`Möchtest du die Liste "${liste.name}" inklusive aller Einträge und Fotos dauerhaft löschen?`}
          bestaetigenText="Ja, Liste löschen"
          disabled={beschaeftigt}
          onBestaetigen={() => {
            setListeLoeschenOffen(false);
            void fuehreAktionAus(
              () => onListeLoeschen(),
              'Die Liste konnte nicht gelöscht werden.',
            );
          }}
          onAbbrechen={() => setListeLoeschenOffen(false)}
        />
      )}

      <ZurueckButton onClick={onZurueck} />
    </section>
  );
}
