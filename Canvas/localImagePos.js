// Cada usuario mueve las imágenes de la pizarra y del libro a su gusto: la
// posición que deja con la mano se guarda solo en su navegador, no se manda a
// los demás ni a la base. Los demás siguen viendo la imagen donde la tengan.
const KEY = 'branak_img_pos';

const readAll = () => {
  try {
    const data = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    return data && typeof data === 'object' ? data : {};
  } catch (e) {
    return {};
  }
};

/** Posición propia de la imagen «id», o null si este usuario no la ha movido */
export function getLocalImagePos(id) {
  const pos = id ? readAll()[id] : null;
  return pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) ? pos : null;
}

/** Guarda en este navegador dónde ha dejado el usuario la imagen «id» */
export function setLocalImagePos(id, x, y) {
  if (!id || !Number.isFinite(x) || !Number.isFinite(y)) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [id]: { x, y } }));
  } catch (e) {
    // sin localStorage: la posición dura hasta recargar
  }
}
