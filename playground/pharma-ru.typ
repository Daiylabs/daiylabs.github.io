#set document(title: [Pharma morphology (ru)])
#metadata((
  title: "Pharma morphology (ru)",
  translation_key: "playground-pharma-ru",
  summary: "Tokenization and primary coding of specialized text",
  description: "A code space learned from Russian pharmaceutical descriptions: instructions for use, indications, and contraindications.",
)) <website-metadata>

== Code space map

The map below is a code space learned from a corpus of Russian pharmaceutical
descriptions typically appearing on price tags and receipts.

Every coloured point is a code laid out in the
two-dimensional map, colour encodes the code structure and brightness encodes
local energy. Compared to the morphology space, the structure here is made of
large smooth regions: the corpus is far more formulaic, so neighbouring codes
share long fragments of vocabulary.

- Drag to pan, scroll to zoom, drag with the left button to zoom into a frame.
- Click a point to activate it: similar codes light up, and the detector
  receptors covering the activated region fill up. Right-click clears the
  selection.
- Hover a point to see the code it holds.
- The word panel accepts a query word and activates the region of its tokens.
- Try entering words like ментол, левоментол, левомицетин.

#html.elem("div", attrs: (
  id: "codemap-app",
  class: "codemap-app",
  "data-base": "https://media.daiylabs.com/playground/pharma-ru/",
  "data-thumbnail": "/assets/playground/thumbs/pharma-ru.jpg",
))
\ 
The viewer is a WebGL2 port of the desktop application used to build the map,
so what you see here is what we saw while laying out the space.
