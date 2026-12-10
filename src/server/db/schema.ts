/**
 * BLUEMOTION OS — esquema do banco de dados (PostgreSQL + Drizzle ORM).
 *
 * Convenções:
 * - Identificadores: UUID gerados pelo banco (gen_random_uuid()).
 * - Valores monetários: inteiros em centavos (bigint) — nunca ponto flutuante.
 * - Exclusão lógica: coluna deleted_at nas entidades de negócio.
 * - Toda alteração relevante gera um registro em audit_log (ver server/audit.ts).
 */
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, timestamp, boolean, integer, bigint, jsonb, numeric, date,
  primaryKey, index, uniqueIndex, bigserial, pgEnum, smallint,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const deletedAt = () => timestamp("deleted_at", { withTimezone: true });
const money = (name: string) => bigint(name, { mode: "number" });

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------
export const userStatus = pgEnum("user_status", ["active", "disabled"]);
export const companyStatus = pgEnum("company_status", ["lead", "client", "inactive", "lost"]);
export const businessLine = pgEnum("business_line", ["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"]);
export const stageKind = pgEnum("stage_kind", ["open", "won", "lost"]);
export const activityType = pgEnum("activity_type", ["note", "call", "meeting", "email", "whatsapp", "visit", "stage_change", "proposal", "system"]);
export const proposalStatus = pgEnum("proposal_status", ["draft", "pending_approval", "approved", "sent", "accepted", "rejected", "expired", "cancelled"]);
export const projectStatus = pgEnum("project_status", ["planning", "active", "on_hold", "done", "cancelled"]);
export const taskStatus = pgEnum("task_status", ["todo", "doing", "review", "done", "cancelled"]);
export const taskPriority = pgEnum("task_priority", ["low", "medium", "high", "urgent"]);
export const recordSource = pgEnum("record_source", ["manual", "jarvis", "automation", "import", "integration"]);
export const approvalStatus = pgEnum("approval_status", ["pending", "approved", "rejected", "executed", "failed", "cancelled"]);
export const actorType = pgEnum("actor_type", ["user", "jarvis", "automation", "system"]);
export const toolExecStatus = pgEnum("tool_exec_status", ["success", "error", "denied", "pending_approval", "invalid"]);
export const runStatus = pgEnum("run_status", ["running", "success", "failed", "skipped"]);
export const memoryScope = pgEnum("memory_scope", ["company", "client", "project", "process", "user", "conversation", "decision", "operational"]);
export const memoryConfidence = pgEnum("memory_confidence", ["confirmed", "reported", "inferred"]);
export const dataClass = pgEnum("data_class", ["public", "internal", "confidential", "strategic", "personal"]);

// ---------------------------------------------------------------------------
// Identidade, acesso e auditoria
// ---------------------------------------------------------------------------
export const departments = pgTable("departments", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const roles = pgTable("roles", {
  id: id(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  isSystem: boolean("is_system").notNull().default(true),
  createdAt: createdAt(),
});

export const rolePermissions = pgTable("role_permissions", {
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permission: text("permission").notNull(),
}, (t) => [primaryKey({ columns: [t.roleId, t.permission] })]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  roleId: uuid("role_id").notNull().references(() => roles.id),
  departmentId: uuid("department_id").references(() => departments.id),
  status: userStatus("status").notNull().default("active"),
  entraObjectId: text("entra_object_id"),
  jobTitle: text("job_title"),
  failedLoginCount: integer("failed_login_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
  uniqueIndex("users_entra_oid_uq").on(t.entraObjectId),
]);

/** Exceções individuais de permissão (concede ou nega além do perfil). */
export const userPermissionOverrides = pgTable("user_permission_overrides", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  permission: text("permission").notNull(),
  effect: text("effect", { enum: ["grant", "deny"] }).notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.permission] })]);

/** Permissões concedidas a todo um departamento. */
export const departmentPermissions = pgTable("department_permissions", {
  departmentId: uuid("department_id").notNull().references(() => departments.id, { onDelete: "cascade" }),
  permission: text("permission").notNull(),
}, (t) => [primaryKey({ columns: [t.departmentId, t.permission] })]);

