/** Vrai si le texte contient un caractère de contrôle (hors tabulation et retours à la ligne si `allowNewlines`). */
export function hasControlChars(value: string, allowNewlines = false): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const isNewline = code === 9 || code === 10 || code === 13;
    if ((code < 32 && !(allowNewlines && isNewline)) || code === 127) return true;
  }
  return false;
}
