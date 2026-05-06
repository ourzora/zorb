// Inline replacement for `arrayify` from @ethersproject/bytes.
// We only ever consume 0x-prefixed even-length hex strings here; the
// ethers helper supported a wider input space we don't need.
const arrayify = (hex: string): Uint8Array => {
  if (typeof hex !== "string" || !/^0x[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) {
    throw new Error(`invalid hex string: ${hex}`);
  }
  const out = new Uint8Array((hex.length - 2) / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16);
  }
  return out;
};

// Inline replacement for the single tinycolor2 call this file made:
//   tinycolor({h, s, l}).toHslString()
// tinycolor doesn't just format the input — it pushes HSL → RGB → HSL,
// clamps RGB to [0,255] (without rounding), then rounds h*360, s*100, l*100
// to integers. We reproduce that exact pipeline so output stays
// byte-for-byte identical.
const _bound01 = (n: number, max: number): number => {
  const c = Math.min(max, Math.max(0, n));
  if (Math.abs(c - max) < 0.000001) return 1;
  return (c % max) / max;
};
const _hueChannel = (p: number, q: number, t: number): number => {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
};
const hslString = (h: number, s: number, l: number): string => {
  const hN = _bound01(h, 360);
  const sN = _bound01(s, 100);
  const lN = _bound01(l, 100);
  let r: number, g: number, b: number;
  if (sN === 0) {
    r = g = b = lN * 255;
  } else {
    const q = lN < 0.5 ? lN * (1 + sN) : lN + sN - lN * sN;
    const p = 2 * lN - q;
    r = _hueChannel(p, q, hN + 1 / 3) * 255;
    g = _hueChannel(p, q, hN) * 255;
    b = _hueChannel(p, q, hN - 1 / 3) * 255;
  }
  // tinycolor clamps RGB to [0,255] without rounding before round-tripping.
  const rC = Math.min(255, Math.max(0, r));
  const gC = Math.min(255, Math.max(0, g));
  const bC = Math.min(255, Math.max(0, b));
  const rN = rC / 255, gN = gC / 255, bN = bC / 255;
  const max = Math.max(rN, gN, bN);
  const min = Math.min(rN, gN, bN);
  const lOut = (max + min) / 2;
  let hOut: number, sOut: number;
  if (max === min) {
    hOut = 0; sOut = 0;
  } else {
    const d = max - min;
    sOut = lOut > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rN) hOut = (gN - bN) / d + (gN < bN ? 6 : 0);
    else if (max === gN) hOut = (bN - rN) / d + 2;
    else hOut = (rN - gN) / d + 4;
    hOut /= 6;
  }
  return `hsl(${Math.round(hOut * 360)}, ${Math.round(sOut * 100)}%, ${Math.round(lOut * 100)}%)`;
};

const linear = (p: number) => p;

const cubicInOut = (p: number) => {
  var m = p - 1,
    t = p * 2;
  if (t < 1) return p * t * t;
  return 1 + m * m * m * 4;
};

const cubicIn = (p: number) => {
  return p * p * p;
};

const quintIn = (p: number) => {
  return p * p * p * p * p;
};

const bscale = (byte: number, max: number) => Math.round((byte / 255) * max);

// Util for keeping hue range in 0-360 positive
const clampHue = (h: number) => {
  if (h >= 0) {
    return h % 360.0;
  } else {
    return 360 + (h % 360);
  }
};

// scale byte in range min and max
const bScaleRange = (byte: number, min: number, max: number) => {
  return bscale(byte, max - min) + min;
};

export const lerpHueFn = (optionNum: number, direction: number) => {
  const option = optionNum % 4;
  const multiplier = direction ? 1 : -1;
  switch (option) {
    case 0: {
      return function (hue: number, pct: number) {
        let endHue = hue + multiplier * 10;
        return clampHue(linear(1.0 - pct) * hue + linear(pct) * endHue);
      };
    }
    case 1: {
      return function (hue: number, pct: number) {
        let endHue = hue + multiplier * 30;
        return clampHue(linear(1.0 - pct) * hue + linear(pct) * endHue);
      };
    }
    case 2: {
      return function (hue: number, pct: number) {
        let endHue = hue + multiplier * 50;
        let lerpPercent = cubicInOut(pct);
        return clampHue(linear(1.0 - lerpPercent) * hue + lerpPercent * endHue);
      };
    }
    case 3:
    default: {
      return function (hue: number, pct: number) {
        let endHue = hue + multiplier * 60 * bscale(optionNum, 1.0) + 30;
        let lerpPercent = cubicInOut(pct);
        return clampHue((1.0 - lerpPercent) * hue + lerpPercent * endHue);
      };
    }
  }
};

const lerpLightnessFn = (optionNum: number) => {
  switch (optionNum) {
    case 0: {
      return function (start: number, end: number, pct: number) {
        let lerpPercent = quintIn(pct);
        return (1.0 - lerpPercent) * start + lerpPercent * end;
      };
    }
    case 1:
    default: {
      return function (start: number, end: number, pct: number) {
        let lerpPercent = cubicIn(pct);
        return (1.0 - lerpPercent) * start + lerpPercent * end;
      };
    }
  }
};

const lerpSaturationFn = (optionNum: number) => {
  switch (optionNum) {
    case 0: {
      return function (start: number, end: number, pct: number) {
        let lerpPercent = quintIn(pct);
        return (1.0 - lerpPercent) * start + lerpPercent * end;
      };
    }
    case 1:
    default: {
      return function (start: number, end: number, pct: number) {
        let lerpPercent = linear(pct);
        return (1.0 - lerpPercent) * start + lerpPercent * end;
      };
    }
  }
};


export const gradientForAddress = (address: string) => {
  const bytes = arrayify(address).reverse();
  const hueShiftFn = lerpHueFn(bytes[3], bytes[6] % 2);
  const startHue = bscale(bytes[12], 360);
  const startLightness = bScaleRange(bytes[2], 32, 69.5);
  const endLightness =
    (97 + bScaleRange(bytes[8], 72, 97)) / 2;
  let startSaturation = bScaleRange(bytes[7], 81, 97);
  let endSaturation = Math.min(
    startSaturation - 10,
    bScaleRange(bytes[10], 70, 92)
  );

  const lightnessShiftFn = lerpLightnessFn(bytes[5] % 2);
  const saturationShiftFn = lerpSaturationFn(bytes[3] % 2);
  const inputs = [
    {
      h: hueShiftFn(startHue, 0),
      s: saturationShiftFn(startSaturation, endSaturation, 1),
      l: lightnessShiftFn(startLightness, endLightness, 1)
    },
    {
      h: hueShiftFn(startHue, 0.1),
      s: saturationShiftFn(startSaturation, endSaturation, 0.9),
      l: lightnessShiftFn(startLightness, endLightness, 0.9)
    },
    {
      h: hueShiftFn(startHue, 0.7),
      s: saturationShiftFn(startSaturation, endSaturation, 0.7),
      l: lightnessShiftFn(startLightness, endLightness, 0.7)
    },
    {
      h: hueShiftFn(startHue, 0.9),
      s: saturationShiftFn(startSaturation, endSaturation, 0.2),
      l: lightnessShiftFn(startLightness, endLightness, 0.2)
    },
    {
      h: hueShiftFn(startHue, 1),
      s: saturationShiftFn(startSaturation, endSaturation, 0),
      l: startLightness
    }
  ];

  return inputs.map(c => hslString(c.h, c.s, c.l));
};
