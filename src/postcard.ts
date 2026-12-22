// A picture to send home.
import { SPECIES } from './rules.ts';
import { yearOf } from './story.ts';
import type { Fate } from './sim.ts';

const picture = (src: string): Promise<HTMLImageElement> => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = no;
  i.src = src;
});

export async function postcard(shot: HTMLCanvasElement, headline: string, fates: Fate[], pics: string[]): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 1200;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3ead7';
  g.fillRect(0, 0, 1200, 1200);
  g.drawImage(shot, 0, 0, 1200, 800);
  g.fillStyle = '#1d1a16';
  g.textBaseline = 'alphabetic';
  g.font = '600 58px "Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif';
  g.fillText(`${headline}.`, 56, 892, 1088);
  const faces = await Promise.all(pics.map(picture));
  fates.forEach((f, i) => {
    const x = 56 + i * 184;
    g.save();
    g.beginPath();
    g.roundRect(x, 926, 168, 150, 10);
    g.clip();
    if (f.extinctAt !== null) g.filter = 'grayscale(1) contrast(.8)';
    g.drawImage(faces[i]!, x, 917, 168, 168);
    g.restore();
    g.font = '600 24px Palatino, "Palatino Linotype", Georgia, serif';
    g.fillStyle = '#1d1a16';
    g.fillText(SPECIES[i]!.plural, x, 1108, 168);
    g.fillStyle = f.extinctAt === null ? '#1f5f3a' : '#8e2f2b';
    g.fillText(f.extinctAt === null ? `${f.alive} alive` : `gone, year ${yearOf(f.extinctAt)}`, x, 1138, 168);
  });
  g.fillStyle = '#6a5a45';
  g.font = '24px Palatino, "Palatino Linotype", Georgia, serif';
  g.fillText('Tick Tock Extinct, twelve years in a pocket watch', 56, 1178);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
}
