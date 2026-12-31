/** Options used by Bonsai's decorative copy of the Prism toolbar surface. */
export function createGlass(target: HTMLElement, options: {
  fit: boolean;
  cornerFrame: HTMLElement;
  refraction: number;
  bezel: number;
  chroma: number;
  specular: number;
}): { destroy(): void };
