/** Déclenche le téléchargement d'un texte dans le navigateur (Blob + lien temporaire). Le BOM éventuel est conservé. */
export function downloadTextFile(fileName: string, content: string, mimeType = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Date locale au format AAAA-MM-JJ, pour nommer les fichiers téléchargés. */
export function formatFileDate(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
