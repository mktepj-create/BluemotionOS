"use client";
import { ActionForm } from "@/components/forms";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { addActivityAction, addContactAction } from "../actions";

export function ContactForm({ companyId }: { companyId: string }) {
  return (
    <ActionForm action={addContactAction} submitLabel="Adicionar contato" resetOnSuccess>
      {(e) => (
        <>
          <input type="hidden" name="companyId" value={companyId} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome" error={e.name}><Input name="name" required aria-invalid={!!e.name} /></Field>
            <Field label="Cargo"><Input name="roleTitle" /></Field>
            <Field label="E-mail" error={e.email}><Input name="email" type="email" aria-invalid={!!e.email} /></Field>
            <Field label="Telefone / WhatsApp"><Input name="phone" inputMode="tel" /></Field>
            <Field label="Base para contato (LGPD)" hint="Ex.: contato comercial iniciado pelo cliente; consentimento em evento." className="sm:col-span-2">
              <Input name="lgpdBasis" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPrimary" className="h-4 w-4 accent-[var(--color-motion)]" /> Contato principal</label>
        </>
      )}
    </ActionForm>
  );
}

export function ActivityForm({ companyId, opportunityId, contacts }: { companyId: string; opportunityId?: string; contacts: { id: string; name: string }[] }) {
  return (
    <ActionForm action={addActivityAction} submitLabel="Registrar" resetOnSuccess>
      {(e) => (
        <>
          <input type="hidden" name="companyId" value={companyId} />
          {opportunityId && <input type="hidden" name="opportunityId" value={opportunityId} />}
          <div className="grid gap-3 sm:grid-cols-[150px_1fr]">
            <Field label="Tipo">
              <Select name="type" defaultValue="note">
                <option value="note">Anotação</option><option value="call">Ligação</option><option value="meeting">Reunião</option>
                <option value="email">E-mail</option><option value="whatsapp">WhatsApp</option><option value="visit">Visita</option>
              </Select>
            </Field>
            <Field label="Assunto" error={e.subject}><Input name="subject" required aria-invalid={!!e.subject} placeholder="Ex.: reunião de briefing do evento" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {contacts.length > 0 && (
              <Field label="Contato">
                <Select name="contactId" defaultValue=""><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
            )}
            <Field label="Quando" hint="Deixe vazio para agora."><Input name="occurredAt" type="datetime-local" /></Field>
          </div>
          <Field label="Detalhes"><Textarea name="body" className="min-h-20" /></Field>
        </>
      )}
    </ActionForm>
  );
}
