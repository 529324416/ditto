import { BlockMath } from '@tiptap/extension-mathematics'
import katex from 'katex'

/**
 * Block math with an inline LaTeX editor.
 *
 * The stock BlockMath node view only renders KaTeX and sends clicks to a side
 * popover. This variant keeps the formula block in place and swaps in a
 * textarea below the live preview, so editing never leaves the block.
 */
const EMPTY_MATH_LATEX = '\\text{}'

export const EditableBlockMath = BlockMath.extend({
  addNodeView() {
    const katexOptions = this.options.katexOptions ?? {}
    const renderOptions = { ...katexOptions, displayMode: true }

    return ({ node, getPos, editor }) => {
      let currentNode = node
      let editing = false
      let createdEmpty =
        String(node.attrs.latex ?? '').trim().length === 0 ||
        String(node.attrs.latex ?? '').trim() === EMPTY_MATH_LATEX

      const wrapper = document.createElement('div')
      wrapper.className = 'tiptap-mathematics-render notes-math-block'
      wrapper.dataset.type = 'block-math'
      wrapper.contentEditable = 'false'

      const render = document.createElement('div')
      render.className = 'block-math-inner'
      wrapper.appendChild(render)

      const form = document.createElement('div')
      form.className = 'notes-math-block__editor'
      form.hidden = true

      const input = document.createElement('textarea')
      input.className = 'ui-input notes-link-popover__input notes-math-block__input'
      input.dataset.size = 'sm'
      input.dataset.tone = 'sunken'
      input.dataset.focusRing = 'false'
      input.dataset.mono = 'true'
      input.rows = 4
      input.spellcheck = false
      input.placeholder = '\\int_0^1 x^2\\,dx = \\frac{1}{3}'
      form.appendChild(input)

      const actions = document.createElement('div')
      actions.className = 'notes-link-popover__actions notes-math-block__actions'

      const hint = document.createElement('span')
      hint.className = 'notes-math-block__hint'
      hint.textContent = 'ENTER APPLY · SHIFT+ENTER NEWLINE · ESC CANCEL'

      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'notes-link-popover__button notes-math-block__remove'
      remove.textContent = 'REMOVE'

      actions.append(hint, remove)
      form.appendChild(actions)
      wrapper.appendChild(form)

      function latex(): string {
        return String(currentNode.attrs.latex ?? '')
      }

      function renderMath(value: string): void {
        wrapper.dataset.latex = value
        try {
          katex.render(value, render, renderOptions)
          wrapper.classList.remove('block-math-error')
        } catch {
          render.textContent = value
          wrapper.classList.add('block-math-error')
        }
      }

      function stopEditing(): void {
        editing = false
        form.hidden = true
        wrapper.classList.remove('is-editing')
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
        renderMath(input.value)
        stopEditing()
        editor.view.focus()
      }

      function startEditing(): void {
        if (editing) return
        editing = true
        wrapper.classList.add('is-editing')
        form.hidden = false
        input.value = createdEmpty ? '' : latex()
        renderMath(input.value)
        requestAnimationFrame(() => {
          input.focus()
          input.select()
        })
      }

      function deleteNode(): void {
        const pos = getPos()
        if (typeof pos !== 'number') return
        stopEditing()
        editor.view.dispatch(editor.view.state.tr.delete(pos, pos + currentNode.nodeSize))
        editor.view.focus()
      }

      wrapper.addEventListener('mousedown', (event) => {
        const target = event.target as HTMLElement | null
        if (editing) {
          if (!target?.closest('.notes-math-block__input')) event.preventDefault()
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

      input.addEventListener('keydown', (event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          cancel()
          return
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault()
          commit()
        }
      })

      input.addEventListener('input', () => {
        renderMath(input.value)
      })

      input.addEventListener('blur', () => {
        commit()
      })

      remove.addEventListener('mousedown', (event) => {
        event.preventDefault()
      })
      remove.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        deleteNode()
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
          const target = event.target as HTMLElement | null
          return Boolean(target?.closest('.notes-math-block__editor'))
        },
        ignoreMutation: () => true
      }
    }
  }
})
