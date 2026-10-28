import { Clock, Mail, Tag, Zap } from "lucide-react";

import { type FlowNode, QUIZ_SEQUENCE_FLOW } from "@/mocks/emails";

function Connector() {
  return <span aria-hidden className="ml-6 block h-5 w-px bg-border" />;
}

function Node({ node }: { node: FlowNode }) {
  if (node.kind === "wait") {
    return (
      <p className="ml-3 flex w-fit items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-muted-foreground text-xs">
        <Clock className="size-3.5" strokeWidth={1.75} aria-hidden />
        {node.label}
      </p>
    );
  }
  if (node.kind === "trigger") {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-primary bg-accent p-4">
        <Zap className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">Déclencheur</p>
          <p className="font-medium text-sm">{node.label}</p>
          <p className="text-muted-foreground text-xs">{node.detail}</p>
        </div>
      </div>
    );
  }
  if (node.kind === "action") {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-dashed p-4">
        <Tag className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">Action sur le contact</p>
          <p className="font-medium text-sm">{node.label}</p>
          <p className="text-muted-foreground text-xs">{node.detail}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-start gap-3">
        <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm">{node.label}</p>
          <p className="text-muted-foreground text-xs">{node.detail}</p>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-4 border-t pt-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Envoyés</dt>
          <dd className="font-medium text-sm tabular-nums">{node.sent}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Ouvertures</dt>
          <dd className="font-medium text-sm tabular-nums">{node.openRate} %</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Clics</dt>
          <dd className="font-medium text-sm tabular-nums">{node.clickRate} %</dd>
        </div>
      </dl>
    </div>
  );
}

/** Parcours d'une séquence : une colonne, du déclencheur à l'action finale, avec les chiffres de chaque e-mail. */
export function SequenceFlow() {
  return (
    <ol className="max-w-xl">
      {QUIZ_SEQUENCE_FLOW.map((node, index) => (
        <li key={`${node.kind}-${node.label}`}>
          {index > 0 ? <Connector /> : null}
          <Node node={node} />
        </li>
      ))}
    </ol>
  );
}
