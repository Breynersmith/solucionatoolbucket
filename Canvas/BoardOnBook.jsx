import React from 'react';
import { Group } from 'react-konva';
import { renderShape } from './RenderedShapes';
import { placeBoardShape } from './boardDrawingsOnBook';

/**
 * Lo dibujado en la pizarra normal, encima del libro y en sus unidades del
 * Stage (boardDrawingsOnBook.js): cada trazo pasado al slide con la pantalla
 * de referencia (reference) y desplazado con la ficha sobre la que cae en
 * esta pantalla (layout); si acaba sobre otra ficha, estirado hasta ella.
 * Solo se ve: no se agarra.
 */
const BoardOnBook = ({ shapes, reference: ref, layout }) => {
  if (!shapes || !ref) return null;
  return (
    // De unidades de la pizarra a unidades del Stage del libro (referencia)
    <Group
      scaleX={1 / ref.scale}
      scaleY={1 / ref.scale}
      x={-ref.x / ref.scale}
      y={-ref.y / ref.scale}
      listening={false}
    >
      {Object.keys(shapes).map(key => {
        if (!shapes[key]) return null;
        const { shape, x, y } = placeBoardShape(shapes[key], ref, layout);
        return (
          <Group key={key} x={x} y={y} listening={false}>
            {renderShape(shape, key, false)}
          </Group>
        );
      })}
    </Group>
  );
};

export default BoardOnBook;
