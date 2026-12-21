/** Toglie il fuoco a un campo di testo: la tastiera si chiude. */
export function blurInput(id: string) {
  try {
    lynx.createSelectorQuery().select(`#${id}`).invoke({ method: 'blur' }).exec()
  } catch {
    /* campo non sullo schermo */
  }
}
