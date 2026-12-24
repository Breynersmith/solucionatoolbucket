import { boardImageSize } from './utils';

describe('boardImageSize', () => {
  const area = { width: 1500, height: 740 };

  it('no amplía una imagen pequeña', () => {
    expect(boardImageSize({ width: 300, height: 200 }, area)).toEqual({
      width: 300,
      height: 200
    });
  });

  it('reduce una imagen alta para que quepa en el lienzo, con su forma', () => {
    const { width, height } = boardImageSize({ width: 1000, height: 1100 }, area);
    expect(height).toBeCloseTo(740 * 0.7);
    expect(width / height).toBeCloseTo(1000 / 1100);
  });

  it('reduce una imagen ancha por el ancho', () => {
    const { width, height } = boardImageSize({ width: 4000, height: 1000 }, area);
    expect(width).toBeCloseTo(1500 * 0.6);
    expect(height).toBeCloseTo(225);
  });

  it('sin lienzo medido usa la caja antigua (950 x 800) como máximo', () => {
    const { width, height } = boardImageSize(
      { width: 1900, height: 1000 },
      { width: 0, height: 0 }
    );
    expect(width).toBeCloseTo(950);
    expect(height).toBeCloseTo(500);
  });

  it('sin medidas de imagen devuelve 0', () => {
    expect(boardImageSize(null, area)).toEqual({ width: 0, height: 0 });
  });
});

describe('boardImageArea', () => {
  const { boardImageArea, BOARD_IMAGE_AREA } = require('./utils');

  it('en cualquier pantalla de ordenador la imagen mide lo mismo', () => {
    const big = boardImageSize(
      { width: 3000, height: 2000 },
      boardImageArea({ width: 1880, height: 960 })
    );
    const laptop = boardImageSize(
      { width: 3000, height: 2000 },
      boardImageArea({ width: 1366, height: 700 })
    );
    // Con barras más altas (el admin) queda menos alto libre: mide lo mismo
    const shortBar = boardImageSize(
      { width: 3000, height: 2000 },
      boardImageArea({ width: 1584, height: 626 })
    );
    expect(big).toEqual(laptop);
    expect(shortBar).toEqual(laptop);
    expect(boardImageArea(null)).toEqual(BOARD_IMAGE_AREA);
  });

  it('en una pantalla más pequeña se usa lo que se ve', () => {
    expect(boardImageArea({ width: 400, height: 700 })).toEqual({
      width: 400,
      height: BOARD_IMAGE_AREA.height
    });
  });
});

describe('imágenes subidas antes del cambio', () => {
  const { legacyBoardImageSize, isLegacyImage, IMAGE_FIT_VERSION } = require('./utils');

  it('se ven con el tamaño de siempre para que lo dibujado encima siga en su sitio', () => {
    expect(legacyBoardImageSize({ width: 2000, height: 1000 }, 1600)).toEqual({
      width: 950,
      height: 475
    });
    expect(legacyBoardImageSize({ width: 600, height: 800 }, 1600)).toEqual({
      width: 600,
      height: 800
    });
    expect(legacyBoardImageSize({ width: 300, height: 300 }, 1600)).toEqual({
      width: 650,
      height: 650
    });
    expect(legacyBoardImageSize({ width: 1000, height: 500 }, 400)).toEqual({
      width: 360,
      height: 180
    });
  });

  it('solo las nuevas llevan la marca del tamaño nuevo', () => {
    expect(isLegacyImage({ url: 'a.png' })).toBe(true);
    expect(isLegacyImage({ url: 'a.png', imageFit: IMAGE_FIT_VERSION })).toBe(false);
  });
});
