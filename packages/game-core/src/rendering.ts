const MAX_PIXELS = 4096 * 4096;

export interface PixelLayer {
  pixels: Uint8Array;
  width: number;
  height: number;
  x: number;
  y: number;
  mirrorX?: boolean;
  transparentIndex?: number;
}

export interface IndexedFrame {
  pixels: Uint8Array;
  width: number;
  height: number;
  /** 256 RGBA colors, four bytes per color. */
  paletteRgba: Uint8Array | Uint8ClampedArray;
  transparentIndex?: number;
}

export interface DrawOptions {
  x?: number;
  y?: number;
  mirrorX?: boolean;
}

function checkDimensions(width: number, height: number, label: string): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width * height > MAX_PIXELS) {
    throw new RangeError(`${label} dimensions are outside the supported pixel budget`);
  }
}

export function decodeHexBytes(hex: string, expectedLength: number): Uint8Array {
  if (!Number.isSafeInteger(expectedLength) || expectedLength < 0 || expectedLength > MAX_PIXELS) throw new RangeError('Expected byte length is outside the supported limit');
  if (typeof hex !== 'string' || hex.length !== expectedLength * 2 || !/^[a-f0-9]*$/i.test(hex)) throw new TypeError('Hex byte length or content is invalid');
  const output = new Uint8Array(expectedLength);
  for (let i = 0; i < expectedLength; i++) output[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return output;
}

export function composeIndexedLayers(width: number, height: number, layers: PixelLayer[], clearIndex = 0): Uint8Array {
  checkDimensions(width, height, 'Canvas');
  if (!Number.isInteger(clearIndex) || clearIndex < 0 || clearIndex > 255) throw new RangeError('Clear palette index must be between 0 and 255');
  const canvas = new Uint8Array(width * height).fill(clearIndex);
  for (const layer of layers) {
    checkDimensions(layer.width, layer.height, 'Layer');
    if (layer.pixels.length !== layer.width * layer.height) throw new TypeError('Layer pixel count does not match its dimensions');
    if (!Number.isSafeInteger(layer.x) || !Number.isSafeInteger(layer.y)) throw new TypeError('Layer offset must use integer coordinates');
    const transparent = layer.transparentIndex;
    if (transparent !== undefined && (!Number.isInteger(transparent) || transparent < 0 || transparent > 255)) throw new RangeError('Transparent palette index must be between 0 and 255');
    const startX = Math.max(0, -layer.x), endX = Math.min(layer.width, width - layer.x);
    const startY = Math.max(0, -layer.y), endY = Math.min(layer.height, height - layer.y);
    for (let y = startY; y < endY; y++) for (let x = startX; x < endX; x++) {
      const sourceX = layer.mirrorX ? layer.width - 1 - x : x;
      const value = layer.pixels[y * layer.width + sourceX];
      if (value === undefined) throw new RangeError('Layer source coordinate is outside its pixel plane');
      if (transparent === undefined || value !== transparent) canvas[(layer.y + y) * width + layer.x + x] = value;
    }
  }
  return canvas;
}

export function indexedFrameToRgba(frame: IndexedFrame): Uint8ClampedArray {
  checkDimensions(frame.width, frame.height, 'Frame');
  if (frame.pixels.length !== frame.width * frame.height) throw new TypeError('Frame pixel count does not match its dimensions');
  if (frame.paletteRgba.length !== 256 * 4) throw new TypeError('RGBA palette must contain exactly 256 colors');
  const transparent = frame.transparentIndex;
  if (transparent !== undefined && (!Number.isInteger(transparent) || transparent < 0 || transparent > 255)) throw new RangeError('Transparent palette index must be between 0 and 255');
  const rgba = new Uint8ClampedArray(frame.pixels.length * 4);
  for (let i = 0; i < frame.pixels.length; i++) {
    const paletteIndex = frame.pixels[i];
    if (paletteIndex === undefined) throw new RangeError('Frame pixel is missing');
    const color = paletteIndex * 4;
    const red = frame.paletteRgba[color], green = frame.paletteRgba[color + 1];
    const blue = frame.paletteRgba[color + 2], alpha = frame.paletteRgba[color + 3];
    if (red === undefined || green === undefined || blue === undefined || alpha === undefined) throw new RangeError('Palette entry is incomplete');
    const pixel = i * 4;
    rgba[pixel] = red;
    rgba[pixel + 1] = green;
    rgba[pixel + 2] = blue;
    rgba[pixel + 3] = transparent !== undefined && paletteIndex === transparent ? 0 : alpha;
  }
  return rgba;
}

export function drawIndexedFrame(context: Pick<CanvasRenderingContext2D, 'createImageData' | 'putImageData'>,
  frame: IndexedFrame, options: DrawOptions = {}): void {
  const image = context.createImageData(frame.width, frame.height);
  image.data.set(indexedFrameToRgba(frame));
  const x = options.x ?? 0;
  const y = options.y ?? 0;
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new TypeError('Canvas position must use integer coordinates');
  if (options.mirrorX) {
    const mirrored = new Uint8ClampedArray(image.data.length);
    for (let row = 0; row < frame.height; row++) for (let column = 0; column < frame.width; column++) {
      const source = (row * frame.width + column) * 4;
      const target = (row * frame.width + frame.width - 1 - column) * 4;
      mirrored.set(image.data.subarray(source, source + 4), target);
    }
    image.data.set(mirrored);
  }
  context.putImageData(image, x, y);
}

export function drawImageFrame(context: CanvasRenderingContext2D,
  image: CanvasImageSource, options: DrawOptions & { width?: number; height?: number } = {}): void {
  const x = options.x ?? 0;
  const y = options.y ?? 0;
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) throw new TypeError('Canvas position must use integer coordinates');
  context.save();
  try {
    if (options.mirrorX) {
      const width = options.width;
      if (!Number.isSafeInteger(width) || (width ?? 0) <= 0) throw new TypeError('Mirrored image drawing requires a positive width');
      if (options.height !== undefined && (!Number.isSafeInteger(options.height) || options.height <= 0)) throw new TypeError('Image height must be a positive integer');
      context.translate(x + width!, y);
      context.scale(-1, 1);
      if (options.height === undefined) context.drawImage(image, 0, 0);
      else context.drawImage(image, 0, 0, width!, options.height);
    } else if (options.width !== undefined || options.height !== undefined) {
      const width = options.width, height = options.height;
      if (typeof width !== 'number' || typeof height !== 'number'
        || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
        throw new TypeError('Image dimensions must both be positive integers');
      }
      context.drawImage(image, x, y, width, height);
    } else context.drawImage(image, x, y);
  } finally {
    context.restore();
  }
}
