import { boardSize } from './utils';

const stage = baseScale => ({
  getAttr: key => (key === 'baseScale' ? baseScale : undefined)
});

describe('boardSize', () => {
  it('no cambia nada en la pizarra normal', () => {
    expect(boardSize(stage(1), 4)).toBe(4);
    expect(boardSize(stage(undefined), 4)).toBe(4);
    expect(boardSize(null, 4)).toBe(4);
  });
  it('pasa el grosor de la pantalla a coordenadas del slide', () => {
    expect(boardSize(stage(2), 4)).toBe(2);
    expect(boardSize(stage(0.5), 4)).toBe(8);
  });
  it('ignora escalas no válidas', () => {
    expect(boardSize(stage(0), 4)).toBe(4);
    expect(boardSize(stage(-1), 4)).toBe(4);
    expect(boardSize(stage(NaN), 4)).toBe(4);
  });
});

describe('getStagePointerPosition en el libro', () => {
  const { buildLayout, mapShape } = require('../bookLayout');
  const { getStagePointerPosition, gestureAnchor } = require('./utils');
  // Como el slide «TESTING SIZES»: niña y niño casi pegados (en pantalla se
  // separan y entre ellos queda un hueco sin slide debajo)
  const boxes = [
    { x: 0, y: 0, width: 440, height: 540 },
    { x: 430, y: 10, width: 330, height: 560 },
    { x: 770, y: 0, width: 574, height: 520 },
    { x: 60, y: 590, width: 1180, height: 150 }
  ];
  const layout = buildLayout(
    boxes,
    { width: 1344, height: 752 },
    { width: 2400, height: 752 }
  );
  const fakeStage = pointer => ({
    getPointerPosition: () => pointer,
    getAbsoluteTransform: () => ({ copy: () => ({ invert: () => ({ point: p => p }) }) }),
    getAttr: key => (key === 'bookLayout' ? layout : undefined)
  });
  const down = () => document.dispatchEvent(new Event('pointerdown'));

  it('lo dibujado se ve donde y como se dibujó, también en los huecos', () => {
    for (let sx = 0; sx < 2400; sx += 37) {
      const screen = [
        { x: sx, y: 300 },
        { x: sx + 100, y: 300 },
        { x: sx + 100, y: 380 }
      ];
      down();
      const saved = screen.map(p => getStagePointerPosition(fakeStage(p)));
      const shape = {
        shapeType: 'SEGMENT',
        points: saved.flatMap(p => [p.x, p.y]),
        ...gestureAnchor()
      };
      const shown = mapShape(shape, layout).points;
      screen.forEach((p, i) => {
        expect(shown[2 * i]).toBeCloseTo(p.x, 5);
        expect(shown[2 * i + 1]).toBeCloseTo(p.y, 5);
      });
    }
  });

  it('en la pizarra normal no hay ancla', () => {
    down();
    const plain = { ...fakeStage({ x: 5, y: 6 }), getAttr: () => undefined };
    expect(getStagePointerPosition(plain)).toEqual({ x: 5, y: 6 });
    expect(gestureAnchor()).toEqual({});
  });
});

describe('clampStageOffset: la mano no saca la vista de la pizarra', () => {
  const { clampStageOffset } = require('./utils');
  const base = { scaleX: 1, scaleY: 1, x: 0, y: 0, width: 1000, height: 600 };

  it('al 100 % no se mueve', () => {
    expect(clampStageOffset({ ...base, offsetX: 900, offsetY: -500 })).toEqual({
      offsetX: 0,
      offsetY: 0
    });
  });

  it('con zoom se recorre solo lo ampliado', () => {
    // Al 200 % desde la esquina: se ve la mitad, se puede correr la otra mitad
    const zoom = { ...base, scaleX: 2, scaleY: 2 };
    expect(clampStageOffset({ ...zoom, offsetX: 300, offsetY: 100 })).toEqual({
      offsetX: 300,
      offsetY: 100
    });
    expect(clampStageOffset({ ...zoom, offsetX: 5000, offsetY: -50 })).toEqual({
      offsetX: 500,
      offsetY: 0
    });
  });

  it('alejada, la pizarra no sale de la pantalla', () => {
    // Al 50 %, centrada: la pizarra ocupa la mitad y puede ir de lado a lado
    const out = { ...base, scaleX: 0.5, scaleY: 0.5, x: 250, y: 150 };
    expect(clampStageOffset({ ...out, offsetX: -10000, offsetY: 10000 })).toEqual({
      offsetX: -500,
      offsetY: 300
    });
  });
});
