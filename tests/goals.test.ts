import { describe, expect, it } from "vitest";
import { api } from "./support/api";

const MISSING_ID = "6f1d3c1e-8a52-4c38-9c36-0d4f7c1b2a90";

async function createType(fields: Record<string, unknown>) {
  const response = await api.post("/api/types", fields);
  expect(response.status).toBe(201);
  return response.body.type;
}

async function addIssue(typeId: string, fields: Record<string, unknown>) {
  const response = await api.post(`/api/types/${typeId}/issues`, fields);
  expect(response.status).toBe(201);
  return response.body.issue;
}

async function addItem(issueId: string, fields: Record<string, unknown> = { grade: "VF" }) {
  const response = await api.post(`/api/issues/${issueId}/items`, fields);
  expect(response.status).toBe(201);
  return response.body.item;
}

async function editItem(itemId: string, edit: Record<string, unknown>) {
  const response = await api.patch(`/api/items/${itemId}`, edit);
  expect(response.status).toBe(200);
  return response.body.item;
}

async function changeStatus(itemId: string, change: Record<string, unknown>) {
  const response = await api.put(`/api/items/${itemId}/status`, change);
  expect(response.status).toBe(200);
}

async function createGoal(fields: Record<string, unknown>) {
  const response = await api.post("/api/goals", fields);
  expect(response.status).toBe(201);
  return response.body.goal;
}

async function addToGoal(goalId: string, addition: Record<string, unknown>) {
  const response = await api.post(`/api/goals/${goalId}/issues`, addition);
  expect(response.status).toBe(200);
  return response.body;
}

async function getGoal(goalId: string) {
  const response = await api.get(`/api/goals/${goalId}`);
  expect(response.status).toBe(200);
  return response.body;
}

/** The Goal's Gaps as `{ issueId: gap }`. */
async function gaps(goalId: string) {
  const { gaps } = await getGoal(goalId);
  return Object.fromEntries(gaps.map((gap: { issue: { id: string }; gap: string }) => [gap.issue.id, gap.gap]));
}

/** A made-up catalogue: a Testland Florin struck 1965–1968 (1966 in two mints) and one undated, and a Penny. */
async function catalogue() {
  const florin = await createType({ issuer: "Republic of Testland", title: "1 Florin", yearFrom: 1950, yearTo: 1970 });
  const florin1965 = await addIssue(florin.id, { year: 1965 });
  const florin1966 = await addIssue(florin.id, { year: 1966 });
  const florin1966T = await addIssue(florin.id, { year: 1966, mintMark: "T" });
  const florin1968 = await addIssue(florin.id, { year: 1968 });
  const florinUndated = await addIssue(florin.id, { yearFrom: 1953, yearTo: 1956 });
  const penny = await createType({ issuer: "Republic of Testland", title: "1 Penny" });
  const penny1967 = await addIssue(penny.id, { year: 1967 });
  return { florin, florin1965, florin1966, florin1966T, florin1968, florinUndated, penny, penny1967 };
}

const issueIds = (list: Array<{ issue: { id: string } }>) => list.map((entry) => entry.issue.id);

