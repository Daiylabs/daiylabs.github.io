#set document(title: [The Small Distortion Lemma])
#metadata((
  title: "The Johnson–Lindenstrauss Lemma",
  kind: "post",
  lang: "en",
  date: "2026-03-26T13:06:49+05:00",
  slug: "small-distortion-lemma-en",
  translation_key: "small-distortion-lemma",
  summary: "On small distortion",
  description: "The small distortion lemma (Johnson–Lindenstrauss): compressing high-dimensional data with almost no loss of distances, and why random projection matters to us.",
)) <website-metadata>

#set text(lang: "en")

#link("https://en.wikipedia.org/wiki/Johnson%E2%80%93Lindenstrauss_lemma")[The
small distortion lemma] (also known as the Johnson–Lindenstrauss lemma) states
that a set of $n$ points in a high-dimensional space can be mapped into a
space of much lower dimension such that the distances between points remain
almost unchanged. Moreover, such a mapping can be found among orthogonal
projections.

The lemma makes it possible to compress data represented as points of a
high-dimensional space and, more importantly, to reduce the data's
dimensionality without substantial loss of information.

Let $0 < epsilon < 1$. Then for any set $X$ of $n$ points in $RR^N$ and
$m > (8 ln n) / epsilon^2$ there exists a linear mapping $f : RR^N -> RR^m$
such that

$ (1 - epsilon) dot norm(u - v)^2 <= norm(f(u) - f(v))^2 <= (1 + epsilon) dot norm(u - v)^2, quad "for all" quad u, v in X $

Furthermore, a random orthogonal projection $f$ onto an $m$-dimensional
subspace satisfies this condition with positive probability.

For us, the last statement is what matters most. The key phrase here is:
_random projection_.

In our research, we (informally) rely on the manifold hypothesis and on the
lemma, which underlie our method of building structural embeddings by means of
dimensionality reduction and detection.

_This note is also available in Russian:_
#link("small-distortion-lemma-ru.html")[Лемма Джонсона-Линденштрауса].
