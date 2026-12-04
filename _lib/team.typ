#import "/_calepin/calepin.typ" as calepin

/// A plain "@" glyph used for the Email contact row (matches the link text).
#let at-icon = html.elem("span", attrs: (
  class: "mx-contact-item__icon mx-contact-item__icon--at",
  "aria-hidden": "true",
))[@]

/// A plain "@" glyph used for the Email contact row (matches the link text).
#let at-icon = html.elem("span", attrs: (
  class: "mx-contact-item__icon mx-contact-item__icon--at",
  "aria-hidden": "true",
))[@]

/// A map-pin icon used for the Location row.
#let pin-icon = html.elem("svg", attrs: (
  class: "mx-contact-item__icon mx-contact-item__icon--pin",
  viewBox: "0 0 16 16",
  "aria-hidden": "true",
))[
  #html.elem("path", attrs: (
    fill: "currentColor",
    d: "M8 0.6c-2.94 0-5.3 2.36-5.3 5.3 0 3.97 5.3 9.5 5.3 9.5s5.3-5.53 5.3-9.5C13.3 2.96 10.94 0.6 8 0.6z",
  ))
  #html.elem("circle", attrs: (cx: "8", cy: "5.9", r: "2.1", fill: "var(--calepin-color-background)"))
]

/// One contact row: favicon, contact kind, and the contact name as a link.
/// - kind:    contact type label, e.g. "Email"
/// - domain:  domain used for the favicon, e.g. "t.me";
///            "-" renders the @ glyph, "pin" the map-pin icon
/// - href:    destination (mailto:, https://t.me/..., ...) or "" for a plain-text name
/// - name:    link text, e.g. the handle or address
#let contact(kind, domain, href, name) = html.elem("li", attrs: (class: "mx-contact-item"))[
  #if domain == "-" {
    at-icon
  } else if domain == "pin" {
    pin-icon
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
  #if href == "" {
    html.elem("span", attrs: (class: "mx-contact-item__name"))[#name]
  } else {
    html.elem("a", attrs: (
      href: href,
      class: "mx-contact-item__link",
      title: name,
      target: "_blank",
      rel: "noopener",
    ))[#name]
  }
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
