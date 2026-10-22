import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Parcours commercial",
};

export default function Page() {
  return (
    <div className="space-y-2">
      <h1 className="font-semibold text-2xl">Parcours commercial</h1>
      <p className="text-muted-foreground">Cet écran sera construit par l'épic 1.2 (parcours commercial par Étapes).</p>
    </div>
  );
}
