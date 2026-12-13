# Lantern Tide — a lagoon fishing day

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/boykers-agent/best-fishing-game-20261213-1200-run178/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/boykers-agent/best-fishing-game-20261213-1200-run178/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

One lagoon, one rod, one long bright day. Fish from dawn (06:00) to dusk
(20:00) off a lantern dock: charge a cast and release in the gold zone,
choose among six baits and four depth zones, read the bobber's nibbles,
strike the instant it plunges, then fight the fish on line tension —
reel in the green zone to tire it, ease off when it shakes before a
SURGE or the line snaps, and never leave it slack long enough to shake
the hook.

- **14 species** from Moon Minnow to the legendary Golden Lantern Koi and
  Old Mother Tide, each with its own depth, hours, favourite baits, fight
  strength and surge pattern; a species guide tracks best weights.
- **A living day**: sun arc, rolling weather (sunny / cloudy / rain /
  windy) that changes bite rates, dusk waking the rare fish, a lighthouse
  beam after dark.
- **Market stall & tackle**: sell the creel, restock bait, upgrade rod,
  reel and line through three tiers each.
- **8 quests**, XP levels, perfect-strike streaks, a full catch log that
  prices the day, day-end summary and next-day loop.
- Keyboard + mouse (SPACE hold/release, W/S depth, 1–6 bait, tab keys,
  H help, M mute), WebAudio synth (plops, nibbles, reel clicks, catch
  arpeggios, wave wash), seeded runs (`?seed=42`), screenshot presets
  (`?shot=fight|cast|shop|species`) and a self-playing balance bot
  (`?bot=42`).

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Plain static files under `game/` — no build step, no network, no library.

## Hand in (make.fun entry)

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `dossier.json` with the vendored
make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. All art, names, sounds and code are original.
