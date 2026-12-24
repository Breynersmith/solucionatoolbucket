import React from 'react';
import { Layer, Rect, Group } from 'react-konva';
import ImageKonva from 'components/DigitalBook/components/Slide/konva/ImageKonva';
import TextKonva from 'components/DigitalBook/components/Slide/konva/TextKonva';
import { shapeEnum } from 'components/DigitalBook/components/Slide/slide-types';
import { drawingsForRender } from 'components/DigitalBook/classAnnotations';
import RenderedShapes from './RenderedShapes';
import { boardReference, withReferenceEnds } from './boardDrawingsOnBook';

import { SLIDE_WIDTH, SLIDE_HEIGHT } from '../bookFrame';
import { boxShift } from '../bookLayout';

export { SLIDE_WIDTH, SLIDE_HEIGHT };
// Margen alrededor del slide dentro de la pizarra (fracción del espacio)
const FIT_MARGIN = 0.92;

/** Escala y posición para que el slide quepa centrado en la pizarra */
export const fitBookSlide = (containerWidth, containerHeight) => {
  if (!containerWidth || !containerHeight) return null;
  const scale =
    Math.min(containerWidth / SLIDE_WIDTH, containerHeight / SLIDE_HEIGHT) * FIT_MARGIN;
  return {
    scale,
    x: (containerWidth - SLIDE_WIDTH * scale) / 2,
    y: (containerHeight - SLIDE_HEIGHT * scale) / 2
  };
};

// Paso 12: el elemento en su sitio repartido (solo se desplaza, no se deforma)
const placed = (el, i, slideLayout) => {
  if (!slideLayout || !slideLayout.layout) return el;
  const shift =
    slideLayout.shifts[el.id ?? i] ||
    boxShift(slideLayout.layout, {
      x: Number(el.x) || 0,
      y: Number(el.y) || 0,
      width: 0,
      height: 0
    });
  return { ...el, x: (Number(el.x) || 0) + shift.x, y: (Number(el.y) || 0) + shift.y };
};

const paint = el => {
  if (el.shape === shapeEnum.image) {
    return (
      <ImageKonva
        key={el.id}
        isSelected={false}
        shapeProps={{ ...el, draggable: false, listening: false }}
      />
    );
  }
  if (el.shape === shapeEnum.text) {
    return (
      <TextKonva
        key={el.id}
        textProps={{ ...el, draggable: false, listening: false }}
        isSelected={false}
      />
    );
  }
  return null;
};

/**
 * Paso 12: el lienzo del libro no se estira con el zoom. En la pizarra todo va
 * en coordenadas del slide y el Stage lo escala (zoom) y lo mueve (mano).
 * InScreen deshace esa transformación para trabajar en píxeles de la pizarra:
 * así el lienzo queda fijo. InSlide la vuelve a poner.
 * view: { scale, scaleY, x, y, offsetX, offsetY } del Stage.
 */
export const InScreen = ({ view, children }) => (
  <Group
    x={view.offsetX || 0}
    y={view.offsetY || 0}
    scaleX={1 / view.scale}
    scaleY={1 / view.scaleY}
    offsetX={view.x || 0}
    offsetY={view.y || 0}
  >
    {children}
  </Group>
);

const InSlide = ({ view, children }) => (
  <Group
    x={view.x || 0}
    y={view.y || 0}
    scaleX={view.scale}
    scaleY={view.scaleY}
    offsetX={view.offsetX || 0}
    offsetY={view.offsetY || 0}
  >
    {children}
  </Group>
);

const usable = (view, screen) =>
  !!view && !!screen && view.scale > 0 && view.scaleY > 0 && screen.width > 0;

/**
 * Lo de dentro del lienzo (el slide, los trazos) crece y se mueve con el zoom,
 * pero solo se ve dentro del lienzo fijo. Sin lienzo (pizarra normal) no hace
 * nada. screen: el lienzo en píxeles de la pizarra.
 */
export const PaperClip = ({ view, screen, children }) => {
  if (!usable(view, screen)) return <>{children}</>;
  return (
    <InScreen view={view}>
      <Group
        clipX={screen.x}
        clipY={screen.y}
        clipWidth={screen.width}
        clipHeight={screen.height}
      >
        <InSlide view={view}>{children}</InSlide>
      </Group>
    </InScreen>
  );
};

const PAPER_STYLE = {
  fill: 'white',
  cornerRadius: 5,
  shadowColor: 'black',
  shadowOpacity: 0.24,
  shadowBlur: 8,
  shadowOffsetY: 3
};

/**
 * El slide del libro, de fondo y sin poder tocarlo (se dibuja encima).
 * screen: el lienzo blanco, que llena todo el marco, en píxeles: queda fijo
 * aunque se haga zoom. La imagen del slide va dentro, centrada y sin
 * deformarse, y es lo que crece o se mueve con el zoom y la mano.
 * Sin screen, el lienzo es el propio slide.
 */
const BookSlideLayer = ({ shapes, screen, view, layout = null, paperOpacity = 1 }) => {
  // Lo transparente que es el lienzo (barra de transparencia): 0 a 1
  const paperAlpha = Math.min(1, Math.max(0, Number(paperOpacity)));
  const paper = { ...PAPER_STYLE, opacity: Number.isFinite(paperAlpha) ? paperAlpha : 1 };
  // Lo que se ve del slide: toda la zona del lienzo (con layout) o el slide
  const clip = layout?.clip || { x: 0, y: 0, width: SLIDE_WIDTH, height: SLIDE_HEIGHT };
  const content = (
    <Group clipX={clip.x} clipY={clip.y} clipWidth={clip.width} clipHeight={clip.height}>
      {(shapes || []).map((el, i) => paint(placed(el, i, layout)))}
    </Group>
  );
  // Lo dibujado en la clase que pasó al slide desde Edit: en su propia capa
  // (su goma no borra el slide) y repartido como los trazos de la clase
  // Los trazos de antes de guardar dónde acaban, con su final (boardDrawingsOnBook)
  const drawings = withReferenceEnds(
    drawingsForRender(shapes || []),
    boardReference(shapes)
  );
  const hasDrawings = Object.keys(drawings).length > 0;
  const drawingShapes = (
    <RenderedShapes shapes={drawings} layout={layout?.layout || null} />
  );
  if (!usable(view, screen)) {
    return (
      <>
        <Layer listening={false}>
          <Rect x={0} y={0} width={SLIDE_WIDTH} height={SLIDE_HEIGHT} {...paper} />
          {content}
        </Layer>
        {hasDrawings && <Layer listening={false}>{drawingShapes}</Layer>}
      </>
    );
  }
  return (
    <>
      <Layer listening={false}>
        <InScreen view={view}>
          <Rect {...screen} {...paper} />
        </InScreen>
        <PaperClip view={view} screen={screen}>
          {content}
        </PaperClip>
      </Layer>
      {hasDrawings && (
        <Layer listening={false}>
          <PaperClip view={view} screen={screen}>
            {drawingShapes}
          </PaperClip>
        </Layer>
      )}
    </>
  );
};

export default BookSlideLayer;