export const sessions = pgTable("sessions", {
  /** SHA-256 do token. O token em si só existe no cookie do usuário. */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  absoluteExpiresAt: timestamp("absolute_expires_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  ip: text("ip"),
  userAgent: text("user_agent"),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actorType: actorType("actor_type").notNull(),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  agentKey: text("agent_key"),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  ip: text("ip"),
  metadata: jsonb("metadata"),
}, (t) => [
  index("audit_entity_idx").on(t.entityType, t.entityId),
  index("audit_at_idx").on(t.at),
  index("audit_actor_idx").on(t.actorUserId),
]);

// ---------------------------------------------------------------------------
// Comercial / CRM
// ---------------------------------------------------------------------------
export const companies = pgTable("companies", {
  id: id(),
  name: text("name").notNull(),
  /** Nome normalizado (sem acentos, minúsculo, sem sufixos societários) — usado para evitar duplicidade. */
  normalizedName: text("normalized_name").notNull(),
  legalName: text("legal_name"),
  /** Apenas dígitos. */
  cnpj: text("cnpj"),
  segment: text("segment"),
  website: text("website"),
  instagram: text("instagram"),
  phone: text("phone"),
  email: text("email"),
  city: text("city"),
  state: text("state"),
  status: companyStatus("status").notNull().default("lead"),
  isStrategic: boolean("is_strategic").notNull().default(false),
  source: text("source"),
  ownerId: uuid("owner_id").references(() => users.id),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id),
  createdVia: recordSource("created_via").notNull().default("manual"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, (t) => [
  uniqueIndex("companies_cnpj_uq").on(t.cnpj).where(sql`${t.cnpj} is not null and ${t.deletedAt} is null`),
  uniqueIndex("companies_normname_uq").on(t.normalizedName).where(sql`${t.deletedAt} is null`),
  index("companies_status_idx").on(t.status),
  index("companies_search_idx").using("gin", sql`to_tsvector('simple', coalesce(${t.name},'') || ' ' || coalesce(${t.legalName},'') || ' ' || coalesce(${t.segment},''))`),
]);

export const contacts = pgTable("contacts", {
  id: id(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  roleTitle: text("role_title"),
  isPrimary: boolean("is_primary").notNull().default(false),
  /** Base legal/consentimento LGPD para contato comercial. */
  lgpdBasis: text("lgpd_basis"),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, (t) => [
  index("contacts_company_idx").on(t.companyId),
  uniqueIndex("contacts_company_email_uq").on(t.companyId, sql`lower(${t.email})`).where(sql`${t.email} is not null and ${t.deletedAt} is null`),
]);

export const pipelineStages = pgTable("pipeline_stages", {
  id: id(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  position: integer("position").notNull(),
  kind: stageKind("kind").notNull().default("open"),
  defaultProbability: smallint("default_probability").notNull().default(10),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const opportunities = pgTable("opportunities", {
  id: id(),
  number: bigserial("number", { mode: "number" }).notNull().unique(),
  title: text("title").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  contactId: uuid("contact_id").references(() => contacts.id),
  stageId: uuid("stage_id").notNull().references(() => pipelineStages.id),
  ownerId: uuid("owner_id").references(() => users.id),
  source: text("source"),
  businessLines: text("business_lines").array().notNull().default(sql`'{}'::text[]`),
  estimatedValueCents: money("estimated_value_cents"),
  probability: smallint("probability"),
  expectedCloseDate: date("expected_close_date"),
  nextAction: text("next_action"),
  nextActionDate: date("next_action_date"),
  lostReason: text("lost_reason"),
  wonAt: timestamp("won_at", { withTimezone: true }),
  lostAt: timestamp("lost_at", { withTimezone: true }),
  stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid("created_by").references(() => users.id),
  createdVia: recordSource("created_via").notNull().default("manual"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, (t) => [
  index("opps_company_idx").on(t.companyId),
  index("opps_stage_idx").on(t.stageId),
  index("opps_owner_idx").on(t.ownerId),
]);

export const activities = pgTable("activities", {
  id: id(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  opportunityId: uuid("opportunity_id").references(() => opportunities.id),
  contactId: uuid("contact_id").references(() => contacts.id),
  type: activityType("type").notNull(),
  subject: text("subject").notNull(),
  body: text("body"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  userId: uuid("user_id").references(() => users.id),
  createdVia: recordSource("created_via").notNull().default("manual"),
  createdAt: createdAt(),
}, (t) => [
  index("activities_company_idx").on(t.companyId, t.occurredAt),
  index("activities_opp_idx").on(t.opportunityId),
]);

// ---------------------------------------------------------------------------
// Catálogo de serviços
// ---------------------------------------------------------------------------
export const services = pgTable("services", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  businessLine: businessLine("business_line").notNull(),
  unit: text("unit").notNull().default("unidade"),
  description: text("description"),
  /** Preço e custo de referência — opcionais; nunca preenchidos automaticamente. */
  defaultPriceCents: money("default_price_cents"),
  defaultCostCents: money("default_cost_cents"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Propostas
// ---------------------------------------------------------------------------
export const proposals = pgTable("proposals", {
  id: id(),
  number: bigserial("number", { mode: "number" }).notNull().unique(),
  title: text("title").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  opportunityId: uuid("opportunity_id").references(() => opportunities.id),
  contactId: uuid("contact_id").references(() => contacts.id),
  status: proposalStatus("status").notNull().default("draft"),
  introduction: text("introduction"),
  validUntil: date("valid_until"),
  deliveryTerms: text("delivery_terms"),
  paymentTerms: text("payment_terms"),
  notes: text("notes"),
  /** Desconto global sobre o subtotal, em centavos. */
  discountCents: money("discount_cents").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id),
  createdVia: recordSource("created_via").notNull().default("manual"),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, (t) => [
  index("proposals_company_idx").on(t.companyId),
  index("proposals_status_idx").on(t.status),
]);

export const proposalItems = pgTable("proposal_items", {
  id: id(),
  proposalId: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").references(() => services.id),
  /** Agrupamento no orçamento (ex.: "Loja 01 — Som e iluminação", "Logística"). */
  section: text("section"),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull().default("1"),
  /** Unidade exibida ao cliente (un., kit, prof., diária, estrutura…). */
  unit: text("unit"),
  unitPriceCents: money("unit_price_cents").notNull(),
  /** Custo estimado unitário — informação estratégica (exige permissão de custos). */
  unitCostCents: money("unit_cost_cents"),
  discountCents: money("discount_cents").notNull().default(0),
  position: integer("position").notNull().default(0),
}, (t) => [index("proposal_items_proposal_idx").on(t.proposalId)]);

// ---------------------------------------------------------------------------
// Projetos e tarefas
// ---------------------------------------------------------------------------
export const projects = pgTable("projects", {
  id: id(),
  number: bigserial("number", { mode: "number" }).notNull().unique(),
  name: text("name").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  proposalId: uuid("proposal_id").references(() => proposals.id),
  opportunityId: uuid("opportunity_id").references(() => opportunities.id),
  businessLine: businessLine("business_line").notNull().default("outros"),
  status: projectStatus("status").notNull().default("planning"),
  description: text("description"),
  startDate: date("start_date"),
  dueDate: date("due_date"),
  ownerId: uuid("owner_id").references(() => users.id),
  /** Valor contratado (previsto). Realizado virá do módulo financeiro/integração. */
  contractedValueCents: money("contracted_value_cents"),
  /** Código do projeto no histórico importado (ex.: BM-001). Só existe em projetos vindos do histórico. */
  legacyCode: text("legacy_code"),
  createdBy: uuid("created_by").references(() => users.id),
  createdVia: recordSource("created_via").notNull().default("manual"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, (t) => [
  index("projects_company_idx").on(t.companyId),
  index("projects_status_idx").on(t.status),
  uniqueIndex("projects_proposal_uq").on(t.proposalId).where(sql`${t.proposalId} is not null and ${t.deletedAt} is null`),
  uniqueIndex("projects_legacy_code_uq").on(t.legacyCode).where(sql`${t.legacyCode} is not null and ${t.deletedAt} is null`),
]);

export const projectMembers = pgTable("project_members", {
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role"),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] })]);

export const tasks = pgTable("tasks", {
  id: id(),
  title: text("title").notNull(),
  description: text("description"),
  projectId: uuid("project_id").references(() => projects.id),
  companyId: uuid("company_id").references(() => companies.id),
  status: taskStatus("status").notNull().default("todo"),
  priority: taskPriority("priority").notNull().default("medium"),
  assigneeId: uuid("assignee_id").references(() => users.id),
  dueDate: date("due_date"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdVia: recordSource("created_via").notNull().default("manual"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
}, (t) => [
  index("tasks_project_idx").on(t.projectId),
  index("tasks_assignee_idx").on(t.assigneeId, t.status),
  index("tasks_due_idx").on(t.dueDate),
]);

// ---------------------------------------------------------------------------
// Aprovações e políticas
// ---------------------------------------------------------------------------
export const approvalPolicies = pgTable("approval_policies", {
  actionType: text("action_type").primaryKey(),
  description: text("description").notNull(),
  requiresApproval: boolean("requires_approval").notNull().default(true),
  /** Permissão necessária para decidir. */
  approverPermission: text("approver_permission").notNull(),
  /** Abaixo deste valor (centavos), a ação pode ser executada sem aprovação. null = sempre exige. */
  autoApproveBelowCents: money("auto_approve_below_cents"),
  updatedAt: updatedAt(),
});

export const approvals = pgTable("approvals", {
  id: id(),
  actionType: text("action_type").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  title: text("title").notNull(),
  summary: text("summary"),
  payload: jsonb("payload").notNull().default({}),
  consequences: text("consequences"),
  costCents: money("cost_cents"),
  recipients: jsonb("recipients"),
  requestedBy: uuid("requested_by").references(() => users.id),
  preparedByAgent: text("prepared_by_agent"),
  status: approvalStatus("status").notNull().default("pending"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note"),
  executedAt: timestamp("executed_at", { withTimezone: true }),
  result: jsonb("result"),
  idempotencyKey: text("idempotency_key").unique(),
  createdAt: createdAt(),
}, (t) => [index("approvals_status_idx").on(t.status, t.createdAt)]);

// ---------------------------------------------------------------------------
// Inteligência artificial (Jarvis)
// ---------------------------------------------------------------------------
export const aiConversations = pgTable("ai_conversations", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  title: text("title"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("ai_conv_user_idx").on(t.userId, t.updatedAt)]);

export const aiMessages = pgTable("ai_messages", {
  id: id(),
  conversationId: uuid("conversation_id").notNull().references(() => aiConversations.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  /** Blocos normalizados (texto, tool_use, tool_result) — independentes de provedor. */
  content: jsonb("content").notNull(),
  agentKey: text("agent_key"),
  createdAt: createdAt(),
}, (t) => [index("ai_msg_conv_idx").on(t.conversationId, t.createdAt)]);

export const aiToolExecutions = pgTable("ai_tool_executions", {
  id: id(),
  conversationId: uuid("conversation_id").references(() => aiConversations.id, { onDelete: "set null" }),
  userId: uuid("user_id").references(() => users.id),
  agentKey: text("agent_key").notNull(),
  toolName: text("tool_name").notNull(),
  toolVersion: text("tool_version").notNull(),
  input: jsonb("input"),
  output: jsonb("output"),
  status: toolExecStatus("status").notNull(),
  error: text("error"),
  idempotencyKey: text("idempotency_key").unique(),
  approvalId: uuid("approval_id").references(() => approvals.id),
  durationMs: integer("duration_ms"),
  createdAt: createdAt(),
}, (t) => [index("ai_tool_exec_conv_idx").on(t.conversationId), index("ai_tool_exec_created_idx").on(t.createdAt)]);

export const aiUsage = pgTable("ai_usage", {
  id: id(),
  userId: uuid("user_id").references(() => users.id),
  departmentId: uuid("department_id").references(() => departments.id),
  conversationId: uuid("conversation_id"),
  agentKey: text("agent_key"),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  task: text("task").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  /** Custo em micro-dólares (1 USD = 1.000.000). null = preço desconhecido. */
  costUsdMicros: bigint("cost_usd_micros", { mode: "number" }),
  latencyMs: integer("latency_ms"),
  ok: boolean("ok").notNull().default(true),
  error: text("error"),
  createdAt: createdAt(),
}, (t) => [index("ai_usage_created_idx").on(t.createdAt)]);

/** Memória do Jarvis com origem, data, confiabilidade e classificação. */
export const aiMemory = pgTable("ai_memory", {
  id: id(),
  scope: memoryScope("scope").notNull(),
  subjectType: text("subject_type"),
  subjectId: text("subject_id"),
  content: text("content").notNull(),
  source: text("source").notNull(),
  sourceRef: text("source_ref"),
  confidence: memoryConfidence("confidence").notNull().default("reported"),
  classification: dataClass("classification").notNull().default("internal"),
  validFrom: timestamp("valid_from", { withTimezone: true }).notNull().defaultNow(),
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  supersededBy: uuid("superseded_by"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [
  index("ai_memory_subject_idx").on(t.subjectType, t.subjectId),
  index("ai_memory_search_idx").using("gin", sql`to_tsvector('portuguese', ${t.content})`),
]);

// ---------------------------------------------------------------------------
// Automações e notificações
// ---------------------------------------------------------------------------
export const automations = pgTable("automations", {
  id: id(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  scheduleCron: text("schedule_cron"),
  params: jsonb("params").notNull().default({}),
  /** 1 consultivo · 2 preparatório · 3 execução autorizada · 4 autonomia supervisionada */
  autonomyLevel: smallint("autonomy_level").notNull().default(1),
  enabled: boolean("enabled").notNull().default(true),
  ownerId: uuid("owner_id").references(() => users.id),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStatus: runStatus("last_status"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const automationRuns = pgTable("automation_runs", {
  id: id(),
  automationId: uuid("automation_id").notNull().references(() => automations.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: runStatus("status").notNull().default("running"),
  result: jsonb("result"),
  error: text("error"),
  attempt: integer("attempt").notNull().default(1),
}, (t) => [index("automation_runs_auto_idx").on(t.automationId, t.startedAt)]);

export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  /** Evita notificações repetidas para o mesmo fato. */
  dedupeKey: text("dedupe_key").unique(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.readAt)]);

// ---------------------------------------------------------------------------
// Integrações
// ---------------------------------------------------------------------------
export const integrationConnections = pgTable("integration_connections", {
  id: id(),
  provider: text("provider").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accountEmail: text("account_email"),
  externalId: text("external_id"),
  tenantId: text("tenant_id"),
  scopes: text("scopes"),
  /** Tokens criptografados com AES-256-GCM (ver server/crypto.ts). */
  accessTokenEnc: text("access_token_enc"),
  refreshTokenEnc: text("refresh_token_enc"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: text("status", { enum: ["active", "error", "revoked"] }).notNull().default("active"),
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("integration_provider_user_uq").on(t.provider, t.userId)]);

export const oauthStates = pgTable("oauth_states", {
  state: text("state").primaryKey(),
  provider: text("provider").notNull(),
  purpose: text("purpose", { enum: ["connect", "login"] }).notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  codeVerifierEnc: text("code_verifier_enc").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

/** Configurações gerais (chave/valor), ex.: interruptor das automações. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Importação de projetos (planilhas CSV/Excel)
// ---------------------------------------------------------------------------
export const importStatus = pgEnum("import_status", ["draft", "completed", "completed_with_errors", "discarded"]);
export const importRowResult = pgEnum("import_row_result", ["imported", "skipped", "failed"]);

/** Cada planilha enviada: rascunho em conferência e, depois, o histórico da importação. */
export const projectImports = pgTable("project_imports", {
  id: id(),
  fileName: text("file_name").notNull(),
  fileSize: integer("file_size").notNull(),
  /** SHA-256 do arquivo — avisa quando a mesma planilha já foi importada. */
  fileHash: text("file_hash").notNull(),
  format: text("format", { enum: ["csv", "xlsx", "xls"] }).notNull(),
  status: importStatus("status").notNull().default("draft"),
  /** Abas lidas (só enquanto é rascunho; apagadas ao concluir ou descartar — minimização de dados). */
  sheets: jsonb("sheets").notNull(),
  sheetIndex: integer("sheet_index").notNull().default(0),
  headerRow: integer("header_row").notNull().default(0),
  mapping: jsonb("mapping").notNull(),
  edits: jsonb("edits").notNull().default({}),
  /** Observação sobre a ajuda do Jarvis no reconhecimento das colunas. */
  aiNote: text("ai_note"),
  rowsFound: integer("rows_found").notNull().default(0),
  rowsImported: integer("rows_imported").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  rowsFailed: integer("rows_failed").notNull().default(0),
  clientsCreated: integer("clients_created").notNull().default(0),
  tasksCreated: integer("tasks_created").notNull().default(0),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [index("project_imports_created_idx").on(t.createdAt), index("project_imports_hash_idx").on(t.fileHash)]);

/** Resultado de cada linha da planilha, com os dados originais (como estavam no arquivo). */
export const projectImportRows = pgTable("project_import_rows", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => projectImports.id, { onDelete: "cascade" }),
  rowNumber: integer("row_number").notNull(),
  result: importRowResult("result").notNull(),
  message: text("message"),
  projectId: uuid("project_id").references(() => projects.id),
  companyId: uuid("company_id").references(() => companies.id),
  tasksCreated: integer("tasks_created").notNull().default(0),
  original: jsonb("original").notNull(),
  createdAt: createdAt(),
}, (t) => [index("project_import_rows_import_idx").on(t.importId), index("project_import_rows_project_idx").on(t.projectId)]);

// ---------------------------------------------------------------------------
// Histórico financeiro (realizado) importado das planilhas da Bluemotion
// ---------------------------------------------------------------------------
// Valores realizados ficam nestas tabelas, separados do "valor contratado" (previsto) dos projetos.
// Cada linha guarda a origem (aba e linha da planilha original) para conferência.
export const historyImportStatus = pgEnum("history_import_status", ["completed", "undone"]);
export const historyPartner = pgEnum("history_partner", ["agnaldo", "cristiano", "nao_identificado"]);
export const historyIssueStatus = pgEnum("history_issue_status", ["pending", "checked", "fixed", "ignored"]);

/** Cada carga do histórico (conjunto de CSVs). Pode ser desfeita. */
export const historyImports = pgTable("history_imports", {
  id: id(),
  label: text("label").notNull(),
  /** SHA-256 do conjunto de arquivos — impede carregar o mesmo histórico duas vezes. */
  bundleHash: text("bundle_hash").notNull(),
  files: jsonb("files").notNull(),
  status: historyImportStatus("status").notNull().default("completed"),
  counts: jsonb("counts").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: createdAt(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
  undoneBy: uuid("undone_by").references(() => users.id),
}, (t) => [index("history_imports_hash_idx").on(t.bundleHash)]);

/** Dados do projeto que só existem no histórico (categoria, tipo de contrato, NFs, observações, origem). */
export const projectHistory = pgTable("project_history", {
  projectId: uuid("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  legacyCode: text("legacy_code").notNull(),
  category: text("category"),
  contractType: text("contract_type"),
  historyStatus: text("history_status"),
  invoiceNumbers: text("invoice_numbers"),
  suppliers: text("suppliers"),
  datesCriterion: text("dates_criterion"),
  notes: text("notes"),
  source: text("source"),
  /** Linha original do CSV de projetos, como veio. */
  original: jsonb("original").notNull(),
});

/** Faturamentos (lançamentos mensais) realizados, com recebimento e divisão entre sócios. */
export const historyBillings = pgTable("history_billings", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  projectCode: text("project_code"),
  /** Primeiro dia do mês de competência (bloco da planilha). */
  competence: date("competence").notNull(),
  /** faturamento | orcamento (orçamento em análise, fora dos totais). */
  kind: text("kind").notNull(),
  invoiceNumber: text("invoice_number"),
  installment: text("installment"),
  clientOriginal: text("client_original"),
  dueDate: date("due_date"),
  dueDateText: text("due_date_text"),
  paidOn: date("paid_on"),
  /** recebido | a_receber | nao_recebido | sem_informacao | previsto | orcamento | sem_valor | sem_pagamento */
  receiptStatus: text("receipt_status").notNull(),
  receiptStatusOriginal: text("receipt_status_original"),
  amountCents: money("amount_cents"),
  deductionsCents: money("deductions_cents"),
  grossProfitCents: money("gross_profit_cents"),
  agnaldoCents: money("agnaldo_cents"),
  cristianoCents: money("cristiano_cents"),
  /** Coluna H da planilha antes de jul/2026 ("LIQUIDO"), sem atribuição a sócio. */
  columnHCents: money("column_h_cents"),
  columnHLabel: text("column_h_label"),
  formulas: jsonb("formulas"),
  notes: text("notes"),
  source: text("source"),
}, (t) => [
  uniqueIndex("history_billings_code_uq").on(t.importId, t.code),
  index("history_billings_project_idx").on(t.projectId),
  index("history_billings_competence_idx").on(t.competence),
]);

/** Itens das tabelas de custo operacional de cada projeto/evento. */
export const historyCostItems = pgTable("history_cost_items", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  tableCode: text("table_code").notNull(),
  tableTitle: text("table_title").notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  projectCodes: text("project_codes"),
  billingCodes: text("billing_codes"),
  competence: date("competence").notNull(),
  itemType: text("item_type").notNull(),
  item: text("item"),
  costCategory: text("cost_category"),
  amountCents: money("amount_cents"),
  valueText: text("value_text"),
  supplier: text("supplier"),
  paidByPartner: boolean("paid_by_partner").notNull().default(false),
  originalNote: text("original_note"),
  countedInBilling: boolean("counted_in_billing").notNull().default(false),
  formula: text("formula"),
  source: text("source"),
}, (t) => [
  uniqueIndex("history_cost_items_code_uq").on(t.importId, t.code),
  index("history_cost_items_project_idx").on(t.projectId),
]);

/** Despesas gerais e ajustes mensais (folha, fixos, KM, estornos, multas…). */
export const historyAdjustments = pgTable("history_adjustments", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  competence: date("competence").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  totalCents: money("total_cents"),
  expenseCents: money("expense_cents").notNull().default(0),
  fixedPaymentAgnaldoCents: money("fixed_payment_agnaldo_cents"),
  agnaldoCents: money("agnaldo_cents"),
  deductionsCents: money("deductions_cents"),
  columnHCents: money("column_h_cents"),
  columnHLabel: text("column_h_label"),
  withoutValue: boolean("without_value").notNull().default(false),
  formulas: jsonb("formulas"),
  notes: text("notes"),
  source: text("source"),
}, (t) => [
  uniqueIndex("history_adjustments_code_uq").on(t.importId, t.code),
  index("history_adjustments_competence_idx").on(t.competence),
]);

/** Registros mensais dos sócios (participação, fixo, ajustes e os resumos de pagamento da planilha). */
export const historyPartnerEntries = pgTable("history_partner_entries", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  competence: date("competence").notNull(),
  partner: historyPartner("partner").notNull(),
  entryType: text("entry_type").notNull(),
  description: text("description"),
  amountCents: money("amount_cents"),
  note: text("note"),
  source: text("source"),
}, (t) => [index("history_partner_entries_idx").on(t.partner, t.competence)]);

/** Inconsistências e pontos de conferência encontrados na planilha original. */
export const historyIssues = pgTable("history_issues", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  severity: text("severity").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  projectCodes: text("project_codes"),
  amountCents: money("amount_cents"),
  source: text("source"),
  status: historyIssueStatus("status").notNull().default("pending"),
  resolutionNote: text("resolution_note"),
  resolvedBy: uuid("resolved_by").references(() => users.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => [uniqueIndex("history_issues_code_uq").on(t.importId, t.code)]);

/** Demais arquivos da carga (tabelas de custo, conferência de totais, abas auxiliares), linha a linha, como vieram. */
export const historyReferenceRows = pgTable("history_reference_rows", {
  id: id(),
  importId: uuid("import_id").notNull().references(() => historyImports.id, { onDelete: "cascade" }),
  dataset: text("dataset").notNull(),
  rowNumber: integer("row_number").notNull(),
  data: jsonb("data").notNull(),
}, (t) => [index("history_reference_rows_idx").on(t.importId, t.dataset)]);
