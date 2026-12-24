import { frameOf, mapPoint, unmapPoint } from '../bookLayout';

// Paso 12: cada gesto (pulsar, arrastrar, soltar) en el libro lleva un ancla:
// el punto del slide donde se empezó. Todo el gesto se guarda con el
// desplazamiento de esa ancla, así lo dibujado queda entero, con su forma y
// su tamaño, pegado a la pieza donde se empezó (mapShape lo pinta igual).
// Antes cada punto se pasaba por separado y en los huecos entre piezas, donde
// el reparto estira o no hay slide debajo, se encogía o se estiraba.
let newGesture = true;
let gesture = null;
if (typeof document !== 'undefined') {
  const start = () => {
    newGesture = true;
  };
  ['pointerdown', 'mousedown', 'touchstart'].forEach(type =>
    document.addEventListener(type, start, true)
  );
}

// Lo escrito encima de una imagen de la pizarra va con ella (imageAttach.js).
// imageAtPointer(punto) da la imagen sobre la que se empieza el gesto: { id,
// dx, dy } (dx, dy: lo que este usuario la movió) o null. Lo registra Canvas.
let imageAtPointer = null;
let gestureImage;
export const setImageAtPointer = fn => {
  imageAtPointer = fn;
};

/**
 * Para el payload: el ancla del gesto en curso en el libro (anchorX, anchorY)
 * y en la pizarra la imagen sobre la que se empezó (onImage; '' si fuera).
 * En el libro también el punto del slide donde va el final (endX, endY) y,
 * en esta pantalla, cuánto más se desplaza que el ancla (endDX, endDY): en
 * otra pantalla el final se lleva a su sitio y el trazo se estira poco a
 * poco hasta él (mapShape). Una línea del niño al vaso llega al vaso.
 */
export const gestureAnchor = () => ({
  ...(gesture ? { anchorX: gesture.anchor.x, anchorY: gesture.anchor.y } : {}),
  ...(gesture && gesture.end
    ? {
        endX: gesture.end.x,
        endY: gesture.end.y,
        endDX: gesture.end.dx,
        endDY: gesture.end.dy
      }
    : {}),
  ...(gestureImage !== undefined ? { onImage: gestureImage ? gestureImage.id : '' } : {})
});

/**
 * Para el payload de un recuadro (SquareTool) en el libro: la pieza con la
 * que va cada lado en esta pantalla y dónde queda respecto a ella (frameOf). from y to,
 * sus esquinas en las coordenadas que devolvió getStagePointerPosition. {} si
 * no es el libro o no toca ninguna pieza.
 */
export const gestureFrame = (from, to) => {
  if (!gesture || !from || !to) return {};
  const { shift } = gesture;
  const x1 = from.x + shift.x;
  const x2 = to.x + shift.x;
  const y1 = from.y + shift.y;
  const y2 = to.y + shift.y;
  const rect = {
    left: Math.min(x1, x2),
    right: Math.max(x1, x2),
    top: Math.min(y1, y2),
    bottom: Math.max(y1, y2)
  };
  return frameOf(gesture.layout, rect) || {};
};

/**
 * Un trazo largo se guarda en trozos (PencilTool): cada trozo empieza un
 * ancla nueva en su primer punto (point, en las coordenadas que devolvió
 * getStagePointerPosition). Así el final de un trozo y el principio del
 * siguiente caen en el mismo sitio en cualquier pantalla. Devuelve el punto
 * en las coordenadas del trozo nuevo.
 */
export const restartGesture = point => {
  if (!gesture || !point) return point;
  const { layout } = gesture;
  const screen = { x: point.x + gesture.shift.x, y: point.y + gesture.shift.y };
  const anchor = unmapPoint(layout, screen);
  const mapped = mapPoint(layout, anchor);
  gesture = {
    layout,
    anchor,
    shift: { x: mapped.x - anchor.x, y: mapped.y - anchor.y },
    end: null
  };
  return { x: screen.x - gesture.shift.x, y: screen.y - gesture.shift.y };
};