describe("Goals", () => {
  describe("creating, renaming and deleting", () => {
    it("creates a Goal with no Issues and no Minimum grade", async () => {
      const goal = await createGoal({ name: "  Testland florins  " });
      expect(goal).toEqual({
        id: expect.any(String),
        name: "Testland florins",
        minimumGrade: null,
        progress: { filled: 0, total: 0 },
      });
      expect(await getGoal(goal.id)).toEqual({ goal, issues: [], gaps: [] });
      expect((await api.get("/api/goals")).body.goals).toEqual([goal]);
    });

    it("creates a Goal with a Minimum grade", async () => {
      const goal = await createGoal({ name: "Florins in EF", minimumGrade: "EF" });
      expect(goal.minimumGrade).toBe("EF");
    });

    it("lists Goals by name, each with its progress", async () => {
      const { florin1965, florin1966 } = await catalogue();
      const pennies = await createGoal({ name: "pennies" });
      const florins = await createGoal({ name: "Florins" });
      await addToGoal(florins.id, { issueId: florin1965.id });
      await addToGoal(florins.id, { issueId: florin1966.id });
      await addItem(florin1965.id);

      const { goals } = (await api.get("/api/goals")).body;
      expect(goals.map((goal: { name: string }) => goal.name)).toEqual(["Florins", "pennies"]);
      expect(goals[0].progress).toEqual({ filled: 1, total: 2 });
      expect(goals[1].id).toBe(pennies.id);
    });

    it("refuses a Goal with no name, a name too long, or an unknown Minimum grade", async () => {
      expect((await api.post("/api/goals", {})).status).toBe(400);
      expect((await api.post("/api/goals", { name: "   " })).body).toEqual({ error: "A Goal needs a name" });
      expect((await api.post("/api/goals", { name: "x".repeat(101) })).status).toBe(400);
      expect((await api.post("/api/goals", { name: "Florins", minimumGrade: "XF" })).status).toBe(400);
      expect((await api.raw("POST", "/api/goals", "{")).status).toBe(400);
      expect((await api.get("/api/goals")).body.goals).toEqual([]);
    });

    it("refuses a second Goal with the same name, ignoring case", async () => {
      await createGoal({ name: "Florins" });
      const response = await api.post("/api/goals", { name: "FLORINS" });
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: 'There is already a Goal called "FLORINS"' });
    });

    it("renames a Goal and keeps its Issues", async () => {
      const { florin1965 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { issueId: florin1965.id });

      const response = await api.patch(`/api/goals/${goal.id}`, { name: "Testland florins" });

      expect(response.status).toBe(200);
      expect(response.body.goal).toMatchObject({ id: goal.id, name: "Testland florins", progress: { total: 1 } });
      expect(issueIds((await getGoal(goal.id)).issues)).toEqual([florin1965.id]);
    });

    it("refuses to rename a Goal to another Goal's name, or to nothing", async () => {
      await createGoal({ name: "Florins" });
      const pennies = await createGoal({ name: "Pennies" });
      expect((await api.patch(`/api/goals/${pennies.id}`, { name: "florins" })).status).toBe(409);
      expect((await api.patch(`/api/goals/${pennies.id}`, { name: "" })).status).toBe(400);
      expect((await getGoal(pennies.id)).goal.name).toBe("Pennies");
    });

    it("deletes a Goal without touching Issues, Items or other Goals", async () => {
      const { florin, florin1965 } = await catalogue();
      const item = await addItem(florin1965.id, { grade: "EF" });
      const doomed = await createGoal({ name: "Florins" });
      const kept = await createGoal({ name: "Everything" });
      await addToGoal(doomed.id, { typeId: florin.id });
      await addToGoal(kept.id, { issueId: florin1965.id });

      expect((await api.delete(`/api/goals/${doomed.id}`)).status).toBe(204);

      expect((await api.get(`/api/goals/${doomed.id}`)).status).toBe(404);
      expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual(item);
      expect((await api.get("/api/items")).body.items).toEqual([item]);
      expect((await api.get(`/api/types/${florin.id}`)).body.issues).toHaveLength(5);
      expect((await getGoal(kept.id)).goal.progress).toEqual({ filled: 1, total: 1 });
    });

    it("answers 404 for a Goal that doesn't exist", async () => {
      for (const id of [MISSING_ID, "not-a-uuid"]) {
        expect((await api.get(`/api/goals/${id}`)).status).toBe(404);
        expect((await api.patch(`/api/goals/${id}`, { name: "Florins" })).status).toBe(404);
        expect((await api.delete(`/api/goals/${id}`)).status).toBe(404);
        expect((await api.post(`/api/goals/${id}/issues`, { issueId: MISSING_ID })).status).toBe(404);
        expect((await api.delete(`/api/goals/${id}/issues/${MISSING_ID}`)).status).toBe(404);
      }
    });
  });

  describe("Issues in a Goal", () => {
    it("adds all Issues of a Type, as a catalogue orders them", async () => {
      const { florin, florin1965, florin1966, florin1966T, florin1968, florinUndated } = await catalogue();
      const goal = await createGoal({ name: "Florins" });

      const body = await addToGoal(goal.id, { typeId: florin.id });

      expect(body.added).toBe(5);
      expect(issueIds(body.issues)).toEqual([
        florinUndated.id,
        florin1965.id,
        florin1966.id,
        florin1966T.id,
        florin1968.id,
      ]);
      expect(body.issues[1]).toEqual({
        issue: {
          id: florin1965.id,
          dated: true,
          year: 1965,
          yearFrom: null,
          yearTo: null,
          mintMark: null,
          type: { id: florin.id, issuer: "Republic of Testland", title: "1 Florin", denomination: null },
        },
        bestGrade: null,
        gap: "missing",
      });
      expect(body.goal.progress).toEqual({ filled: 0, total: 5 });
    });

    it("adds only the Issues of a Type within a year range, including its ends", async () => {
      const { florin, florin1966, florin1966T, florin1968 } = await catalogue();
      const goal = await createGoal({ name: "Late florins" });

      const body = await addToGoal(goal.id, { typeId: florin.id, yearFrom: 1966, yearTo: 1968 });

      expect(body.added).toBe(3);
      expect(issueIds(body.issues)).toEqual([florin1966.id, florin1966T.id, florin1968.id]);
    });

    it("keeps an undated Issue only when its whole year range is within the range", async () => {
      const { florin, florinUndated } = await catalogue();
      const inside = await createGoal({ name: "Inside" });
      const overlapping = await createGoal({ name: "Overlapping" });

      await addToGoal(inside.id, { typeId: florin.id, yearFrom: 1953, yearTo: 1956 });
      await addToGoal(overlapping.id, { typeId: florin.id, yearFrom: 1955, yearTo: 1966 });

      expect(issueIds((await getGoal(inside.id)).issues)).toEqual([florinUndated.id]);
      expect(issueIds((await getGoal(overlapping.id)).issues)).not.toContain(florinUndated.id);
    });

    it("takes a year range open at either end", async () => {
      const { florin, florin1965, florin1966, florin1966T, florin1968, florinUndated } = await catalogue();
      const from = await createGoal({ name: "From 1966" });
      const to = await createGoal({ name: "Up to 1965" });

      await addToGoal(from.id, { typeId: florin.id, yearFrom: 1966 });
      await addToGoal(to.id, { typeId: florin.id, yearTo: 1965, yearFrom: null });

      expect(issueIds((await getGoal(from.id)).issues)).toEqual([florin1966.id, florin1966T.id, florin1968.id]);
      expect(issueIds((await getGoal(to.id)).issues)).toEqual([florinUndated.id, florin1965.id]);
    });

    it("adds single Issues, and adding one twice changes nothing", async () => {
      const { florin1968, penny1967 } = await catalogue();
      const goal = await createGoal({ name: "Favourites" });

      expect((await addToGoal(goal.id, { issueId: penny1967.id })).added).toBe(1);
      expect((await addToGoal(goal.id, { issueId: florin1968.id })).added).toBe(1);
      const again = await addToGoal(goal.id, { issueId: florin1968.id });

      expect(again.added).toBe(0);
      expect(issueIds(again.issues)).toEqual([florin1968.id, penny1967.id]);
    });

    it("adds a Type's Issues alongside those already in the Goal", async () => {
      const { florin, florin1968 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { issueId: florin1968.id });

      expect((await addToGoal(goal.id, { typeId: florin.id })).added).toBe(4);
      expect((await getGoal(goal.id)).goal.progress.total).toBe(5);
    });

    it("removes a single Issue, leaving the Issue and its Items alone", async () => {
      const { florin, florin1966 } = await catalogue();
      const item = await addItem(florin1966.id);
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { typeId: florin.id });

      expect((await api.delete(`/api/goals/${goal.id}/issues/${florin1966.id}`)).status).toBe(204);

      const { issues, goal: after } = await getGoal(goal.id);
      expect(issueIds(issues)).not.toContain(florin1966.id);
      expect(after.progress).toEqual({ filled: 0, total: 4 });
      expect((await api.get(`/api/issues/${florin1966.id}`)).status).toBe(200);
      expect((await api.get(`/api/items/${item.id}`)).body.item).toEqual(item);
    });

    it("answers 404 when removing an Issue that isn't in the Goal", async () => {
      const { florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      const response = await api.delete(`/api/goals/${goal.id}/issues/${florin1966.id}`);
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: "That Issue isn't in this Goal" });
    });

    it("refuses an Issue or Type that doesn't exist, or a muddled request", async () => {
      const { florin, florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });

      const refusals = [
        [{ issueId: MISSING_ID }, "That Issue doesn't exist"],
        [{ typeId: MISSING_ID }, "That Type doesn't exist"],
        [{ issueId: "nope" }, "That Issue doesn't exist"],
        [{}, "Add either one Issue (issueId) or the Issues of a Type (typeId)"],
        [{ issueId: florin1966.id, typeId: florin.id }, "Add either one Issue (issueId) or the Issues of a Type (typeId)"],
        [{ issueId: florin1966.id, yearFrom: 1960 }, "A year range only applies when adding the Issues of a Type"],
        [{ typeId: florin.id, yearFrom: 1968, yearTo: 1965 }, "The year range can't end before it starts"],
        [{ typeId: florin.id, yearFrom: 1965.5 }, "A year must be a whole number"],
      ] as const;
      for (const [body, error] of refusals) {
        const response = await api.post(`/api/goals/${goal.id}/issues`, body);
        expect(response, JSON.stringify(body)).toEqual({ status: 400, body: { error } });
      }
      expect((await getGoal(goal.id)).issues).toEqual([]);
    });

    it("lets an Issue belong to several Goals", async () => {
      const { florin, florin1966 } = await catalogue();
      const all = await createGoal({ name: "All florins" });
      const sixties = await createGoal({ name: "Sixties", minimumGrade: "EF" });
      await addToGoal(all.id, { typeId: florin.id });
      await addToGoal(sixties.id, { issueId: florin1966.id });
      await addItem(florin1966.id, { grade: "VF" });

      expect((await gaps(all.id))[florin1966.id]).toBeUndefined();
      expect(await gaps(sixties.id)).toEqual({ [florin1966.id]: "below_minimum_grade" });

      // Taking it out of one Goal leaves it in the other.
      await api.delete(`/api/goals/${sixties.id}/issues/${florin1966.id}`);
      expect(issueIds((await getGoal(all.id)).issues)).toContain(florin1966.id);
    });

    it("drops an Issue from its Goals when the Issue is deleted", async () => {
      const { florin, florin1968 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { typeId: florin.id });

      expect((await api.delete(`/api/issues/${florin1968.id}`)).status).toBe(204);

      const { issues, goal: after } = await getGoal(goal.id);
      expect(issueIds(issues)).not.toContain(florin1968.id);
      expect(after.progress.total).toBe(4);
    });
  });

  describe("Minimum grade", () => {
    it("sets and clears a Goal's Minimum grade", async () => {
      const { florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { issueId: florin1966.id });
      await addItem(florin1966.id, { grade: "F" });

      const set = await api.patch(`/api/goals/${goal.id}`, { minimumGrade: "VF" });
      expect(set.status).toBe(200);
      expect(set.body.goal).toMatchObject({ name: "Florins", minimumGrade: "VF", progress: { filled: 0, total: 1 } });
      expect(await gaps(goal.id)).toEqual({ [florin1966.id]: "below_minimum_grade" });

      const cleared = await api.patch(`/api/goals/${goal.id}`, { minimumGrade: null });
      expect(cleared.body.goal).toMatchObject({ minimumGrade: null, progress: { filled: 1, total: 1 } });
      expect(await gaps(goal.id)).toEqual({});
    });

    it("leaves the Minimum grade alone on a rename", async () => {
      const goal = await createGoal({ name: "Florins", minimumGrade: "AU" });
      const renamed = await api.patch(`/api/goals/${goal.id}`, { name: "Florins in AU" });
      expect(renamed.body.goal.minimumGrade).toBe("AU");
    });

    it("refuses a Grade that isn't on the scale", async () => {
      const goal = await createGoal({ name: "Florins" });
      const response = await api.patch(`/api/goals/${goal.id}`, { minimumGrade: "MS65" });
      expect(response).toEqual({ status: 400, body: { error: "A Minimum grade is one of G, VG, F, VF, EF, AU, UNC" } });
    });
  });

  describe("Gaps", () => {
    it("marks an Issue with no Item missing, and lists only Gaps", async () => {
      const { florin, florin1965, florin1966, florin1966T, florin1968, florinUndated } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { typeId: florin.id });
      await addItem(florin1966.id, { grade: "G" });

      const body = await getGoal(goal.id);

      expect(body.goal.progress).toEqual({ filled: 1, total: 5 });
      expect(issueIds(body.gaps)).toEqual([florinUndated.id, florin1965.id, florin1966T.id, florin1968.id]);
      expect(body.gaps.every((gap: { gap: string; bestGrade: null }) => gap.gap === "missing" && gap.bestGrade === null)).toBe(true);
      expect(body.issues.find((entry: { issue: { id: string } }) => entry.issue.id === florin1966.id)).toMatchObject({
        gap: null,
        bestGrade: "G",
      });
    });

    it("with no Minimum grade, any Owned Item fills an Issue, whatever its Grade or Finish", async () => {
      const { florin1965, florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { issueId: florin1965.id });
      await addToGoal(goal.id, { issueId: florin1966.id });
      await addItem(florin1965.id, { grade: "G" });
      await addItem(florin1966.id, { grade: "UNC", finish: "proof" });

      expect(await gaps(goal.id)).toEqual({});
      expect((await getGoal(goal.id)).goal.progress).toEqual({ filled: 2, total: 2 });
    });

    it.each([
      ["G", "VG", "below_minimum_grade"],
      ["F", "VF", "below_minimum_grade"],
      ["EF", "AU", "below_minimum_grade"],
      ["AU", "UNC", "below_minimum_grade"],
      ["VF", "VF", null],
      ["UNC", "UNC", null],
      ["G", "G", null],
      ["EF", "VF", null],
      ["UNC", "G", null],
    ])("an Item in %s, with a Minimum grade of %s, leaves the Issue's Gap as %s", async (grade, minimum, gap) => {
      const { florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins", minimumGrade: minimum });
      await addToGoal(goal.id, { issueId: florin1966.id });
      await addItem(florin1966.id, { grade });

      const body = await getGoal(goal.id);

      expect(body.issues).toEqual([expect.objectContaining({ bestGrade: grade, gap })]);
      expect(body.goal.progress).toEqual({ filled: gap === null ? 1 : 0, total: 1 });
      expect(body.gaps).toEqual(gap === null ? [] : [expect.objectContaining({ gap, bestGrade: grade })]);
    });

    it("tells an Issue missing from one owned only below the Minimum grade", async () => {
      const { florin1965, florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins", minimumGrade: "EF" });
      await addToGoal(goal.id, { issueId: florin1965.id });
      await addToGoal(goal.id, { issueId: florin1966.id });
      await addItem(florin1966.id, { grade: "VF" });
      await addItem(florin1966.id, { grade: "F" });

      const { gaps: list } = await getGoal(goal.id);

      expect(list).toEqual([
        expect.objectContaining({ issue: expect.objectContaining({ id: florin1965.id }), gap: "missing", bestGrade: null }),
        expect.objectContaining({
          issue: expect.objectContaining({ id: florin1966.id }),
          gap: "below_minimum_grade",
          bestGrade: "VF",
        }),
      ]);
    });

    it("one Item at the Minimum grade fills the Issue, even among Items below it", async () => {
      const { florin1966 } = await catalogue();
      const goal = await createGoal({ name: "Florins", minimumGrade: "EF" });
      await addToGoal(goal.id, { issueId: florin1966.id });
      await addItem(florin1966.id, { grade: "F" });
      await addItem(florin1966.id, { grade: "EF" });
      await addItem(florin1966.id, { grade: "VG" });

      expect((await getGoal(goal.id)).issues).toEqual([expect.objectContaining({ gap: null, bestGrade: "EF" })]);
    });

    it("counts an Item only for its own Issue, not another mint mark or year of the Type", async () => {
      const { florin1966, florin1966T, florin1968 } = await catalogue();
      const goal = await createGoal({ name: "Florins" });
      await addToGoal(goal.id, { issueId: florin1966T.id });
      await addToGoal(goal.id, { issueId: florin1968.id });
      await addItem(florin1966.id, { grade: "UNC" });

      expect(await gaps(goal.id)).toEqual({ [florin1966T.id]: "missing", [florin1968.id]: "missing" });
    });
  });

  describe("Gaps follow the Items", () => {
    async function oneIssueGoal(minimumGrade: string | null = "EF") {
      const fixture = await catalogue();
      const goal = await createGoal({ name: "Florins", minimumGrade });
      await addToGoal(goal.id, { issueId: fixture.florin1966.id });
      return { ...fixture, goal };
    }

    it("fills a Gap when an Item is added", async () => {
      const { goal, florin1966 } = await oneIssueGoal();
      expect(await gaps(goal.id)).toEqual({ [florin1966.id]: "missing" });

      await addItem(florin1966.id, { grade: "EF" });

      expect(await gaps(goal.id)).toEqual({});
    });

    it("opens and fills a Gap as an Item is regraded", async () => {
      const { goal, florin1966 } = await oneIssueGoal();
      const item = await addItem(florin1966.id, { grade: "EF" });

      await editItem(item.id, { grade: "VF" });
      expect(await gaps(goal.id)).toEqual({ [florin1966.id]: "below_minimum_grade" });

      await editItem(item.id, { grade: "AU" });
      expect(await gaps(goal.id)).toEqual({});
    });

    it("moves the filled place with an Item moved to another Issue", async () => {
      const { goal, florin1966, florin1968 } = await oneIssueGoal();
      await addToGoal(goal.id, { issueId: florin1968.id });
      const item = await addItem(florin1966.id, { grade: "UNC" });
      expect(await gaps(goal.id)).toEqual({ [florin1968.id]: "missing" });

      await editItem(item.id, { issueId: florin1968.id });

      expect(await gaps(goal.id)).toEqual({ [florin1966.id]: "missing" });
    });

    it.each(["sold", "swapped", "lost"])("reopens a Gap when the only qualifying Item is %s", async (status) => {
      const { goal, florin1966 } = await oneIssueGoal();
      const item = await addItem(florin1966.id, { grade: "UNC" });
      expect(await gaps(goal.id)).toEqual({});

      await changeStatus(item.id, { status, date: "2025-03-14" });

      expect(await gaps(goal.id)).toEqual({ [florin1966.id]: "missing" });
      expect((await getGoal(goal.id)).goal.progress).toEqual({ filled: 0, total: 1 });
    });

    it("falls back to the next best Owned Item when the best one leaves", async () => {
      const { goal, florin1966 } = await oneIssueGoal();
      const best = await addItem(florin1966.id, { grade: "UNC" });
      await addItem(florin1966.id, { grade: "VF" });

      await changeStatus(best.id, { status: "sold", date: "2025-03-14" });

      expect((await getGoal(goal.id)).gaps).toEqual([
        expect.objectContaining({ gap: "below_minimum_grade", bestGrade: "VF" }),
      ]);
    });

    it("fills the Gap again when an Item is set back to Owned", async () => {
      const { goal, florin1966 } = await oneIssueGoal();
      const item = await addItem(florin1966.id, { grade: "UNC" });
      await changeStatus(item.id, { status: "lost", date: "2025-03-14" });

      await changeStatus(item.id, { status: "owned" });

      expect(await gaps(goal.id)).toEqual({});
    });

    it("reopens a Gap when its Item is deleted", async () => {
      const { goal, florin1966 } = await oneIssueGoal(null);
      const item = await addItem(florin1966.id, { grade: "G" });
      expect(await gaps(goal.id)).toEqual({});

      expect((await api.delete(`/api/items/${item.id}`)).status).toBe(204);

      expect(await gaps(goal.id)).toEqual({ [florin1966.id]: "missing" });
    });
  });
});
