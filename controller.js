/* Original Armor controller for battle.training. MIT licensed. */
(() => {
  const FP = 65536;
  const TURN = 4096;
  const UNREACHABLE = 2147483647;
  let world;
  let routes;
  let assignments;

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const angle = (dx, dy) => (Math.round(Math.atan2(dy, dx) * TURN / (2 * Math.PI)) + TURN) % TURN;
  const difference = (a, b) => ((b - a + 6144) % TURN) - 2048;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const cell = (x, y) => Math.floor(y / FP) * world.map.width + Math.floor(x / FP);
  const inside = (x, y) => x >= 0 && y >= 0 && x < world.map.width && y < world.map.height;
  const open = (x, y) => inside(x, y) && world.rules.terrainSpeed[world.map.terrain[y * world.map.width + x]] > 0;

  // A reverse breadth-first field is shared by all units assigned to a point.
  // Four-way expansion prevents diagonal routes through touching buildings.
  function buildRoute(goal) {
    const { width, height } = world.map;
    const field = new Int32Array(width * height).fill(UNREACHABLE);
    const queue = new Int32Array(field.length);
    let head = 0;
    let tail = 0;
    let nearest = -1;
    let nearestDistance = Infinity;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!open(x, y)) continue;
        const d = Math.hypot((x + 0.5) * FP - goal.x, (y + 0.5) * FP - goal.y);
        const i = y * width + x;
        if (d < nearestDistance) { nearest = i; nearestDistance = d; }
        if (d <= goal.radius * 0.55) { field[i] = 0; queue[tail++] = i; }
      }
    }
    if (!tail && nearest >= 0) { field[nearest] = 0; queue[tail++] = nearest; }
    while (head < tail) {
      const i = queue[head++];
      const x = i % width;
      const y = Math.floor(i / width);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!open(nx, ny)) continue;
        const n = ny * width + nx;
        if (field[n] !== UNREACHABLE) continue;
        field[n] = field[i] + 1;
        queue[tail++] = n;
      }
    }
    return field;
  }

  function assign(units) {
    const loads = routes.map(() => 0);
    assignments = new Map();
    // The two APCs establish distinct scoring positions before escorts choose.
    const ordered = [...units].sort((a, b) => Number(b.kind === "apc") - Number(a.kind === "apc") || a.id - b.id);
    for (const unit of ordered) {
      let best = -1;
      let score = Infinity;
      for (let i = 0; i < routes.length; i++) {
        const steps = routes[i][cell(unit.x, unit.y)];
        if (steps === undefined || steps === UNREACHABLE) continue;
        const weight = Math.max(1, world.objectives[i].weight);
        const candidate = steps / Math.sqrt(weight) + loads[i] * 45 / weight;
        if (candidate < score) { best = i; score = candidate; }
      }
      if (best >= 0) { assignments.set(unit.id, best); loads[best]++; }
    }
  }

  function clearGround(ax, ay, bx, by) {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (FP * 0.3)));
    for (let i = 0; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps;
      const y = ay + (by - ay) * i / steps;
      if (!open(Math.floor(x / FP), Math.floor(y / FP))) return false;
    }
    return true;
  }

  function waypoint(unit, route) {
    const width = world.map.width;
    let x = Math.floor(unit.x / FP);
    let y = Math.floor(unit.y / FP);
    let best = { x: (x + 0.5) * FP, y: (y + 0.5) * FP };
    // Skip straight, visible field segments to avoid zig-zag steering.
    for (let step = 0; step < 6; step++) {
      let nx = x;
      let ny = y;
      let value = route[y * width + x];
      if (!value || value === undefined || value === UNREACHABLE) break;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const xx = x + dx;
        const yy = y + dy;
        if (open(xx, yy) && route[yy * width + xx] < value) {
          value = route[yy * width + xx]; nx = xx; ny = yy;
        }
      }
      if (nx === x && ny === y) break;
      const next = { x: (nx + 0.5) * FP, y: (ny + 0.5) * FP };
      if (!clearGround(unit.x, unit.y, next.x, next.y)) break;
      best = next; x = nx; y = ny;
    }
    return best;
  }

  function navigate(unit, observation) {
    const index = assignments.get(unit.id);
    if (index === undefined) return { throttle: 0, steer: 0 };
    const route = routes[index];
    const goal = observation.objectives[index] || world.objectives[index];
    if (distance(unit, goal) <= goal.radius * 0.65) return { throttle: 0, steer: 0 };
    const next = waypoint(unit, route);
    if (distance(unit, next) < FP * 0.15) return { throttle: 0, steer: 0 };
    let heading = angle(next.x - unit.x, next.y - unit.y);
    const spec = world.rules.units[unit.kind];
    // Yield sideways to nearby allies instead of pushing a stationary escort.
    for (const ally of observation.units) {
      if (!ally.alive || ally.id === unit.id) continue;
      const separation = distance(unit, ally);
      const radius = spec.radius + world.rules.units[ally.kind].radius;
      if (separation < radius + FP * 0.7 && Math.abs(difference(heading, angle(ally.x - unit.x, ally.y - unit.y))) < 700) {
        const side = unit.id < ally.id ? 1 : -1;
        const detour = heading + side * 850;
        const dx = Math.cos(detour * 2 * Math.PI / TURN) * FP * 1.5;
        const dy = Math.sin(detour * 2 * Math.PI / TURN) * FP * 1.5;
        if (clearGround(unit.x, unit.y, unit.x + dx, unit.y + dy)) heading = (detour + TURN) % TURN;
      }
    }
    const error = difference(unit.heading, heading);
    const steer = Math.round(clamp(error / Math.max(1, spec.turnRate), -1, 1) * FP);
    const throttle = Math.abs(error) > 850 ? 0 : Math.abs(error) > 350 ? FP * 0.35 : FP;
    return { throttle: Math.round(throttle), steer };
  }

  function clearShot(unit, aim, allies, splash) {
    const dx = aim[0] - unit.x;
    const dy = aim[1] - unit.y;
    const length2 = dx * dx + dy * dy;
    if (!length2) return false;
    // Visible contacts can be shared by scouts; do not shoot through buildings.
    const samples = Math.max(1, Math.ceil(Math.sqrt(length2) / (FP * 0.5)));
    let forest = 0;
    let previous = -1;
    for (let i = 1; i < samples; i++) {
      const x = Math.floor((unit.x + dx * i / samples) / FP);
      const y = Math.floor((unit.y + dy * i / samples) / FP);
      if (!inside(x, y)) return false;
      const index = y * world.map.width + x;
      const terrain = world.map.terrain[index];
      if (terrain === 6 || terrain === 8) return false;
      if (index !== previous && terrain === 1 && ++forest >= (world.rules.forestStopsShellsAfter || 4)) return false;
      previous = index;
    }
    for (const ally of allies) {
      if (!ally.alive || ally.id === unit.id) continue;
      const t = ((ally.x - unit.x) * dx + (ally.y - unit.y) * dy) / length2;
      const radius = world.rules.units[ally.kind].radius;
      if (t > 0 && t < 1 && Math.hypot(ally.x - unit.x - t * dx, ally.y - unit.y - t * dy) < radius + FP * 0.15) return false;
      if (splash && Math.hypot(ally.x - aim[0], ally.y - aim[1]) <= splash + radius) return false;
    }
    return true;
  }

  function combat(unit, observation, order) {
    const gun = world.rules.units[unit.kind].gun;
    if (!gun || unit.ammo === 0) return;
    let selected;
    let best = -Infinity;
    for (const target of observation.contacts) {
      if (gun.antiAir === false && world.rules.units[target.kind]?.air) continue;
      const range = distance(unit, target);
      if (range < (gun.minRange || 0) || range > gun.maxRange * 0.96) continue;
      const flight = gun.shellSpeed > 0 ? range / gun.shellSpeed : 0;
      const travel = (target.speed || 0) * flight;
      const radians = target.heading * 2 * Math.PI / TURN;
      const aim = [Math.round(target.x + Math.cos(radians) * travel), Math.round(target.y + Math.sin(radians) * travel)];
      if (Math.hypot(aim[0] - unit.x, aim[1] - unit.y) > gun.maxRange) continue;
      if (!clearShot(unit, aim, observation.units, gun.splash || 0)) continue;
      const priority = (1 - (target.hpFrac ?? FP) / FP) * 20 + (target.kind === "apc" ? 8 : 0) - range / FP;
      if (priority > best) { best = priority; selected = { target, aim }; }
    }
    if (!selected) return;
    order.aimAt = selected.aim;
    // MBTs fire steadily from range; APCs and scouts continue their capture run.
    if (unit.kind === "mbt") order.throttle = 0;
    const desired = angle(selected.aim[0] - unit.x, selected.aim[1] - unit.y);
    // The engine turns the hull/turret before firing. Pair a boolean trigger
    // with aimAt instead of revalidating the pre-movement aim angle. S3's
    // exact ballistics uses aimAt for the direct shot's elevation too.
    if (unit.reload === 0 && Math.abs(difference(unit.turret, desired)) <= gun.aimTolerance) order.fire = true;
  }

  globalThis.controller = {
    draft(h) {
      const preferred = ["apc", "apc", "mbt", "scout"];
      const cost = preferred.reduce((sum, kind) => sum + (h.draft.costs[kind] ?? Infinity), 0);
      if (preferred.length >= h.draft.min && preferred.length <= h.draft.max && cost <= h.draft.budget && preferred.every(kind => h.draft.roster.includes(kind))) return preferred;
      return [...h.draft.default];
    },
    hello(h) {
      world = h;
      routes = h.objectives.map(buildRoute);
      assign(h.units);
    },
    tick(observation) {
      if (!observation.canMove) return { units: [] };
      const orders = [];
      for (const unit of observation.units) {
        if (!unit.alive) continue;
        const order = { id: unit.id, ...navigate(unit, observation) };
        combat(unit, observation, order);
        orders.push(order);
      }
      return { units: orders };
    },
  };
})();
