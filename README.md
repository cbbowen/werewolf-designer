# Werewolf designer

Design a hulking werewolf in the browser: body and face sliders, coat patterns, fur length and grooming, and lighting. The fur is drawn as individual strands with WebGPU.

**Open it: https://cbbowen.github.io/werewolf-designer/**

You need a browser with WebGPU, such as a current version of Chrome or Edge.

## Files

- `index.html`, `app.js`: page, controls, camera, history, adaptive drawing. The canvas fills the window, and the camera centres the model in whatever space the controls leave free
- `choices.js`: starting shapes, coats, surroundings and the coat, fur and light controls
- `werewolf-model.js`, `werewolf.bin`: the sculpted mesh, and the code that applies the sliders to it
- `bodybuilder.bin`, `strut.bin`: the Bodybuilder and Muscular base models (see below). The original in `werewolf.bin` is shown as Lithe; Muscular is the one a new visitor sees
- `pose.js`: the poses, and the code that fits a pose to any build. To add one, add an entry to `POSES` and put its name in a group in `POSE_GROUPS`
- `paws.js`: the paw pads, worked out once at load
- `fur.js`, `shaders.js`: the WebGPU fur renderer
- `marks.js`: scars and painted markings: the shapes, the places, and the map that wraps a shape onto the skin
- `marschner.js`: how one hair scatters light, tabulated once at start for the shader

A design is saved in the browser as `{ body: {...}, look: {...}, base, pose, flip }`, holding only values that differ from the defaults. Scars and paint are the list `look.marks`.

## Base models

Every base model uses the vertices, skin weights, regions and fur of `werewolf.bin`, moved to other places. That is why the sliders, poses and coats work on all of them. A base model file is small: a JSON header (length first, as a 32-bit number), then three 16-bit numbers per vertex that run from `lo` to `hi`. The header also holds the `joints`, the size of the `hand` and `tail` against the original, and where the `middle` and `low` end of a slider lie if not at the sculpt.

`tools/fit` makes one from a scan or a generated mesh in any pose. It puts the original's skeleton in the pose of the mesh, wraps the skin onto the mesh, takes it back out of the pose, and evens out left and right. What the mesh lacks stays as in the original, scaled to match. The joint positions, landmarks and parts to leave out are set by hand for each mesh, in `tools/fit/models/<name>.py`. In that folder, run `python 1_read.py mesh.glb`, then steps 2 to 4 with `FIT=<name>` set. To list a new model in the page, add it to `BASES` in `choices.js`.

## Hair shading

Each hair is shaded after Marschner et al. 2003, *Light Scattering from Human Hair Fibers*. Light that reflects off the surface makes the first highlight, in the lamp's colour. Light that bounces once inside the hair makes the second, in the hair's colour and nearer the tip. Light that passes straight through makes backlit edges glow. These settings under Fur, Shine control it:

- Sheen: strength of both highlights
- Second highlight: strength of the coloured one. ×1.00, the default, is what the paper's model gives
- Second highlight warmth: at 0% the second highlight takes the coat's own colour, so a grey coat gives a grey one. At 100% it takes the red-gold of light that has passed through natural dark pigment (eumelanin)
- Highlight spacing: tilt of the hair's scales in degrees, which moves the two apart. The paper gives 5 to 10 for human hair
- Glints: how oval the hairs are, which varies the second highlight from hair to hair

- Light through hair: below ×1.00 it dims the light that passes through. Above, it makes the hair clearer, so more of the light gets through but never more than arrived

A hair never sends out more light than it receives, at any setting. `hairLobes` works out the share of each lamp's light that the two highlights take, and only the rest can pass through or scatter softly. So turning a highlight up takes light from the glow. `tests/energy.mjs` measures this for the whole body: it adds up the light sent in all directions and divides by the light that arrived.

Light scattered between many hairs is not part of the paper's model, and it is most of what makes pale fur pale. `wander` in `shaders.js` is a formula fitted to a photon simulation of deep fur (`tools/light/simulate.py`). Hairs a little below the surface come out brighter than the ones on top, and in the simulation thick fur under even light returns the coat colour. Coats darker than mid grey blend over to an older, simpler term, `SOFT`, whose strength is chosen by eye.

The lamps are the same for every coat, and the picture is exposed for the creature, as a camera would. After each frame, `METER` in `shaders.js` sorts the brightness of the creature's pixels (not the backdrop's) and picks an exposure that puts the bright parts just below white. It darkens as much as a pale coat needs but brightens by at most ×1.2, so black fur stays black and moonlight stays dim. The Exposure slider under Light works on top of this, and Auto exposure turns it down or off.

Everything is computed in high dynamic range and brought into the screen's range at the end by a tone curve, chosen under Light:

