import { useEffect, useState } from 'react';
import type { Benutzer, CodeEinstellungen, PflegeListe } from '../types/pflege';
import { formatiereRestgueltigkeit, gueltigeCodesFiltern } from '../utils/codes';
import { BestaetigungsDialog } from './BestaetigungsDialog';
import { PlusIcon } from './Icons';
import { ZurueckButton } from './ZurueckButton';
import './ListenEinstellungen.css';

interface ListenEinstellungenProps {
  liste: PflegeListe;
  alleBenutzer: Benutzer[];
  aktuellerBenutzer: Benutzer;
  onNameSpeichern: (neuerName: string) => void;
  onMitgliedEntfernen: (userId: string) => void;
  onCodeEinstellungenAendern: (neu: CodeEinstellungen) => void;
  onCodeGenerieren: () => void;
  onCodeEntfernen: (codeId: string) => void;
  onZurueck: () => void;
}

/**
 * Listeneinstellungen samt Nutzer- und Zugangsverwaltung:
 * - Listenname aendern
 * - Mitglieder anzeigen (Name & E-Mail aus deren Account) und mit Bestaetigungsdialog entfernen
 * - Globale Checkboxen (Einmalcodes / 24h-Gueltigkeit) fuer alle Codes gleichzeitig
 * - Guetlige Zugangscodes samt Restlaufzeit einsehen, generieren, kopieren und entfernen
 */
