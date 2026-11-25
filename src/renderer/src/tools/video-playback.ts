/**
 * One-video-at-a-time playback for a renderer window.
 *
 * Notes, Canvas cards and the tool-layer Media Viewer all mount native
 * `<video>` elements. Without coordination, opening a viewer (or playing a
 * second inline video) leaves the previous one running behind it. The `play`
 * event does not bubble, so this listens in the capture phase on the document.
 */
let installed = false

export function installSingleVideoPlayback(): void {
  if (installed) return
  installed = true
  document.addEventListener(
    'play',
    (event) => {
      const played = event.target
      if (!(played instanceof HTMLVideoElement)) return
      for (const video of document.querySelectorAll('video')) {
        if (video !== played && !video.paused) video.pause()
      }
    },
    true
  )
}

/** Pauses every video inside `root`, or `root` itself when it is a video. */
export function pauseInlineVideos(root: Element | null): void {
  if (!root) return
  const videos =
    root instanceof HTMLVideoElement ? [root] : Array.from(root.querySelectorAll('video'))
  for (const video of videos) {
    if (!video.paused) video.pause()
  }
}
