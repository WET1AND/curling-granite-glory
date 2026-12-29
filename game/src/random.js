// Deterministic seeded PRNG (mulberry32). All AI choices, noise sigma and gameplay
// randomness flow from instances of this generator (seeded by ?seed= in the URL).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SeededRandom {
  constructor(seed = 20261228) {
    this.seed = seed >>> 0;
    this.next = mulberry32(this.seed);
  }

  float(min = 0, max = 1) {
    return min + (max - min) * this.next();
  }

  int(min, maxInclusive) {
    return Math.floor(this.float(min, maxInclusive + 1));
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length) % list.length];
  }

  // Approximate normal distribution via sum of 4 uniforms (fast, bounded tails).
  normal(sigma = 1) {
    const s = (this.next() + this.next() + this.next() + this.next() - 2) / Math.sqrt(1 / 3);
    return s * sigma;
  }
}