export function ListenEinstellungen({
  liste,
  alleBenutzer,
  aktuellerBenutzer,
  onNameSpeichern,
  onMitgliedEntfernen,
  onCodeEinstellungenAendern,
  onCodeGenerieren,
  onCodeEntfernen,
  onZurueck,
}: ListenEinstellungenProps) {
  const [listenName, setListenName] = useState(liste.name);
  const [nameMeldung, setNameMeldung] = useState('');
  const [kopiertId, setKopiertId] = useState('');
  const [entfernenKandidat, setEntfernenKandidat] = useState<Benutzer | null>(null);
  const [jetzt, setJetzt] = useState(() => new Date());

  // Verbleibende Code-Gueltigkeit regelmaessig aktualisieren
  useEffect(() => {
    const timer = window.setInterval(() => setJetzt(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const gueltigeCodes = gueltigeCodesFiltern(liste.zugangscodes, liste.codeEinstellungen, jetzt);

  function beiNameAbsenden(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listenName.trim()) return;
    onNameSpeichern(listenName.trim());
    setNameMeldung('Listenname wurde gespeichert.');
  }

  async function codeKopieren(codeId: string, codeText: string) {
    try {
      await navigator.clipboard.writeText(codeText);
      setKopiertId(codeId);
      window.setTimeout(() => setKopiertId(''), 2000);
    } catch {
      setKopiertId(codeId);
    }
  }

  return (
    <section className="einstellungen-seite">
      <h1 className="seiten-titel">Listeneinstellungen</h1>

      <div className="einstellungen-stapel">
        <section className="einstellungen-sektion" aria-labelledby="sektion-allgemein">
          <h2 id="sektion-allgemein">Listenname</h2>
          <form onSubmit={beiNameAbsenden}>
            <label className="feld-label" htmlFor="liste-name-eingabe">
              Name der Liste
            </label>
            <div className="name-speichern-zeile">
              <input
                id="liste-name-eingabe"
                type="text"
                className="feld-eingabe"
                required
                value={listenName}
                onChange={(event) => {
                  setListenName(event.target.value);
                  setNameMeldung('');
                }}
              />
              <button type="submit" className="knopf-primaer">
                Speichern
              </button>
            </div>
            {nameMeldung && (
              <p className="lokal-meldung" role="status">
                {nameMeldung}
              </p>
            )}
          </form>
        </section>

        <section className="einstellungen-sektion" aria-labelledby="sektion-mitglieder">
          <h2 id="sektion-mitglieder">Nutzerverwaltung ({liste.mitglieder.length})</h2>
          <p className="sektion-erklaerung">
            Neue Mitglieder werden nicht manuell eingetragen, sondern treten per Zugangscode bei.
            Name und E-Mail-Adresse stammen automatisch aus dem jeweiligen Konto.
          </p>

          <ul className="mitglieder-liste">
            {liste.mitglieder.map((mitglied) => {
              const konto = alleBenutzer.find((b) => b.id === mitglied.userId);
              if (!konto) return null;
              const istLetztesMitglied = liste.mitglieder.length <= 1;
              const istEigenesKonto = konto.id === aktuellerBenutzer.id;

              return (
                <li key={konto.id} className="mitglied-eintrag">
                  <div className="mitglied-info">
                    <span className="mitglied-name">
                      <span>{konto.name}{istEigenesKonto ? ' (Du)' : ''}</span>
                      <span className="rolle-badge">
                        {mitglied.rolle === 'admin' ? 'Verwaltung' : 'Mitglied'}
                      </span>
                    </span>
                    <span className="mitglied-email">{konto.email}</span>
                  </div>
                  <button
                    type="button"
                    className="knopf-klein knopf-klein--gefahr"
                    disabled={istLetztesMitglied}
                    title={istLetztesMitglied ? 'Das letzte Mitglied kann nicht entfernt werden' : undefined}
                    onClick={() => setEntfernenKandidat(konto)}
                  >
                    Entfernen
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="einstellungen-sektion" aria-labelledby="sektion-codes">
          <h2 id="sektion-codes">Zugangscodes verwalten</h2>
          <p className="sektion-erklaerung">
            Diese Einstellungen gelten gleichzeitig für alle bestehenden und neuen Codes dieser Liste.
          </p>

          <div className="checkbox-gruppe">
            <label className="checkbox-zeile">
              <input
                type="checkbox"
                checked={liste.codeEinstellungen.einmalig}
                onChange={(event) =>
                  onCodeEinstellungenAendern({
                    ...liste.codeEinstellungen,
                    einmalig: event.target.checked,
                  })
                }
              />
              <span className="checkbox-text">
                <strong>Einmalcodes aktivieren</strong>
                <span>Codes werden nach einmaliger Nutzung automatisch direkt ungültig.</span>
              </span>
            </label>

            <label className="checkbox-zeile">
              <input
                type="checkbox"
                checked={liste.codeEinstellungen.begrenztAuf24h}
                onChange={(event) =>
                  onCodeEinstellungenAendern({
                    ...liste.codeEinstellungen,
                    begrenztAuf24h: event.target.checked,
                  })
                }
              />
              <span className="checkbox-text">
                <strong>Gültigkeit auf 24 Stunden begrenzen</strong>
                <span>Codes laufen 24 Stunden nach Erstellung automatisch ab.</span>
              </span>
            </label>
          </div>

          <button type="button" className="code-generieren-knopf" onClick={onCodeGenerieren}>
            <PlusIcon size={18} />
            <span>Neuen Zugangscode generieren</span>
          </button>

          {gueltigeCodes.length > 0 ? (
            <ul className="codes-liste" aria-label="Aktuell gültige Zugangscodes">
              {gueltigeCodes.map((eintrag) => (
                <li key={eintrag.id} className="code-eintrag">
                  <div className="code-info">
                    <span className="code-wert">{eintrag.code}</span>
                    <span className="code-gueltigkeit">
                      {formatiereRestgueltigkeit(eintrag, liste.codeEinstellungen, jetzt)} (erstellt von {eintrag.erstelltVonName})
                    </span>
                  </div>
                  <div className="code-aktionen">
                    <button
                      type="button"
                      className="knopf-klein"
                      onClick={() => codeKopieren(eintrag.id, eintrag.code)}
                    >
                      {kopiertId === eintrag.id ? 'Kopiert!' : 'Kopieren'}
                    </button>
                    <button
                      type="button"
                      className="knopf-klein knopf-klein--gefahr"
                      aria-label={`Zugangscode ${eintrag.code} entfernen`}
                      onClick={() => onCodeEntfernen(eintrag.id)}
                    >
                      Entfernen
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="leer-box">
              Aktuell sind keine gültigen Zugangscodes für diese Liste vorhanden.
            </div>
          )}
        </section>
      </div>

      {entfernenKandidat && (
        <BestaetigungsDialog
          titel="Nutzer wirklich entfernen?"
          beschreibung={`Möchtest du "${entfernenKandidat.name}" (${entfernenKandidat.email}) wirklich aus der Liste "${liste.name}" entfernen?`}
          bestaetigenText="Ja, entfernen"
          onBestaetigen={() => {
            const id = entfernenKandidat.id;
            setEntfernenKandidat(null);
            onMitgliedEntfernen(id);
          }}
          onAbbrechen={() => setEntfernenKandidat(null)}
        />
      )}

      <ZurueckButton onClick={onZurueck} />
    </section>
  );
}