export function getStagePointerPosition(stage) {
  const pointerPos = stage.getPointerPosition();
  const convertidor = stage.getAbsoluteTransform().copy().invert();

  // ".getAbsoluteTransform().copy().invert()" permite identificar la posición del lienzo y de la pantalla para sincronizarlos
  const point = convertidor.point(pointerPos);
  // Paso 12: en el libro los elementos del slide se reparten para llenar el
  // lienzo. Lo dibujado se guarda en coordenadas del slide original: así cae
  // sobre el mismo elemento en cualquier pantalla (bookLayout.js)
  const layout = stage.getAttr && stage.getAttr('bookLayout');
  const fresh = newGesture;
  newGesture = false;
  if (!layout) {
    gesture = null;
    // Sobre una imagen movida: donde caería sin moverla (lo que ven los demás)
    if (fresh) gestureImage = imageAtPointer ? imageAtPointer(point) || null : undefined;
    if (!gestureImage) return point;
    return { x: point.x - gestureImage.dx, y: point.y - gestureImage.dy };
  }
  gestureImage = undefined;
  if (fresh || !gesture || gesture.layout !== layout) {
    const anchor = unmapPoint(layout, point);
    const mapped = mapPoint(layout, anchor);
    gesture = {
      layout,
      anchor,
      shift: { x: mapped.x - anchor.x, y: mapped.y - anchor.y }
    };
  }
  // El final del gesto (el último punto): dónde cae en el slide
  const end = unmapPoint(layout, point);
  const endMapped = mapPoint(layout, end);
  gesture.end = {
    x: end.x,
    y: end.y,
    dx: endMapped.x - end.x - gesture.shift.x,
    dy: endMapped.y - end.y - gesture.shift.y
  };
  return { x: point.x - gesture.shift.x, y: point.y - gesture.shift.y };
}

/**
 * Paso 12: en las páginas del libro la pizarra trabaja en coordenadas del
 * slide, con una escala base (baseScale del Stage) que depende de la pantalla.
 * El grosor y el tamaño de letra que elige el usuario son píxeles de su
 * pantalla: se pasan a coordenadas del slide para que lo dibujado salga igual
 * que lo elegido, y en las demás pantallas en proporción al slide.
 * En la pizarra normal baseScale es 1 y no cambia nada.
 */
export function boardSize(stage, size) {
  const base = Number(stage?.getAttr?.('baseScale')) || 1;
  if (!(base > 0) || typeof size !== 'number') return size;
  return size / base;
}

/**
 * Tamaño con el que se ve una imagen subida a la pizarra: con su forma, nunca
 * más grande que la imagen real y cabiendo en una parte del lienzo visible
 * (antes se forzaba a 950 de ancho u 800 de alto, aunque fuese pequeña o el
 * lienzo no llegase a eso).
 * natural: { width, height } de la imagen; area: { width, height } del lienzo.
 */
export const IMAGE_MAX_AREA = { width: 0.6, height: 0.7 };
const IMAGE_FALLBACK_BOX = { width: 950, height: 800 };

/**
 * Lienzo con el que se mide la imagen en la pizarra normal: el mismo para
 * todos (una pantalla de portátil sin las barras), para que la imagen tenga
 * el mismo tamaño en cada ordenador y lo que el profesor subraya encima caiga
 * en el mismo sitio para todos. Solo en pantallas más pequeñas (móviles) se
 * usa lo que se ve.
 */
export const BOARD_IMAGE_AREA = { width: 1280, height: 640 };

export const MOBILE_MAX_WIDTH = 800;

/**
 * Pizarra normal en pantallas más estrechas que un portátil (teléfonos,
 * tablets) o muy bajas: se ve
 * la misma pizarra que en un portátil (BOARD_VIEW, en sus coordenadas),
 * reducida para que quepa. Antes el teléfono trabajaba en sus píxeles: una
 * flecha dibujada en el ordenador en (700, 350) salía en el teléfono en
 * (700, 350), casi fuera de la pantalla, y lejos de la imagen sobre la que
 * se dibujó. Devuelve la escala base (1 en ordenador).
 */
export const BOARD_VIEW = { width: 1366, height: 700 };
// Donde empieza lo útil de la pizarra en el ordenador: a la derecha de la barra
// de herramientas y debajo de la cabecera. En el teléfono, reducida, empieza
// justo a la derecha de su barra y debajo de su cabecera
export const BOARD_LEFT = 40;
export const BOARD_TOP = 45;
// Más bajo que esto (un teléfono en horizontal) también se reduce
export const SMALL_BOARD_HEIGHT = 500;

/**
 * Escala y origen de la pizarra normal: { base, x, y }. width, height: el
 * lienzo en píxeles; left: borde derecho de la barra de herramientas; top:
 * borde de abajo de la cabecera (0 si no se ven). En el ordenador { 1, 0, 0 }.
 * Reducida, el punto (BOARD_LEFT, BOARD_TOP) cae en (left, top) y BOARD_VIEW
 * cabe entero en lo que queda.
 */
export function boardFit(width, height, left = 0, top = 0) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const none = { base: 1, x: 0, y: 0 };
  if (!(w > 0) || !(h > 0)) return none;
  if (w >= BOARD_VIEW.width && h >= SMALL_BOARD_HEIGHT) return none;
  const l = Math.max(Number(left) || 0, 0);
  const t = Math.max(Number(top) || 0, 0);
  const base = Math.min(
    1,
    (w - l) / (BOARD_VIEW.width - BOARD_LEFT),
    (h - t) / (BOARD_VIEW.height - BOARD_TOP)
  );
  if (!(base > 0)) return none;
  return {
    base,
    x: Math.max(0, l - BOARD_LEFT * base),
    y: Math.max(0, t - BOARD_TOP * base)
  };
}

