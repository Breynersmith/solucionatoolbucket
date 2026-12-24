import { imageAt, withImageOffsets } from './imageAttach';

// Imagen en (100, 100) de 200 x 100, movida por este usuario 300 a la derecha
const IMG = { id: 'img', x: 100, y: 100, width: 200, height: 100, dx: 300, dy: 0 };

describe('imageAttach: lo escrito sobre la imagen va con ella', () => {
  test('lo dibujado sobre la imagen se mueve con ella; lo de fuera, no', () => {
    const shapes = {
      on: { shapeType: 'PENCIL', data: 'M150,150L200,160', onImage: 'img' },
      off: { shapeType: 'PENCIL', data: 'M150,150L200,160', onImage: '' },
      old: { shapeType: 'TEXT', x: 120, y: 130 },
      oldOut: { shapeType: 'TEXT', x: 20, y: 30 }
    };
    const out = withImageOffsets(shapes, [IMG]);
    expect(out.on.moveX).toBe(300);
    expect(out.off).toBe(shapes.off);
    expect(out.on.attachedTo).toBe('img');
    // Las de antes, por su ancla
    expect(out.old.moveX).toBe(300);
    expect(out.oldOut).toBe(shapes.oldOut);
  });

  test('suma a lo que la mano ya movió la figura', () => {
    const out = withImageOffsets(
      { a: { x: 0, y: 0, moveX: 5, moveY: 7, onImage: 'img' } },
      [IMG]
    );
    expect(out.a.moveX).toBe(305);
    expect(out.a.moveY).toBe(7);
  });

  test('sin moverla, lo de encima no se corre pero se sabe que va con ella', () => {
    const shapes = { a: { x: 120, y: 130 }, b: { x: 5, y: 5 } };
    const out = withImageOffsets(shapes, [{ ...IMG, dx: 0 }]);
    expect(out.a.moveX).toBeUndefined();
    expect(out.a.attachedTo).toBe('img');
    expect(out.b).toBe(shapes.b);
    expect(withImageOffsets(shapes, [])).toBe(shapes);
  });

  test('imageAt busca la imagen donde se ve (ya movida), la de encima primero', () => {
    expect(imageAt([IMG], { x: 450, y: 150 })).toBe(IMG);
    expect(imageAt([IMG], { x: 150, y: 150 })).toBe(null);
    const top = { ...IMG, id: 'top', dx: 310 };
    expect(imageAt([IMG, top], { x: 450, y: 150 })).toBe(top);
  });
});
