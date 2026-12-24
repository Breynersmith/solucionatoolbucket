import React from 'react';
import { Image } from 'react-konva';
import { boardImageSize, keepInside, legacyBoardImageSize } from './utils';
import 'gifler'; // Esta dependencia es importante para el funcionamiento de los gif animados

class URLImage extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      image: null,
      error: false
    };
    this.canvas = document.createElement('canvas');
    this.anim = null;
  }

  componentDidMount() {
    this.loadImage(this.props.src);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.src !== this.props.src) {
      this.loadImage(this.props.src);
    }
    // Su tamaño en la pizarra, para que lo escrito encima vaya con ella
    if (this.props.onSize && this.state.image) {
      const { width, height } = this.calculateImageDimensions();
      const last = this.lastSize;
      if (!last || last.width !== width || last.height !== height) {
        this.lastSize = { width, height };
        this.props.onSize(this.props.fileId, this.lastSize);
      }
    }
  }

  componentWillUnmount() {
    if (this.anim) {
      this.anim.stop();
    }
  }

  isAnimatedGif(buffer) {
    const bytes = new Uint8Array(buffer);
    let count = 0;
    for (let i = 0; i < bytes.length - 3; i++) {
      // Busca el marcador de extensión gráfica (0x21 0xF9) que precede cada frame
      if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
        count++;
        if (count > 1) return true;
      }
    }
    return false;
  }

  loadImage(src) {
    if (src && src.toLowerCase().includes('.gif')) {
      // Primero detecta si el GIF es animado antes de usar gifler
      fetch(src)
        .then(res => res.arrayBuffer())
        .then(buffer => {
          const animated = this.isAnimatedGif(buffer);
          if (animated && window.gifler) {
            // GIF animado → gifler
            try {
              window.gifler(src).get(a => {
                if (!this.imageNode) return;
                if (this.anim) this.anim.stop();
                this.anim = a;
                this.anim.animateInCanvas(this.canvas);
                this.anim.onDrawFrame = (ctx, frame) => {
                  ctx.drawImage(frame.buffer, frame.x, frame.y);
                  if (this.imageNode) this.imageNode.getLayer()?.batchDraw();
                };
                this.setState({ image: this.canvas });
                localStorage.setItem(
                  'canvasImageData',
                  JSON.stringify({ width: a.width, height: a.height, src })
                );
              });
            } catch (e) {
              this.loadGifStatic(src);
            }
          } else {
            // GIF estático → imagen normal
            this.loadGifStatic(src);
          }
        })
        .catch(() => this.loadGifStatic(src));
    } else {
      // Lógica para imágenes normales (PNG/JPG)
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.src = src;
      img.onload = () => {
        this.setState({ image: img });
        const imageData = { width: img.naturalWidth, height: img.naturalHeight, src };
        localStorage.setItem('canvasImageData', JSON.stringify(imageData));
      };
      img.onerror = () => {
        this.setState({ error: true });
      };
    }
  }

  loadGifStatic(src) {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    img.onload = () => {
      this.setState({ image: img });
      localStorage.setItem(
        'canvasImageData',
        JSON.stringify({ width: img.naturalWidth, height: img.naturalHeight, src })
      );
    };
    img.onerror = () => this.setState({ error: true });
  }

  // Paso 12: con varias imágenes, la que se toca es la seleccionada (la que
  // borran o guardan los botones). Sus medidas las usa «guardar».
  select = () => {
    const { image } = this.state;
    if (image) {
      localStorage.setItem(
        'canvasImageData',
        JSON.stringify({ width: image.width, height: image.height, src: this.props.src })
      );
    }
    if (this.props.onSelect) this.props.onSelect();
  };

  calculateImageDimensions() {
    const { image } = this.state;
    if (!image) return { width: 0, height: 0 };

    // Con su forma, sin ampliarla y cabiendo en el lienzo visible (si es GIF
    // animado, image es el canvas de gifler, con las medidas del GIF)
    // Imagen subida antes del cambio de tamaño: con el tamaño de siempre
    if (this.props.legacySize) {
      return legacyBoardImageSize(
        { width: image.width, height: image.height },
        window.innerWidth
      );
    }
    const area = this.props.area || {
      width: window.innerWidth,
      height: window.innerHeight
    };
    return boardImageSize({ width: image.width, height: image.height }, area);
  }

  // Paso 12: al arrastrarla en el libro no sale del lienzo. Konva da la
  // posición en píxeles de pantalla: el lienzo (bounds, en las coordenadas de
  // la imagen) se pasa a pantalla con la transformación de su grupo.
  dragBound = pos => {
    const { bounds } = this.props;
    const node = this.imageNode;
    const parent = node?.getParent();
    if (!bounds || !parent) return pos;
    const t = parent.getAbsoluteTransform();
    const a = t.point({ x: bounds.x, y: bounds.y });
    const b = t.point({ x: bounds.x + bounds.width, y: bounds.y + bounds.height });
    const scale = node.getAbsoluteScale();
    return keepInside(
      pos,
      { width: node.width() * scale.x, height: node.height() * scale.y },
      { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }
    );
  };

  render() {
    if (this.state.error) return null;

    const { width, height } = this.calculateImageDimensions();
    // Se coloca con los límites de la pizarra (placeBounds) también con el
    // libro abierto: así cae en el mismo sitio que en la pizarra y lo marcado
    // encima sigue sobre ella. Al arrastrarla, no sale de bounds (el lienzo).
    const { x, y } = keepInside(
      { x: this.props.x, y: this.props.y },
      { width, height },
      this.props.placeBounds || this.props.bounds
    );

    return (
      <Image
        ref={node => {
          this.imageNode = node;
        }}
        x={x}
        y={y}
        dragBoundFunc={this.props.bounds ? this.dragBound : undefined}
        image={this.state.image}
        width={width}
        height={height}
        name={this.props.name}
        fileId={this.props.fileId}
        onMouseDown={this.select}
        onTouchStart={this.select}
        draggable={this.props.draggable !== false}
        onDragMove={this.props.onDragMove}
        onDragEnd={this.props.onDragEnd}
        visible={this.props.status}
        onLoad={this.props.onLoad}
      />
    );
  }
}

export default URLImage;
