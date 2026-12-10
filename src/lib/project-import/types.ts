/** Tipos da importação de projetos (seguros para cliente e servidor). */

/** Valor de uma célula. Datas reais do Excel chegam como { d: "AAAA-MM-DD" }. */
export type Cell = string | number | boolean | null | { d: string };
export type SheetData = { name: string; rows: Cell[][] };

export type FieldKey =
  | "name" | "client" | "owner" | "description" | "startDate" | "dueDate" | "status"
  | "businessLine" | "value" | "activities" | "pending" | "suppliers" | "notes";

/** Como a coluna foi reconhecida. */
export type MapSource = "nome" | "conteudo" | "jarvis" | "manual";

export type ColumnMap = {
  column: number;
  header: string;
  field: FieldKey | null;
  source: MapSource | null;
  /** 0 a 1 — quão segura é a correspondência automática. */
  confidence: number;
};

export type ProjectStatus = "planning" | "active" | "on_hold" | "done" | "cancelled";
export type BusinessLine = "marketing" | "audiovisual" | "eventos" | "midia" | "tecnologia" | "outros";

/** Correções feitas na tela de conferência, por número da linha na planilha. */
export type RowEdit = Partial<{
  include: boolean;
  name: string;
  client: string;
  /** "new" = cadastrar cliente novo; "existing:<id>" = usar cliente existente. */
  clientChoice: string;
  /** id do usuário ou "" (fica com quem importa). */
  ownerId: string;
  startDate: string;
  dueDate: string;
  status: ProjectStatus;
  businessLine: BusinessLine;
  value: string;
  /** O que fazer se o projeto já existe: pular (padrão) ou criar mesmo assim. */
  duplicate: "skip" | "create";
}>;
export type RowEdits = Record<string, RowEdit>;

export type Issue = { level: "error" | "warning"; field?: FieldKey | "row"; message: string };

export type TaskDraft = { title: string; done: boolean; kind: "etapa" | "pendencia" };

export type PreviewRow = {
  /** Número da linha na planilha (como o Excel mostra, começando em 1). */
  rowNumber: number;
  include: boolean;
  name: string;
  clientName: string;
  client: { mode: "existing"; companyId: string; companyName: string } | { mode: "new"; similar: { id: string; name: string }[] } | null;
  ownerName: string | null;
  ownerId: string | null;
  description: string | null;
  startDate: string | null;
  dueDate: string | null;
  status: ProjectStatus;
  statusRaw: string | null;
  businessLine: BusinessLine;
  valueCents: number | null;
  tasks: TaskDraft[];
  suppliers: string | null;
  notes: string | null;
  duplicateOf: { kind: "existente"; projectId: string; number: number; name: string } | { kind: "planilha"; rowNumber: number } | null;
  duplicateAction: "skip" | "create";
  issues: Issue[];
  /** Linha original: cabeçalho → valor como texto. */
  original: Record<string, string>;
  /** Será importada se o usuário confirmar. */
  ready: boolean;
};
