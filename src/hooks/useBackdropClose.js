import { useRef } from 'react'

/**
 * Props for a modal's backdrop that close it on a real backdrop click only.
 *
 * A plain `onClick={onClose}` on the backdrop also fires when the user presses
 * the mouse INSIDE the dialog and releases it outside, e.g. while drag-selecting
 * text in a field to copy it: the browser sends that click to the nearest
 * common ancestor of the press and the release, which is the backdrop. The
 * dialog then closed and the half-written form was lost.
 *
 * Here the dialog closes only when both the press and the release land on the
 * backdrop itself, never on something inside it.
 *
 *   const backdrop = useBackdropClose(onClose)
 *   <div className="overlay" {...backdrop}> <div className="modal">…</div> </div>
 */
export function useBackdropClose(onClose) {
  const pressedOnBackdrop = useRef(false)
  return {
    onMouseDown: (event) => {
      pressedOnBackdrop.current = event.target === event.currentTarget
    },
    onClick: (event) => {
      const startedHere = pressedOnBackdrop.current
      pressedOnBackdrop.current = false
      if (startedHere && event.target === event.currentTarget) onClose?.(event)
    },
  }
}
