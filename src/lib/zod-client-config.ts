import { z } from "zod";

/**
 * Navigateur : Zod 4 teste `new Function("")` pour accélérer ses validations ; la CSP (sans `'unsafe-eval'`, ADR 010 §6)
 * le bloque et le navigateur journalise une violation. Le mode « jitless » supprime ce test (validations identiques).
 * Importé pour son effet par le fournisseur de préférences, chargé sur toutes les pages via le layout racine.
 */
z.config({ jitless: true });
