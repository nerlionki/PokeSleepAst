// Native wrappers emit only the control fields, while the browser supplies an Event.
type InputTarget = {
  value: unknown
  checked?: boolean
  validity?: { badInput: boolean }
}

export type FormInputEvent = Event | { target: InputTarget }

export function inputTarget({ target }: FormInputEvent): InputTarget {
  if (!target || !('value' in target)) throw new TypeError('Expected an input target')
  return target
}
