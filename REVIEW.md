# TaskBoard Code Review

Issues are ordered by business impact (data exposure and unauthorized changes first).

---

## 1. Any authenticated user can update any task (missing authorization on PATCH)

| Field | Value |
|-------|--------|
| **File** | `src/app/api/tasks/[id]/route.ts` |
| **Lines** | 16–37 (`PATCH` handler) |
| **Category** | Security |
| **Severity** | Critical |

**Description:** The `PATCH /api/tasks/:id` handler only checks that a valid JWT is present. It never verifies project membership or role, unlike `DELETE` in the same file (lines 49–53). A viewer, or a user with no access to the project, can change title, status, assignee, or position on any task if they know its ID—undermining the entire role model (admin / member / viewer).

**Recommended fix:** After loading the task, call `getProjectMembership(user.id, existing.projectId)`. Return `403` if not a member; return `403` if `!canEditTasks(membership.role)` (same rules as `DELETE` and task `POST`).

**Proof (`curl`):** See [Appendix — Issue #1](#appendix--issue-1-patch-without-authorization).

---

## 2. SQL injection in task search (`?q=`)

| Field | Value |
|-------|--------|
| **File** | `src/app/api/projects/[id]/tasks/route.ts` |
| **Lines** | 25–35 |
| **Category** | Security |
| **Severity** | High |

**Description:** When the `q` query parameter is set, the handler builds SQL with string interpolation and runs it via `prisma.$queryRawUnsafe`. An attacker can inject SQL through `q` (e.g. `' OR '1'='1`) while authenticated as any project member. This can leak or corrupt data beyond the intended project scope depending on the payload.

**Recommended fix:** Remove raw SQL. Use `prisma.task.findMany` with `OR` + `contains`/`mode: 'insensitive'`, or `Prisma.sql` with bound parameters—never concatenate user input into SQL strings.

---

## 3. User email is not unique at the database level

| Field | Value |
|-------|--------|
| **File** | `prisma/schema.prisma` |
| **Lines** | 23–36 (`User` model, `email` field) |
| **Category** | Data Integrity |
| **Severity** | Medium |

**Description:** `User.email` has no `@unique` constraint. Registration uses `findFirst` then `create`, which is vulnerable to a race: two concurrent sign-ups with the same email can both succeed. Login then uses `findFirst`, making behavior ambiguous (wrong account, inconsistent sessions).

**Recommended fix:** Add `@@unique([email])` on `User`, run a migration, and handle Prisma `P2002` on register with a clear “email already exists” response.

---

## 4. Project list over-fetches all tasks (performance)

| Field | Value |
|-------|--------|
| **File** | `src/app/api/projects/route.ts` |
| **Lines** | 10–30 |
| **Category** | Performance |
| **Severity** | Medium |

**Description:** `GET /api/projects` loads every task row for every project (`include: { project: { include: { tasks: true } } }`) only to compute `taskCount`. As projects grow toward the assignment’s ~1,000 tasks scale, this endpoint becomes slow and memory-heavy on every dashboard load.

**Recommended fix:** Use `_count: { select: { tasks: true } }` on the project relation, or a grouped count query, instead of loading full task records.

---

## Appendix — Issue #1: PATCH without authorization

**Setup** (requires `jq` or read JSON manually):

```bash
# 1) Meera: get a Q3 Launch task id
MEERA=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"meera@taskboard.dev","password":"password123"}')
MEERA_TOKEN=$(echo $MEERA | jq -r .token)

PROJECT=$(curl -s -H "Authorization: Bearer $MEERA_TOKEN" http://localhost:3000/api/projects \
  | jq -r '.projects[] | select(.name=="Q3 Launch") | .id')

TASK=$(curl -s -H "Authorization: Bearer $MEERA_TOKEN" "http://localhost:3000/api/projects/$PROJECT" \
  | jq -r '.project.tasks[0].id')

echo "TASK_ID=$TASK"

# 2) Dev (viewer on Q3 Launch) attempts to rename the task
DEV=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@example.com","password":"password123"}')
DEV_TOKEN=$(echo $DEV | jq -r .token)

curl -s -w "\nHTTP %{http_code}\n" -X PATCH "http://localhost:3000/api/tasks/$TASK" \
  -H "Authorization: Bearer $DEV_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"UNAUTHORIZED EDIT BY VIEWER"}'
```

**Before fix (bug):** HTTP `200` and JSON body with `"title":"UNAUTHORIZED EDIT BY VIEWER"`.

**After fix:** HTTP `403` and body `{"error":"viewers cannot update tasks"}`.

**Non-member variant:** Log in as `lina@example.com` (Onboarding only) and run the same `PATCH` against a Q3 Launch task → before: `200`; after: `403` with `"you are not a member of this project"`.
