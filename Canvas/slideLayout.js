import Konva from 'konva';
import { shapeEnum } from 'components/DigitalBook/components/Slide/slide-types';
import { SLIDE_WIDTH, SLIDE_HEIGHT } from '../bookFrame';
import { buildLayout, contentFit } from '../bookLayout';

// Caja (en el padre) de un rectángulo local del nodo, con giro y escala
const transformedBox = (node, x, y, width, height) => {
  const t = node.getTransform();
  const corners = [
    t.point({ x, y }),
    t.point({ x: x + width, y }),
    t.point({ x, y: y + height }),
    t.point({ x: x + width, y: y + height })
  ];
  const xs = corners.map(c => c.x);
  const ys = corners.map(c => c.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top
  };
};

// Medidor de letras (un solo canvas para todos los textos)
let measureContext = null;
const glyphs = (node, text) => {
  try {
    if (!measureContext)
      measureContext = Konva.Util.createCanvasElement().getContext('2d');
    measureContext.font = node._getContextFont();
    // Como las pinta Konva: centradas en la línea
    measureContext.textBaseline = 'middle';
    measureContext.textAlign = 'left';
    const m = measureContext.measureText(text);
    if (!Number.isFinite(m.actualBoundingBoxAscent)) return null;
    return {
      left: -(m.actualBoundingBoxLeft || 0),
      right: m.actualBoundingBoxRight,
      ascent: m.actualBoundingBoxAscent,
      descent: m.actualBoundingBoxDescent
    };
  } catch (e) {
    return null;
  }
};

// Lo que ocupan las LETRAS de un texto, no su recuadro. El recuadro puede ser
// mucho más grande que la frase y salirse del slide (en el slide «TESTING
// SIZES» del cliente mide 1272×338 para una sola línea): se creía que el
// texto ocupaba todo eso y la composición quedaba pequeña y apiñada
const textBox = node => {
  const textArr = node.textArr || [];
  const padding = node.padding() || 0;
  const fontSize = node.fontSize();
  const lineHeightPx = node.lineHeight() * fontSize;
  const total = textArr.length * lineHeightPx;
  const boxWidth = node.width();
  const align = node.align();
  const vAlign = node.verticalAlign();
  let top = padding;
  if (vAlign === 'middle') top += (node.height() - total - padding * 2) / 2;
  else if (vAlign === 'bottom') top += node.height() - total - padding * 2;
  let left = Infinity;
  let right = -Infinity;
  let upper = Infinity;
  let lower = -Infinity;
  textArr.forEach((line, n) => {
    const text = String(line.text || '');
    if (!text.trim()) return;
    let x = padding;
    if (align === 'right') x += boxWidth - line.width - padding * 2;
    else if (align === 'center') x += (boxWidth - line.width - padding * 2) / 2;
    const middle = top + n * lineHeightPx + lineHeightPx / 2;
    const g = align === 'justify' ? null : glyphs(node, text);
    if (g) {
      left = Math.min(left, x + g.left);
      right = Math.max(right, x + g.right);
      upper = Math.min(upper, middle - g.ascent);
      lower = Math.max(lower, middle + g.descent);
    } else {
      // Sin medidas de letras: la línea entera
      const width = align === 'justify' ? boxWidth - padding * 2 : line.width;
      left = Math.min(left, x);
      right = Math.max(right, x + width);
      upper = Math.min(upper, middle - fontSize / 2);
      lower = Math.max(lower, middle + fontSize / 2);
    }
  });
  if (!(right > left) || !(lower > upper)) return null;
  return transformedBox(node, left, upper, right - left, lower - upper);
};

// Paso 12: caja de cada elemento del slide (imagen o texto) en coordenadas
// del slide, medida con Konva igual que se pinta (giro y escala incluidos)
const elementBox = el => {
  let node = null;
  try {
    if (el.shape === shapeEnum.text) {
      if (!String(el.text || '').trim()) return null; // texto vacío: no ocupa
      node = new Konva.Text({ ...el, lineHeight: 1.3, draggable: false });
      const tight = textBox(node);
      if (tight) return tight;
    } else if (el.shape === shapeEnum.image) {
      node = new Konva.Rect({
        x: el.x,
        y: el.y,
        width: el.width,
        height: el.height,
        rotation: el.rotation,
        scaleX: el.scaleX,
        scaleY: el.scaleY,
        offsetX: el.offsetX,
        offsetY: el.offsetY
      });
    } else return null;
    const r = node.getClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  } catch (e) {
    return null;
  } finally {
    if (node) node.destroy();
  }
};

let boxesCache = { shapes: null, value: [] };

/** Cajas de los elementos del slide en el orden en que se pintan: [{ id, box }] */
export const slideBoxList = shapes => {
  if (!Array.isArray(shapes)) return [];
  if (boxesCache.shapes === shapes) return boxesCache.value;
  const list = [];
  shapes.forEach((el, i) => {
    const box = elementBox(el);
    if (box) list.push({ id: el.id ?? i, box });
  });
  boxesCache = { shapes, value: list };
  return list;
};

/** Cajas de los elementos del slide: { [id]: { x, y, width, height } } */
export const slideBoxes = shapes => {
  const boxes = {};
  slideBoxList(shapes).forEach(({ id, box }) => {
    boxes[id] = box;
  });
  return boxes;
};

/**
 * Escala y posición del Stage para que la composición del slide llene la
 * zona (fit: lo que da frameFit). Devuelve el parche del estado del Canvas:
 * scale, baseScale, stageX, stageY, bookBase y bookContent ({ box, span }:
 * lo que se pinta del slide y lo que mide la zona, en unidades del slide).
 */
export const bookContentFit = (fit, shapes) => {
  if (!fit) return null;
  const span = fit.span || { width: SLIDE_WIDTH, height: SLIDE_HEIGHT };
  const areaW = span.width * fit.scale;
  const areaH = span.height * fit.scale;
  const cf = contentFit(
    slideBoxList(shapes).map(item => item.box),
    { width: SLIDE_WIDTH, height: SLIDE_HEIGHT },
    areaW,
    areaH
  );
  if (!cf) return null;
  const stageX = fit.x - cf.box.x * cf.scale;
  const stageY = fit.y - cf.box.y * cf.scale;
  return {
    scale: cf.scale,
    baseScale: cf.scale,
    stageX,
    stageY,
    bookBase: { x: stageX, y: stageY },
    bookContent: { box: cf.box, span: cf.span }
  };
};

let layoutCache = { shapes: null, key: '', value: null };

/**
 * Reparto del slide para la zona de bookContent. Devuelve { layout, shifts,
 * clip } o null: layout para los trazos y el puntero; shifts[id] = cuánto se
 * desplaza cada elemento; clip = lo que se ve del slide (unidades del slide).
 */
export const slideLayoutFor = (shapes, content) => {
  if (!Array.isArray(shapes) || !content) return null;
  const { box, span } = content;
  const key = [box.x, box.y, box.width, box.height, span.width, span.height].join(',');
  if (layoutCache.shapes === shapes && layoutCache.key === key) return layoutCache.value;
  const list = slideBoxList(shapes);
  const layout = buildLayout(
    list.map(item => item.box),
    box,
    span
  );
  const shifts = {};
  if (layout) {
    list.forEach(({ id }, i) => {
      shifts[id] = layout.shifts[i];
    });
  }
  const value = {
    layout,
    shifts,
    clip: { x: box.x, y: box.y, width: span.width, height: span.height }
  };
  layoutCache = { shapes, key, value };
  return value;
};
