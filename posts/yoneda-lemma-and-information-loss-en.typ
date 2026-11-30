#set document(title: [On the Yoneda Lemma])
#metadata((
  title: "On the Yoneda Lemma",
  kind: "post",
  lang: "en",
  date: "2025-08-31T14:55:14+05:00",
  slug: "yoneda-lemma-and-information-loss-en",
  translation_key: "yoneda-lemma-and-information-loss",
  summary: "The lemma, the many-views principle, and code projections",
  description: "Activation of a space by a stimulus — thought; detection — formalizing the thought. Projections of information, the Yoneda lemma, and the problem of information loss in short codes.",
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

#emph[
  Activation of a space by a stimulus is a thought. \
  Detection is the formalization of the thought. \
  A thought once #strike[spoken] verbalized is a lie.
]

#calepin.elements.sidenote(numbering: none)[
  #img(
    "/assets/images/blog/yoneda-activation-1.jpg",
    1080,
    "Activation and detection of the code space",
  )
]

In discussions, people often object that our short codes lose information and that
we will inevitably run into problems. The short answer — yes, they do, but it is
not a problem, because by design, we choose ourselves what information to lose.

If we were trying to do this directly with the primary codes, the loss would indeed
be fatal. Our codes, given their small length and their saturation, have a
limited ability to merge things together. For example, when coding morphology, we had to fit the codes of all the word characters into a 128-bit
code. Words can be very long indeed, up to 40 characters.

#calepin.elements.sidenote(numbering: none)[
  #img(
    "/assets/images/blog/yoneda-activation-3.jpg",
    1080,
    "Activation and detection of the code space",
  )
]

The trick is that in our case the characters (and their bits) are not equal. We do
not try to produce one universal code (or a universal embedding) to rule 'em all. Instead, we produce many _projections_ of the information and work
with all of them in parallel. Each projection gives us its own view of the information.

For every word, we make a few dozens of morphological codes: about 10
partitions, with each partition in two variants, accenting the beginning and
the end of each word. Pseudocolor coding lets us merge the bit codes of fragments so
that in each case we get codes with the properties we need. Each code, taken
alone, is a lie. But all of them combined provide a view into the structure of
the whole word.

// Каждая точка зрения дает свою интерпретацию.

In category theory there is a thing called the Yoneda lemma.

#calepin.elements.sidenote(numbering: none)[
  #img(
    "/assets/images/blog/yoneda.jpg",
    1080,
    "Everyone has their own truth",
  )
]

Informally, it is #link("https://www.reddit.com/r/math/comments/1eocg3d/whats_your_intuition_for_the_yoneda_lemma/")[explained]
as follows:

1. If you have _all possible_ shadows of an object, you can reconstruct the
   shape of that object. Thus, identical shadow sets $=>$ identical shape.

2. A mathematical object is determined (up to isomorphism) through its
   relations to other mathematical objects. "When I see a bird that walks like
   a duck and swims like a duck and quacks like a duck, I call that bird a
   duck."

In our models, it (the lemma, not the duck) pops up at every level. In primary
coding, in building structural codes through the hierarchy of detectors, in
building the semantics of words and sentences, in contextual and aspectual
transformations — in short, everywhere.

Returning to the problem of information loss — we try to design the system so
that losing individual bits in the _projections_ does not lead to losing the
information itself.

#calepin.elements.sidenote(numbering: none)[
  #img(
    "/assets/images/blog/yoneda-activation-2.jpg",
    1080,
    "Activation and detection of the code space",
  )
]

In the picture of activations and detections of the space this is easy to see.
Inded, the output code cannot convey all the nuances of the activation and
inevitably loses information about individual points.

But the whole trick is that right from the start, the space was organized in such a way  that
conceptually close concepts end up next to each other. Therefore the points
of the code space work together and, in effect, vote for their own activation.
An individual vote (just like an individual bit in the code) means nothing.
Together, they carry the imprint of the stimulus.

Besides the votes, we also take into account the energies of the points, which
express the measure of a point fitness to its neighborhood. The better a
point has settled in the space, the higher its energy and the stronger its
vote. Outlier points, scattered across weakly organized regions of the space,
have practically no effect on detection.

_This note is also available in Russian:_
#link("yoneda-lemma-and-information-loss-ru.html")[О лемме Йонеды].
