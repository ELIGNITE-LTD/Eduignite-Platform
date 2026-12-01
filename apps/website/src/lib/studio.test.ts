import test from "node:test";
import assert from "node:assert/strict";
import { deletesIn, formatDuration, formatSize, groupByLevel, isActive, statusLabel, windowLabel } from "./studio";
import type { StudioTopic } from "./api/services/studio.service";

const topic = (slug: string, level: StudioTopic["level"], order: number): StudioTopic => ({
  id: order, slug, level, title_en: slug, title_fr: slug, outline: "", status: "planned", order,
});

test("topics are grouped by level, secondary first, in catalogue order", () => {
  const groups = groupByLevel([topic("p2", "primary", 120), topic("s2", "secondary", 20), topic("p1", "primary", 110), topic("s1", "secondary", 10)]);
  assert.deepEqual(groups.map((g) => g.level), ["secondary", "primary"]);
  assert.deepEqual(groups[0].topics.map((t) => t.slug), ["s1", "s2"]);
  assert.deepEqual(groups[1].topics.map((t) => t.slug), ["p1", "p2"]);
});

test("duration and size labels", () => {
  assert.equal(formatDuration(95), "1 min 35 s");
  assert.equal(formatDuration(3900), "1 h 05 min");
  assert.equal(formatDuration(null), "");
  assert.equal(formatSize(5 * 1024 ** 2), "5.0 MB");
});

test("deletion countdown", () => {
  assert.equal(deletesIn(3, false), "Deletes in 3 days");
  assert.equal(deletesIn(1, false), "Deletes in 1 day");
  assert.equal(deletesIn(2, true), "Supprime dans 2 jours");
  assert.equal(deletesIn(0, false), "Deletes today");
  assert.equal(deletesIn(null, false), "");
});

test("status helpers and the Cameroon night window", () => {
  assert.equal(isActive("recording"), true);
  assert.equal(isActive("ready"), false);
  assert.equal(statusLabel("queued", true), "En attente de cette nuit");
  for (const phase of ["studying", "recording", "editing"] as const) {
    assert.equal(statusLabel(phase, false), "Generating");
    assert.equal(statusLabel(phase, true), "Génération en cours");
  }
  assert.equal(windowLabel(22, 4), "23:00 - 05:00");
});
