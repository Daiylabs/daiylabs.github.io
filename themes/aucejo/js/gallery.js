// Gallery: open thumbnails in a zoomable PhotoSwipe lightbox.
// PhotoSwipe is vendored under assets/photoswipe and loaded only when the
// page actually contains a gallery.
(() => {
  "use strict";

  function start() {
    const first = document.querySelector(".mx-gallery");
    if (!first) return;

    // Data attributes hold page-relative paths such as "assets/...".
    // Dynamic import treats that as a bare specifier, so resolve it to an
    // absolute URL first.
    const url = (value) => new URL(value, document.baseURI).href;

    const css = url(first.dataset.pswpCss);
    if (!document.querySelector(`link[href="${css}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = css;
      document.head.appendChild(link);
    }

    const container = document.querySelector(".mx-main") || document.body;
    const lightboxUrl = url(first.dataset.pswpLightbox);
    const moduleUrl = url(first.dataset.pswpModule);

    import(lightboxUrl)
      .then(({ default: PhotoSwipeLightbox }) => {
        const lightbox = new PhotoSwipeLightbox({
          gallery: container,
          children: "a.mx-gallery__item",
          pswpModule: () => import(moduleUrl),
          wheelToZoom: true,
          maxZoomLevel: 8,
          bgOpacity: 0.96,
          padding: { top: 40, bottom: 80, left: 20, right: 20 },
        });

        // Videos: create a native player for the fullscreen viewer.
        lightbox.on("contentInit", ({ content }) => {
          if (content.type !== "video") return;
          const video = document.createElement("video");
          video.src = content.data.src;
          video.controls = true;
          video.playsInline = true;
          video.preload = "metadata";
          // Carry chapter tracks from the item's preview player into the
          // fullscreen one so chapters work in every browser.
          const source = content.data.element?.querySelector("video track");
          let trackEl = null;
          if (source) {
            trackEl = document.createElement("track");
            trackEl.kind = "chapters";
            trackEl.src = source.src;
            trackEl.label = source.label || "Chapters";
            video.appendChild(trackEl);
          }
          content.element = video;
          content.mxTrackEl = trackEl;
        });

        // Clickable chapter bar built from the WebVTT cues. Native chapter
        // menus only exist in Chromium, so we render our own for every browser.
        const formatTime = (seconds) => {
          const m = Math.floor(seconds / 60);
          const s = Math.floor(seconds % 60);
          return `${m}:${String(s).padStart(2, "0")}`;
        };

        lightbox.on("contentActivate", ({ content }) => {
          if (content.type !== "video") return;
          const video = content.element;
          video.play()?.catch(() => {});

          const trackEl = content.mxTrackEl;
          const textTrack = video.textTracks?.[0];
          if (!trackEl || !textTrack || content.mxChaptersBar) return;
          textTrack.mode = "hidden"; // no native UI; we build our own bar

          const build = () => {
            const cues = textTrack.cues ? Array.from(textTrack.cues) : [];
            if (!cues.length || content.mxChaptersBar) return;
            const bar = document.createElement("div");
            bar.className = "mx-pswp-chapters";
            const buttons = cues.map((cue) => {
              const button = document.createElement("button");
              button.type = "button";
              button.textContent = `${formatTime(cue.startTime)} ${cue.text}`;
              button.addEventListener("click", () => {
                video.currentTime = cue.startTime;
                video.play()?.catch(() => {});
              });
              bar.appendChild(button);
              return button;
            });
            video.addEventListener("timeupdate", () => {
              const t = video.currentTime;
              const index = cues.findIndex(
                (cue) => t >= cue.startTime && t < cue.endTime,
              );
              buttons.forEach((button, i) => {
                if (i === index) button.setAttribute("data-current", "");
                else button.removeAttribute("data-current");
              });
            });
            content.slide?.container?.appendChild(bar);
            content.mxChaptersBar = bar;
          };

          // Cues for dynamically inserted tracks load asynchronously.
          if (!build()) trackEl.addEventListener("load", build, { once: true });
        });

        lightbox.on("contentDeactivate", ({ content }) => {
          if (content.type === "video") content.element?.pause();
        });

        lightbox.on("close", () => {
          lightbox.pswp?.slides?.forEach((slide) => {
            if (slide.content?.type === "video") slide.content.element?.pause();
          });
        });

        // Wheel-zoom has no meaning for videos.
        lightbox.addFilter(
          "isContentZoomable",
          (isZoomable, content) =>
            content.type === "video" ? false : isZoomable,
        );

        lightbox.on("zoomPanUpdate", () => {
          const pswp = lightbox.pswp;
          if (!pswp?.element) return;
          const zoomed = (pswp.currSlide?.currZoomLevel || 1) > 1.01;
          pswp.element.classList.toggle("mx-zoomed", zoomed);
        });

        lightbox.on("uiRegister", () => {
          lightbox.pswp.ui.registerElement({
            name: "mx-caption",
            order: 9,
            isButton: false,
            appendTo: "root",
            html: "",
            onInit: (el, pswp) => {
              pswp.on("change", () => {
                const item = pswp.currSlide?.data?.element;
                const caption = item?.querySelector(".mx-gallery__caption-src");
                const figure = item?.closest(".mx-gallery")?.dataset.label;
                const text = caption ? caption.innerHTML : "";
                el.innerHTML = figure ? `${figure} — ${text}` : text;
              });
            },
          });
        });

        lightbox.init();
      })
      .catch((error) => {
        console.error("PhotoSwipe failed to load", error);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
