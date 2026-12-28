# Deptharama

Carves a picture into a 3D relief and photographs it: path traced light, real shadows, light that bounces from one slope onto the next, and the blur of a real lens. Everything runs in the browser, and no picture leaves it.

## Using it

- **Open** a picture, drop one on the page, or paste one. Its depth is read from the picture itself.
- **Drag** to turn the relief, **right-drag / two fingers** to move it, **wheel / pinch** to go closer, **click / tap** what should be sharp. The photo starts grainy and clears up while you leave it alone.
- **Fix depth** (or B) shows the depth in gray, near is light. **Raise**, **Lower**, **Smooth**, **Level** (paints on the height where the stroke began) and **Restore** (back to the depth as read). *Stick to one color* keeps the brush from running over edges. Wheel or pinch zooms, `[` and `]` change the size, Alt swaps Raise and Lower. The relief in the corner follows at once.
- **Depth** weighs the hints: what stands out from the background, light or dark, the bottom of the picture, focus and clear air. They are set for each picture; **Read the picture again** puts them back. Brush work stays when these change.
- **Depth from → AI model** (computers only) suits people, animals and scenes. The first time, it downloads about 42 MB from Hugging Face and jsDelivr; after that the browser keeps it. The picture stays on your computer. It is not offered on phones and tablets, and nothing is downloaded there. The hints suit abstracts. **Drop at outlines** sets whether a figure rises gently (left) or stands off the background like a block (right).
- **Flat layers** (under Depth) cuts the relief into flat sheets, like a paper shadow box, with the picture on all of them or one color each.
- **Material**: as pictured, glazed tile, plaster, terracotta, slate, bronze, gold, silver, colored metal, marble, jade, wax, carved wood, cut glass or layered paper; on a wall, on a table or in front of soft lights; with a frame if you like. **Light sinks in** makes any of them except metal and glass let light through, as marble and wax do.
- **Far parts made of** gives the background a material of its own, such as gold on slate. **Where it changes** splits them by depth, and the **Materials** button above the picture lets you paint them.
- **Light**: side, height, softness, a second colored light, and **Find a good light**. **Fog** gets thicker towards the back, and **Light beams** sends the light through a screen with slits.
- **Lens**: blur in the shape of a hexagon, a heart or a star, the swirl of an old lens, and a tilted focus that makes things look like a small model. The shapes show best with *In front of soft lights*.
- **Export** develops the photo again at the size you pick. **Save the depth map** gives the depth as a gray picture; **Depth from → A depth map file** takes one in.

Needs WebGL 2 with floating-point textures.

## Good to know

Depth from a single picture is a guess. It works best when the subject stands clear of its background, and on landscapes. For faces, people and busy scenes, use the AI model, or a few brush strokes.

## How it is made

- `engine/depth.js` reads the depth: minimum barrier distance and border contrast for the subject, a membrane blown up inside its outline, focus, haze and brightness, joined and snapped to the picture's edges with guided filters. No trained model.
- `engine/ai-worker.js` runs [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) (Apache 2.0) with [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). Versions are fixed and every file is checked before use. Nothing loads until it is picked.
- `engine/sources.js` lists where depth can come from. Everything after it stays the same for all of them.
- `engine/edits.js` keeps the brush work apart from the depth that was read. `engine/relief.js` builds the solid relief, frame and setting.
- `engine/photo.js` is the camera and path tracer, with light that travels inside marble or wax, bends in glass and scatters in fog, grown from the one in [Delirium](https://github.com/snicker02/Delirium). `engine/bvh.js` is Delirium's, unchanged.

## Running it locally

No build step. `node tools/serve.mjs` serves it at http://localhost:8137. The controls (`snicker-kit`) and the Shelf load from snicker02.github.io.

Tests, in headless Chrome: `node tools/test.mjs maths` (or `photo`, `brush`, `files`, `looks`, `ai`, `offline`, `phone`, `landscape`, `themes`).

## Changelog

- **1.3.0** — Six new materials: marble, jade, wax, carved wood, cut glass and layered paper. The background can have a material of its own, the blur can be a heart, a star or a hexagon, and there is fog, light beams, an old lens swirl and a tilted focus.
- **1.2.0** — With the AI model, a figure now rises gently out of the background like a real carved relief, with no wall around it. **Drop at outlines** brings the drop back if you want it.
- **1.1.1** — Fix: with the AI model, the sides of a figure are clean and take the figure's own color, instead of a frayed edge with the background smeared down it.
- **1.1.0** — An AI depth model for people, animals and scenes, on computers only: pick it under Depth from.
- **1.0.0** — First release: turn a picture into a relief, fix its depth with a brush, and photograph it in nine materials with path traced light and lens blur.

## License

MIT — Copyright (c) 2026 Brad Stefanov (snicker02)

Created with help from Claude AI
