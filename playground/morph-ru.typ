#set document(title: [Tatoeba morphology (ru)])
#metadata((
  title: "Tatoeba morphology (ru)",
  translation_key: "playground-morph-ru",
  summary: "Tokenization and primary coding of natural text",
  description: "The code space from our first paper: every point is a code laid out on a two-dimensional map of Russian morphology.",
)) <website-metadata>

== Code space map

The map below is the code space from our first paper
#link("https://arxiv.org/abs/2508.00869")[arXiv:2508.00869]: every coloured
point is a code laid out in the two-dimensional map, colour encodes the code
structure and brightness encodes local energy. See the paper for all the details.

The space was built from #link("https://tatoeba.org/")[the Tatoeba corpus] that was filtered by language and sentence length. Layout progress can be seen in #link("/gallery.html")[our gallery].

- Drag to pan, scroll to zoom, drag with the left button to zoom into a frame.
- Click a point to activate it: similar codes light up, and the detector
  receptors covering the activated region fill up. Right-click clears the
  selection.
- Hover a point to see the code it holds.
- The word panel accepts a query word and activates the region of its tokens.
- Try entering these or other common words to see their activation: 
  красивая, красота, прекрасный, предельный.

#html.elem("div", attrs: (
  id: "codemap-app",
  class: "codemap-app",
  "data-base": "https://media.daiylabs.com/playground/morph-ru/",
  "data-thumbnail": "/assets/playground/thumbs/morph-ru.jpg",
))
\ 
The viewer is a WebGL2 port of the #link("https://www.youtube.com/watch?v=n27tv8KyUDY&list=PLrIfOs8n6avYjKNpm6SNY-J3jMKfr5tSY&index=2")[desktop application] (originally written in iced/Rust) used to build the map, so what you see here is what we saw while laying out the space.
