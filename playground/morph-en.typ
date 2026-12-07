#set document(title: [Shakespeare morphology (en)])
#metadata((
  title: "Shakespeare morphology (en)",
  translation_key: "playground-morph-en",
  summary: "Tokenization and primary coding of natural text",
  description: "The English counterpart of our first code space, built from the complete works of Shakespeare: every point is a code laid out on a two-dimensional map of English morphology.",
)) <website-metadata>

== Code space map

The map below is a code space built from #link("https://www.gutenberg.org/ebooks/100")[the complete works of William Shakespeare]. It is the English counterpart of the Russian morphology space from our first paper
#link("https://arxiv.org/abs/2508.00869")[arXiv:2508.00869]: every coloured
point is a code laid out in the two-dimensional map, colour encodes the code
structure and brightness encodes local energy.

Compared to the Russian space, the corpus is small and the map is built at a
finer granularity, so the structure is finer-grained too. The detector
hierarchy has not been computed for this space yet: click activation works,
but the detector circles, the output-code panel, and the histogram will
appear once detectors are added in a later layer.

- Drag to pan, scroll to zoom, drag with the left button to zoom into a frame.
- Click a point to activate it: similar codes light up. Right-click clears the
  selection.
- Hover a point to see the code it holds.
- The word panel accepts a query word and activates the region of its tokens.
- Try entering words like love, honour, blood, darkness.

#html.elem("div", attrs: (
  id: "codemap-app",
  class: "codemap-app",
  "data-base": "https://media.daiylabs.com/playground/morph-en/",
  "data-thumbnail": "/assets/playground/thumbs/morph-en.jpg",
))
\ 
The viewer is a WebGL2 port of the desktop application used to build the map,
so what you see here is what we saw while laying out the space.
