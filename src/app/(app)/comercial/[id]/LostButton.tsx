"use client";
import { ReasonButton } from "@/components/forms";
import type { ActionState } from "@/server/web/action";

export function LostButton({ action }: { action: (reason: string) => Promise<ActionState> }) {
  return (
    <ReasonButton action={action} variant="danger" title="Marcar oportunidade como perdida" fieldLabel="Motivo da perda"
      placeholder="Preço, prazo, escolheu concorrente, escopo mudou…" confirmLabel="Marcar como perdida">
      Perdida
    </ReasonButton>
  );
}
