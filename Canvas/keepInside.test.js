import { keepInside, boardImageSize } from './utils';

// El lienzo del libro en píxeles de la pizarra
const paper = { x: 50, y: 40, width: 700, height: 400 };

describe('Paso 12: la imagen subida no sale del lienzo del libro', () => {
  it('dentro, se queda donde está', () => {
    expect(keepInside({ x: 100, y: 100 }, { width: 200, height: 100 }, paper)).toEqual({
      x: 100,
      y: 100
    });
  });
  it('fuera por arriba o a la izquierda, entra pegada al borde', () => {
    expect(keepInside({ x: 0, y: -30 }, { width: 200, height: 100 }, paper)).toEqual({
      x: 50,
      y: 40
    });
  });
  it('fuera por abajo o a la derecha, entra entera', () => {
    expect(keepInside({ x: 700, y: 420 }, { width: 200, height: 100 }, paper)).toEqual({
      x: 550,
      y: 340
    });
  });
  it('si es más grande que el lienzo, arriba a la izquierda', () => {
    expect(keepInside({ x: 300, y: 300 }, { width: 900, height: 500 }, paper)).toEqual({
      x: 50,
      y: 40
    });
  });
  it('en la pizarra normal (sin lienzo) no cambia nada', () => {
    expect(keepInside({ x: -10, y: 5000 }, { width: 10, height: 10 }, null)).toEqual({
      x: -10,
      y: 5000
    });
  });
  it('medida con el lienzo del libro, la imagen cabe en él', () => {
    const size = boardImageSize({ width: 3000, height: 2000 }, paper);
    expect(size.width).toBeLessThanOrEqual(paper.width);
    expect(size.height).toBeLessThanOrEqual(paper.height);
  });
});
