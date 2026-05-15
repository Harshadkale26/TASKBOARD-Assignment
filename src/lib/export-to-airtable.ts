import type {
  AirtableFields,
  AirtableTableClient,
  ExportSummary,
  ExportTaskInput,
} from "./airtable-types";
import { AIRTABLE_TASK_FIELDS } from "./airtable-types";
import { classifyAirtableError } from "./airtable-errors";

export function taskToAirtableFields(task: ExportTaskInput): AirtableFields {
  return {
    [AIRTABLE_TASK_FIELDS.taskId]: task.id,
    [AIRTABLE_TASK_FIELDS.title]: task.title,
    [AIRTABLE_TASK_FIELDS.description]: task.description ?? "",
    [AIRTABLE_TASK_FIELDS.status]: task.status,
    [AIRTABLE_TASK_FIELDS.assigneeEmail]: task.assignee?.email ?? "",
    [AIRTABLE_TASK_FIELDS.position]: task.position,
    [AIRTABLE_TASK_FIELDS.projectId]: task.projectId,
  };
}

export async function exportTasksToAirtable(
  tasks: ExportTaskInput[],
  client: AirtableTableClient,
): Promise<ExportSummary> {
  const index = await client.loadTaskIndex();
  let created = 0;
  let updated = 0;
  let failed = 0;
  const results: ExportSummary["results"] = [];

  for (const task of tasks) {
    const fields = taskToAirtableFields(task);
    const existingRecordId = index.get(task.id);

    try {
      if (existingRecordId) {
        const { recordId } = await client.updateRecord(existingRecordId, fields);
        index.set(task.id, recordId);
        updated++;
        results.push({ taskId: task.id, ok: true, created: false, recordId });
      } else {
        const { recordId } = await client.createRecord(fields);
        index.set(task.id, recordId);
        created++;
        results.push({ taskId: task.id, ok: true, created: true, recordId });
      }
    } catch (err) {
      failed++;
      const { message } = classifyAirtableError(err);
      results.push({ taskId: task.id, ok: false, error: message });
    }
  }

  return {
    total: tasks.length,
    created,
    updated,
    failed,
    results,
  };
}
