// Playground: boot the code map viewer when a container is present.
// The viewer itself lives in assets/playground/codemap.js and is loaded
// lazily, the same way gallery.js pulls in the vendored PhotoSwipe.
(() => {
  "use strict";

  const container = document.getElementById("codemap-app");
  if (!container) return;

  const source = new URL("/assets/playground/codemap.js", document.baseURI).href;
  const stylesheet = new URL("/assets/playground/codemap.css", document.baseURI).href;

  // Load the stylesheet before the first render to avoid a flash of unstyled
  // content; the module is imported afterwards.
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = stylesheet;
  document.head.append(link);

  import(source)
    .then((module) => module.initCodeMap(container))
    .catch((error) => {
      console.error("Code map failed to load:", error);
      container.textContent = "The code map could not be loaded in this browser.";
    });
})();
