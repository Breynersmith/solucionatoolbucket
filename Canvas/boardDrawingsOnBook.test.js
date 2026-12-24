// Las cajas de las fotos sin Konva de verdad (en jest no hay canvas): sin
// girar, la caja es el rectángulo
import { buildLayout, mapShape, mapPoint } from '../bookLayout';
import { frameFit } from '../bookFrame';
import { previewFrame } from 'components/DigitalBook/components/SlidePreview/previewFrame';
import { bookContentFit, slideBoxList } from './slideLayout';
import { shapeEnum } from 'components/DigitalBook/components/Slide/slide-types';
import {
  BOARD_REFERENCE,
  boardReference,
  boardToStage,
  boardShapeOffset,
  splitBoardDrawings,
  placeBoardShape,
  shapeEnd,
  withReferenceEnd,
  withReferenceEnds
} from './boardDrawingsOnBook';

jest.mock('konva', () => {
  class Rect {
    constructor(o) {
      this.o = o;
    }
    getClientRect() {
      const { x, y, width, height } = this.o;
      return { x, y, width, height };
    }
    destroy() {}
  }
  return { Rect };
});

// Un slide como el P4: cuatro fotos repartidas
const SLIDE = [
  { id: 'flores', shape: shapeEnum.image, x: 40, y: 30, width: 420, height: 520 },
  { id: 'nina', shape: shapeEnum.image, x: 480, y: 60, width: 300, height: 560 },
  { id: 'azul', shape: shapeEnum.image, x: 850, y: 90, width: 420, height: 400 },
  { id: 'banksy', shape: shapeEnum.image, x: 860, y: 530, width: 300, height: 160 }
];

// El reparto de una pantalla de width × height, como en la clase (Canvas)
const device = (width, height) => {
  const fit = frameFit(previewFrame(width, height), { left: 0, top: 0 });
  const content = bookContentFit(fit, SLIDE);
  const { box, span } = content.bookContent;
  const list = slideBoxList(SLIDE);
  const layout = buildLayout(
    list.map(item => item.box),
    box,
    span
  );
  const shiftOf = id => layout.shifts[list.findIndex(item => item.id === id)];
  return { layout, shiftOf };
};

// Dónde se pinta (unidades del Stage) el ancla de un trazo de la pizarra
const placed = (shape, ref, dev) => {
  const at = boardToStage(ref, { x: shape.x, y: shape.y });
  const off = boardShapeOffset(shape, ref, dev.layout);
  return { x: at.x + off.x, y: at.y + off.y };
};

describe('boardOnBook: lo dibujado en la pizarra, encima del libro', () => {
  const ref = boardReference(SLIDE);

  it('mide el libro en la pantalla de referencia', () => {
    expect(ref).not.toBeNull();
    expect(ref.scale).toBeGreaterThan(0);
    expect(BOARD_REFERENCE).toEqual({ width: 1366, height: 768 });
  });

  it('en la pantalla de referencia no se mueve nada', () => {
    const here = device(BOARD_REFERENCE.width, BOARD_REFERENCE.height);
    [
      [300, 300],
      [700, 400],
      [1200, 500],
      [60, 650]
    ].forEach(([x, y]) => {
      const off = boardShapeOffset({ shapeType: 'TEXT', x, y }, ref, here.layout);
      expect(Math.abs(off.x)).toBeLessThan(1e-3);
      expect(Math.abs(off.y)).toBeLessThan(1e-3);
    });
  });

  it('cae en el mismo punto de su ficha en la PC y en el celular', () => {
    const pc = device(1500, 900);
    const cel = device(844, 390);
    const alto = device(390, 844);
    // Un punto dentro de cada foto en la pantalla de referencia
    SLIDE.forEach(piece => {
      const inSlide = { x: piece.x + piece.width * 0.3, y: piece.y + piece.height * 0.6 };
      const refShift = device(BOARD_REFERENCE.width, BOARD_REFERENCE.height).shiftOf(
        piece.id
      );
      // En píxeles de la pizarra de referencia
      const shape = {
        shapeType: 'PENCIL',
        x: (inSlide.x + refShift.x) * ref.scale + ref.x,
        y: (inSlide.y + refShift.y) * ref.scale + ref.y
      };
      const rel = dev => {
        const p = placed(shape, ref, dev);
        const s = dev.shiftOf(piece.id);
        return { x: p.x - (piece.x + s.x), y: p.y - (piece.y + s.y) };
      };
      const a = rel(pc);
      [rel(cel), rel(alto)].forEach(b => {
        expect(b.x).toBeCloseTo(a.x, 3);
        expect(b.y).toBeCloseTo(a.y, 3);
      });
      expect(a.x).toBeCloseTo(piece.width * 0.3, 3);
      expect(a.y).toBeCloseTo(piece.height * 0.6, 3);
    });
  });

  it('lo movido con la mano cuenta para la ficha', () => {
    const cel = device(844, 390);
    const shape = { shapeType: 'PENCIL', x: 10, y: 10, moveX: 0, moveY: 0 };
    const moved = { ...shape, moveX: 900, moveY: 300 };
    const off = boardShapeOffset(shape, ref, cel.layout);
    const offMoved = boardShapeOffset(moved, ref, cel.layout);
    expect(offMoved).not.toEqual(off);
  });

  it('sin ancla ni referencia no se desplaza', () => {
    expect(boardShapeOffset({ shapeType: 'PENCIL' }, ref, null)).toEqual({ x: 0, y: 0 });
    expect(boardShapeOffset({ x: 1, y: 2 }, null, null)).toEqual({ x: 0, y: 0 });
    expect(boardReference(null)).toBeNull();
  });
});

