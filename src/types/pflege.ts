/** Domain- und API-Typen für das Frontend (Re-Export aus shared/types). */
import type {
  BenutzerOeffentlich,
  ListenMitgliedAntwort,
  PflegeListeAntwort,
} from '../../shared/types';

export * from '../../shared/types';

export type Benutzer = BenutzerOeffentlich;
export type ListenMitglied = ListenMitgliedAntwort;
export type PflegeListe = PflegeListeAntwort;
