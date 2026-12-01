#set document(title: [On Coding and Memory])
#metadata((
  title: "On Coding and Memory",
  kind: "post",
  lang: "en",
  date: "2026-09-06T13:55:59+05:00",
  slug: "pseudo-color-memory-en",
  translation_key: "pseudo-color-memory",
  summary: "From the many-views principle to pseudo-color coding",
  description: "Codes, memory, vision.",
)) <website-metadata>

#set text(lang: "en")

#let img(path, width-px, alt) = html.elem("img", attrs: (
  src: calepin.url(path),
  width: str(width-px),
  alt: alt,
  loading: "lazy",
  decoding: "async",
  style: "width: 100%; height: auto; border-radius: 0.5rem;",
))

Let's now talk about pseudo-colors. Let me remind what this is all about:

1. We need to somehow express the idea of a hierarchy in positional codes — like a postal address, where two neighboring houses share a common prefix including the street, the city, the country, the planet, the galaxy, and so on.

2. We should make it possible to preserve important parts in codes, depending on the operation, and to merge codes without losing it. If all bits were equal, the naive merging codes of two houses would yield $times 2$ bits, and with a hierarchy only the bits of the violet part of the spectrum will be unique (neighboring houses on a street share most of the address).

The very same idea applies to more complex concepts. Moving up the hierarchy, we want to smoothly merge the codes of the previous level's concepts, supplementing them with information about the interpretation (context). For example, the code of the graphic primitives should be augmented by a position code, specifying in which part of the receptive field we observe it.

Everything should be arranged so that, when moving "upward", the least important bits are gradually replaced, shifting the whole code toward a general "hash" of the concept — where fine details are no longer observable but the idea is there.

For planning a route between countries, individual house numbers rarely matter, but for navigating to the neighbor living in the next stairwell, we use a precise address down to the apartment number.

The same idea has to be expressed in pseudo-colors.

By applying the same idea to graphics, the exact measure of an angle, or the gradient, should matter
at the level of individual primitives. But as we climb higher, the emphasis gradually shifts to the "idea", so an eight is "two circles, one above the
other" (pixel-level precision and gradients are no longer important here), and a seven is "a stick at the top, a corner somewhere at the upper right, and a
diagonal from the corner going down-left".

A properly organized hierarchy should figure out by itself which parts matter for the task and which can be discarded. Plus the many-views principle.

Below is a sketch of different stimulus interpretation variants through decomposition into known primitives.

#img("/assets/images/blog/substructure-of-7.jpg", 1080,
"Handwritten sketch: variants of the digits 7 and 8 and their decomposition into primitives — strokes and arcs")

Funny enough, the Google Lens recognized the highlighted parts as text, but does not consider what is on the left to be digits at all. Never mind the one at the bottom.

What matters here is that when interpreting stimuli we are not trying to pick a single perfect variant — we look at _all of them simultaneously_. Just as we do with the word morphology.

By combining several interpretations we get representation of the higher-level stimulus imprint, again, as a _superposition of views_.

Each view taken alone is inaccurate and lying. Together, they already give an accurate picture — similar to the ganglion cells of the retina, which are primitive non-selective detectors of angles, yet can encode an angle very precisely if one takes a sufficient number of them.

For the same reason, we do not need to convey information from the lower levels in a perfectly pixel-perfect way; what matters is only the "idea" of
what is seen and approximately where it is.

The same thing happens in a human. Our vision deceives us wildly when we believe we see everything pixel by pixel. Standing in a forest or in a field, we are unable to make out every twig or leaf. These are only ideas. A field, a forest, grasses… Otherwise we would be drown in information. But when we start looking closely at a particular tree branch or a blade of grass, suddently that is a different mode of operation. That is the focus of attention. Just as at a concert we can listen in on the part of the soloing instrument against the snoring of our neighbor.

But to do this, we must already have a hierarchy of concepts and that very "matrix constructor" that gives a semantic interpretation of the visual field
based on our experience.

The same goes for interpreting language. We have just waded through several thousand characters of this post, but you, reader, will not be able to retell them to the letter. Even I cannot, although I wrote them just now. At the same time, both of us more or less remember the ideas that were formulated here.

The better the set of our abstractions, the more precisely we can capture and reproduce them. Nietzsche was right: indeed, there are no facts, only our interpretations.

Interestingly, this coding principle holds for any type of memory.

Face memory, musical memory, memory of chess positions and games — anything.
Chess memory is especially illustrative.

Where a novice sees just a bunch of pieces, for the experienced player, it is a position and an _idea_. That is why grandmasters can reconstruct games played many years ago, while amateurs often struggle to review the game they have just finished.

Let me repeat: this is not some fancy superpower or a talent for chess. It is a direct consequence of how a brain works, a brain solving the task of
adaptation. The grandmaster has spent years building up their system of projections and a memory of positional primitives that allow interpreting
chess ideas.

The same goes for Go. Chess is tough for me, while music and Go are close and familiar. That is why I can memorize melodies and Go games reasonably well, but not chess games — even though the combinatorics of chess is far smaller.

_This note is also available in Russian:_
#link("pseudo-color-memory-ru.html")[О кодировании и памяти].
