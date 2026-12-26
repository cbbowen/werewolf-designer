# Werewolf designer

Design a hulking werewolf in the browser: body and face sliders, coat patterns, fur length and grooming, and lighting. The fur is drawn as individual strands with WebGPU.

**Open it: https://cbbowen.github.io/werewolf-designer/**

You need a browser with WebGPU, such as a current version of Chrome or Edge.

## Files

- `index.html`, `app.js`: page, controls, camera, history, adaptive drawing. The canvas fills the window, and the camera centres the model in whatever space the controls leave free
- `choices.js`: starting shapes, coats, surroundings and the coat, fur and light controls
- `werewolf-model.js`, `werewolf.bin`: the sculpted mesh, and the code that applies the sliders to it
- `pose.js`: the poses, and the code that fits a pose to any build. To add one, add an entry to `POSES`
- `fur.js`, `shaders.js`: the WebGPU fur renderer

A design is saved in the browser as `{ body: {...}, look: {...}, pose, flip }`, holding only values that differ from the defaults.

## Running it locally

There is no build step. Serve this folder over http and open it:

```
python3 -m http.server 8123
```

then go to http://localhost:8123/.

## Tests

`node tests/test2.mjs` checks the mesh over the slider ranges, and `node tests/poses.mjs` checks every pose on random builds. Both need only Node. The others need [Playwright](https://playwright.dev/) and the server above. They open `http://localhost:8123/`, or the address in `BASE_URL`.

- `tests/ui2.mjs`: every control, undo, saving and loading
- `tests/nogpu2.mjs`: the messages shown without WebGPU
- `tests/fsnap.mjs jobs.json`: renders pictures listed in a JSON file
