import { shapeAnchor } from '../bookLayout';

// Lo escrito encima de una imagen de la pizarra va con ella: cuando un
// usuario la mueve con la mano (solo en su pantalla, localImagePos), lo que
// tiene encima se mueve igual, todo junto.
//
// Cada figura sabe si va con una imagen: onImage = id de la imagen sobre la
// que se empezó a dibujar, o '' si se empezó fuera de las imágenes. Las de
// antes no lo llevan: van con la imagen sobre la que cae su ancla.
// Lo que se dibuja sobre una imagen movida se guarda donde estaría sin
// moverla, así a los demás les cae sobre la imagen donde la tengan.

/**
 * images: [{ id, x, y, width, height, dx, dy }]: dónde se subió la imagen
 * (x, y: lo guardado, lo mismo para todos) y cuánto se ve corrida en esta
 * pantalla (dx, dy): lo que la movió este usuario o lo que la apartó el
 * límite de la pizarra (los iconos).
 */
const inside = (r, p) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** La imagen de encima en el punto p de la pantalla (ya movida), o null */
export const imageAt = (images, p) => {
  if (!Array.isArray(images) || !p) return null;
  for (let i = images.length - 1; i >= 0; i--) {
    const img = images[i];
    if (inside({ ...img, x: img.x + img.dx, y: img.y + img.dy }, p)) return img;
  }
  return null;
};

const findImage = (images, shape) => {
  if (typeof shape.onImage === 'string') {
    return shape.onImage ? images.find(img => img.id === shape.onImage) || null : null;
  }
  const a = shapeAnchor(shape);
  if (!a) return null;
  const p = { x: a.x + (Number(shape.moveX) || 0), y: a.y + (Number(shape.moveY) || 0) };
  for (let i = images.length - 1; i >= 0; i--) if (inside(images[i], p)) return images[i];
  return null;
};

/**
 * Las figuras con lo que este usuario ve corrida su imagen sumado a moveX,
 * moveY, y attachedTo (la imagen con la que van: con la mano se agarran con
 * ella). Solo cambian las que van con una imagen.
 */
export const withImageOffsets = (shapes, images) => {
  if (!shapes || !Array.isArray(images) || !images.length) return shapes;
  let out = null;
  Object.keys(shapes).forEach(key => {
    const shape = shapes[key];
    const img = shape && findImage(images, shape);
    if (!img) return;
    if (!out) out = { ...shapes };
    out[key] = { ...shape, attachedTo: img.id };
    if (img.dx || img.dy) {
      out[key].moveX = (Number(shape.moveX) || 0) + img.dx;
      out[key].moveY = (Number(shape.moveY) || 0) + img.dy;
    }
  });
  return out || shapes;
};
