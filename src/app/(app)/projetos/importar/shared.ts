export const IMPORT_STATUS: Record<string, { label: string; tone: "neutral" | "motion" | "pending" | "done" | "rec" }> = {
  draft: { label: "Em conferência", tone: "pending" },
  completed: { label: "Concluída", tone: "done" },
  completed_with_errors: { label: "Concluída com problemas", tone: "rec" },
  discarded: { label: "Descartada", tone: "neutral" },
};
