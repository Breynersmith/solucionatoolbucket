import React from 'react';
import { Path, Ellipse, Rect, Line, Arrow, Text, Group } from 'react-konva';
import { SHAPE_TYPES } from '../../../enums/whiteBoard.enum';
import { Fragment } from 'react';
import { mapShape } from '../bookLayout';

// Paso 12: con la mano, las líneas finas se agarran aunque no se acierte justo
// Relleno invisible: hace que una figura sin relleno se pueda tocar por dentro
const HIT_FILL = 'rgba(0,0,0,0)';
const hitWidth = (listen, size) => (listen ? Math.max(Number(size) || 0, 24) : undefined);

const renderPaths = (path, key, listen = false) => {
  return (
    <Path
      key={key}
      data={path.data}
      listening={listen}
      hitStrokeWidth={hitWidth(listen, path.size)}
      stroke={path.color}
      strokeWidth={path.size}
      opacity={path.opacity}
      lineCap="round"
      lineJoin="round"
    ></Path>
  );
};

const renderErased = (path, key) => {
  return (
    <Path
      key={key}
      data={path.data}
      listening={false}
      stroke={path.color}
      strokeWidth={path.size}
      opacity={path.opacity}
      globalCompositeOperation="destination-out"
      lineCap="round"
      lineJoin="round"
    ></Path>
  );
};

const renderEllipses = (ellipse, key, listen = false) => {
  return (
    <Ellipse
      key={key}
      listening={listen}
      x={ellipse.x}
      y={ellipse.y}
      radiusX={ellipse.radiusX}
      radiusY={ellipse.radiusY}
      // radius solo si lo trae: en Konva, radius sin valor borra radiusX y
      // radiusY, y el círculo cargado de la base (al volver a un slide o a
      // una página, o al entrar) se pintaba con radio 0
      {...(ellipse.radius !== undefined ? { radius: ellipse.radius } : {})}
      stroke={ellipse.color}
      strokeWidth={ellipse.size}
      // Agarrable por dentro (bote de pintura, mano) aunque no tenga relleno
      fill={ellipse.fill || (listen ? HIT_FILL : undefined)}
      opacity={ellipse.opacity}
    ></Ellipse>
  );
};

const renderRects = (rect, key, listen = false) => {
  return (
    <Rect
      key={key}
      listening={listen}
      x={rect.x}
      y={rect.y}
      fill={rect.fill || (listen ? HIT_FILL : undefined)}
      width={rect.width}
      height={rect.height}
      stroke={rect.color}
      strokeWidth={rect.size}
      opacity={rect.opacity}
    ></Rect>
  );
};

const renderSegments = (segment, key, listen = false) => {
  return (
    <Line
      key={key}
      listening={listen}
      points={segment.points}
      lineJoin={segment.lineJoin}
      lineCap={segment.lineCap}
      stroke={segment.color}
      strokeWidth={segment.size}
      hitStrokeWidth={hitWidth(listen, segment.size)}
      opacity={segment.opacity}
    ></Line>
  );
};

const renderArrows = (arrow, key, listen = false) => {
  return (
    <Arrow
      key={key}
      listening={listen}
      points={arrow.points}
      lineJoin={arrow.lineJoin}
      lineCap={arrow.lineCap}
      fill={arrow.fill}
      stroke={arrow.color}
      strokeWidth={arrow.size}
      hitStrokeWidth={hitWidth(listen, arrow.size)}
      opacity={arrow.opacity}
    ></Arrow>
  );
};

const renderTexts = (text, key, listen = false) => {
  return (
    <Text
      key={key}
      listening={listen}
      x={text.x}
      y={text.y}
      text={text.text}
      fill={text.color}
      fontSize={text.size}
      width={text.width}
      fontFamily={text.fontFamily}
      hitFunc={listen ? textHitArea : undefined}
    ></Text>
  );
};

