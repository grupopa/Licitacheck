import { Badge } from "@/components/ui/badge";
import type { PublicSourceMode } from "@/lib/public-source";

export function SourceModeBadge({ mode }: { mode: PublicSourceMode }) {
  if (mode === "official_auto") {
    return <Badge variant="success">Oficial automático</Badge>;
  }

  return <Badge variant="warning">Consulta assistida</Badge>;
}
