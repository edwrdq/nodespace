// Keeps a sample of where a watched program has been: evenly spaced, and never more than a few thousand places.
export function trace(most = 4000) {
  let pcs = [], every = 1;                    // functions run between two samples
  return {
    add(pc) {
      pcs.push(pc);
      if (pcs.length >= most) { pcs = pcs.filter((_, i) => i % 2 === 0); every *= 2; }
      return every;
    },
    places: () => pcs,
  };
}