- Tony McMapface, the default, is [Tomasz Stachowiak's curve](https://github.com/h3r2tic/tony-mc-mapface), made for looks. Bright colours ease toward white with their hue kept. `tony.bin` is its lookup table (licence in `tony-LICENSE.txt`).
- Neutral, after Khronos PBR Neutral, stays closest to the picked coat colours and has more contrast.

Tony compresses bright colours more, so auto-exposure aims higher for it (`CURVES` in `fur.js`). On an HDR screen, the menu offers an HDR switch that lets highlights go up to twice as bright as normal white. It is off by default. The Tony table is made for normal screens, so for HDR the same curve is stretched to the higher white.

## Fur layers

The fur combines three things, all in `shaders.js` and driven from `fur.js`:

- Undercoat (`DOWN`): 1 to 6 see-through copies of the skin, each a little higher and leaning with the fur, cut by fine noise fixed to the skin. It reads as dense down and hides the skin between strands. The number of layers follows the quality step and the camera distance
- Strands (`STRAND`): each is a ribbon that carries five separate hairs with their own width, length, lean and tone. `FINE` sets the number, and must match in both files
- Choosing what to draw (`CULL`): when the camera or fur changes, a compute pass lists the strands that are in the picture and not behind the body. Far away it keeps fewer and draws them wider (`share`)

## How long fur lies

Hairs are groomed as if the skin around each root were flat. For long hair that is wrong wherever the body curves, so `drape` in `shaders.js` lays each hair on the real body. Along its length it keeps the height it would have over flat skin: it bends down over an edge, hangs where the body falls away, and is pushed out of whatever rises in front of it. Some hairs and locks stand off more, which keeps the outline shaggy. It is a fixed number of steps for each hair, not a simulation, so nothing moves or needs time to settle.

The distance to the body comes from a coarse grid (`BODY_FIELD`, cells of about 2 cm), made on the graphics card when the body or pose changes. Follow the body, under Fur, sets how strong the effect is. `tests/drape.mjs` compares hairs with the real mesh, for every base and pose.

## Fur tufts

Under Fur, Tufts: a chest line that runs from the ruff to a tuft at the foot of the chest, a treasure trail (a narrow triangle with inward-curving sides whose point climbs with the slider), armpit tufts and the crotch fluff. ×0 turns off all but the crotch fluff. `_bakeTufts` in `werewolf-model.js` marks where the first three grow on the sculpted model, and other base models share its vertices. `setTufts` sets their fur length and writes how far each spot belongs to a tuft into `position.w`, which `pattern` in `shaders.js` uses to give them the crotch's coat colour in every pattern.

## Ears

The back and rim of the ear have fur under a centimetre long. The inside has a pale tuft, rooted along both edges and at the foot of the opening and combed inward across it. `_bakeEars` in `werewolf-model.js` sets both on the sculpted model, and Ear tufts, under Fur, sets how long the inner hair is. The tuft writes a value below 0 into `position.w`. `pattern` reads it to use the pale colour, and `bend` to make the hair stand up more.

An ear is thin enough for light to cross it. `earGlow` in `shaders.js` lights the side away from a lamp with what gets through: soft and reddish, since blood absorbs the other colours, and stronger toward the tip, where the ear is thinner. Something solid behind the ear still blocks it. Light through ears, under Fur, sets the strength.

## Paw pads

`werewolf.bin` holds plain hands and feet. `makePaws` in `paws.js` turns them into paws when the page loads: a pad under each fingertip, three on the palm (an arch below the fingers, the ball of the thumb and the heel of the hand), one under each toe, a three-lobed one on the sole, and short fur in between. It splits the triangles of palms and soles in four first, so the pads have round edges. `PALM`, `TIPS`, `SOLE` and `TOES` hold their places, sizes and heights. The sole is flattened a little before the pads are added, so the feet stand at the same height as before. `SHORT` in `pose.js` sets how much shorter the fingers get. Other base models get the same change, scaled to their hands and feet.

The pads use the `nose` region to tell the shader where bare, grained skin is, and they are real bumps in the mesh, so they cast shadows.

## Teeth

The mouth holds a wolf's 42 teeth: three-lobed incisors, curved canines with a cutting edge behind, pointed premolars, the large carnassials (`P4` above, `m1` below) and the molars, set in a low ridge of gum. `tools/teeth/build.py` makes them from outlines judged by eye from photos of snarling and yawning wolves and dogs. The canines' width at the gum and the carnassials start from published measurements of wolves, and the other sizes are estimates. The canines are about a third larger than life, and the lower pair rides outside the lip.

To change a tooth, edit its outline, size or place in that file and run `python build.py` in its folder (it needs numpy). It replaces the teeth in `werewolf.bin` and in every other base model, setting them on that model's own lips, and leaves all other vertices as they are. Run it after fitting a new base model too. The header of `werewolf.bin` lists which parts are the `fangs`, which the Fangs and Lower fangs sliders lengthen, and which are the `gums`.

## Scars and painted markings

The Marks tab puts up to eight ready-made shapes on chosen places. `SHAPES` in `marks.js` lists them, each as a few strokes, and `PLACES` lists the spots. To add one, add an entry there. New shapes also need a usual place in `START`.

`MarkMaps` flattens the skin around a place by walking outward over the mesh, so a shape bends with the body and stays put in every pose and base model. The shaders look up how far each hair or skin pixel is from the edge of the shape in a small picture made from the strokes. Bands (`band`) run around a limb instead.

- Paint colours the hairs. Each part of a hair takes the colour of the spot it lies over, so the shape stays sharp in long fur
- Scars remove hair, cut short any that would lie across them, and show a ridge of scar tissue, red when fresh and pale when old

The undercoat and skin have a second version of their shaders for this (`down(true)`, `body(true)`), made when the first mark is added. A design without marks draws as before.

## Running it locally

There is no build step. Serve this folder over http and open it:

```
python3 -m http.server 8123
```

then go to http://localhost:8123/.

## Tests

`node tests/test2.mjs` checks the mesh over the slider ranges, `node tests/poses.mjs` checks every pose on random builds, and `node tests/marks.mjs` checks where scars and paint land, on every place and side. All need only Node. The first two take a number of builds and a base model file, such as `node tests/poses.mjs 12 bodybuilder.bin`. The others need [Playwright](https://playwright.dev/) and the server above. They open `http://localhost:8123/`, or the address in `BASE_URL`.

- `tests/ui2.mjs`: every control, undo, saving and loading
- `tests/nogpu2.mjs`: the messages shown without WebGPU
- `tests/fsnap.mjs jobs.json`: renders pictures listed in a JSON file
