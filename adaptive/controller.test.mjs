import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const FP = 65536;
const source = readFileSync(new URL("./controller.js", import.meta.url), "utf8");
const unit = (id, kind, x, y, extra = {}) => ({ id, kind, x: x * FP, y: y * FP, heading: 0, turret: 0, alive: true, ammo: -1, reload: 0, ...extra });
const point = (x, y, weight = 1) => ({ x: x * FP, y: y * FP, radius: 2 * FP, weight, owner: null, state: "empty" });

function fixture() {
  const specs = Object.fromEntries(["apc", "mbt", "scout"].map(kind => [kind, {
    radius: FP / 2, turnRate: 64,
    gun: { minRange: 0, maxRange: 20 * FP, shellSpeed: 2 * FP, aimTolerance: 102, splash: 0, antiAir: kind !== "mbt" },
  }]));
  specs.drone = { air: true, radius: FP / 2 };
  return {
    side: 0, map: { width: 20, height: 20, terrain: Array(400).fill(0) },
    rules: { terrainSpeed: [FP, FP / 2, 0, FP, 0, FP, 0, FP, 0], units: specs },
    draft: { costs: { apc: 3, mbt: 4, scout: 2 }, budget: 12, min: 3, max: 5, roster: ["apc", "mbt", "scout"], default: ["mbt", "scout", "scout"] },
    objectives: [point(16, 4), point(16, 16)],
    units: [unit(1, "apc", 2, 4), unit(2, "apc", 2, 16), unit(3, "mbt", 3, 10), unit(4, "scout", 4, 10)],
  };
}

function load(h = fixture()) {
  const context = {};
  runInNewContext(source, context, { timeout: 1000 });
  context.controller.hello(h);
  const tick = (changes = {}) => context.controller.tick({ tick: 50, canMove: true, units: h.units, contacts: [], objectives: h.objectives, ...changes });
  return { controller: context.controller, tick, h };
}

test("draft is legal, affordable and falls back when preferred roster is unavailable", () => {
  const { controller, h } = load();
  const draft = Array.from(controller.draft(h));
  assert.equal(draft.reduce((n, k) => n + h.draft.costs[k], 0), 12);
  assert.deepEqual(draft, ["mbt", "mbt", "mbt"]);
  h.draft.roster = ["scout", "apc"];
  assert.deepEqual(Array.from(controller.draft(h)), h.draft.default);
});

test("startup sends no fire or movement and dead units receive no order", () => {
  const { tick, h } = load();
  h.units[0].alive = false;
  const result = tick({ canMove: false, contacts: [{ id: 9, kind: "scout", x: 8 * FP, y: 4 * FP, speed: 0, heading: 0 }] });
  assert.equal(result.units.length, 0);
  const active = tick();
  assert.equal(active.units.length, 3);
  for (const order of active.units) {
    assert.notEqual(order.id, 1);
  }
});

test("routes go around impassable buildings instead of driving east into a wall", () => {
  const h = fixture();
  h.units = [unit(1, "apc", 5.5, 4.5)];
  h.objectives = [point(15.5, 4.5)];
  for (let y = 0; y < 12; y++) h.map.terrain[y * 20 + 6] = 8;
  const { tick } = load(h);
  const order = tick().units[0];
  assert.ok(order.steer > 0, "the route must head south to the opening");
  assert.equal(order.throttle, 0, "turn before approaching the building");
});

test("APCs stop inside objectives and every issued number is an integer", () => {
  const h = fixture();
  h.units = [unit(1, "apc", 16, 4)];
  const { tick } = load(h);
  const order = tick().units[0];
  assert.equal(order.throttle, 0);
  for (const value of Object.values(order)) assert.ok(Number.isInteger(value));
});

test("direct fire leads a moving contact and does not fire while reloading", () => {
  const h = fixture();
  h.units = [unit(1, "mbt", 2, 4)];
  const { tick } = load(h);
  const contacts = [{ id: 9, kind: "scout", x: 8 * FP, y: 4 * FP, heading: 0, speed: FP / 10, hpFrac: FP }];
  const first = tick({ contacts }).units[0];
  assert.ok(first.aimAt[0] > contacts[0].x);
  assert.equal(first.fire, true);
  assert.equal(first.throttle, 0);
  h.units[0].reload = 2;
  assert.equal(tick({ contacts }).units[0].fire, undefined);
});

test("buildings and friendly hulls suppress direct fire", () => {
  const h = fixture();
  h.units = [unit(1, "mbt", 2, 4), unit(2, "apc", 5, 4)];
  const contacts = [{ id: 9, kind: "scout", x: 8 * FP, y: 4 * FP, heading: 0, speed: 0 }];
  const { tick } = load(h);
  assert.equal(tick({ contacts }).units[0].fire, undefined);
  h.units[1].alive = false;
  assert.ok(tick({ contacts }).units[0].fire);
  h.map.terrain[4 * 20 + 6] = 8;
  assert.equal(tick({ contacts }).units[0].fire, undefined);
});

