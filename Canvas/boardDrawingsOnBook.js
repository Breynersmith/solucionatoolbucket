import {
  buildLayout,
  mapPoint,
  unmapPoint,
  shapeAnchor,
  mapPathData
} from '../bookLayout';
import { frameFit } from '../bookFrame';
import { previewFrame } from 'components/DigitalBook/components/SlidePreview/previewFrame';
import { bookContentFit, slideBoxList } from './slideLayout';

// Lo dibujado en la pizarra normal se ve también encima del libro. Antes se
// pintaba en el mismo sitio de la pantalla (una unidad de la pizarra = un
// píxel) y, como las fichas del slide se reparten distinto en cada pantalla,
// en el celular caía sobre otra ficha que en la PC (el cliente, 2026-12-21:
// tiene que verse igual en la PC y en el celular).
//
// Ahora cada trazo se lleva al slide con una pantalla de referencia fija (un
// portátil, donde la pizarra va al 100%): en ella se mira sobre qué punto del
// slide cae su ancla (donde se empezó a dibujar). En cada pantalla el trazo
// se pinta entero, con su forma, desplazado con la ficha de ese punto, como
// lo dibujado en el libro (bookLayout, mapShape). Así cae sobre la misma
// ficha en cualquier pantalla.

/** Ventana de la pantalla de referencia (la pizarra del portátil, BOARD_VIEW) */
export const BOARD_REFERENCE = { width: 1366, height: 768 };

let referenceCache = { shapes: null, value: null };

/**
 * El libro en la pantalla de referencia para el slide de shapes: { scale, x,
 * y, layout }. scale, x, y: unidades del slide → píxeles (la pizarra al
 * 100%); layout: su reparto. null si el slide no tiene nada que medir.
 */
export const boardReference = shapes => {
  if (!Array.isArray(shapes)) return null;
  if (referenceCache.shapes === shapes) return referenceCache.value;
  const frame = previewFrame(BOARD_REFERENCE.width, BOARD_REFERENCE.height);
  const fit = frameFit(frame, { left: 0, top: 0 });
  const content = fit && bookContentFit(fit, shapes);
  let value = null;
  if (content && content.bookContent && content.scale > 0) {
    const { box, span } = content.bookContent;
    const layout = buildLayout(
      slideBoxList(shapes).map(item => item.box),
      box,
      span
    );
    value = { scale: content.scale, x: content.stageX, y: content.stageY, layout };
  }
  referenceCache = { shapes, value };
  return value;
};

/**
 * Punto de la pizarra (unidades de la pizarra, como se guardan) → unidades
 * del Stage del libro en la pantalla de referencia, sin el reparto
 */
export const boardToStage = (ref, point) => ({
  x: (point.x - ref.x) / ref.scale,
  y: (point.y - ref.y) / ref.scale
});

const offsets = new WeakMap();

/**
 * Cuánto se desplaza (unidades del Stage) un trazo de la pizarra en esta
 * pantalla, ya pasado al Stage con boardToStage: lo que separa el reparto de
 * esta pantalla del de la referencia en el punto del slide de su ancla
 * (con lo movido con la mano). layout: el reparto de esta pantalla.
 */
export const boardShapeOffset = (shape, ref, layout) => {
  const none = { x: 0, y: 0 };
  if (!shape || !ref) return none;
  const cached = offsets.get(shape);
  if (cached && cached.ref === ref && cached.layout === layout) return cached.value;
  const anchor = shapeAnchor(shape);
  let value = none;
  if (anchor) {
    const at = boardToStage(ref, {
      x: anchor.x + (Number(shape.moveX) || 0),
      y: anchor.y + (Number(shape.moveY) || 0)
    });
    // El punto del slide donde cae en la referencia y donde va aquí
    const slidePoint = ref.layout ? unmapPoint(ref.layout, at) : at;
    const here = layout ? mapPoint(layout, slidePoint) : slidePoint;
    value = { x: here.x - at.x, y: here.y - at.y };
  }
  offsets.set(shape, { ref, layout, value });
  return value;
};

/**
 * Separa lo dibujado en la pizarra que se ve encima del libro: onImage, lo
 * que va con una imagen subida (withImageOffsets le puso attachedTo; sigue a
 * la imagen, en el mismo sitio de la pantalla) y free, lo demás (va con las
 * fichas). Sin referencia (slide sin nada que medir) todo va como antes.
 */
export const splitBoardDrawings = (shapes, reference) => {
  if (!shapes || !reference)
    return { onImage: shapes || null, free: null, reference: null };
  const onImage = {};
  const free = {};
  Object.keys(shapes).forEach(key => {
    const shape = shapes[key];
    if (!shape) return;
    if (shape.attachedTo) onImage[key] = shape;
    else free[key] = shape;
  });
  return { onImage, free, reference };
};

// Números de un trazo de Path: todos van en pares x, y (como bookLayout)
const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
const num = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

/** Donde acaba un trazo (unidades de la pizarra, sin lo movido) o null */
export const shapeEnd = shape => {
  if (!shape) return null;
  if (Array.isArray(shape.points) && shape.points.length >= 4) {
    const n = shape.points.length - (shape.points.length % 2);
    return { x: Number(shape.points[n - 2]), y: Number(shape.points[n - 1]) };
  }
  if (typeof shape.data === 'string') {
    const values = shape.data.match(NUMBER);
    if (values && values.length >= 4) {
      const n = values.length - (values.length % 2);
      return { x: Number(values[n - 2]), y: Number(values[n - 1]) };
    }
  }
  if (
    shape.shapeType === 'SQUARE' &&
    [shape.x, shape.y, shape.width, shape.height].every(num)
  ) {
    return {
      x: Number(shape.x) + Number(shape.width),
      y: Number(shape.y) + Number(shape.height)
    };
  }
  return null;
};

