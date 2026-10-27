import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AttributionChannel } from "@/mocks/attribution";

import { TAG_CLASSES } from "../../_components/tag-colors";
import { ColorDot } from "../../_components/tag-pill";

const numberFormat = new Intl.NumberFormat("fr-FR");
const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1).replace(".", ",")} %`;

export function ChannelTable({ channels }: { channels: readonly AttributionChannel[] }) {
  const max = Math.max(...channels.map((channel) => channel.contacts));
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Canal</TableHead>
            <TableHead className="w-64">Contacts captés</TableHead>
            <TableHead className="text-right">Rendez-vous</TableHead>
            <TableHead className="text-right">Clients</TableHead>
            <TableHead className="text-right">Capture vers rdv</TableHead>
            <TableHead className="text-right">Rdv vers client</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {channels.map((channel) => (
            <TableRow key={channel.id} className="h-12">
              <TableCell>
                <span className="flex items-center gap-2 font-medium">
                  <ColorDot color={channel.color} />
                  {channel.name}
                </span>
                <span className="block pl-4 font-mono text-muted-foreground text-xs">{channel.detail}</span>
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-3">
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span
                      className={`block h-full rounded-full ${TAG_CLASSES[channel.color].dot}`}
                      style={{ width: `${(channel.contacts / max) * 100}%` }}
                    />
                  </span>
                  <span className="w-10 text-right tabular-nums">{numberFormat.format(channel.contacts)}</span>
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{channel.appointments}</TableCell>
              <TableCell className="text-right tabular-nums">{channel.clients}</TableCell>
              <TableCell className="text-right tabular-nums">
                {percent(channel.appointments, channel.contacts)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {percent(channel.clients, channel.appointments)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
