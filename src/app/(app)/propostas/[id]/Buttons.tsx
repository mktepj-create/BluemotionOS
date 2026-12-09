"use client";
import { ReasonButton } from "@/components/forms";
import type { ActionState } from "@/server/web/action";

export function DecisionButtons({ approve, reject, rejectLabel = "Rejeitar", rejectField = "Motivo da rejeição" }: {
  approve: (note: string) => Promise<ActionState>; reject: (note: string) => Promise<ActionState>; rejectLabel?: string; rejectField?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <ReasonButton action={approve} variant="primary" title="Aprovar" fieldLabel="Observação" required={false} confirmLabel="Aprovar">Aprovar</ReasonButton>
      <ReasonButton action={reject} variant="danger" title={rejectLabel} fieldLabel={rejectField} confirmLabel={rejectLabel}>{rejectLabel}</ReasonButton>
    </div>
  );
}

export function RejectByClientButton({ action }: { action: (reason: string) => Promise<ActionState> }) {
  return (
    <ReasonButton action={action} variant="danger" title="O cliente recusou a proposta" fieldLabel="Motivo informado pelo cliente" confirmLabel="Registrar recusa">
      Cliente recusou
    </ReasonButton>
  );
}
