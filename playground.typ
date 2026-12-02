#set document(title: [Playground])
#metadata((
  title: "Playground",
  translation_key: "playground",
  description: "Interactive experiments and figures from our research.",
)) <website-metadata>

Interactive experiments and figures from our research will live here, so you can
poke at the ideas instead of just reading about them.

== Code space map

The map below is the code space from our first paper
#link("https://arxiv.org/abs/2508.00869")[arXiv:2508.00869]: every coloured
point is a code laid out in the two-dimensional map, colour encodes the code
structure and brightness encodes local energy.

- Drag to pan, scroll to zoom, drag with the left button to zoom into a frame.
- Click a point to activate it: similar codes light up, and the detector
  receptors covering the activated region fill up. Right-click clears the
  selection.
- Hover a point to see the code it holds.

#html.elem("div", attrs: (
  id: "codemap-app",
  class: "codemap-app",
  "data-base": "https://media.daiylabs.com/playground/morph-ru/",
))
\ 
The viewer is a WebGL2 port of the desktop application used to build the map,
so what you see here is what we saw while laying out the space.
