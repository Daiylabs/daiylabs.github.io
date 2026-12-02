#set document(title: [Russian Morphology])
#metadata((
  title: "Russian Morphology",
  kind: "post",
  media: "video",
  lang: "en",
  date: "2025-08-30T00:50:00+05:00",
  slug: "morphology-video-en",
  translation_key: "morphology-video",
  summary: "An attempt to describe our approach to morphology in layman's terms",
  description: "Morphology of the Russian language: in plain terms and without formulas.",
)) <website-metadata>

#set text(lang: "en")

Here I explain, in plain terms and without formulas, our approach to building
morphological embeddings of the Russian language. All of this is described in
the seventh chapter of our first paper: #link("https://arxiv.org/abs/2508.00869")[arXiv:2508.00869].

At the time this video was recorded, the paper did not exist yet, so the space
used was the one that had been computed at that point.

The video is about Russian language, but the core idea is universal and can be applied to any language.

#calepin.elements.callout(kind: "note", title: [Tip])[
  You may want to turn on the subtitles and enable their automatic translation.

  I recommend setting the playback speed to around 1.2 - 1.5 so that the
  pacing of the speech feels more natural.
]

#html.elem("div", attrs: (class: "mx-video"))[
  #html.elem("iframe", attrs: (
    src: "https://www.youtube-nocookie.com/embed/lG7vGl9qfWA",
    title: "Подход к морфологии «на пальцах»",
    loading: "lazy",
    allowfullscreen: "",
    allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
  ))
]

_This note is also available in Russian:_
#link("morphology-video-ru.html")[Морфология русского языка].
