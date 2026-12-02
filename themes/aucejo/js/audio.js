// Podcast audio: click a timecode to seek (Telegram-style) and track the
// current chapter while playback progresses.
(() => {
  "use strict";

  function initAudio(mx) {
    const audio = mx.querySelector("audio");
    const list = mx.querySelector(".mx-audio__chapters");
    if (!audio || !list) return;

    const items = Array.from(list.querySelectorAll("li[data-t]"));

    // Clickable timecodes: <a data-t="425">07:05</a>.
    list.querySelectorAll("a[data-t]").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        const t = Number(link.dataset.t);
        if (!Number.isFinite(t)) return;
        audio.currentTime = Math.min(t, audio.duration || Infinity);
        audio.play();
      });
    });

    // Highlight the chapter containing the current position.
    function update() {
      const t = audio.currentTime;
      let active = null;
      for (const item of items) {
        if (Number(item.dataset.t) <= t) active = item;
        else break;
      }
      items.forEach((item) => item.classList.toggle("is-active", item === active));
    }

    audio.addEventListener("timeupdate", update);
    audio.addEventListener("seeked", update);
    update();
  }

  function start() {
    document.querySelectorAll(".mx-audio").forEach(initAudio);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
