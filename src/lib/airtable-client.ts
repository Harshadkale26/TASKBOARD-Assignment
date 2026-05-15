import Airtable from "airtable";
import type { AirtableFields, AirtableTableClient } from "./airtable-types";
import { AIRTABLE_TASK_FIELDS } from "./airtable-types";
import { withAirtableRetry } from "./airtable-errors";

export type AirtableConfig = {
  apiKey: string;
  baseId: string;
  tableName: string;
};

export function getAirtableConfigFromEnv(): AirtableConfig | null {
  const apiKey = process.env.AIRTABLE_API_KEY?.trim();
  const baseId = process.env.AIRTABLE_BASE_ID?.trim();
  const tableName = process.env.AIRTABLE_TABLE_NAME?.trim() || "Tasks";
  if (!apiKey || !baseId) return null;
  return { apiKey, baseId, tableName };
}

export class RealAirtableTableClient implements AirtableTableClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly table: Airtable.Table<any>;

  constructor(config: AirtableConfig) {
    const base = new Airtable({ apiKey: config.apiKey }).base(config.baseId);
    this.table = base(config.tableName);
  }

  async loadTaskIndex(): Promise<Map<string, string>> {
    const index = new Map<string, string>();
    await withAirtableRetry(async () => {
      await this.table
        .select({ fields: [AIRTABLE_TASK_FIELDS.taskId] })
        .eachPage((records, fetchNextPage) => {
          for (const record of records) {
            const taskId = record.get(AIRTABLE_TASK_FIELDS.taskId);
            if (typeof taskId === "string" && taskId) {
              index.set(taskId, record.id);
            }
          }
          fetchNextPage();
        });
    });
    return index;
  }

  async createRecord(fields: AirtableFields): Promise<{ recordId: string }> {
    const created = await withAirtableRetry(() =>
      this.table.create([{ fields }], { typecast: true }),
    );
    const record = created[0];
    if (!record) throw new Error("Airtable create returned no records");
    return { recordId: record.id };
  }

  async updateRecord(recordId: string, fields: AirtableFields): Promise<{ recordId: string }> {
    const updated = await withAirtableRetry(() =>
      this.table.update([{ id: recordId, fields }], { typecast: true }),
    );
    const record = updated[0];
    if (!record) throw new Error("Airtable update returned no records");
    return { recordId: record.id };
  }
}

export function createAirtableTableClient(
  config: AirtableConfig = getAirtableConfigFromEnv() as AirtableConfig,
): AirtableTableClient {
  return new RealAirtableTableClient(config);
}
