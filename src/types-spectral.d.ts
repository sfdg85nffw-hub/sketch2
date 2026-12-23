declare module 'spectral.js' {
  export class Color {
    constructor(value: string | number[])
    /** Reflectance in 38 bands. */
    R: number[]
    XYZ: number[]
    sRGB: number[]
    readonly KS: number[]
    readonly luminance: number
    tintingStrength: number
    toString(options?: { format?: 'hex' | 'rgb'; method?: 'map' | 'clip' }): string
  }
  export function mix(...colors: [Color, number][]): Color
}
