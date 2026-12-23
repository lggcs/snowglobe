# Snow Globe

A hand-built HTML5/WebGL snow globe. No libraries, no build step, no assets:
the glass, the pedestal, the snowfield and every figure are generated in code,
and each URL seed produces a different arrangement.

Inside: a Christmas tree with a star, a snowman in a top hat, a nativity with a
manger and a sheep, a reindeer with a red nose, wrapped gifts, villagers (one
carrying a lantern), a rabbit, a fox and a robin.

## Run

```sh
python3 serve.py 8124      # then open http://<this-host>:8124/
```

`serve.py` is a plain static server (ES modules need http, not `file://`) and it
also accepts `POST /__log`, which the page uses to report that it booted and at
what frame rate.

## Controls

- **Drag** to orbit, **pinch / wheel** to zoom.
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
  flutter phase, and a speed limit imposed by drag. Terminal fall speed is about
  0.27 globe-radii per second — slow, like glycerin.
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

Nine tests: settling under gravity, containment during repeated shakes, vortex
decay, loose-prop tumbling and landing, bit-identical replay for a seed, mesh
finiteness and normals, base-on-snow placement, footprint separation, and asset
coverage.

## Notes

- Rendering needs WebGL 1; there is no WebGL fallback, but the page explains
  itself if the context cannot be created.
- The glass is drawn additively with depth testing off, so front and back rims
  sum without needing a sorted transparent pass.
- `prefers-reduced-motion` disables auto-rotation, the intro shake and the CSS
  flurry.
