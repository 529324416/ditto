import { InlineMath } from '@tiptap/extension-mathematics'
import { NodeSelection } from '@tiptap/pm/state'
import katex from 'katex'

/**
 * Event the keyboard shortcut sends to the node view that owns a formula, so the
 * shortcut does not need a reference to the DOM-local `startEditing` closure.
 */
const EDIT_INLINE_MATH_EVENT = 'ditto:edit-inline-math'

/**
 * Inline math with an in-place LaTeX input.
 *
 * The stock InlineMath node view sends clicks to the side popover. This variant
 * swaps the rendered formula for a small inline input, so `/` insertions and
 * existing formulas can be edited without leaving the line.
 */
const EMPTY_MATH_LATEX = '\\text{}'

export const EditableInlineMath = InlineMath.extend({
  addKeyboardShortcuts() {
    return {
      /**
       * Enter on a selected inline formula opens its LaTeX input instead of
       * splitting the paragraph. An ordinary caret next to a formula keeps the
       * normal paragraph break.
       */
      Enter: ({ editor }) => {
        const { selection } = editor.state
        if (
          !(selection instanceof NodeSelection) ||
          selection.node.type.name !== 'inlineMath'
        ) {
          return false
        }
        const dom = editor.view.nodeDOM(selection.from)
        const target =
          dom instanceof HTMLElement
            ? dom.classList.contains('notes-inline-math')
              ? dom
              : dom.querySelector<HTMLElement>('.notes-inline-math')
            : null
        if (!target) return false
        target.dispatchEvent(new CustomEvent(EDIT_INLINE_MATH_EVENT))
        return true
      }
    }
  },
  addNodeView() {
    const katexOptions = this.options.katexOptions ?? {}

    return ({ node, getPos, editor }) => {
      let currentNode = node
      let editing = false
      let createdEmpty =
        String(node.attrs.latex ?? '').trim().length === 0 ||
        String(node.attrs.latex ?? '').trim() === EMPTY_MATH_LATEX

      const wrapper = document.createElement('span')
      wrapper.className = 'tiptap-mathematics-render notes-inline-math'
      wrapper.dataset.type = 'inline-math'
      wrapper.contentEditable = 'false'

      const render = document.createElement('span')
      render.className = 'notes-inline-math__render'
      wrapper.appendChild(render)

      const input = document.createElement('input')
      input.type = 'text'
      input.className = 'ui-input notes-link-popover__input notes-inline-math__input'
      input.dataset.size = 'sm'
      input.dataset.tone = 'sunken'
      input.dataset.focusRing = 'false'
      input.dataset.mono = 'true'
      input.spellcheck = false
      input.placeholder = 'E = mc^2'
      input.hidden = true
      wrapper.appendChild(input)

      function latex(): string {
        return String(currentNode.attrs.latex ?? '')
      }

      function sizeInput(): void {
        input.style.width = `${Math.max(64, Math.min(360, input.value.length * 8 + 28))}px`
      }

      function renderMath(value: string): void {
        wrapper.dataset.latex = value
        try {
          katex.render(value, render, katexOptions)
          wrapper.classList.remove('inline-math-error')
        } catch {
          render.textContent = value
          wrapper.classList.add('inline-math-error')
        }
      }

      function stopEditing(): void {
        editing = false
        input.hidden = true
        render.hidden = false
        wrapper.classList.remove('is-editing')
      }

      function deleteNode(): void {
        const pos = getPos()
        if (typeof pos !== 'number') return
        stopEditing()
        editor.view.dispatch(editor.view.state.tr.delete(pos, pos + currentNode.nodeSize))
        editor.view.focus()
      }

      function commit(): void {
        if (!editing) return
        const value = input.value.trim()
        if (!value) {
          cancel()
          return
        }
        const pos = getPos()
        if (typeof pos !== 'number') {
          stopEditing()
          return
        }
        const tr = editor.view.state.tr.setNodeMarkup(pos, currentNode.type, {
          ...currentNode.attrs,
          latex: value
        })
        createdEmpty = false
        stopEditing()
        editor.view.dispatch(tr)
        editor.view.focus()
      }

      function cancel(): void {
        if (!editing) return
        if (createdEmpty) {
          deleteNode()
          return
        }
        input.value = latex()
        stopEditing()
        renderMath(input.value)
        editor.view.focus()
      }

      function startEditing(): void {
        if (editing) return
        editing = true
        wrapper.classList.add('is-editing')
        input.value = createdEmpty ? '' : latex()
        sizeInput()
        render.hidden = true
        input.hidden = false
        requestAnimationFrame(() => {
          input.focus()
          input.select()
        })
      }

      wrapper.addEventListener('mousedown', (event) => {
        if (editing) {
          if (event.target !== input) event.preventDefault()
          return
        }
        event.preventDefault()
        event.stopPropagation()
      })

      wrapper.addEventListener('click', (event) => {
        if (editing) return
        event.preventDefault()
        event.stopPropagation()
        startEditing()
      })

      // Sent by the extension's Enter shortcut when the formula is selected.
      wrapper.addEventListener(EDIT_INLINE_MATH_EVENT, () => startEditing())

      input.addEventListener('keydown', (event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          cancel()
          return
        }
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault()
          commit()
        }
      })

      input.addEventListener('input', () => {
        sizeInput()
      })

      input.addEventListener('blur', () => {
        commit()
      })

      renderMath(latex())
      if (createdEmpty) requestAnimationFrame(() => startEditing())

      return {
        dom: wrapper,
        update(updatedNode) {
          if (updatedNode.type !== currentNode.type) return false
          currentNode = updatedNode
          renderMath(latex())
          if (!editing) input.value = latex()
          return true
        },
        stopEvent(event) {
          return event.target === input
        },
        ignoreMutation: () => true
      }
    }
  }
})
