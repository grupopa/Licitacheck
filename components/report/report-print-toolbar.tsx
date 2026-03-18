"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

export function ReportPrintToolbar() {
  return (
    <div className="print:hidden">
      <Button onClick={() => window.print()} className="gap-2">
        <Printer className="h-4 w-4" />
        Imprimir / salvar em PDF
      </Button>
    </div>
  );
}