export function boardImageArea(visible) {
  const w = Number(visible?.width) || 0;
  const h = Number(visible?.height) || 0;
  // En ordenador, siempre el mismo (aunque las barras dejen más o menos alto)
  if (!(w > 0) || w > MOBILE_MAX_WIDTH) return { ...BOARD_IMAGE_AREA };
  return {
    width: Math.min(BOARD_IMAGE_AREA.width, w),
    height: h > 0 ? Math.min(BOARD_IMAGE_AREA.height, h) : BOARD_IMAGE_AREA.height
  };
}

export function boardImageSize(natural, area) {
  const w = Number(natural?.width) || 0;
  const h = Number(natural?.height) || 0;
  if (!w || !h) return { width: 0, height: 0 };
  const areaW = Number(area?.width) || 0;
  const areaH = Number(area?.height) || 0;
  const box =
    areaW > 0 && areaH > 0
      ? { width: areaW * IMAGE_MAX_AREA.width, height: areaH * IMAGE_MAX_AREA.height }
      : IMAGE_FALLBACK_BOX;
  const k = Math.min(1, box.width / w, box.height / h);
  return { width: w * k, height: h * k };
}

/**
 * Paso 12: posición de una caja (la imagen subida) para que quede entera
 * dentro de bounds (el lienzo del libro). Si no cabe, se pega arriba a la
 * izquierda. Sin bounds, la posición tal cual.
 */
export function keepInside(pos, size, bounds) {
  if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return pos;
  const fit = (v, start, length, extent) =>
    Math.max(start, Math.min(Number(v) || 0, start + Math.max(0, length - extent)));
  return {
    x: fit(pos.x, bounds.x, bounds.width, Number(size?.width) || 0),
    y: fit(pos.y, bounds.y, bounds.height, Number(size?.height) || 0)
  };
}

/**
 * Las imágenes subidas antes de este cambio se ven con el tamaño de siempre
 * (950 de ancho, 800 de alto o 650 si es cuadrada; en pantallas de 800 o
 * menos, el 90 % del ancho): lo que el profesor dibujó encima se hizo con ese
 * tamaño y así sigue cayendo en su sitio. Las nuevas llevan imageFit y se
 * miden con boardImageSize.
 */
export const IMAGE_FIT_VERSION = 2;

export function legacyBoardImageSize(natural, screenWidth) {
  const w = Number(natural?.width) || 0;
  const h = Number(natural?.height) || 0;
  if (!w || !h) return { width: 0, height: 0 };
  const aspect = w / h;
  const screen = Number(screenWidth) || 0;
  let width;
  if (screen > 0 && screen <= 800) width = Math.min(screen * 0.9, 950);
  else width = aspect > 1 ? 950 : aspect < 1 ? 800 * aspect : 650;
  return { width, height: width / aspect };
}

export const isLegacyImage = file => Number(file?.imageFit) !== IMAGE_FIT_VERSION;

/**
 * Lo que la mano ha corrido la pizarra (offsetX, offsetY del Stage), sin que
 * la vista salga de la pizarra (el lienzo: width x height). Al 100 % no se
 * mueve; con zoom se recorre solo lo ampliado; alejada, la pizarra no sale
 * de la pantalla. scaleX/scaleY y x/y son la escala y la posición del Stage.
 */
export function clampStageOffset({
  offsetX,
  offsetY,
  scaleX,
  scaleY,
  x,
  y,
  width,
  height,
  base = 1,
  origin = 0,
  originY = 0
}) {
  const axis = (offset, scale, pos, size, start = 0) => {
    const s = Number(scale) || 1;
    const p = Number(pos) || 0;
    if (!(size > 0)) return Number(offset) || 0;
    // Lo visible de la pizarra va de offset - p/s a offset + (size - p)/s; la
    // pizarra va de -o/base a (size - o)/base (en el móvil base < 1 y o es
    // donde empieza: boardFit, BOARD_LEFT; en el ordenador 0 a size)
    const k = Number(base) || 1;
    const o = Number(start) || 0;
    const a = p / s - o / k;
    const b = (size - o) / k - (size - p) / s;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return Math.min(hi, Math.max(lo, Number(offset) || 0));
  };
  return {
    offsetX: axis(offsetX, scaleX, x, width, origin),
    offsetY: axis(offsetY, scaleY, y, height, originY)
  };
}