const pointOffset = (ref, layout, point) => {
  const at = boardToStage(ref, point);
  const slidePoint = ref.layout ? unmapPoint(ref.layout, at) : at;
  const here = layout ? mapPoint(layout, slidePoint) : slidePoint;
  return { x: here.x - at.x, y: here.y - at.y };
};

const mapPairs = (points, fn) => {
  const out = points.slice();
  for (let i = 0; i + 1 < points.length; i += 2) {
    const p = fn({ x: Number(points[i]), y: Number(points[i + 1]) });
    out[i] = p.x;
    out[i + 1] = p.y;
  }
  return out;
};

const placed = new WeakMap();

/**
 * Un trazo de la pizarra listo para pintarlo encima del libro en esta
 * pantalla: { shape, x, y }. x, y: cuánto se traslada entero (unidades de la
 * pizarra, con lo movido con la mano), lo de la ficha de su ancla. Si acaba
 * sobre otra ficha que en la referencia se desplaza distinto, el trazo se
 * estira poco a poco hasta ella (0 en el ancla, 1 en el final), como lo
 * dibujado en el libro (bookLayout, endStretch): una raya de las flores al
 * niño acaba en el niño en la PC y en el celular.
 */
export const placeBoardShape = (shape, ref, layout) => {
  const moveX = Number(shape && shape.moveX) || 0;
  const moveY = Number(shape && shape.moveY) || 0;
  if (!shape || !ref) return { shape, x: moveX, y: moveY };
  const cached = placed.get(shape);
  if (cached && cached.ref === ref && cached.layout === layout) return cached.value;
  const off = boardShapeOffset(shape, ref, layout);
  let value = { shape, x: off.x * ref.scale + moveX, y: off.y * ref.scale + moveY };
  const anchor = shapeAnchor(shape);
  const end = anchor && shapeEnd(shape);
  if (end) {
    const vx = end.x - anchor.x;
    const vy = end.y - anchor.y;
    const len2 = vx * vx + vy * vy;
    if (len2 > 1) {
      const e = pointOffset(ref, layout, { x: end.x + moveX, y: end.y + moveY });
      // Lo que el final se desplaza de más (unidades de la pizarra)
      const sx = (e.x - off.x) * ref.scale;
      const sy = (e.y - off.y) * ref.scale;
      if (Math.abs(sx) >= 0.01 || Math.abs(sy) >= 0.01) {
        const at = p =>
          Math.min(
            1,
            Math.max(0, ((p.x - anchor.x) * vx + (p.y - anchor.y) * vy) / len2)
          );
        const move = p => {
          const t = at(p);
          return { x: p.x + t * sx, y: p.y + t * sy };
        };
        const out = { ...shape };
        if (typeof shape.data === 'string') out.data = mapPathData(shape.data, move);
        if (Array.isArray(shape.points)) out.points = mapPairs(shape.points, move);
        if (shape.shapeType === 'SQUARE' && !Array.isArray(shape.points)) {
          out.width = Number(shape.width) + sx;
          out.height = Number(shape.height) + sy;
        }
        value = { ...value, shape: out };
      }
    }
  }
  placed.set(shape, { ref, layout, value });
  return value;
};

const completed = new WeakMap();

/**
 * Los trazos del libro dibujados antes de que se guardara dónde acaban
 * (anchorX sin endX, hasta el 2026-12-19) se movían enteros con la ficha
 * donde empiezan: una raya de las flores al niño acababa en el niño en la PC
 * y antes de llegar en el celular. No se sabe en qué pantalla se dibujaron:
 * se toma la de referencia (ref.layout). Se le pone el final donde quedaba en
 * ella (endX, endY en el slide; endDX, endDY: cuánto más se desplazaba que el
 * ancla), así en la referencia se ve igual que antes y en las demás pantallas
 * el final se estira hasta su ficha (bookLayout, mapShape). Lo demás no cambia.
 */
export const withReferenceEnd = (shape, ref) => {
  if (!shape || !ref || !ref.layout) return shape;
  if (!num(shape.anchorX) || !num(shape.anchorY) || num(shape.endX)) return shape;
  if (!(typeof shape.data === 'string' || Array.isArray(shape.points))) return shape;
  const cached = completed.get(shape);
  if (cached && cached.ref === ref) return cached.value;
  const anchor = { x: Number(shape.anchorX), y: Number(shape.anchorY) };
  const stored = shapeEnd(shape);
  let value = shape;
  if (stored) {
    const a = mapPoint(ref.layout, anchor);
    const sA = { x: a.x - anchor.x, y: a.y - anchor.y };
    // Donde se veía el final en la referencia y qué punto del slide es
    const screenEnd = { x: stored.x + sA.x, y: stored.y + sA.y };
    const end = unmapPoint(ref.layout, screenEnd);
    value = {
      ...shape,
      endX: end.x,
      endY: end.y,
      endDX: screenEnd.x - end.x - sA.x,
      endDY: screenEnd.y - end.y - sA.y
    };
  }
  completed.set(shape, { ref, value });
  return value;
};

/** withReferenceEnd para todas las figuras de un objeto { id: figura } */
export const withReferenceEnds = (shapes, ref) => {
  if (!shapes || !ref || !ref.layout) return shapes;
  let out = null;
  Object.keys(shapes).forEach(key => {
    const next = withReferenceEnd(shapes[key], ref);
    if (next === shapes[key]) return;
    if (!out) out = { ...shapes };
    out[key] = next;
  });
  return out || shapes;
};
