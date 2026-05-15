import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PATCH } from "@/app/api/tasks/[id]/route";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, getProjectMembership } from "@/lib/auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    task: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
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

const mockUser = { id: "user_viewer", email: "dev@example.com", name: "Dev" };
const mockTask = {
  id: "task_1",
  projectId: "proj_1",
  title: "Original",
  description: null,
  status: "todo" as const,
  assigneeId: null,
  createdById: "user_admin",
  position: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function patchRequest(taskId: string, body: object) {
  return new NextRequest(`http://localhost/api/tasks/${taskId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer token",
    },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/tasks/:id authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(prisma.task.findUnique).mockResolvedValue(mockTask);
  });

  it("returns 403 when user is not a project member", async () => {
    vi.mocked(getProjectMembership).mockResolvedValue(null);

    const res = await PATCH(patchRequest("task_1", { title: "Hacked" }), {
      params: Promise.resolve({ id: "task_1" }),
    });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "you are not a member of this project" });
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it("returns 403 when user is a viewer", async () => {
    vi.mocked(getProjectMembership).mockResolvedValue({ role: "viewer" });

    const res = await PATCH(patchRequest("task_1", { title: "Hacked" }), {
      params: Promise.resolve({ id: "task_1" }),
    });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "viewers cannot update tasks" });
    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it("allows update for admin or member", async () => {
    vi.mocked(getProjectMembership).mockResolvedValue({ role: "member" });
    vi.mocked(prisma.task.update).mockResolvedValue({
      ...mockTask,
      title: "Updated",
      assignee: null,
    });

    const res = await PATCH(patchRequest("task_1", { title: "Updated" }), {
      params: Promise.resolve({ id: "task_1" }),
    });

    expect(res.status).toBe(200);
    expect(prisma.task.update).toHaveBeenCalled();
  });
});
