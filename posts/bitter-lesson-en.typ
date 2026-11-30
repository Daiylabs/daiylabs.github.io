#set document(title: [On the Bitter Lesson We Got Wrong])
#metadata((
  title: "On the Bitter Lesson",
  kind: "post",
  lang: "en",
  date: "2025-09-04T13:17:21+05:00",
  slug: "bitter-lesson-en",
  translation_key: "bitter-lesson",
  summary: "…which we learned backwards",
  description: "The Bitter Lesson can and should be read in both directions.",
)) <website-metadata>

#set text(lang: "en")


The Obviously Wrong blog recently posted #link("https://obviouslywrong.substack.com/p/the-bitter-lesson-is-misunderstood")[a great piece] on the Bitter Lesson and the conclusions we can draw from it.

A quote from the original:

#calepin.elements.callout(
  kind: "important",
  title: none,
)[
  *tl;dr:* For years, we've been reading the Bitter Lesson backwards. It wasn't about compute — it was about data. Here's the part of Scaling Laws no one talks about:

  $
    C ~ D^2
  $

  Translation: Double your GPUs? You need 40% more data or you're just lighting cash on fire. But there's no 2nd Internet (we've already eaten the first one). The path forward: data alchemists (high-variance, 300% lottery ticket) or model architects (20-30% steady gains), not chip buyers. Full analysis below.
]

The author's conclusions match ours. From the start, our goal was never
benchmark-chasing but the ability to work with unreliable, contradictory, and
noisy data — which, as always, are in short supply.

It is obvious that no adult (let alone a child) has ever read as much text in
their life as we feed to today's language models. Yet for some reason this
works beautifully.

In our research, we are trying to build models that can pull meaning out of
whatever data there is. The Yoneda lemma with the many-views principle, along
with active memory, are our allies here. We keep the facts as they are and work
with them as such, not with their averages.

_This note is also available in Russian:_
#link("bitter-lesson-ru.html")[О горьком уроке].
