import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/projects/[id]/export/airtable/route";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, getProjectMembership } from "@/lib/auth";
import { AirtableMockClient } from "@/lib/airtable-mock";
import { MockAirtableTableClient } from "@/lib/airtable-mock-adapter";
import { exportTasksToAirtable } from "@/lib/export-to-airtable";
import type { ExportTaskInput } from "@/lib/airtable-types";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: { findUnique: vi.fn() },
    task: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getCurrentUser: vi.fn(),
    getProjectMembership: vi.fn(),
  };
});

vi.mock("@/lib/airtable-client", () => ({
  getAirtableConfigFromEnv: vi.fn(() => ({
    apiKey: "key",
    baseId: "base",
    tableName: "Tasks",
  })),
  createAirtableTableClient: vi.fn(),
}));

import { createAirtableTableClient, getAirtableConfigFromEnv } from "@/lib/airtable-client";

const mockUser = { id: "user_1", email: "meera@taskboard.dev", name: "Meera" };
const mockProject = { id: "proj_1", name: "Q3 Launch" };
const mockTasks = [
  {
    id: "task_1",
    projectId: "proj_1",
    title: "Draft press release",
    description: "First draft",
    status: "todo",
    position: 0,
    assignee: { email: "arjun@taskboard.dev" },
  },
  {
    id: "task_2",
    projectId: "proj_1",
    title: "Record demo",
    description: null,
    status: "in_progress",
    position: 1,
    assignee: null,
  },
] as ExportTaskInput[];

describe("exportTasksToAirtable", () => {
  let mock: AirtableMockClient;
  let client: MockAirtableTableClient;

  beforeEach(() => {
    mock = new AirtableMockClient();
    client = new MockAirtableTableClient(mock);
  });

  it("creates records for all tasks", async () => {
    const summary = await exportTasksToAirtable(mockTasks, client);

    expect(summary.total).toBe(2);
    expect(summary.created).toBe(2);
    expect(summary.updated).toBe(0);
    expect(summary.failed).toBe(0);
    expect(mock.__getRecordCount()).toBe(2);
  });

  it("updates existing records on second export (idempotent)", async () => {
    await exportTasksToAirtable(mockTasks, client);
    const second = await exportTasksToAirtable(mockTasks, client);

    expect(second.created).toBe(0);
    expect(second.updated).toBe(2);
    expect(second.failed).toBe(0);
    expect(mock.__getRecordCount()).toBe(2);
  });

  it("continues when a single record fails permanently", async () => {
    const failingClient = {
      loadTaskIndex: vi.fn().mockResolvedValue(new Map()),
      createRecord: vi
        .fn()
        .mockRejectedValueOnce({ statusCode: 422, message: "Invalid field" })
        .mockResolvedValueOnce({ recordId: "rec_2" }),
      updateRecord: vi.fn(),
    };

    const summary = await exportTasksToAirtable(mockTasks, failingClient);

    expect(summary.failed).toBe(1);
    expect(summary.created).toBe(1);
    expect(summary.results).toHaveLength(2);
  });

  it("retries transient failures", async () => {
    const { withAirtableRetry } = await import("@/lib/airtable-errors");
    let attempts = 0;

    await expect(
      withAirtableRetry(async () => {
        attempts++;
        if (attempts < 2) {
          throw Object.assign(new Error("rate limited"), { statusCode: 429 });
        }
      }),
    ).resolves.toBeUndefined();

    expect(attempts).toBe(2);
  });
});

describe("POST /api/projects/:id/export/airtable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(prisma.project.findUnique).mockResolvedValue(mockProject as never);
    vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as never);

    const airtableMock = new AirtableMockClient();
    vi.mocked(createAirtableTableClient).mockReturnValue(
      new MockAirtableTableClient(airtableMock),
    );
  });

  it("returns 403 for viewers", async () => {
    vi.mocked(getProjectMembership).mockResolvedValue({ role: "viewer" });

    const res = await POST(new NextRequest("http://localhost/api/projects/proj_1/export/airtable", {
      method: "POST",
      headers: { Authorization: "Bearer token" },
    }), { params: Promise.resolve({ id: "proj_1" }) });

    expect(res.status).toBe(403);
    expect(createAirtableTableClient).not.toHaveBeenCalled();
  });

  it("exports tasks for members", async () => {
    vi.mocked(getProjectMembership).mockResolvedValue({ role: "member" });

    const res = await POST(new NextRequest("http://localhost/api/projects/proj_1/export/airtable", {
      method: "POST",
      headers: { Authorization: "Bearer token" },
    }), { params: Promise.resolve({ id: "proj_1" }) });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(2);
    expect(body.created + body.updated).toBe(2);
    expect(getAirtableConfigFromEnv).toHaveBeenCalled();
  });

  it("returns 400 when Airtable is not configured", async () => {
    vi.mocked(getProjectMembership).mockResolvedValue({ role: "admin" });
    vi.mocked(getAirtableConfigFromEnv).mockReturnValueOnce(null);

    const res = await POST(new NextRequest("http://localhost/api/projects/proj_1/export/airtable", {
      method: "POST",
      headers: { Authorization: "Bearer token" },
    }), { params: Promise.resolve({ id: "proj_1" }) });

    expect(res.status).toBe(400);
  });
});
