/**
 * Resolves once the display face can actually be drawn to a canvas.
 * `document.fonts.load()` answers "done" when a face is not declared *yet*
 * (stylesheet still on its way), so keep asking until it returns something.
 */
export async function typefaces(): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    const faces = await Promise.all([
      document.fonts.load('100px "Instrument Serif"'),
      document.fonts.load('italic 100px "Instrument Serif"'),
    ]).catch(() => []);
    if (faces.length && faces.every((f) => f.length > 0)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}
