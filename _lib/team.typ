#import "/_calepin/calepin.typ" as calepin

/// A plain "@" glyph used for the Email contact row (matches the link text).
#let at-icon = html.elem("span", attrs: (
  class: "mx-contact-item__icon mx-contact-item__icon--at",
  "aria-hidden": "true",
))[@]

/// One contact row: favicon, contact kind, and the contact name as a link.
/// - kind:    contact type label, e.g. "Email"
/// - domain:  domain used for the favicon, e.g. "t.me" ("-" renders the round @ icon)
/// - href:    destination (mailto:, https://t.me/..., ...)
/// - name:    link text, e.g. the handle or address
#let contact(kind, domain, href, name) = html.elem("li", attrs: (class: "mx-contact-item"))[
  #if domain == "-" {
    at-icon
  } else {
    html.elem("img", attrs: (
      src: "https://icons.duckduckgo.com/ip3/" + domain + ".ico",
      alt: "",
      class: "mx-contact-item__icon",
      width: "16",
      height: "16",
      loading: "lazy",
    ))
  }
  #html.elem("span", attrs: (class: "mx-contact-item__kind"))[#kind]
  #html.elem("a", attrs: (
    href: href,
    class: "mx-contact-item__link",
    title: name,
    target: "_blank",
    rel: "noopener",
  ))[#name]
]

/// Member intro block: portrait beside the contact list.
/// - slug:     file stem, e.g. "dk" (image is /assets/images/team/<slug>.jpg)
/// - name:     full name (used for alt text)
/// - contacts: array of (kind, domain, href, name) tuples
#let intro(slug, name, contacts) = {
  html.elem("section", attrs: (class: "mx-person"))[
    #html.elem("div", attrs: (class: "mx-person__portrait"))[
      #html.elem("img", attrs: (
        src: calepin.url("/assets/images/team/" + slug + ".jpg"),
        alt: "Photo of " + name,
        class: "mx-person__img",
        width: "400",
        height: "400",
      ))
    ]
    #html.elem("div", attrs: (class: "mx-person__body"))[
      #html.elem("ul", attrs: (class: "mx-contact-list"))[
        #for c in contacts {
          contact(c.at(0), c.at(1), c.at(2), c.at(3))
        }
      ]
    ]
  ]
}
