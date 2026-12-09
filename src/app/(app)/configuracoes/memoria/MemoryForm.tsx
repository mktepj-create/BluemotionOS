"use client";
import { ActionForm } from "@/components/forms";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { addMemoryAction } from "../actions";

const SCOPES: Record<string, string> = { company: "Empresa", client: "Cliente", project: "Projeto", process: "Processo", user: "Pessoal (só eu vejo)", decision: "Decisão", operational: "Operacional" };

export function MemoryForm({ canManage }: { canManage: boolean }) {
  return (
    <ActionForm action={addMemoryAction} submitLabel="Registrar" resetOnSuccess>
      {(e) => (
        <>
          <Field label="Fato a lembrar" error={e.content} hint="Escreva de forma objetiva, com data quando fizer sentido."><Textarea name="content" required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nível"><Select name="scope" defaultValue={canManage ? "company" : "user"}>{Object.entries(SCOPES).filter(([k]) => canManage || !["company", "process"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Confiabilidade"><Select name="confidence" defaultValue="reported"><option value="confirmed">Confirmada</option><option value="reported">Informada</option><option value="inferred">Inferida</option></Select></Field>
            <Field label="Classificação"><Select name="classification" defaultValue="internal"><option value="public">Pública</option><option value="internal">Interna</option><option value="confidential">Confidencial</option><option value="strategic">Estratégica</option><option value="personal">Dados pessoais</option></Select></Field>
            <Field label="Origem" error={e.source}><Input name="source" required placeholder="Ex.: reunião de diretoria" /></Field>
          </div>
          <Field label="Referência (opcional)" hint="Link, número do documento, e-mail…"><Input name="sourceRef" /></Field>
        </>
      )}
    </ActionForm>
  );
}
