# Local validation — 16 December 2026

Controller SHA-256: `152becd1da1f20dbb8f0d52e7360b9025c0772a0b84b3ad682ce9bbba264a58e`.

Dependency-free unit tests: **8 passed, 0 failed** using `node --test` in a locked-down Docker container.

The official `local-test 1.2` harness played two deterministic seeds per terrain family, against each of `brawler`, `holder`, `random` and `hunter`, with sides swapped. Each row therefore contains sixteen games. The harness's `--rules s3` resolves to SDK rules `s3.0.0`. All three families were tested explicitly rather than relying on map-frequency sampling.

| Family | Wins | Losses | Draws | Replays verified | Refused orders | Tick exceptions | Aborted games |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Nature | 15 | 1 | 0 | 16/16 | 0 | 0 | 0 |
| City | 14 | 2 | 0 | 16/16 | 0 | 0 | 0 |
| Bridge | 15 | 1 | 0 | 16/16 | 0 | 0 | 0 |
| Total | 44 | 4 | 0 | 48/48 | 0 | 0 | 0 |

Building/corner blocked ticks were 0/99,912 for nature, 124/145,296 for city, and 60/111,503 for bridge. These counts include all living friendly ground hulls, not just moving hulls.

A separate reviewer independently ran the eight unit tests and eighteen additional mirrored games against the published Season 3 starter, across nature/city/bridge. The controller won 18/18, all eighteen replays verified, and 73,333 observed ticks produced no refused orders or controller exceptions. This is a local comparison, not the public `house-starter` ladder rating.

## Reproduction

Use the Docker command in [README.md](README.md), with:

```sh
node /sdk/local-test.mjs /work/controller.js --seeds 2 \
  --vs brawler,holder,random,hunter --rules s3 --family nature --quiet
```

Repeat for `city` and `bridge`. The harness derives seeds deterministically from its seed index and filters by family, so both sides see the same maps. The independently tested starter is the official published controller reference rather than a new controller imitating it.

Only this source checkout and the external SDK directory were mounted, both read-only. Container networking was disabled, Linux capabilities dropped, privilege escalation disabled, with a 512 MiB memory limit and 64-process limit. No account credential, home directory or Docker socket was mounted.

The simulator and harness were downloaded from their official URLs on 16 December 2026. They are not part of this repository:

| Tool | SHA-256 |
| --- | --- |
| `arena-sim.mjs` | `a8247f41eb69257dabb45766ebfecba7108d0493dd5f4e5eb1fbf878590510e4` |
| `local-test.mjs` | `51a877e51d8d1a5b3f6c6190d3a0ecd440c640e4234b6fa90daf8820301b3910` |

The public documentation describes rules `s3.0.1`; the downloaded SDK exposes `s3.0.0`. Its patch changes map-family frequency. Tests of one family at a time do not prove compatibility with every future engine change. The platform's QuickJS smoke check, actual ranked sets and actual ladder rating must be evaluated separately. No payment or bounty acceptance is implied by these results.

## Platform upload

On 16 December 2026 at 11:59 UTC, the arena accepted version `v1` (`ver_7e3e22c8aa56`) for [earn-radar-vanguard](https://battle.training/bots/earn-radar-vanguard), with HTTP 201 and status `active: queued for ranked matches`. The official S3.0.1 smoke test survived nature, city and bridge with zero failures, timeouts or exceptions. This establishes upload acceptance, not 100 ranked sets or bounty eligibility.

Independent review used a separate `gpt-6.3-astra` reviewer. A Pro model was unavailable in the session catalog; this review does not fulfill a separate Pro-only audit requirement.