const renderCurvedArrow = (curvedArrow, key, listen = false) => {
  let arrowBasePoints = [
    Math.trunc(curvedArrow.points[curvedArrow.points.length - 6]),
    Math.trunc(curvedArrow.points[curvedArrow.points.length - 5]),
    Math.trunc(curvedArrow.points[curvedArrow.points.length - 2]),
    Math.trunc(curvedArrow.points[curvedArrow.points.length - 1])
  ];

  return (
    <>
      <Path
        key={key}
        data={curvedArrow.data}
        listening={listen}
        stroke={curvedArrow.color}
        strokeWidth={curvedArrow.size}
        hitStrokeWidth={hitWidth(listen, curvedArrow.size)}
        opacity={curvedArrow.opacity}
        lineCap="round"
        lineJoin="round"
      ></Path>
      <Arrow
        key={key + '2'}
        points={arrowBasePoints}
        listening={listen}
        fill={curvedArrow.fill}
        stroke={curvedArrow.color}
        strokeWidth={curvedArrow.size}
        hitStrokeWidth={hitWidth(listen, curvedArrow.size)}
        opacity={curvedArrow.opacity}
        lineCap="round"
      ></Arrow>
    </>
  );
};

const renderNotes = (rect, key, listen = false) => {
  return (
    <Fragment key={key}>
      <Rect
        listening={listen}
        x={rect.x}
        y={rect.y}
        fill={rect.fill}
        width={rect.width}
        height={rect.height}
        stroke={rect.color}
        strokeWidth={rect.size}
        opacity={rect.opacity}
        shadowBlur={10}
      />

      <Text
        listening={listen}
        fontSize={20}
        text={rect.text}
        width={rect.width}
        align="center"
        x={rect.x}
        y={rect.y + 40}
      />
    </Fragment>
  );
};

// Paso 12: zona para agarrar un texto con la mano: solo lo escrito, no la
// caja entera (como en el libro de los pasos anteriores)
function textHitArea(context, shape) {
  context.beginPath();
  context.rect(0, 0, shape.getTextWidth() + 4, shape.height());
  context.closePath();
  context.fillStrokeShape(shape);
}

export const renderShape = (shape, key, listen) => {
  switch (shape.shapeType) {
    case SHAPE_TYPES.PENCIL: {
      return renderPaths(shape, key, listen);
    }
    case SHAPE_TYPES.ERASER: {
      return renderErased(shape, key);
    }
    case SHAPE_TYPES.CIRCLE: {
      return renderEllipses(shape, key, listen);
    }
    case SHAPE_TYPES.SQUARE: {
      return renderRects(shape, key, listen);
    }
    case SHAPE_TYPES.SEGMENT: {
      return renderSegments(shape, key, listen);
    }
    case SHAPE_TYPES.ARROW: {
      return renderArrows(shape, key, listen);
    }
    case SHAPE_TYPES.TEXT: {
      return renderTexts(shape, key, listen);
    }
    case SHAPE_TYPES.CURVED_ARROW: {
      return renderCurvedArrow(shape, key, listen);
    }
    case SHAPE_TYPES.NOTE: {
      return renderNotes(shape, key, listen);
    }
    default: {
      return;
    }
  }
};

/**
 * Paso 12: cada figura va en un grupo con su desplazamiento (moveX, moveY):
 * lo que la mano la ha movido. movable: con la mano en el libro las figuras
 * se pueden agarrar (el grupo lleva shapeId); lo borrado con la goma no.
 */
const renderShapes = (
  shapes = {},
  movable = false,
  layout = null,
  lockOnImage = false
) => {
  return Object.keys(shapes).map(key => {
    // Paso 12: en el libro, cada punto pasa por el reparto del slide (lo movido
    // con la mano ya va incluido)
    const shape = layout ? mapShape(shapes[key], layout) : shapes[key];
    // lockOnImage: lo que va con una imagen (imageAttach) se agarra con ella
    const listen =
      movable &&
      shape.shapeType !== SHAPE_TYPES.ERASER &&
      !(lockOnImage && shape.attachedTo);
    return (
      <Group
        key={key}
        shapeId={key}
        x={Number(shape.moveX) || 0}
        y={Number(shape.moveY) || 0}
        listening={listen}
      >
        {renderShape(shape, key, listen)}
      </Group>
    );
  });
};

const areEqual = (prevProps, nextProps) => {
  return JSON.stringify(prevProps) === JSON.stringify(nextProps);
};

const RenderedShapes = ({ shapes, movable, layout, lockOnImage }) => {
  return <>{renderShapes(shapes, movable, layout, lockOnImage)}</>;
};

export default React.memo(RenderedShapes, areEqual);
