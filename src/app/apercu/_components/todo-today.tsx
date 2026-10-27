import { Mail, Phone, RotateCcw } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { TODO_TODAY } from "@/mocks/dashboard";

import { initials } from "./initials";
import { MockButton } from "./mock-button";

const ICONS = { Écrire: Mail, Relancer: RotateCcw, Appeler: Phone } as const;

/** La question centrale du produit : « qui contacter aujourd'hui, et pourquoi ». */
export function TodoToday() {
  return (
    <ul className="divide-y">
      {TODO_TODAY.map((item) => {
        const Icon = ICONS[item.action];
        return (
          <li key={item.name} className="flex items-center gap-3 py-3 first:pt-0">
            <Avatar className="size-8">
              <AvatarFallback className="bg-muted font-medium text-xs">{initials(item.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-2">
                <span className="font-medium text-sm">{item.name}</span>
                <span className="text-muted-foreground text-xs tabular-nums">score {item.score}</span>
              </p>
              <p className="text-muted-foreground text-sm">{item.reason}</p>
            </div>
            <MockButton
              variant="outline"
              size="sm"
              message={`Aperçu : « ${item.action} » ouvrira un message pré-rempli pour ${item.name}.`}
            >
              <Icon className="size-4" strokeWidth={1.75} />
              {item.action}
            </MockButton>
          </li>
        );
      })}
    </ul>
  );
}
