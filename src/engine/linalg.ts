/** Dense linear solve (Gaussian elimination without pivoting). Only for the diagonally dominant systems of the air model. */
export function solveDense(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    const ri = a[i], d = ri[i];
    for (let r = i + 1; r < n; r++) {
      const rr = a[r]; if (rr[i] === 0) continue;
      const f = rr[i] / d;
      rr[i] = 0;
      for (let c = i + 1; c < n; c++) if (ri[c] !== 0) rr[c] -= f * ri[c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]; const ri = a[i];
    for (let c = i + 1; c < n; c++) if (ri[c] !== 0) s -= ri[c] * x[c];
    x[i] = s / ri[i];
  }
  return x;
}
