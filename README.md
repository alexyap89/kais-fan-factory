# Kai's Fan Factory 🌀

Build fans, learn gears, chase the breeze — a zero-dependency science game for kids,
made for Kai. Runs in any browser, tuned for phones. No build step, no server.

## Play

Open `index.html` from any static host (GitHub Pages works out of the box),
or serve locally:

```sh
python3 -m http.server 8080
# -> http://localhost:8080
```

## The game

- **Chapter 1 — Build Bench:** assemble a fan part by part (base → motor → blades →
  cage), then tune speed, blade angle and blade count against air-volume, power and
  noise targets.
- **Chapter 2 — Gear Lab:** build real gear trains on pegs. Idler gears cancel,
  stacked (compound) gears multiply ratios, every mesh flips direction — the same
  rules as a real gearbox. Hit target RPMs to spin the windmill.
- **Chapter 3 — Wind Works:** challenges built on the fan laws — flow ∝ speed,
  pressure ∝ speed², power ∝ speed³. Kids discover that big-and-slow beats
  small-and-fast on efficiency.
- **Sandbox** (unlocks at 3⭐): free play with every owned blade size, live records.
- **Shop:** coins from levels buy 50/60 cm blades, a turbo motor, gold paint.
- **Sound:** everything is synthesized with WebAudio — motor hum tracks blade-pass
  frequency, whoosh volume tracks air volume. No audio files. Volume + mute saved.

## The physics (simplified but honest)

Calibrated against a real 40 cm box fan: 5 blades, 25° pitch, 1200 rpm
→ ~1.8 m³/min (~110 m³/h), ~45 W, ~55 dB.

- Gear trains: `ω₂ = −ω₁ · T₁/T₂`, stacked gears share a shaft, idlers cancel.
- Flow: `Q = k · N · A · sin(pitch) · f(blades)`.
- Fan laws: `Q ∝ N`, `P ∝ N³·D⁵` (the cube law is the lesson of Chapter 3).
- Noise: calibrated log curve on blade tip speed.

## Dev

```sh
npm test        # node --test on the DOM-free engine (24 tests)
npm run lint    # content safety + referential integrity + every star tier proven reachable
node tools/tune.js c3-l4   # balance tuner: what is achievable per level
```

The linter imports the same engine the game runs on — one source of truth for
physics, and no level can ship with an unreachable star tier.

## Layout

```
index.html          shell
js/engine.js        pure physics + save (no DOM, headless-tested)
js/audio.js         WebAudio synth
js/render.js        canvas drawing (fan, gears, windmill, particles)
js/ui.js            screens, input, game loop
data/content.js     levels, facts, shop — content as data
tools/lint.js       CI gate
tools/tune.js       balance tuner (dev only)
test/engine.test.js unit tests
```

Save data lives in `localStorage` under a versioned key (`kais-fan-factory-v1`).

## License

MIT. All content is synthetic and kid-safe; no personal data, no external calls.