import { Component } from 'react';
import { getStagePointerPosition } from './utils';

// Paso 12: la figura agarrada (el grupo de RenderedShapes que lleva shapeId)
export const shapeIdOf = target => {
  for (let node = target; node; node = node.getParent && node.getParent()) {
    const id = node.getAttr && node.getAttr('shapeId');
    if (id) return id;
  }
  return null;
};

/**
 * La mano. Mueve lo dibujado que esté bajo el puntero (moveItems). En la
 * pizarra (pan), sin nada debajo, corre la vista (onStageMove).
 * Paso 12: en el libro (moveItems) mueve solo lo que se agrega con las
 * herramientas (textos, trazos, figuras, notas) que esté bajo el puntero,
 * como en el libro de los pasos anteriores; el lienzo y el slide no se mueven.
 * onItemMove(id, dx, dy) en coordenadas de la pizarra; onItemMoveEnd(id).
 */
export class HandTool extends Component {
  constructor(props) {
    super(props);
    this.state = {
      prevPosition: null
    };
    this.drag = null; // { id, last: {x, y} }
  }

  onMouseMove = e => {
    if (this.drag) {
      const pos = getStagePointerPosition(e.target.getStage());
      if (!pos) return;
      const dx = pos.x - this.drag.last.x;
      const dy = pos.y - this.drag.last.y;
      this.drag.last = pos;
      if (dx || dy) this.props.onItemMove(this.drag.id, dx, dy);
      return;
    }
    if (this.state.prevPosition === null) return;
    const newPosition = [e.evt.clientX, e.evt.clientY];
    this.props.onStageMove(
      newPosition[0] - this.state.prevPosition[0],
      newPosition[1] - this.state.prevPosition[1]
    );

    this.setState({
      prevPosition: [e.evt.clientX, e.evt.clientY]
    });
  };

  onMouseUp = e => {
    if (e?.evt?.preventDefault) e.evt.preventDefault();
    if (this.drag) {
      const { id } = this.drag;
      this.drag = null;
      this.props.onItemMoveEnd && this.props.onItemMoveEnd(id);
    }
    this.setState({
      prevPosition: null
    });
  };

  onMouseLeave = e => this.onMouseUp(e);

  onMouseDown = e => {
    e.evt.preventDefault();
    // La imagen subida se arrastra sola (Konva): la mano no mueve nada más
    if (e.target?.name && e.target.name() === 'boardFile') return;
    if (this.props.moveItems) {
      const id = shapeIdOf(e.target);
      const pos = id && getStagePointerPosition(e.target.getStage());
      this.drag = pos ? { id, last: pos } : null;
      // En el libro la vista no se corre; en la pizarra, sin nada debajo, sí
      if (this.drag || !this.props.pan) return;
    }
    this.setState({
      prevPosition: [e.evt.clientX, e.evt.clientY]
    });
  };

  render() {
    return null;
  }
}

export default HandTool;