describe('splitBoardDrawings', () => {
  it('lo de una imagen va aparte; lo demás, con las fichas', () => {
    const shapes = { a: { x: 1, y: 1 }, b: { x: 2, y: 2, attachedTo: 'img1' } };
    const out = splitBoardDrawings(shapes, { scale: 1 });
    expect(Object.keys(out.free)).toEqual(['a']);
    expect(Object.keys(out.onImage)).toEqual(['b']);
  });

  it('sin referencia todo va como antes (en la pantalla)', () => {
    const shapes = { a: { x: 1, y: 1 } };
    expect(splitBoardDrawings(shapes, null)).toEqual({
      onImage: shapes,
      free: null,
      reference: null
    });
    expect(splitBoardDrawings(null, null).onImage).toBeNull();
  });
});

describe('placeBoardShape: lo que une dos fichas', () => {
  const ref = boardReference(SLIDE);
  const refDev = device(BOARD_REFERENCE.width, BOARD_REFERENCE.height);
  // Punto de una ficha (fracción fx, fy) en píxeles de la pizarra de referencia
  const boardPoint = (id, fx, fy) => {
    const piece = SLIDE.find(p => p.id === id);
    const s = refDev.shiftOf(id);
    return {
      x: (piece.x + piece.width * fx + s.x) * ref.scale + ref.x,
      y: (piece.y + piece.height * fy + s.y) * ref.scale + ref.y
    };
  };
  // Dónde queda un punto del trazo ya colocado, respecto a una ficha (fracción)
  const relTo = (id, dev, point, placedShape) => {
    const piece = SLIDE.find(p => p.id === id);
    const s = dev.shiftOf(id);
    const at = boardToStage(ref, {
      x: point.x + placedShape.x,
      y: point.y + placedShape.y
    });
    return {
      x: (at.x - (piece.x + s.x)) / piece.width,
      y: (at.y - (piece.y + s.y)) / piece.height
    };
  };

  it('una raya de las flores al grafiti empieza y acaba en su sitio en todas las pantallas', () => {
    const a = boardPoint('flores', 0.5, 0.5);
    const b = boardPoint('banksy', 0.4, 0.5);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 30 };
    const shape = {
      shapeType: 'PENCIL',
      data: `M${a.x},${a.y}Q${mid.x},${mid.y},${b.x},${b.y}`
    };
    [device(1500, 900), device(844, 390), device(390, 844), refDev].forEach(dev => {
      const p = placeBoardShape(shape, ref, dev.layout);
      const nums = p.shape.data.match(/-?\d*\.?\d+/g).map(Number);
      const start = { x: nums[0], y: nums[1] };
      const end = { x: nums[nums.length - 2], y: nums[nums.length - 1] };
      const s = relTo('flores', dev, start, p);
      const e = relTo('banksy', dev, end, p);
      expect(s.x).toBeCloseTo(0.5, 2);
      expect(s.y).toBeCloseTo(0.5, 2);
      expect(e.x).toBeCloseTo(0.4, 2);
      expect(e.y).toBeCloseTo(0.5, 2);
    });
  });

  it('una línea (points) y un recuadro también se estiran hasta su ficha', () => {
    const a = boardPoint('nina', 0.5, 0.3);
    const b = boardPoint('azul', 0.6, 0.6);
    const line = { shapeType: 'SEGMENT', points: [a.x, a.y, b.x, b.y] };
    const square = {
      shapeType: 'SQUARE',
      x: a.x,
      y: a.y,
      width: b.x - a.x,
      height: b.y - a.y
    };
    const cel = device(844, 390);
    const pl = placeBoardShape(line, ref, cel.layout);
    const e = relTo('azul', cel, { x: pl.shape.points[2], y: pl.shape.points[3] }, pl);
    expect(e.x).toBeCloseTo(0.6, 2);
    expect(e.y).toBeCloseTo(0.6, 2);
    const ps = placeBoardShape(square, ref, cel.layout);
    const corner = relTo('azul', cel, shapeEnd(ps.shape), ps);
    expect(corner.x).toBeCloseTo(0.6, 2);
    expect(corner.y).toBeCloseTo(0.6, 2);
  });

  it('lo que empieza y acaba en la misma ficha no se deforma', () => {
    const a = boardPoint('flores', 0.2, 0.2);
    const b = boardPoint('flores', 0.8, 0.7);
    const shape = { shapeType: 'SEGMENT', points: [a.x, a.y, b.x, b.y] };
    const p = placeBoardShape(shape, ref, device(844, 390).layout);
    expect(p.shape).toBe(shape);
  });

  it('shapeEnd: el final de cada tipo de trazo', () => {
    expect(shapeEnd({ points: [1, 2, 3, 4, 5, 6] })).toEqual({ x: 5, y: 6 });
    expect(shapeEnd({ data: 'M1,2Q3,4,5,6L7,8' })).toEqual({ x: 7, y: 8 });
    expect(shapeEnd({ shapeType: 'SQUARE', x: 1, y: 2, width: 10, height: 20 })).toEqual({
      x: 11,
      y: 22
    });
    expect(shapeEnd({ shapeType: 'CIRCLE', x: 1, y: 2 })).toBeNull();
  });
});

