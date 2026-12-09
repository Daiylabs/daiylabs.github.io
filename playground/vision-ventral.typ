#set document(title: [Vision encoder (ventral only)])
#metadata((
  title: "Vision encoder (ventral only)",
  translation_key: "playground-vision-ventral",
  summary: "Primary structural coding of visual stimuli",
  description: "A code space learned from natural images by the ventral-stream part of the vision encoder. Interactive map coming soon.",
)) <website-metadata>

This entry is being prepared: the vision encoder has not been exported for the web viewer yet, and the interactive map will appear here once it is. This example would show the ventral stream encoder. Dorsal stream encoder is in the works, and would also appear in the playground once done.

This model is designed to build its own visual vocabulary and use it to yield structural embeddings of visual stimuli of the MNIST dataset. Overall this is somewhat similar to how convolutional neural nets work, but with a few notable exceptions.

First of all, we are not using backprop for training. The model is trained layer by layer. Second, similar to morphology space, the model contains actual memories of stimuli fragments, not their averaged representation. Also, this model is encoding the "what" part of the stimulus, not "where". That's why internally we call it a ventral stream, although this analogy is somewhat loose.

Check out #link("https://github.com/qwertukg/DAMP/")[Daniil's repository] with this and other experiments.

Before the demo is ready, here are a few spoilers of the resulting code space structure. Note that the leftmost code space map does resemble the V1 from mammalian visual cortex. This is not a coincidence. Both maps are built around the idea of orientation selectivity and in both cases the task is to encode the angle and position of primary stimuli.

This model does not handle color, binocular or parallax perception just yet.

#html.elem("img", attrs: (
  src: calepin.url("https://github.com/qwertukg/DAMP/raw/main/docs/readme/maps-60000.png"),
  alt: "vision encoder and ventral code spaces",
  class: "mx-pubcard__img",
  loading: "lazy",
  decoding: "async",
))

The stimuli at the level zero are not pixels, but the gradients that were taken from a Sobel filter. This signal is conceptually similar to what human visual cortex receives from ganglion cells of retina as processed by lateral geniculate nucleus. By arranging the stimuli retinotopically, we naturally get similar layout as in V1.

Later layers do the same job, but instead of primary stimuli they work with the output code of a previous layer. The maps look different but the process is essentially the same: get a bunch of samples, organize them on a map, build a detector hierarchy to describe the stimuli in terms of their resemblance to past experience, and then pass output codes to the next layer. Each successive layer works with a slightly larger window and aggregates several structural elements from the previous one. Finally, the upper layer looks at the whole field of view and is able to encode the whole image based on the vocabulary built along the way. In other words, we tame combinatorics by using domain specific memory and principles of hierarchical perception.

And here's how the inference process looks like:

#html.elem("video", attrs: (
  src: calepin.url("https://media.daiylabs.com/gallery/vision/mnist-ventral.mp4"),
  controls: "",
  preload: "metadata",
  width: "3426",
  height: "976",
  style: "width: 100%; height: auto; display: block; aspect-ratio: 3426 / 976; margin: 1em 0;",
))

It's worth nothing out that in our research we did not try to mimic existing structures of the human brain for the sake of it. First and foremost, we were solving the problems of perception in a way that seemed best according to our theory. The familiar pinwheel structure of V1, well known from neuroscience, had emerged naturally, which on its own, is a good sign and a hint that we might be on the right track.
