export type AirtableFields = Record<string, string | number | boolean | null | undefined>;

/** Column names expected in the Airtable table (create these in your base). */
export const AIRTABLE_TASK_FIELDS = {
  taskId: "TaskBoard ID",
  title: "Title",
  description: "Description",
  status: "Status",
  assigneeEmail: "Assignee Email",
  position: "Position",
  projectId: "Project ID",
} as const;

export type ExportTaskInput = {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: string;
  position: number;
  assignee?: { email: string } | null;
};

export type ExportRecordResult =
  | { taskId: string; ok: true; created: boolean; recordId: string }
  | { taskId: string; ok: false; error: string };

export type ExportSummary = {
  total: number;
  created: number;
  updated: number;
  failed: number;
  results: ExportRecordResult[];
};

export interface AirtableTableClient {
  loadTaskIndex(): Promise<Map<string, string>>;
  createRecord(fields: AirtableFields): Promise<{ recordId: string }>;
  updateRecord(recordId: string, fields: AirtableFields): Promise<{ recordId: string }>;
}
