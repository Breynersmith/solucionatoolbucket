import { getLocalImagePos, setLocalImagePos } from './localImagePos';

describe('posición propia de cada imagen', () => {
  beforeEach(() => window.localStorage.clear());

  it('sin moverla no hay posición propia', () => {
    expect(getLocalImagePos('img-1')).toBeNull();
  });

  it('guarda y devuelve la posición de cada imagen por separado', () => {
    setLocalImagePos('img-1', 120, 80);
    setLocalImagePos('img-2', 10, 20);
    expect(getLocalImagePos('img-1')).toEqual({ x: 120, y: 80 });
    expect(getLocalImagePos('img-2')).toEqual({ x: 10, y: 20 });
  });

  it('ignora valores que no son números y datos rotos', () => {
    setLocalImagePos('img-1', NaN, 5);
    expect(getLocalImagePos('img-1')).toBeNull();
    window.localStorage.setItem('branak_img_pos', '{roto');
    expect(getLocalImagePos('img-1')).toBeNull();
  });
});
