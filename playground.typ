#set document(title: [Playground])
#metadata((
  title: "Playground",
  translation_key: "playground",
  description: "Interactive experiments and figures from our research.",
)) <website-metadata>

#import "/_lib/publications.typ": *

Interactive experiments and figures from our research live here, so you can
poke at the ideas instead of just reading about them.

#cards(columns: 3)[
  #card("playground/morph-ru.html", "/assets/playground/thumbs/morph-ru.jpg", "Tatoeba morphology (ru)")
  #card("playground/morph-en.html", "/assets/playground/thumbs/morph-en.jpg", "Shakespeare morphology (en)")
  #card("playground/pharma-ru.html", "/assets/playground/thumbs/pharma-ru.jpg", "Pharma morphology (ru)")
  #card("playground/vision-ventral.html", "/assets/playground/thumbs/v1-test.png", "Vision encoder (ventral only)")
  // #card("playground/vision-positional/", "/assets/playground/thumbs/v1-mnist-gray.png", "Vision Encoder (positional)")
]
