# Werewolf designer

Design a hulking werewolf in the browser: body and face sliders, coat patterns, fur length and grooming, and lighting. The fur is drawn as individual strands with WebGPU.

**Open it: https://cbbowen.github.io/werewolf-designer/**

You need a browser with WebGPU, such as a current version of Chrome or Edge.

## Files

- `index.html`, `app.js`: page, controls, camera, history, adaptive drawing. The canvas fills the window, and the camera centres the model in whatever space the controls leave free
- `choices.js`: starting shapes, coats, surroundings and the coat, fur and light controls
- `werewolf-model.js`, `werewolf.bin`: the sculpted mesh, and the code that applies the sliders to it
- `bodybuilder.bin`, `strut.bin`: other base models (see below)
- `pose.js`: the poses, and the code that fits a pose to any build. To add one, add an entry to `POSES`
- `fur.js`, `shaders.js`: the WebGPU fur renderer
- `marschner.js`: how one hair scatters light, tabulated once at start for the shader

A design is saved in the browser as `{ body: {...}, look: {...}, base, pose, flip }`, holding only values that differ from the defaults.

## Base models

Every base model uses the vertices, skin weights, regions and fur of `werewolf.bin`, moved to other places. That is why the sliders, poses and coats work on all of them. A base model file is small: a JSON header (length first, as a 32-bit number), then three 16-bit numbers per vertex that run from `lo` to `hi`. The header also holds the `joints`, the size of the `hand` and `tail` against the original, and where the `middle` and `low` end of a slider lie if not at the sculpt.

`tools/fit` makes one from a scan or a generated mesh in any pose. It puts the original's skeleton in the pose of the mesh, wraps the skin onto the mesh, takes it back out of the pose, and evens out left and right. What the mesh lacks stays as in the original, scaled to match. The joint positions, landmarks and parts to leave out are set by hand for each mesh, in `tools/fit/models/<name>.py`. In that folder, run `python 1_read.py mesh.glb`, then steps 2 to 4 with `FIT=<name>` set. To list a new model in the page, add it to `BASES` in `choices.js`.

## Hair shading

Each hair is shaded after Marschner et al. 2003, *Light Scattering from Human Hair Fibers*. Light that reflects off the surface makes the first highlight, in the lamp's colour. Light that bounces once inside the hair makes the second, in the hair's colour and nearer the tip. Light that passes straight through makes backlit edges glow. These settings under Fur, Shine control it:

- Sheen: strength of both highlights
- Second highlight: strength of the coloured one. ×1.00 is what the paper's model gives; the default is ×2.00 so that it shows through the soft light scattered between hairs
- Second highlight warmth: at 0% the second highlight takes the coat's own colour, so a grey coat gives a grey one. At 100% it takes the red-gold of light that has passed through natural dark pigment (eumelanin)
- Highlight spacing: tilt of the hair's scales in degrees, which moves the two apart. The paper gives 5 to 10 for human hair
- Glints: how oval the hairs are, which varies the second highlight from hair to hair

Light scattered between many hairs is not part of that model. It is a simple added term, `SOFT` in `shaders.js`.

## Fur layers

The fur combines three things, all in `shaders.js` and driven from `fur.js`:

- Undercoat (`DOWN`): 1 to 7 see-through copies of the skin, each a little higher and leaning with the fur, cut by fine noise fixed to the skin. It reads as dense down and hides the skin between strands. The number of layers follows the quality step and the camera distance
- Strands (`STRAND`): each is a ribbon that carries five separate hairs with their own width, length, lean and tone. `FINE` sets the number, and must match in both files
- Choosing what to draw (`CULL`): when the camera or fur changes, a compute pass lists the strands that are in the picture and not behind the body. Far away it keeps fewer and draws them wider (`share`)

## Running it locally

There is no build step. Serve this folder over http and open it:

```
python3 -m http.server 8123
```

then go to http://localhost:8123/.

## Tests

`node tests/test2.mjs` checks the mesh over the slider ranges, and `node tests/poses.mjs` checks every pose on random builds. Both need only Node, and take a number of builds and a base model file, such as `node tests/poses.mjs 12 bodybuilder.bin`. The others need [Playwright](https://playwright.dev/) and the server above. They open `http://localhost:8123/`, or the address in `BASE_URL`.

- `tests/ui2.mjs`: every control, undo, saving and loading
- `tests/nogpu2.mjs`: the messages shown without WebGPU
- `tests/fsnap.mjs jobs.json`: renders pictures listed in a JSON file
