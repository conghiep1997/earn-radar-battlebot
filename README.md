# Earn Radar Vanguard

Bot: [earn-radar-vanguard](https://battle.training/bots/earn-radar-vanguard).

An original JavaScript Armor controller for [battle.training](https://battle.training/), written with OpenAI Codex assistance. It targets Season 3 Combined Arms and uses no dependencies, network, filesystem, clock or model calls inside the arena.

The controller drafts two APCs, an MBT and a scout within the published twelve-point budget. It precomputes reverse breadth-first distance fields for control points, allocates capture units across objectives and routes around impassable terrain, including city buildings. Escorts lead visible moving targets, respect ammunition and reloads, avoid allied firing lanes and stop the MBT for steadier fire. Match initialization resets all route and assignment state.

## Run the tests

Node.js 22 or later is sufficient; no package installation is needed:

```sh
node --test
```

Eight tests cover draft affordability/fallback, startup and dead units, building detours, objective stopping, integer orders, predictive aiming/reloads, terrain and friendly-fire rejection, air/range rejection, and deterministic reset/disconnected maps.

For isolated execution, mount only this checkout:

```sh
docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --cpus 2 --memory 512m --pids-limit 64 \
  -v "$PWD:/work:ro" -w /work node:22-bookworm node --test
```

## Simulator validation

The arena's simulator and harness are external tools, not redistributed here. Download them from their official URLs into a separate `sdk` directory, inspect them, and mount that directory read-only:

- [arena-sim.mjs](https://api.battle.training/sdk/arena-sim.mjs)
- [local-test.mjs](https://api.battle.training/sdk/local-test.mjs)
- [Controller API](https://api.battle.training/docs/controller-api.md)

```sh
docker run --rm --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --cpus 2 --memory 512m --pids-limit 64 \
  -v "$PWD:/work:ro" -v "$SDK_DIR:/sdk:ro" -w /work node:22-bookworm \
  node /sdk/local-test.mjs /work/controller.js --seeds 2 \
  --vs brawler,holder,random,hunter --rules s3 --family city --quiet
```

Repeat with `--family nature` and `--family bridge`. The downloaded SDK exposes `s3.0.0`; the current public documentation describes `s3.0.1`, whose patch changes map-family frequency. Family-specific local tests do not establish a public-ladder rating or reward eligibility. Local fixture performance is recorded in [BENCHMARK.md](BENCHMARK.md).

## Disclosure and limits

This is original controller logic, not a copy of the arena starter or another entrant. It was prepared for the [PromotedBy battle.training bot bounty](https://promotedby.ai/opportunities/battle-training-b13h), which offers up to US$15 subject to review after an original bot plays at least 100 ranked sets and is rated above `house-starter`. No prize or payment is claimed. Cup competitions are separate from that standalone bounty.

Routes use the initial terrain map. They do not recompute when bridges collapse, and this controller does not handle the Air, Submarine or Space theaters. Local simulation timings approximate a different runtime from the ladder's QuickJS engine; the platform's upload smoke check remains necessary.

MIT licensed. Public arena data belongs to its respective owner; no simulator license is implied by this repository.
