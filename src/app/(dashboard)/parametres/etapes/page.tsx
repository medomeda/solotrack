import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Étapes",
};

export default function Page() {
  return (
    <div className="space-y-2">
      <h1 className="font-semibold text-2xl">Étapes</h1>
      <p className="text-muted-foreground">Cet écran sera construit par l'épic 1.4 (configuration des Étapes).</p>
    </div>
  );
}
