import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/tasks/[id]/comments/route";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, getProjectMembership } from "@/lib/auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    task: { findUnique: vi.fn() },
    comment: {
      findMany: vi.fn(),
      create: vi.fn(),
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

const mockUser = { id: "user_1", email: "dev@example.com", name: "Dev" };
const mockTask = { id: "task_1", projectId: "proj_1" };
const mockComment = {
  id: "comment_1",
  taskId: "task_1",
  authorId: "user_1",
  body: "Looks good",
  createdAt: new Date("2026-01-01T12:00:00Z"),
  author: { id: "user_1", name: "Dev", email: "dev@example.com" },
};

function request(method: string, taskId: string, body?: object) {
  return new NextRequest(`http://localhost/api/tasks/${taskId}/comments`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer token",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("/api/tasks/:id/comments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(mockUser);
    vi.mocked(prisma.task.findUnique).mockResolvedValue(mockTask);
    vi.mocked(prisma.comment.findMany).mockResolvedValue([mockComment]);
    vi.mocked(prisma.comment.create).mockResolvedValue(mockComment);
  });

  describe("GET", () => {
    it("returns 403 when user is not a project member", async () => {
      vi.mocked(getProjectMembership).mockResolvedValue(null);

      const res = await GET(request("GET", "task_1"), {
        params: Promise.resolve({ id: "task_1" }),
      });

      expect(res.status).toBe(403);
      expect(prisma.comment.findMany).not.toHaveBeenCalled();
    });

    it("returns comments for viewers", async () => {
      vi.mocked(getProjectMembership).mockResolvedValue({ role: "viewer" });

      const res = await GET(request("GET", "task_1"), {
        params: Promise.resolve({ id: "task_1" }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.comments).toHaveLength(1);
      expect(prisma.comment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: { createdAt: "asc" } }),
      );
    });
  });

  describe("POST", () => {
    it("returns 403 when user is a viewer", async () => {
      vi.mocked(getProjectMembership).mockResolvedValue({ role: "viewer" });

      const res = await POST(request("POST", "task_1", { body: "hello" }), {
        params: Promise.resolve({ id: "task_1" }),
      });

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "viewers cannot post comments" });
      expect(prisma.comment.create).not.toHaveBeenCalled();
    });

    it("creates a comment for members", async () => {
      vi.mocked(getProjectMembership).mockResolvedValue({ role: "member" });

      const res = await POST(request("POST", "task_1", { body: "hello" }), {
        params: Promise.resolve({ id: "task_1" }),
      });

      expect(res.status).toBe(201);
      expect(prisma.comment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { taskId: "task_1", authorId: "user_1", body: "hello" },
        }),
      );
    });

    it("rejects empty body", async () => {
      vi.mocked(getProjectMembership).mockResolvedValue({ role: "member" });

      const res = await POST(request("POST", "task_1", { body: "" }), {
        params: Promise.resolve({ id: "task_1" }),
      });

      expect(res.status).toBe(400);
      expect(prisma.comment.create).not.toHaveBeenCalled();
    });
  });
});
