// Podcast scaffolding shared by audio posts: sticky player card on top
// and a chapter list of clickable timecodes below (see js/audio.js and
// css/90_audio.css for the client side).

/// Format seconds as a Telegram-style timecode (mm:ss or h:mm:ss).
#let timecode(seconds) = {
  let h = calc.div-euclid(seconds, 3600)
  let rest = calc.rem-euclid(seconds, 3600)
  let m = calc.div-euclid(rest, 60)
  let s = calc.rem-euclid(rest, 60)
  let pad(v) = if v < 10 { "0" + str(v) } else { str(v) }
  if h > 0 { str(h) + ":" + pad(m) + ":" + pad(s) } else { pad(m) + ":" + pad(s) }
}

/// One chapter entry: clickable timecode that seeks the player.
/// - seconds: chapter start, used for seeking and active-chapter tracking
/// - text:    chapter description
#let chapter(seconds, text) = html.elem("li", attrs: ("data-t": str(seconds)))[
  #html.elem("a", attrs: (href: "#", "data-t": str(seconds)))[#timecode(seconds)]
  #text
]

/// The full podcast block: sticky player card on top, chapter list below.
/// - url:      audio file URL (e.g. on media.daiylabs.com)
/// - chapters: array of (seconds, text) pairs, rendered with `chapter`
#let audio-post(url, chapters) = html.elem("div", attrs: (class: "mx-audio"))[
  #html.elem("div", attrs: (class: "mx-audio__player"))[
    #html.elem("audio", attrs: (
      controls: "",
      preload: "none",
      src: url,
    ))
  ]

  #html.elem("div", attrs: (class: "mx-audio__notes"))[
    #html.elem("ul", attrs: (class: "mx-audio__chapters"))[
      #for c in chapters [
        #chapter(c.at(0), c.at(1))
      ]
    ]
  ]
]
