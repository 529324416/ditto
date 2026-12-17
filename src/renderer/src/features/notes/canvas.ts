/**
 * Renderer-side alias for the pure JSON Canvas model.
 *
 * The model lives in `src/shared/notes-canvas.ts` so main-process AI tools and
 * the renderer share one sanitizer and one serialized representation.
 */
export * from '../../../../shared/notes-canvas'
