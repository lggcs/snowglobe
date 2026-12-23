# Snow Globe

A hand-built HTML5/WebGL snow globe. No libraries, no build step, no assets:
the glass, the pedestal, the snowfield and every figure are generated in code,
and each URL seed produces a different arrangement.

The cast is rolled per seed, not fixed. One to three hero pieces anchor the
scene, and the roll can land on a Christmas tree with a star, a snowman in a top
hat, a village church with a lit tower and a gold cross, a timber-framed cottage
with a wreath on the door, a nativity with a manger and a sheep, a reindeer with
a red nose, a cardinal on a snow-laden twig, or a dove carrying an olive sprig.
So a globe can be a lone tree, a lone snowman, one red bird on a branch, or a
full village. Around them it may roll wrapped gifts, villagers (one carrying a
lantern), any subset of rabbit, fox and robin, and four to seven small loose
trinkets: baubles, a bell, a candy stick, a pinecone, a gold star. Press **New
globe** to reroll the whole cast.

Everything stands in the snow rather than on it: each figure carries a drift
banked round its foot and a dusting on its upper surfaces, and most of the
flurry starts out already lying on the snowfield. The snowfield itself is
heaped into a deep drift against the glass, standing proud of the collar's lip
all the way round and tucking away under the wood at its outer edge, so at rest
the floor reads as filled right out to the rim instead of sinking into a
wooden trough.

## Run

```sh
python3 serve.py 8124      # then open http://<this-host>:8124/
```

`serve.py` is a plain static server (ES modules need http, not `file://`) and it
also accepts `POST /__log`, which the page uses to report that it booted and at
what frame rate.

The page also works directly from GitHub Pages or any other static host — the
whole thing is static files. Just push `main` to a GitHub repo and enable Pages
from the branch root (no build step, no Actions workflow).

## Controls

- **Camera / Stir** picks what a drag does. In **Camera** a drag orbits the
  view. In **Stir** a drag grabs the glass: the fluid under your finger is
  dragged along with it, so sweeping across the globe writes a vortex about
  the axis you swung around, and back-and-forth drags build up like shaking it
  by hand. The view leans with the hand and springs back, and a tap still
  shakes. The toggle only changes dragging, so **Shake** stays the one button
  that shakes in either mode.
- **Pinch / wheel** to zoom in either mode.
- **Shake** button, **tap the globe**, **Space**, or literally shake your phone
  (`devicemotion`, with an iOS permission prompt on first touch).
- **New globe** generates a fresh seed. The seed lives in `?seed=`, so a scene
  can be shared or reloaded: `?seed=frost-juniper-4821`.

## What the snow is doing

The interior is treated as a viscous fluid, not an animation:

- The globe is stirred into a **solid-body vortex** (`u = ω × r`) plus a
  divergence-soft turbulent field of three crossed sine waves. Both decay
  exponentially after a shake.
- Each flake is a point mass: **buoyant weight** (it is denser than the fluid),
  **Stokes drag** toward the local fluid velocity (`v' = k(u − v) − g`), its own
  flutter phase, and a speed limit imposed by drag. Drag scales with the flake's
  radius, so a coarse flake sinks about 1.2x faster than a fine one and the
  flurry sorts itself by size on the way down. Fall speed is 0.22–0.39
  globe-radii per second — slow, like glycerin.
- Flakes are drawn as camera-facing quads, stretched along their own
  screen-space velocity, so fast fluid smears them into streaks and still air
  leaves them round.
- Flakes **collide with the glass sphere** (reflect normal component, keep the
  tangential glide), settle on the **analytic snowfield** used to build the
  terrain mesh, and never clamp below the shell at the rim.
- **Loose props** (gifts, rabbit, fox, robin) are rigid bodies in the same field:
  a shake adds an impulse and spin, they tumble as quaternions, bounce off the
  glass and the snow, then come to rest. The heavy pieces (tree, stable,
  snowman, reindeer, villagers) are planted and only sway.

Fixed 90 Hz steps, at most four per frame, so the motion is the same on a fast
desktop and a phone.

## Layout

```
index.html        shell, HUD, buttons
style.css         page chrome, CSS flurry, responsive/motion-reduced rules
src/mathx.js      matrices, quaternions, easing
src/rng.js        seeded PRNG (mulberry32) + seed words
src/mesh.js       flat-shaded primitive builder (box, ellipsoid, cone, disc…)
src/assets.js     every object, the snowfield and the pedestal
src/scene.js      seeded arrangement with overlap avoidance
src/physics.js    vortex/turbulence + flake and prop integration
src/renderer.js   WebGL passes: background, shadows, meshes, sprites, glass
src/main.js       camera, input, fixed-step loop
test/             node:test suite over physics, layout and mesh invariants
```

## Verify

```sh
node --test test/sim.test.mjs
```

Fourteen tests: settling under gravity, containment during repeated shakes,
vortex decay, loose-prop tumbling and landing, bit-identical replay for a seed,
mesh finiteness and normals, base-on-snow placement, footprint separation,
full-density containment while stirred, a hand drag writing torque into the
fluid, coarse flakes outrunning fine ones, an even settled blanket after
shaking, and a rim bank that stands proud of the collar instead of sinking
behind it. The cast test runs thirty-two seeds: every kind of hero piece must
appear somewhere, every seed must still hold at least one, some seeds must hold
exactly one, and the casts must actually differ — a globe without a tree and a
globe without a snowman both must exist.

## Notes

- Rendering needs WebGL 1; there is no WebGL fallback, but the page explains
  itself if the context cannot be created.
- The glass is drawn additively with depth testing off, so front and back rims
  sum without needing a sorted transparent pass.
- `prefers-reduced-motion` disables auto-rotation, the intro shake and the CSS
  flurry.
- Resolution is chosen from the measured frame time, not from the device: the
  backing store steps down if frames run long and creeps back up when they do
  not. `?res=1` pins it, `?res=2` forces a sharper buffer. The boot beacon reports
  the flake count, the chosen scale and the real buffer size.
