"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";

import { RadarOpportunityDetailPage } from "@/components/radar/radar-opportunity-detail-page";
import { cn } from "@/lib/utils";

export type RadarOpportunityModalProps = {
  /** PNCP control number of the opportunity to show. When null, the modal stays closed. */
  controlNumber: string | null;
  /** Called when the modal requests to close (overlay click, Esc, or close button). */
  onClose: () => void;
};

export function RadarOpportunityModal({ controlNumber, onClose }: RadarOpportunityModalProps) {
  const open = Boolean(controlNumber);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            "fixed inset-0 z-[80] bg-black/70 backdrop-blur-[2px]",
            "data-[state=open]:animate-fade-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
          )}
        />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-[50%] top-[50%] z-[81] flex max-h-[92vh] w-full max-w-4xl translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B1728] shadow-2xl",
            "data-[state=open]:animate-fade-in data-[state=open]:animate-slide-up data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
          )}
          onOpenAutoFocus={(event) => {
            // Avoid the detail's internal controls stealing focus / scrolling on open.
            event.preventDefault();
          }}
        >
          <DialogPrimitive.Title className="sr-only">Detalhe da licitação</DialogPrimitive.Title>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {controlNumber ? (
              <RadarOpportunityDetailPage
                key={controlNumber}
                controlNumberOverride={controlNumber}
                embedded
                onClose={onClose}
              />
            ) : null}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
