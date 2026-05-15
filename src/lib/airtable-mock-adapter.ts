import type { AirtableFields, AirtableTableClient } from "./airtable-types";
import { AIRTABLE_TASK_FIELDS } from "./airtable-types";
import { AirtableMockClient } from "./airtable-mock";

/** Adapts the test mock to the same interface as the real Airtable client. */
export class MockAirtableTableClient implements AirtableTableClient {
  constructor(private readonly mock: AirtableMockClient) {}

  async loadTaskIndex(): Promise<Map<string, string>> {
    const records = await this.mock.list();
    const index = new Map<string, string>();
    for (const record of records) {
      const taskId = record.fields[AIRTABLE_TASK_FIELDS.taskId];
      if (typeof taskId === "string" && taskId) {
        index.set(taskId, record.id);
      }
    }
    return index;
  }

  async createRecord(fields: AirtableFields): Promise<{ recordId: string }> {
    const taskId = fields[AIRTABLE_TASK_FIELDS.taskId];
    const record = await this.mock.create({
      id: typeof taskId === "string" ? taskId : undefined,
      fields,
    });
    return { recordId: record.id };
  }

  async updateRecord(recordId: string, fields: AirtableFields): Promise<{ recordId: string }> {
    const record = await this.mock.update(recordId, fields);
    return { recordId: record.id };
  }
}
