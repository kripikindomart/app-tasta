// Physical dimensions in PDF points, with Word dimensions derived in twips.
const paper = {
  A4: [595.276, 841.89],
  F4: [612, 936],
  Legal: [612, 1008],
  Letter: [612, 792],
};

export function paperPoints(name) {
  return paper[name] ?? paper.A4;
}

export function wordPaper(name) {
  const [width, height] = paperPoints(name);
  return { width: Math.round(width * 20), height: Math.round(height * 20) };
}
