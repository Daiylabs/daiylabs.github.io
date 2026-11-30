#set document(title: [On Differential Cells])
#metadata((
  title: "On Magnocellulars",
  kind: "post",
  lang: "en",
  date: "2026-04-04T22:53:49+05:00",
  slug: "differential-cells-en",
  translation_key: "differential-cells",
  summary: "Magnocellulars and the differential combinatorial space",
  description: "The physiology of retinal M-cells and the analogy of a hand's shadow on a sheet of graph paper: how differential coding yields a definition of motion and stabilization.",
)) <website-metadata>

#set text(lang: "en")

#calepin.elements.callout(kind: "note", title: [The physiological properties of M-cells])[
  M-cells have a unique set of characteristics that distinguish them
  from parvocellular (P-cells):

  - *High conduction speed:* the axons of M-cells are thick and myelinated,
    which allows signals to be transmitted very fast. This is critically
    important for reacting to moving objects.
  - *Temporal resolution:* very high. They respond excellently to rapid
    changes in the visual field, such as flicker and motion.
  - *Spatial resolution:* low. They have large receptive fields, so they are
    unable to distinguish fine details or delicate patterns.
  - *Color sensitivity:* achromatic. M-cells do not distinguish colors.
    They sum the signals from different types of cones (L and M), responding
    only to brightness (the contrast of light and dark).
  - *Contrast sensitivity:* very high. They can detect objects even at very
    low contrast, for example at dusk.
  - *Response type:* transient. They respond strongly to the _appearance_ or
    _disappearance_ of a stimulus, but quickly stop firing if the stimulus
    stays still.
]

It would be rather interesting if it turned out that they really do implement
something resembling our differential combinatorial space.

Let me remind what this is for. Imagine the shadow of a hand falling on a sheet
from grid-lined notebook. And then the hand has started to move. Some grid cells will fall into shadow and grow darker; others, on the contrary, will lighten.

But here is the thing: if we list the grid cells that _simultaneously_ changed their state, this will bear the imprint of the object itself. What matters is precisely the consistency — along with the change.

This way we can describe not merely an object through its edge, but also
the direction of its motion, since we know that the swept pixels will grow
darker, while the freed ones grow lighter.

If the activity is encoded through bits, one can look for a regularity in
_series of bits that changed simultaneously_.

If we train many such spaces, laid out by direction, it becomes possible to
both define the motion of an object within the frame or, vice versa, compensate
for and stabilize that motion.

_This note is also available in Russian:_
#link("differential-cells-ru.html")[О магноцеллюлярах].
