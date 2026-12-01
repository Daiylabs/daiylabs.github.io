#set document(title: [The de Groot Experiment])
#metadata((
  title: "The de Groot Experiment",
  kind: "post",
  lang: "en",
  date: "2026-07-04T11:07:12+05:00",
  slug: "de-groot-experiment-en",
  translation_key: "de-groot-experiment",
  summary: "On chess memory",
  description: "The classic de Groot experiment: a meaningful position versus a random one, and what it says about structural coding and the hierarchy of concepts.",
)) <website-metadata>

#set text(lang: "en")

On the subject of structural coding #link("https://habr.com/ru/companies/lanit/articles/1043140/")[as
applied to chess]:

#calepin.elements.callout(
  kind: "note",
  title: none,
)[
  One of de Groot's best-known experiments went like this: the scientist would
  show the participants chess positions for just a few seconds. Afterwards, the
  participant had to reproduce what they had seen on an empty chess board. It sounds
  simple, but the results turned out to be impressive and influenced the
  further development of the cognitive analysis of chess memory and thinking.

  It turned out that when the position was meaningful (taken from a real game),
  grandmasters reproduced 90–100% of the placement, while novices managed only
  30–40%.

  Yet when the pieces were placed at random, without any chess logic, the
  difference vanished: both masters and amateurs remembered a mere 5–7 pieces.
]

These are very telling results, and they agree well with our theory and with
our experimental results.

We have #link("pseudo-color-memory-en.html")[written on this before], but here
we would like to note one more thing. In our models the numbers 5–7 appear
everywhere, and they are tied to the optimal number of elements in a
description that does not lead to oversaturation of the vector. The vector
should remain sparse, otherwise bit collisions will corrupt the information.
With a vector length of 100 bits (such is the average number of neurons in a
cortical minicolumn), that comes out to exactly 5–7 elements.

To encode more elements, they must already be organized into a hierarchy. And
that leads to a coding system, dimensionality reduction, detection, memory — and we
again get 5–7 elements, but one level up. This is roughly how our vision model
works, which we will present in the near future.

Importantly, a hierarchy of such structures assumes a memory that holds
the model's experience from a subject domain. A grandmaster does not simply
memorize moves — they build in their head a system of descriptions of
_meaningful_ positions. A game played by professionals fits the existing
templates well, so it is easily remembered by a trained person. Games by
amateurs are often chaotic, and their moves barely obey chess logic, so an attempt to describe such a position will suffer. With truly random positions, the novice and the grandmaster find themselves on equal footing, since neither has the relevant
memory of structures.

In the absence of subject experience, such a description is forced to reduce
to a flat enumeration of objects, which again comes down to 5–7 (roughly how
many objects a human can hold in consciousness).

It would be very interesting to demonstrate the code-based nature of this
limitation in humans as well.

_This note is also available in Russian:_
#link("de-groot-experiment-ru.html")[Эксперимент де Гроота].
