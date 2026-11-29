#set document(title: [The Core of the Concept])
#metadata((
  title: "Core ideas",
  kind: "post",
  lang: "en",
  date: "2025-08-30T13:45:05+05:00",
  slug: "concept-pitch-en",
  translation_key: "concept-pitch",
  summary: "A pitch for the paper and the core ideas in a nutshell",
  description: "A discrete approach to machine learning: memory as recollections, editable and interpretable at every level, with no neural networks and no backpropagation.",
)) <website-metadata>

#set text(lang: "en")

// _For the record, here is the pitch I used in the
// #link("https://t.me/Fourier_series")[Fourier Series] and
// #link("https://t.me/data_secrets")[Data Secrets] groups, after which the channels
// posted their own takeaways from the paper (#link("https://t.me/Fourier_series/483")[one]
// and #link("https://t.me/data_secrets/7650")[two])._

_The pitch can be viewed as a quick attempt to explain our ideas._

For the past 10 years or so we have been working on
the discrete approach to machine learning, last 3 years almost
full-time. Our group studies the essence of meaning, how concepts emerge,
how meaning is found in information, and the role memory plays in it. To be clear, we have
nothing to do with academia, although we maintained contacts with people from the
Bekhtereva Institute of the Human Brain and the University of Helsinki.

Recently we have #link("https://arxiv.org/abs/2508.00869")[published a 60 page paper] on
arXiv, which introduces our approach to structural coding of stimuli.
Please note however, that *the semantics was not included and will be described separately*, in
subsequent papers.

In the paper, we explored _a discrete approach to
machine learning_, in which both the data and the model itself are represented
by discrete memory elements.

Our architecture enables us to:

- Interpret the model memory at every level;
- Individually _edit_ and _delete_ memory;
- Merge several _trained_ models into one;
- Change the model's topology without _losing_ training progress;
- Perform online continious learning;
- Many more (as described in chapter 8 of the paper).

We believe that a language model built on these principles will be fundamentally resistant
to hallucinations (or rather, to confabulation) and, ideally, will have a
critical sense comparable to a human's. And if not, we will always be able to hand-tune it,
make it forget the undesired information, and _guarantee_ that this memory is now physically
absent (this is reminiscent of how the Phi and OSS models are trained, but somewhat turned inside out).

All of this is made possible by abandoning the mainstream methods and
architectures and moving to a fully discrete representation.
Notably, *there are no neural networks in our system in the usual sense*,
and *there is no backpropagation either*.

Everything, including primary coding and processing of stimuli, dimensionality reduction,
memory storage, is based on sparse bit vectors, typically around 128-256 bits with at most 25% of bits set.

Conceptually, we are based on the manifold hypothesis, the Yoneda lemma, augmented by feature engineering at the level of primary codes.

When doing our research we peeked into the anatomy of the human brain (and brains of other species).
Specifically, at the structure of the neocortex, the hippocampus, the striopallidum in corvids, 
ganglion cells of the retina, and cohlear hair cells.

Importantly, in our models the _structure_ and the _semantics_ are two distinct domains.

Here's the very essence of the whole process:

1. First we observe and collect many codes of independent stimuli
2. We then lay the stimuli out onto a 2D space and reduce their dimensionality to
   reveal patterns and structures inherent to the domain
3. We cluster the resulting map
4. We build a hierarchy of detectors describing the _structural_ features of
   the code space
5. Using detector hierarchy we get discrete structural embeddings as stimuli interpretations
6. These codes are then fed into semantics algorithms, to obtain discrete semantic embeddings
7. The process repeats at the next level of the hierarchy

The whole paper is a motivation of why we believe this should work at all, and
what we dislike in the existing approaches. Plus a walkthrough of examples
showing that:

1. the method and the codes do indeed work across different modalities
2. the system as a whole meets the promised wish list

This paper takes the first step in describing our method and focuses on the
structural representation of data. Semantics will come later.

// P.S.: In Fourier Series, a rather #link("https://t.me/c/1989490940/64829")[interesting discussion]
// broke out after the announcement; it lasted about a day. Many good questions were
// asked. Worth a read.

_This note is also available in Russian:_
#link("concept-pitch-ru.html")[Суть концепции].
