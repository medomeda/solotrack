"use client";

import { useState } from "react";

import { Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const BASE_URL = "https://blm.example/quiz";

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function TrackedLinkBuilder() {
  const [source, setSource] = useState("facebook");
  const [medium, setMedium] = useState("social");
  const [campaign, setCampaign] = useState("Reconversion octobre");

  const params = new URLSearchParams({
    utm_source: slugify(source) || "source",
    utm_medium: slugify(medium) || "support",
    utm_campaign: slugify(campaign) || "campagne",
  });
  const link = `${BASE_URL}?${params.toString()}`;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="utm-source">Source</Label>
          <Input id="utm-source" value={source} onChange={(event) => setSource(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="utm-medium">Support</Label>
          <Input id="utm-medium" value={medium} onChange={(event) => setMedium(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="utm-campaign">Campagne</Label>
          <Input id="utm-campaign" value={campaign} onChange={(event) => setCampaign(event.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="utm-link">Lien à publier</Label>
        <div className="flex gap-2">
          <Input id="utm-link" readOnly value={link} className="font-mono text-xs" />
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer"
            onClick={() => {
              void navigator.clipboard?.writeText(link);
              toast.success("Lien copié.");
            }}
          >
            <Copy className="size-4" strokeWidth={1.75} />
            Copier
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          Les contacts qui arrivent par ce lien reçoivent l'origine « {source || "source"} » sur leur fiche.
        </p>
      </div>
    </div>
  );
}