test("MBT skips airborne contacts and out-of-range targets", () => {
  const h = fixture();
  h.units = [unit(1, "mbt", 2, 4)];
  const { tick } = load(h);
  const drone = { id: 9, kind: "drone", x: 8 * FP, y: 4 * FP, heading: 0, speed: 0 };
  assert.equal(tick({ contacts: [drone] }).units[0].fire, undefined);
  assert.equal(tick({ contacts: [{ ...drone, kind: "scout", x: 30 * FP }] }).units[0].fire, undefined);
  const escaping = { ...drone, kind: "scout", x: 20 * FP, speed: FP };
  assert.equal(tick({ contacts: [escaping] }).units[0].fire, undefined);
});

test("hello resets all state and disconnected maps yield finite safe orders", () => {
  const { controller, h, tick } = load();
  const before = JSON.stringify(tick());
  controller.hello(h);
  assert.equal(JSON.stringify(tick()), before);
  for (let y = 0; y < 20; y++) h.map.terrain[y * 20 + 10] = 8;
  controller.hello(h);
  for (const order of tick().units) {
    assert.equal(order.throttle, 0);
    assert.equal(order.steer, 0);
  }
});

test("survivor takes the nearby objective after its assigned ally is lost", () => {
  const h = fixture();
  h.units = [unit(1, "apc", 16, 4), unit(2, "apc", 16, 16)];
  const { tick } = load(h);
  h.units[0].alive = false;
  h.units[1].y = 4 * FP;
  const [order] = tick().units;
  assert.equal(order.throttle, 0);
  assert.equal(order.steer, 0);
});

test("outnumbered tank reverses only with a clear exit and time to spare", () => {
  const h = fixture();
  h.rules.maxTicks = 1000;
  h.units = [unit(1, "mbt", 4, 4)];
  const { tick } = load(h);
  const contacts = [unit(8, "mbt", 9, 4), unit(9, "mbt", 10, 5)];
  assert.equal(tick({ contacts }).units[0].throttle, -FP);
  assert.equal(tick({ contacts: contacts.slice(0, 1) }).units[0].throttle, 0);
  assert.notEqual(tick({ contacts, tick: 800, score: [0, 100] }).units[0].throttle, -FP);
  h.map.terrain[4 * 20 + 3] = 8;
  assert.equal(tick({ contacts }).units[0].throttle, 0);
});

test("two tanks converge on a wounded shared target", () => {
  const h = fixture();
  h.units = [unit(1, "mbt", 2, 4), unit(2, "mbt", 2, 16)];
  const { tick } = load(h);
  const contacts = [unit(8, "scout", 6, 4), unit(9, "scout", 14, 10, {hpFrac: FP / 2})];
  for (const order of tick({ contacts }).units) assert.equal(order.aimAt[0], 14 * FP);
});

test("late deficit sends a spare defender while retaining the holder", () => {
  const h = fixture();
  h.rules.maxTicks = 1000;
  h.units = [unit(1, "scout", 16, 4)];
  h.objectives[0].owner = 0;
  const { tick } = load(h);
  assert.equal(tick({tick: 800, score: [50, 10]}).units[0].steer, 0);
  assert.equal(tick({tick: 800, score: [10, 50]}).units[0].steer, 0);
  h.units.push(unit(2, "scout", 16, 4));
  const orders = tick({tick: 840, score: [10, 50]}).units;
  assert.equal(orders[0].steer, 0);
  assert.notEqual(orders[1].steer, 0);
});

test("a reloading front tank disengages before its wingmen die", () => {
  const h = fixture();
  h.units = [unit(1,"mbt",4,4,{reload: 30}),unit(2,"mbt",4,10),unit(3,"mbt",4,16)];
  const { tick } = load(h);
  const contacts = [unit(7,"mbt",17,4),unit(8,"mbt",17,7)];
  assert.equal(tick({contacts}).units[0].throttle,-FP);
  h.units[0].reload = 0;
  assert.equal(tick({contacts}).units[0].throttle,0);
});

test("a shorter flank wins at 3:1 but the 4:1 objective holds priority after reset", () => {
  const h = fixture();
  h.units = [unit(1, "mbt", 4, 4)];
  h.objectives = [point(16, 4, 3), point(4, 12, 1)];
  const {controller, tick} = load(h);
  assert.equal(tick().units[0].throttle, 0);
  h.objectives[0].weight = 4;
  controller.hello(h);
  assert.equal(tick().units[0].throttle, FP);
});

test("a survivor already holding the main goal discards the spawn shortcut", () => {
  const h = fixture();
  h.units = [unit(1, "mbt", 4, 4), unit(2, "mbt", 4, 5)];
  h.objectives = [point(16, 4, 3), point(4, 12, 1)];
  const {tick} = load(h);
  h.units[0].x = 16 * FP;
  h.units[1].alive = false;
  h.objectives[0].owner = 0;
  assert.equal(tick().units[0].steer, 0);
});