describe('withReferenceEnd: trazos del libro de antes de guardar dónde acaban', () => {
  const ref = boardReference(SLIDE);
  const refDev = device(BOARD_REFERENCE.width, BOARD_REFERENCE.height);
  // Un trazo del libro dibujado en la referencia, como se guardaba antes: los
  // puntos de la pantalla menos el desplazamiento de su ancla, sin endX
  const legacy = (from, to) => {
    const A = { x: from.x, y: from.y };
    const sA = refDev.shiftOf(from.id);
    const screenEnd = {
      x: to.x + refDev.shiftOf(to.id).x,
      y: to.y + refDev.shiftOf(to.id).y
    };
    const stored = { x: screenEnd.x - sA.x, y: screenEnd.y - sA.y };
    return {
      shapeType: 'PENCIL',
      anchorX: A.x,
      anchorY: A.y,
      data: `M${A.x},${A.y}L${stored.x},${stored.y}`
    };
  };
  const ends = out => {
    const n = out.data.match(/-?\d*\.?\d+/g).map(Number);
    return {
      start: { x: n[0], y: n[1] },
      end: { x: n[n.length - 2], y: n[n.length - 1] }
    };
  };
  const flores = { id: 'flores', x: 250, y: 300 };
  const banksy = { id: 'banksy', x: 1000, y: 600 };

  it('en la pantalla de referencia se ve igual que antes', () => {
    const shape = legacy(flores, banksy);
    const before = ends(mapShape(shape, refDev.layout));
    const after = ends(mapShape(withReferenceEnd(shape, ref), refDev.layout));
    expect(after.start.x).toBeCloseTo(before.start.x, 1);
    expect(after.end.x).toBeCloseTo(before.end.x, 1);
    expect(after.end.y).toBeCloseTo(before.end.y, 1);
  });

  it('en el celular acaba en la misma ficha que en la referencia', () => {
    const shape = withReferenceEnd(legacy(flores, banksy), ref);
    expect(shape.endX).toBeCloseTo(banksy.x, 1);
    expect(shape.endY).toBeCloseTo(banksy.y, 1);
    [device(844, 390), device(390, 844), device(1500, 900)].forEach(dev => {
      const { start, end } = ends(mapShape(shape, dev.layout));
      const s = dev.shiftOf('flores');
      const e = dev.shiftOf('banksy');
      expect(start.x).toBeCloseTo(flores.x + s.x, 1);
      expect(start.y).toBeCloseTo(flores.y + s.y, 1);
      expect(end.x).toBeCloseTo(banksy.x + e.x, 1);
      expect(end.y).toBeCloseTo(banksy.y + e.y, 1);
    });
  });

  it('no toca lo que ya guarda su final, lo que no tiene ancla ni lo que no es un trazo', () => {
    const withEnd = { ...legacy(flores, banksy), endX: 1, endY: 2, endDX: 0, endDY: 0 };
    expect(withReferenceEnd(withEnd, ref)).toBe(withEnd);
    const noAnchor = { shapeType: 'PENCIL', data: 'M1,2L3,4' };
    expect(withReferenceEnd(noAnchor, ref)).toBe(noAnchor);
    const text = { shapeType: 'TEXT', x: 1, y: 2, anchorX: 1, anchorY: 2, text: 'a' };
    expect(withReferenceEnd(text, ref)).toBe(text);
    const shapes = { a: noAnchor };
    expect(withReferenceEnds(shapes, ref)).toBe(shapes);
    expect(mapPoint(null, { x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});
