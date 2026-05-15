import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUser,
  unauthorized,
  forbidden,
  notFound,
  badRequest,
  getProjectMembership,
  canEditTasks,
} from "@/lib/auth";
import { createAirtableTableClient, getAirtableConfigFromEnv } from "@/lib/airtable-client";
import { exportTasksToAirtable } from "@/lib/export-to-airtable";
import type { ExportTaskInput } from "@/lib/airtable-types";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const user = await getCurrentUser(req);
  if (!user) return unauthorized();

  const { id: projectId } = await params;

  const membership = await getProjectMembership(user.id, projectId);
  if (!membership) return forbidden("you are not a member of this project");
  if (!canEditTasks(membership.role)) {
    return forbidden("viewers cannot export tasks");
  }

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) return notFound("project not found");

  const airtableConfig = getAirtableConfigFromEnv();
  if (!airtableConfig) {
    return badRequest(
      "Airtable is not configured. Set AIRTABLE_API_KEY and AIRTABLE_BASE_ID in the environment.",
    );
  }

  const tasks = await prisma.task.findMany({
    where: { projectId },
    include: {
      assignee: { select: { email: true } },
    },
    orderBy: [{ status: "asc" }, { position: "asc" }],
  });

  const exportTasks: ExportTaskInput[] = tasks.map((t) => ({
    id: t.id,
    projectId: t.projectId,
    title: t.title,
    description: t.description,
    status: t.status,
    position: t.position,
    assignee: t.assignee,
  }));

  const client = createAirtableTableClient(airtableConfig);
  const summary = await exportTasksToAirtable(exportTasks, client);

  return NextResponse.json({
    projectId,
    projectName: project.name,
    tableName: airtableConfig.tableName,
    ...summary,
  });
}
