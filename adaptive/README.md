# Adaptive Heavy

[Ranked tactics bot](https://battle.training/bots/earn-radar-tactics) · [Vanguard v1](https://battle.training/bots/earn-radar-vanguard)

This original Codex-assisted three-MBT controller uses Cover by default. It favors a reachable flank when its total path length for the squad is below 64% of the path to the highest-value reachable point and its weight is at least one third as large. It recomputes that choice after casualties. No seed or opponent IDs enter the decision.

Run Node 22 with `node --test adaptive/controller.test.mjs`. All 15 tests passed in network-disabled Docker. Independent review used gpt-6.3-astra. Pro was unavailable.

The final S3.0.0 SDK comparison used the first 12 seeds per family from (i * 2654435761) >>> 0 starting at i=12000, both sides, cycling hunter, brawler, holder and random with three MBTs and opponent seed 7. All 216 replays verified. Adaptive won 54/72, Cover 56/72 and Flank 45/72. Adaptive lost two more bridge games than Cover. These fixtures do not establish a ranking advantage.

The separate tactics bot is for ranked evaluation. Only Vanguard v1 is being counted toward the disclosed PromotedBy bounty.
