#set document(title: [On the Output Code])
#metadata((
  title: "On the Output Code",
  kind: "post",
  lang: "en",
  date: "2025-08-31T21:27:26+05:00",
  slug: "output-code-en",
  translation_key: "output-code",
  summary: "From detectors to codes",
  description: "Why random projections do not fit the output code, and how detectors normalize the signals of clusters and solve several problems at once.",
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

#calepin.elements.sidenote(numbering: none)[
  #img(
    "/assets/images/blog/yoneda-activation-1.jpg",
    1080,
    "Activation and detection of the code space",
  )
]

The goal of the output code is to describe the activation of a code space as a
binary vector that preserves the main properties of the codes within the space: 
substantial overlap for close concepts, sparsity, and sensitivity to small changes.

Detectors are one way of implementing this mapping while keeping the
properties we need.

One detector yields one bit, blended into the output code. A hierarchy
of detectors gives a code describing the significant activation regions
of the whole code space. The depth of the hierarchy determines the saturation of the
output code. The vector length is chosen so as to avoid oversaturation.

In principle, one could make it simpler and simply use the method of random
projections, where every point of the code space is mapped onto an output bit
at random. Just collect the projections of the active points, and there is your output code.
Except it will never be anywhere near optimal.

Code space clusters significantly vary in their size: one has 5 points, another 100,000.
Upon activation, a ton of junk or irrelevant codes are activated as well.
If all of it has to be put into the code, we'd end up
with either, a code of an enormous length and density (I am looking at you, VSA), or extremely
low sensitivity. But the main thing is that in this approach clusters make no sense, since
every point is now on its own.

Our detectors, in essence, filter out the noise, normalize the signals of different
clusters/pinwheels, and in the end, let us solve several issues at once.

_This note is also available in Russian:_
#link("output-code-ru.html")[О выходном коде].
