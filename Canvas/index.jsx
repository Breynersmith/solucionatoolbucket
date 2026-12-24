import React, { Component, Fragment, memo } from 'react';
/** @jsxImportSource @emotion/react */
import { css } from '@emotion/react';
import './styles.scss';

/** Cursor icons */
import pencilIcon from 'assets/whiteboard/pencil-icon.svg';
import eraserIcon from 'assets/whiteboard/eraser-icon.svg';
import handCloseIcon from 'assets/whiteboard/close-hand.svg';
import handOpenIcon from 'assets/whiteboard/open-hand.svg';
import { TOOLS, SHAPE_TYPES } from '../../../enums/whiteBoard.enum';
import Konva from 'konva';
import { Stage, FastLayer, Image, Layer, Group } from 'react-konva';
import { connect } from 'react-redux';
import * as Actions from '../../../store/actions/WhiteBoardActions';
import {
  whiteBoardShapesSelector,
  boardDrawingsSelector,
  whiteBoardImageListSelector,
  whiteBoardAudioSelector
} from '../../../store/reducers/whiteBoardReducer';
import { bindActionCreators } from 'redux';
import HandTool, { shapeIdOf } from './HandTool';

/** TOOLS */
import PencilTool from './PencilTool';
import EraserTool from './EraserTool';
import CircleTool from './CircleTool';
import SquareTool from './SquareTool';
import SegmentTool from './SegmentTool';
import ArrowTool from './ArrowTool';
import TextTool from './TextTool';
import CurvedArrowTool from './CurvedArrowTool';
import ZoomTool from './ZoomTool';

/** TOOLS */

/** Rendered elements */
import RenderedShapes from './RenderedShapes';
import BoardOnBook from './BoardOnBook';
import {
  boardReference,
  splitBoardDrawings,
  withReferenceEnds
} from './boardDrawingsOnBook';
import { socketContext } from '../../../providers/SocketProvider';
import SaveImageButtons from '../Gallery/SaveImageButtons';
import debounce from 'lodash.debounce';
import AudioPlayerDashboard from 'components/common/AudioPlayerDashboard/AudioPlayerDashboard';

import { S3Service } from '../../../services/S3.service';
import { v4 as uuid } from 'uuid';
import { WhiteBoardRepository } from './WhiteBoardRepository';

import WhiteBoardInfo from './WhiteBoardInfo';

import classNames from 'classnames';
import URLImage from './URLImage';
import {
  boardFit,
  boardImageArea,
  clampStageOffset,
  keepInside,
  setImageAtPointer,
  isLegacyImage,
  IMAGE_FIT_VERSION
} from './utils';
import { getLocalImagePos, setLocalImagePos } from './localImagePos';
import { imageAt, withImageOffsets } from './imageAttach';
import { shapeAnchor } from '../bookLayout';
import BookSlideLayer, { fitBookSlide, PaperClip, InScreen } from './BookSlideLayer';
import { bookContentFit, slideLayoutFor } from './slideLayout';
import { frameFit, sameFrame } from '../bookFrame';
import {
  setBeforePageChange,
  cssEase,
  TRANSITION_MS,
  SLIDE_GAP
} from '../pageTransition';
import {
  boardPageOf,
  isBookPage,
  lastBoardPage,
  levelBasePage,
  rememberLevel,
  slideOfPage
} from 'components/DigitalBook/bookPages';
import { isOtherPage, remotePageChange } from 'components/DigitalBook/bookSync';
import { socketDown, socketUp } from '../drawResync';
import NoteTool from './NoteTool';
import ModalSaveImage from '../Gallery/ModalSaveImage/ModalSaveImg';
import { AdminVisits } from './AdminVisits';
import { backIcon } from 'components/Booking/Course/styles';
import { getDroppedFileType } from './fileDropUtils';

// Paso 12: la imagen subida a la pizarra (nodo de Konva) y las herramientas
// con las que se dibuja encima de ella en vez de arrastrarla
export const BOARD_FILE_NODE = 'boardFile';
const FILLABLE_SHAPES = [SHAPE_TYPES.CIRCLE, SHAPE_TYPES.SQUARE];

const DRAWING_TOOLS = [
  TOOLS.PENCIL,
  TOOLS.ERASER,
  TOOLS.TEXT,
  TOOLS.SQUARE,
  TOOLS.SEGMENT,
  TOOLS.ARROW,
  TOOLS.CIRCLE,
  TOOLS.CURVED_ARROW,
  TOOLS.NOTE,
  TOOLS.ZOOMIN,
  TOOLS.ZOOMOUT
];

class Canvas extends Component {
  zoomCartelTimeout = null;
  isPointerDown = false;
  dragTimeoutId = null;
  static contextType = socketContext;

  constructor(props) {
    super(props);

    this.state = {
      stageWidth: 1000,
      imageSizes: {},
      imageDrag: null,
      stageHeight: 1000,
      containerWidth: 0,
      containerHeight: 0,
      loading: false,
      modalOpen: false,
      savedFile: false,
      imageLoaded: true,
      scale: 1,
      stageX: undefined,
      stageY: undefined,
      offsetX: 0,
      offsetY: 0,
      showZoomCartel: false,
      canvasAudio: [],
      // Paso 12: escala de partida (1 en la pizarra; en el libro, la que hace
      // caber el slide). El zoom que se muestra es relativo a ella.
      baseScale: 1,
      // Paso 12: escala vertical / horizontal. Siempre 1: la imagen del slide
      // nunca se deforma (bookFrame).
      aspect: 1
    };

    this.stage = React.createRef();
    this.stageContainer = React.createRef();
    this.fileLayer = React.createRef();
    this.fileGroup = React.createRef();
    // Paso 12: lo dibujado en la pizarra, encima del libro
    this.boardLayer = React.createRef();
    this.boardGroup = React.createRef();
  }

  /** Capas de lo que es de la pizarra (imágenes, dibujos) */
  boardLayers() {
    return [this.fileLayer.current, this.boardLayer.current].filter(Boolean);
  }

  boardGroups() {
    return [this.fileGroup.current, this.boardGroup.current].filter(Boolean);
  }

  // ---- Paso 12: transición entre slides del libro, como la de producción ----
  // Antes de cambiar de slide se hace una foto de la zona del slide (slide +
  // trazos); después el lienzo se desliza como el carrusel del libro: la foto
  // sale por un lado y el slide nuevo entra por el otro.
  captureForTransition = nextPage => {
    this.pendingTransition = null;
    const { page, bookArea } = this.props;
    if (!this.props.isBookPage || !bookArea || !isBookPage(nextPage)) return;
    if (levelBasePage(nextPage) !== levelBasePage(page)) return;
    const step = slideOfPage(nextPage) - slideOfPage(page);
    const stage = this.stage.current;
    const container = stage?.container?.();
    if (!step || !container) return;
    this.finishTransition();
    const box = container.getBoundingClientRect();
    const area = {
      x: bookArea.left - box.left,
      y: bookArea.top - box.top,
      width: bookArea.width,
      height: bookArea.height
    };
    // Lo de la pizarra (imágenes, dibujos) no es del slide: no sale en la foto
    const layers = this.boardLayers();
    const shown = layers.map(layer => layer.visible());
    layers.forEach(layer => layer.visible(false));
    const snapshot = stage.toCanvas({
      ...area,
      pixelRatio: window.devicePixelRatio || 1
    });
    layers.forEach((layer, i) => layer.visible(shown[i]));
    this.pendingTransition = { nextPage, dir: Math.sign(step), area, snapshot };
  };

  /**
   * Paso 12: escala y posición del Stage en una página del libro. El marco
   * (frameFit) da la zona del slide; la composición del slide crece hasta
   * llenarla (bookContentFit). fit.x, fit.y: posición del Stage.
   */
  bookFit(container) {
    const fit =
      (container && frameFit(this.props.bookFrame, container.getBoundingClientRect())) ||
      fitBookSlide(this.state.containerWidth, this.state.containerHeight);
    if (!fit) return null;
    const content =
      this.props.bookSlide && bookContentFit(fit, this.props.bookSlide.shapes);
    if (!content) return { ...fit, content: null };
    return {
      ...fit,
      scale: content.scale,
      x: content.stageX,
      y: content.stageY,
      content: content.bookContent
    };
  }

  startTransition({ dir, area, snapshot }) {
    const stage = this.stage.current;
    const container = stage?.container?.();
    const fit = container && this.bookFit(container);
    if (!fit) return;
    const scaleY = fit.scale * fit.aspect;
    // Lo que se mueve: el ancho de la zona del slide más la franja entre slides
    const shift = dir * (area.width + SLIDE_GAP);
    const from = fit.x + shift;
    this.setState(
      {
        scale: fit.scale,
        baseScale: fit.scale,
        aspect: fit.aspect,
        bookPaper: fit.screen || null,
        bookBase: { x: fit.x, y: fit.y },
        bookContent: fit.content || null,
        stageX: fit.x,
        stageY: fit.y,
        offsetX: 0,
        offsetY: 0,
        // La foto, en coordenadas del lienzo: al empezar está donde estaba
        transitionImage: {
          image: snapshot,
          x: (area.x - from) / fit.scale,
          y: (area.y - fit.y) / scaleY,
          width: area.width / fit.scale,
          height: area.height / scaleY
        }
      },
      () => {
        const node = this.stage.current;
        if (!node) return;
        // Como en producción, el slide no se ve fuera de su zona
        const { width, height } = container.getBoundingClientRect();
        container.style.clipPath = `inset(${area.y}px ${width - area.x - area.width}px ${
          height - area.y - area.height
        }px ${area.x}px)`;
        // La imagen de la pizarra se queda quieta mientras el slide se desliza
        const holdFile = () => {
          this.boardGroups().forEach(group => group.x(-(node.x() - fit.x) / fit.scale));
        };
        node.x(from);
        holdFile();
        node.batchDraw();
        const start = performance.now();
        const frame = now => {
          const t = Math.min(1, (now - start) / TRANSITION_MS);
          node.x(fit.x + shift * (1 - cssEase(t)));
          holdFile();
          node.batchDraw();
          if (t < 1) this.transitionFrame = requestAnimationFrame(frame);
          else this.finishTransition();
        };
        this.transitionFrame = requestAnimationFrame(frame);
        this.transitionEnd = () => {
          node.x(this.state.stageX);
          this.boardGroups().forEach(group => group.x(0));
          node.batchDraw();
          container.style.clipPath = '';
        };
      }
    );
  }

  finishTransition() {
    cancelAnimationFrame(this.transitionFrame);
    this.transitionFrame = null;
    if (this.transitionEnd) {
      this.transitionEnd();
      this.transitionEnd = null;
    }
    if (this.state.transitionImage) this.setState({ transitionImage: null });
    if (this.resetAfterTransition) {
      this.resetAfterTransition = false;
      this.resetZoom();
    }
  }

  componentDidMount() {
    // Lo que se empieza a dibujar sobre una imagen va con ella (imageAttach)
    setImageAtPointer(point =>
      this.props.isBookPage ? null : imageAt(this.attachImages || [], point)
    );
    this.unhookTransition = setBeforePageChange(this.captureForTransition);
    this.registerEventsOnCurrentSocket();
    window.addEventListener('resize', this.updateDimensions);
    window.addEventListener('paste', this.handlePaste);
    this._handleGlobalPointerUp = this.handleGlobalPointerUp.bind(this);
    window.addEventListener('mouseup', this._handleGlobalPointerUp);
    window.addEventListener('pointerup', this._handleGlobalPointerUp);
    window.addEventListener('touchend', this._handleGlobalPointerUp);
    window.addEventListener('pointercancel', this._handleGlobalPointerUp);
    window.addEventListener('touchcancel', this._handleGlobalPointerUp);
    this.imageRef = React.createRef();
    this.canvasRef = React.createRef();
    this.pencilTool = React.createRef();
    this.eraserTool = React.createRef();
    this.textTool = React.createRef();
    this.circleTool = React.createRef();
    this.squareTool = React.createRef();
    this.segmentTool = React.createRef();
    this.arrowTool = React.createRef();
    this.curvedArrowTool = React.createRef();
    this.zoomTool = React.createRef();
    this.handTool = React.createRef();
    // El bote de pintura: rellena el círculo o el cuadrado tocado
    this.bucketTool = { onMouseDown: e => this.handleBucketFill(shapeIdOf(e.target)) };
    this.noteTool = React.createRef();

    // Sync sessionStorage with context state on mount
    window.sessionStorage.setItem(
      'whiteboard_fill_circle',
      String(this.props.whiteBoardContext.isFilledCircle || false)
    );
    window.sessionStorage.setItem(
      'whiteboard_fill_square',
      String(this.props.whiteBoardContext.isFilledSquare || false)
    );

    this.updateDimensions();
    // Paso 12: al entrar o salir de pantalla completa (también cuando la
    // llamada pide la cámara) el alto visible (--branak-vh) cambia después
    // del «resize»: la pizarra se medía con el alto viejo y el libro quedaba
    // cortado. Se mide cada vez que cambia el tamaño del contenedor.
    if (typeof ResizeObserver !== 'undefined' && this.stageContainer.current) {
      this.containerObserver = new ResizeObserver(() => this.updateDimensions());
      this.containerObserver.observe(this.stageContainer.current);
    }
  }

  componentWillUnmount() {
    setImageAtPointer(null);
    if (this.unhookTransition) this.unhookTransition();
    cancelAnimationFrame(this.transitionFrame);
    clearTimeout(this.clearRefetch);
    window.removeEventListener('resize', this.updateDimensions);
    if (this.containerObserver) this.containerObserver.disconnect();
    window.removeEventListener('paste', this.handlePaste);
    if (this._handleGlobalPointerUp) {
      window.removeEventListener('mouseup', this._handleGlobalPointerUp);
      window.removeEventListener('pointerup', this._handleGlobalPointerUp);
      window.removeEventListener('touchend', this._handleGlobalPointerUp);
      window.removeEventListener('pointercancel', this._handleGlobalPointerUp);
      window.removeEventListener('touchcancel', this._handleGlobalPointerUp);
    }
  }

  componentDidUpdate(prevProps, prevState) {
    // Paso 12: al pasar de slide en el libro, la transición de producción
    if (prevProps.page !== this.props.page) {
      const pending = this.pendingTransition;
      this.pendingTransition = null;
      if (pending && pending.nextPage === this.props.page && this.props.isBookPage) {
        this.startTransition(pending);
      } else {
        this.finishTransition();
      }
    }
    // Paso 12: al entrar o salir de una página del libro, o si cambia el
    // tamaño, la pizarra se coloca sobre el slide (o vuelve a la normal)
    if (
      prevProps.isBookPage !== this.props.isBookPage ||
      (this.props.isBookPage &&
        (prevState.containerWidth !== this.state.containerWidth ||
          prevState.containerHeight !== this.state.containerHeight ||
          !sameFrame(prevProps.bookFrame, this.props.bookFrame)))
    ) {
      this.resetZoom();
    } else if (
      !this.props.isBookPage &&
      (prevState.containerWidth !== this.state.containerWidth ||
        prevState.containerHeight !== this.state.containerHeight) &&
      this.boardFitNow().base !== (this.state.baseScale || 1)
    ) {
      // Pizarra normal: en el móvil la escala base depende del tamaño
      this.resetZoom();
    } else if (
      this.props.isBookPage &&
      prevProps.bookSlide?.shapes !== this.props.bookSlide?.shapes
    ) {
      // Paso 12: cada slide crece según su composición. Si está pasando de
      // slide, se ajusta al terminar (no a mitad del deslizamiento)
      if (this.transitionFrame) this.resetAfterTransition = true;
      else this.resetZoom();
    }

    // Al abrir o cerrar el libro el lienzo cambia de alto en el celular
    // (en la pizarra termina encima de la barra de abajo)
    if (
      prevProps.isCrystalTheme !== this.props.isCrystalTheme ||
      prevProps.isBookPage !== this.props.isBookPage
    ) {
      this.updateDimensions();
    }

    if (this.props.isCrystalTheme !== prevProps.isCrystalTheme && this.imageRef.current) {
      this.onLoadImage();
    }

    // Resetear zoom cuando este usuario sube una imagen (galería o dispositivo).
    // Paso 12: la nueva queda seleccionada (la de los botones borrar/guardar).
    // Las que sube otro participante o las que vuelven a cargarse al cambiar de
    // slide no quitan el zoom ni la selección.
    if (prevProps.lastOwnFileId !== this.props.lastOwnFileId) {
      const id = this.props.lastOwnFileId;
      if (id && (this.props.canvasImages || []).some(({ file }) => file.id === id)) {
        this.zoomOnLoadImageId = id;
        this.setState({ activeImageId: id });
        this.resetZoom();
      }
    }

    this.registerEventsOnCurrentSocket();
  }

  // Las escuchas van en el socket concreto. Al volver a la clase sin recargar
  // (por ejemplo, después de abrir un libro desde la biblioteca) la pizarra
  // cierra el socket anterior y abre otro: hay que escuchar en el nuevo; si no,
  // no llegan los trazos, los cambios de página ni la papelera de los demás.
  // Paso 10/12: lo de otra página no se pinta en esta. Con el libro abierto
  // sí llega lo de la página de la pizarra que se ve debajo de él.
  isOtherPage(payload) {
    const { page, classRoomId } = this.props;
    return isOtherPage(
      payload,
      page,
      isBookPage(page) ? lastBoardPage(classRoomId) : undefined
    );
  }

  registerEventsOnCurrentSocket() {
    const socket = this.context?.whiteBoardSocket;
    if (!socket || socket === this.registeredSocket) return;
    this.registeredSocket = socket;
    this.registerEvents();
  }

  onResize = debounce(() => {
    this.updateDimensions();
  }, 50);

  updateDimensions = () => {
    const containerWidth = this.stageContainer.current?.offsetWidth;
    const containerHeight = this.stageContainer.current?.offsetHeight;
    if (
      containerWidth !== this.state.containerWidth ||
      containerHeight !== this.state.containerHeight
    ) {
      this.setState({ containerWidth, containerHeight });
    }
  };

  onPageAudioChange = data => {
    this.setState({ canvasAudio: data || null });
  };

  onCloseChangePageAudio = () => {
    this.setState({ canvasAudio: null });
  };

  async registerEvents() {
    const { whiteBoardSocket } = this.context;
    if (!whiteBoardSocket || typeof whiteBoardSocket.on !== 'function') return;

    // Con una subida lenta (celular) el socket se corta y lo que iba en camino
    // se pierde: al volver se reenvían enteros los trazos propios recientes
    // (drawResync.js). Salir del aula (io client disconnect) no cuenta.
    whiteBoardSocket.on('disconnect', reason => {
      if (reason !== 'io client disconnect') socketDown();
    });
    whiteBoardSocket.on('connect', () => {
      const ids = socketUp();
      if (ids.length) this.props.dispatch(Actions.resendRecentDrawings(ids));
    });

    whiteBoardSocket.on(Actions.CLEAR_ALL, () => {
      // Paso 10: en el libro sin sincronizar cada uno puede estar en otro
      // slide y «borrar todo» no dice de qué página es: se vuelve a leer la
      // propia (lo borrado en ella ya no estará)
      if (isBookPage(this.props.page) && !this.props.bookSync?.active) {
        clearTimeout(this.clearRefetch);
        this.clearRefetch = setTimeout(
          () => this.props.fetchPageData({ page: this.props.page }),
          1500
        );
        return;
      }
      this.props.clearAll();
    });
    // Paso 10: los trazos de otra página (otro slide) no se pintan en esta
    whiteBoardSocket.on(Actions.DRAW_EVENT, payload => {
      // (lo de la pizarra solo si es de la página que se ve bajo el libro)
      if (this.isOtherPage(payload)) return;
      this.dispathRemoteEvent(payload.eventType, payload);
    });
    whiteBoardSocket.on(Actions.REMOVE_SHAPE, payload => {
      if (this.isOtherPage(payload)) return;
      this.dispathRemoteEvent(Actions.REMOVE_SHAPE, payload);
    });
    whiteBoardSocket.on(Actions.ADD_SHAPE, payload => {
      if (this.isOtherPage(payload)) return;
      this.dispathRemoteEvent(Actions.ADD_SHAPE, payload);
    });
    whiteBoardSocket.on(Actions.SET_PAGE, payload => {
      // Paso 10: en el libro cada uno va por su cuenta salvo que el profesor
      // sincronice; entonces todos van a su slide
      const { apply, active } = remotePageChange({ payload, current: this.props.page });
      if (active !== undefined)
        this.props.dispatch({ type: Actions.SET_BOOK_SYNC, payload: { active } });
      if (payload?.level) rememberLevel(payload.level);
      if (!apply || Number(payload?.page) === Number(this.props.page)) return;
      // Paso 12: también con el cambio de slide de otro, la transición del
      // libro (la foto, antes de quitar los trazos del slide que se va)
      if (payload?.page !== this.props.page) {
        this.captureForTransition(payload?.page);
        if (this.pendingTransition)
          this.props.dispatch({ type: Actions.INITIALIZE, payload: {} });
      }
      this.dispathRemoteEvent(Actions.SET_PAGE, payload);
      this.props.fetchPageData(payload);
    });

    whiteBoardSocket.on(Actions.CHANGE_PAGE_AUDIO, this.onPageAudioChange);

    window.addEventListener(
      Actions.WINDOWS_EVENTS.CLOSE_CHANGE_PAGE_AUDIO,
      this.onCloseChangePageAudio
    );

    return () => {
      if (typeof whiteBoardSocket.remove === 'function') {
        whiteBoardSocket.remove(Actions.CHANGE_PAGE_AUDIO, this.onPageAudioChange);
      } else if (typeof whiteBoardSocket.off === 'function') {
        whiteBoardSocket.off(Actions.CHANGE_PAGE_AUDIO, this.onPageAudioChange);
      }
      window.removeEventListener(
        Actions.WINDOWS_EVENTS.CLOSE_CHANGE_PAGE_AUDIO,
        this.onCloseChangePageAudio
      );
    };
  }

  dispathRemoteEvent(type, payload) {
    this.props.dispatch({ type, payload: { ...payload, isRemote: true } });
  }

  onLoadImage(fileId) {
    this.setState({ imageLoaded: true });
    // Resetear el zoom al cargar la imagen que acaba de subir este usuario.
    // Paso 12: las demás (las de la pizarra al cambiar de slide, las que sube
    // otro) se cargan muchas veces y no deben quitar el zoom del usuario
    if (fileId !== undefined && fileId !== this.zoomOnLoadImageId) return;
    this.zoomOnLoadImageId = null;
    // A mitad del paso de slide, al terminar (no corta el deslizamiento)
    if (this.transitionFrame) this.resetAfterTransition = true;
    else this.resetZoom();
  }

  resetZoom() {
    // Paso 12: en una página del libro el 100% es el slide entero, sin deformar,
    // centrado en el lienzo del marco de producción (bookFrame). La pizarra trabaja
    // entonces en las coordenadas del slide, así los trazos caen sobre el mismo
    // sitio del slide en cualquier pantalla.
    const container = this.stage.current?.container?.();
    const fit = this.props.isBookPage && this.bookFit(container);
    if (fit) {
      this.setState({
        scale: fit.scale,
        baseScale: fit.scale,
        aspect: fit.aspect || 1,
        bookPaper: fit.screen || null,
        bookBase: { x: fit.x, y: fit.y },
        bookContent: fit.content || null,
        stageX: fit.x,
        stageY: fit.y,
        offsetX: 0,
        offsetY: 0
      });
      return;
    }
    // Resetear el zoom al 100% y centrar el stage. En el móvil el 100% es la
    // pizarra de un portátil reducida (boardFit): lo dibujado cae en el mismo
    // sitio en el ordenador y en el teléfono
    // Reducida, la pizarra empieza a la derecha de la barra de herramientas y
    // debajo de la cabecera (en el teléfono son más grandes)
    const { base, x: originX, y: originY } = this.boardFitNow();
    this.setState({
      baseScale: base,
      boardBaseX: originX,
      boardBaseY: originY,
      aspect: 1,
      bookPaper: null,
      bookBase: null,
      bookContent: null,
      scale: base,
      stageX: originX,
      stageY: originY,
      offsetX: 0,
      offsetY: 0
    });
  }

  getCursor() {
    switch (this.props.whiteBoardContext.selectedTool) {
      case TOOLS.PENCIL: {
        return `cursor: url(${pencilIcon}) 0 28, auto`;
      }
      case TOOLS.ERASER: {
        return `cursor: url(${eraserIcon}) 0 28, auto`;
      }
      case TOOLS.TEXT: {
        return `cursor: text`;
      }
      case TOOLS.ZOOMIN: {
        return `cursor: zoom-in`;
      }
      case TOOLS.ZOOMOUT: {
        return `cursor: zoom-out`;
      }
      case TOOLS.HAND: {
        return `
          cursor: url(${handOpenIcon}) 0 28, auto;
          &:active { cursor: url(${handCloseIcon}) 0 28, auto; }`;
      }
      default: {
        return `cursor: auto`;
      }
    }
  }
  getSelectedTool = () => {
    switch (this.props.whiteBoardContext.selectedTool) {
      case TOOLS.PENCIL:
        return this.pencilTool.current;
      case TOOLS.ERASER:
        return this.eraserTool.current;
      case TOOLS.CIRCLE:
        return this.circleTool.current;
      case TOOLS.SQUARE:
        return this.squareTool.current;
      case TOOLS.SEGMENT:
        return this.segmentTool.current;
      case TOOLS.ARROW:
        return this.arrowTool.current;
      case TOOLS.CURVED_ARROW:
        return this.curvedArrowTool.current;
      case TOOLS.ZOOMIN:
        return this.zoomTool.current;
      case TOOLS.ZOOMOUT:
        return this.zoomTool.current;
      case TOOLS.HAND:
        return this.handTool.current;
      case TOOLS.BUCKET:
        return this.bucketTool;
      case TOOLS.NOTE:
        return this.noteTool.current;
      default:
        return null;
    }
  };

  onCanvasEvent = (event, eventCallback) => {
    // Paso 12: si se toca la pizarra mientras pasa de slide, la transición
    // termina en el acto; si no, lo dibujado se guarda corrido hacia un lado
    if (this.transitionFrame) this.finishTransition();
    const selectedTool = this.getSelectedTool();
    if (selectedTool) {
      // Use context state as source of truth, with sessionStorage as fallback for persistence
      selectedTool.currentFillCircle = this.props.whiteBoardContext.isFilledCircle;
      selectedTool.currentFillSquare = this.props.whiteBoardContext.isFilledSquare;
      eventCallback(selectedTool, event);
    }
  };

  onMouseDown = (selectedTool, event) => {
    this.isPointerDown = true;

    // Auto-reset drag after 30 seconds in case of stuck state
    if (this.dragTimeoutId) clearTimeout(this.dragTimeoutId);
    this.dragTimeoutId = setTimeout(() => {
      if (this.isPointerDown) {
        console.warn('Drag timeout - resetting stuck state');
        this.isPointerDown = false;
        this.props.whiteBoardContext.setIsDrawing(false);
      }
    }, 30000);

    selectedTool.onMouseDown && selectedTool.onMouseDown(event);
  };

  onMouseMove = (selectedTool, event) => {
    // Only continue if pointer is actively down (strict check)
    if (!this.isPointerDown) {
      return;
    }

    const nativeEvent = event && event.evt ? event.evt : null;
    const mouseReleased =
      nativeEvent &&
      (nativeEvent.type === 'mousemove' || nativeEvent.type === 'pointermove') &&
      typeof nativeEvent.buttons === 'number' &&
      nativeEvent.buttons === 0;

    const touchReleased =
      nativeEvent &&
      nativeEvent.type === 'touchmove' &&
      nativeEvent.touches &&
      nativeEvent.touches.length === 0;

    if (mouseReleased || touchReleased) {
      this.onMouseUp(selectedTool, event);
      return;
    }

    if (
      nativeEvent &&
      (nativeEvent.type === 'touchmove' ||
        nativeEvent.type === 'mousemove' ||
        nativeEvent.type === 'pointermove')
    ) {
      // Paso 12: mientras se arrastra la imagen subida, el evento tiene que
      // llegar a window, donde lo escucha Konva para moverla. Si se corta,
      // con la mano (o cualquier herramienta que no dibuja) no se movía.
      if (!Konva.isDragReady() && !Konva.isDragging()) event.evt.stopPropagation();
      selectedTool.onMouseMove(event);
      this.props.whiteBoardContext.setIsDrawing(true);
      this.resetIsDrawing();
    }
  };

  onMouseUp = (selectedTool, event) => {
    this.isPointerDown = false;
    if (this.dragTimeoutId) clearTimeout(this.dragTimeoutId);
    selectedTool.onMouseUp && selectedTool.onMouseUp(event);
    this.props.whiteBoardContext.setIsDrawing(false);
  };

  handleGlobalPointerUp = () => {
    if (!this.isPointerDown) return;

    this.isPointerDown = false;
    if (this.dragTimeoutId) clearTimeout(this.dragTimeoutId);
    this.props.whiteBoardContext.setIsDrawing(false);

    // Finalize active tool if there is one
    const selectedTool = this.getSelectedTool();
    if (selectedTool && selectedTool.onMouseUp) {
      const fakeEvent = { evt: { stopPropagation: () => {} } };
      selectedTool.onMouseUp(fakeEvent);
    }
  };

  onMouseLeave = (selectedTool, event) => {
    this.onMouseMove(selectedTool, event);
    this.isPointerDown = false;
    selectedTool.onMouseLeave && selectedTool.onMouseLeave(event);
  };

  resetIsDrawing = debounce(() => {
    this.props.whiteBoardContext.setIsDrawing(false);
  }, 500);

  resetModeModal = () => {
    this.setState({ modalOpen: false });
  };

  setSavedFile = () => {
    this.setState({ savedFile: true });
    setTimeout(() => {
      this.setState({ savedFile: false });
    }, 3000);
  };

  setStateCall = state => this.setState({ ...state });

  // Lo corrido con la mano, sin que la vista salga de la pizarra: antes la
  // mano podía llevarse todo el contenido fuera de la pantalla
  keptOffset = (offsetX, offsetY, state = this.state) => {
    const scale = Number(state.scale) || 1;
    return clampStageOffset({
      offsetX,
      offsetY,
      scaleX: scale,
      scaleY: scale * (state.aspect || 1),
      x: state.stageX,
      y: state.stageY,
      width: state.containerWidth,
      height: state.containerHeight,
      base: state.bookBase ? 1 : state.baseScale || 1,
      origin: state.bookBase ? 0 : state.boardBaseX || 0,
      originY: state.bookBase ? 0 : state.boardBaseY || 0
    });
  };

  handleZoomChange = (scale, x, y) => {
    // En el libro el Stage lleva su propia posición (el lienzo centrado) y la
    // mano no corre la vista: ahí el zoom queda como estaba
    if (this.props.isBookPage) {
      this.setState({ scale, stageX: x, stageY: y });
      return;
    }
    this.setState(state => {
      const next = { ...state, scale, stageX: x, stageY: y };
      return {
        scale,
        stageX: x,
        stageY: y,
        ...this.keptOffset(state.offsetX, state.offsetY, next)
      };
    });
  };

  // Lo arrastrado en pantalla, pasado a unidades del lienzo (con el zoom)
  handleStageMove = (offsetX, offsetY) => {
    this.setState(state => {
      const scale = Number(state.scale) || 1;
      const scaleY = scale * (state.aspect || 1);
      return this.keptOffset(
        state.offsetX - offsetX / scale,
        state.offsetY - offsetY / scaleY,
        state
      );
    });
  };

  handleWheel = e => {
    e.evt.preventDefault();
    const scaleBy = e.evt.deltaY > 0 ? 1.02 : 0.98;
    const stage = e.target.getStage();
    const oldScale = stage.scaleX();
    // En el libro (paso 12) la escala vertical puede ser distinta
    const aspect = this.state.aspect || 1;
    const oldScaleY = oldScale * aspect;
    const mousePointTo = {
      x: stage.getPointerPosition().x / oldScale - stage.x() / oldScale,
      y: stage.getPointerPosition().y / oldScaleY - stage.y() / oldScaleY
    };

    const newScale = oldScale / scaleBy;
    const newScaleY = newScale * aspect;

    this.setState(
      {
        scale: newScale,
        stageX: -(mousePointTo.x - stage.getPointerPosition().x / newScale) * newScale,
        stageY: -(mousePointTo.y - stage.getPointerPosition().y / newScaleY) * newScaleY,
        showZoomCartel: true
      },
      () => {
        clearTimeout(this.zoomCartelTimeout);
        this.zoomCartelTimeout = setTimeout(() => {
          this.setState({ showZoomCartel: false });
        }, 1000);
      }
    );
  };

  handleShowZoomCartel = () => {
    this.setState({ showZoomCartel: true });
  };

  handleHideZoomCartel = () => {
    this.setState({ showZoomCartel: false });
  };

  // Paso 12: la mano mueve una figura del libro (texto, trazo, figura, nota).
  // Se guarda cuánto se ha movido (moveX, moveY); RenderedShapes la dibuja
  // corrida. Los demás la ven moverse y al soltarla queda guardada.
  movedShape = id => {
    const shape = this.props.shapes?.[id];
    if (!shape) return null;
    // eslint-disable-next-line no-unused-vars
    const { isRemote, eventType, ...clean } = shape;
    return clean;
  };

  // Recorte de la zona de escribir de la pizarra (props de un Group de Konva)
  // Recorte de la zona de escribir de la pizarra (props de un Group de Konva).
  // La zona se mide en la pantalla (bounds: en píxeles, sin zoom) y se pasa a
  // unidades del lienzo con el zoom y lo corrido: con zoom el recorte sigue
  // pegado a la barra de la izquierda y a la fila de abajo
  boardClip = bounds => {
    if (!bounds) return {};
    const s = Number(this.state.scale) || 1;
    const sy = s * (this.state.aspect || 1);
    const x0 = Number(this.state.stageX) || 0;
    const y0 = Number(this.state.stageY) || 0;
    const ox = Number(this.state.offsetX) || 0;
    const oy = Number(this.state.offsetY) || 0;
    return {
      clipX: (bounds.x - x0) / s + ox,
      clipY: (bounds.y - y0) / sy + oy,
      clipWidth: bounds.width / s,
      clipHeight: bounds.height / sy
    };
  };

  handleItemMove = (id, dx, dy) => {
    const shape = this.movedShape(id);
    if (!shape) return;
    let moveX = (Number(shape.moveX) || 0) + dx;
    let moveY = (Number(shape.moveY) || 0) + dy;
    // En la pizarra la mano no saca lo dibujado de la zona de escribir: su
    // punto de referencia se queda dentro
    const bounds = this.props.isBookPage ? null : this.boardImageBounds();
    const anchor = bounds && shapeAnchor(shape);
    if (anchor) {
      const kept = keepInside({ x: anchor.x + moveX, y: anchor.y + moveY }, null, bounds);
      moveX = kept.x - anchor.x;
      moveY = kept.y - anchor.y;
    }
    const payload = { ...shape, moveX, moveY };
    this.props.dispatch({ type: Actions.ADD_SHAPE, payload });
    this.props.notifyDrawEvent({ ...payload, eventType: Actions.ADD_SHAPE });
  };

  // Paso 12: la imagen subida se mueve arrastrándola (con la mano o sin
  // herramienta de dibujo), en la pizarra y encima del libro. Es de cada
  // usuario: la posición (píxeles de la pizarra al 100%) se queda solo en su
  // navegador (localImagePos), sin avisar a los demás ni guardarla en la base.
  handleFileDragEnd = e => {
    const id = e.target.getAttr('fileId');
    if (!id) return;
    setLocalImagePos(id, e.target.x(), e.target.y());
    this.setState({ movedImageAt: Date.now(), imageDrag: null });
  };

  // El bote de pintura rellena con el color elegido el círculo o el cuadrado
  // tocado; lo ven todos y se guarda (antes el icono no hacía nada)
  handleBucketFill = id => {
    const shape = id && this.movedShape(id);
    if (!shape || !FILLABLE_SHAPES.includes(shape.shapeType)) return;
    const payload = { ...shape, fill: this.props.whiteBoardContext.color };
    this.props.dispatch({ type: Actions.ADD_SHAPE, payload });
    this.props.notifyEvent({ ...payload, eventType: Actions.ADD_SHAPE });
    new WhiteBoardRepository(payload).save();
    window.sessionStorage.setItem('isNewWhiteboardModification', 'true');
  };

  handleItemMoveEnd = id => {
    const shape = this.movedShape(id);
    if (!shape) return;
    this.props.notifyEvent({ ...shape, eventType: Actions.ADD_SHAPE });
    new WhiteBoardRepository(shape).save();
    window.sessionStorage.setItem('isNewWhiteboardModification', 'true');
  };

  handleWheel = e => {
    e.evt.preventDefault();

    const scaleBy = e.evt.deltaY > 0 ? 1.02 : 0.98;
    const stage = e.target.getStage();
    const oldScale = stage.scaleX();
    // En el libro (paso 12) la escala vertical puede ser distinta
    const aspect = this.state.aspect || 1;
    const oldScaleY = oldScale * aspect;
    const mousePointTo = {
      x: stage.getPointerPosition().x / oldScale - stage.x() / oldScale,
      y: stage.getPointerPosition().y / oldScaleY - stage.y() / oldScaleY
    };

    const newScale = oldScale / scaleBy;
    const newScaleY = newScale * aspect;

    this.setState(
      {
        scale: newScale,
        stageX: -(mousePointTo.x - stage.getPointerPosition().x / newScale) * newScale,
        stageY: -(mousePointTo.y - stage.getPointerPosition().y / newScaleY) * newScaleY,
        showZoomCartel: true
      },
      () => {
        clearTimeout(this.zoomCartelTimeout);
        this.zoomCartelTimeout = setTimeout(() => {
          this.setState({ showZoomCartel: false });
        }, 1000);
      }
    );
  };

  handleShowZoomCartel = () => {
    this.setState({ showZoomCartel: true });
  };

  handleHideZoomCartel = () => {
    this.setState({ showZoomCartel: false });
  };

  handleDragStart = e => {
    e.target.setAttrs({
      shadowOffset: {
        x: 15,
        y: 15
      },
      scaleX: 1.1,
      scaleY: 1.1
    });
  };

  handleDragEnd = e => {
    this.setState({
      audioPosition: {
        x: e.target.x(),
        y: e.target.y()
      }
    });
    e.target.to({
      duration: 0.5,
      scaleX: 1,
      scaleY: 1,
      shadowOffsetX: 5,
      shadowOffsetY: 5
    });
  };

  handleDragOver = e => {
    e.preventDefault();
  };

  handleDrop = async e => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) {
      await this.uploadDroppedFile(file);
    }
  };

  handlePaste = async e => {
    const items = e.clipboardData?.items || window.clipboardData?.items;
    if (!items) return;

    const fileItem = Array.from(items).find(item => {
      const type = item.type || '';
      return (
        type.startsWith('image/') || type.startsWith('audio/') || type === 'video/mp4'
      );
    });
    if (fileItem) {
      const file = fileItem.getAsFile();
      if (file) await this.uploadDroppedFile(file);
    }
  };

  uploadDroppedFile = async fileBlob => {
    this.setState({ loading: true });
    try {
      const fileType = getDroppedFileType(fileBlob);
      if (!fileType) {
        throw new Error('El archivo soltado no es una imagen ni un audio válido');
      }

      const { classRoomId } = this.props;
      // Paso 12: con el libro abierto, a la página de la pizarra (se ve encima)
      const page = boardPageOf(classRoomId, this.props.page);
      const s3Service = new S3Service('public');
      const extension = (fileBlob.name || fileBlob.type || '').split('.').pop() || 'png';
      const fileId = uuid();

      // Standard project path for S3 images on the whiteboard
      const fileName = `whiteBoard/${classRoomId}/page/${page}/${fileId}.${extension}`;

      const fileToUpload = {
        name: fileName,
        blob: fileBlob
      };

      const uploadResult =
        fileType === 'audio'
          ? await s3Service.uploadAudio(fileToUpload)
          : await s3Service.uploadImage(fileToUpload);

      const { fileUrl } = uploadResult;

      if (!fileUrl) throw new Error('No se pudo obtener la URL de S3');

      const payloadFormat = {
        id: fileId,
        classRoomId,
        page,
        shapeType: fileType === 'audio' ? SHAPE_TYPES.AUDIO : SHAPE_TYPES.IMAGE,
        url: fileUrl,
        originalUrl: fileUrl,
        name: fileToUpload.name,
        mode: 'file',
        isFromGallery: false,
        imageFit: IMAGE_FIT_VERSION
      };

      // 1. Persistir en Base de Datos (DynamoDB via AppSync)
      const whiteBoardEvent = new WhiteBoardRepository(payloadFormat);
      whiteBoardEvent.save();

      // 2. Notificar a otros estudiantes en tiempo real via Sockets
      this.props.notifyDrawEvent({
        ...payloadFormat,
        eventType: Actions.SET_CANVAS_FILE
      });

      // 3. Actualizar estado local (Redux)
      if (fileType === 'audio') {
        this.props.setCanvasAudio(payloadFormat);
      } else {
        this.props.setCanvasImage(payloadFormat);
      }
      window.sessionStorage.setItem('isNewWhiteboardModification', 'true');
    } catch (error) {
      console.error('Error al procesar el archivo (S3/DB/Socket):', error);
      alert('Error: ' + error.message);
    } finally {
      this.setState({ loading: false });
    }
  };

  /** La imagen seleccionada: la última tocada o subida (o la última que hay) */
  activeImage() {
    const images = this.props.canvasImages || [];
    return (
      images.find(({ file }) => file.id === this.state.activeImageId) ||
      images[images.length - 1] ||
      null
    );
  }

  /**
   * Zona de la pizarra normal donde puede estar una imagen subida: toda la
   * pizarra menos la fila de iconos de abajo y la barra de herramientas de la
   * izquierda (la imagen no pasa por debajo de ellos). En coordenadas de la pizarra al 100% (con zoom se mueve con ella).
   * null si aún no se puede medir.
   */
  // Escala y origen de la pizarra normal en esta pantalla (boardFit)
  boardFitNow() {
    return boardFit(
      this.state.containerWidth,
      this.state.containerHeight,
      this.toolsRight(),
      this.headerBottom()
    );
  }

  // Borde de abajo de la cabecera (página, perfil...), en píxeles desde arriba
  // del lienzo; 0 si no se ve
  headerBottom() {
    const container = this.stageContainer.current;
    const header = document.querySelector('.whiteboard-container-info');
    if (!container || !header) return 0;
    const box = header.getBoundingClientRect();
    if (!(box.height > 0)) return 0;
    const bottom = box.bottom - container.getBoundingClientRect().top;
    return bottom > 0 && bottom < (this.state.containerHeight || 0) / 2 ? bottom : 0;
  }

  // Borde derecho de la barra de herramientas de la izquierda (con un pequeño
  // margen), en píxeles desde el borde del lienzo; 0 si no se ve
  toolsRight() {
    const container = this.stageContainer.current;
    const width = this.state.containerWidth;
    if (!container || !(width > 0)) return 0;
    const box = container.getBoundingClientRect();
    const tools = document.querySelector('.tool_bar_styles');
    const toolsBox = tools ? tools.getBoundingClientRect() : null;
    const right =
      toolsBox && toolsBox.width > 0 && toolsBox.height > 0
        ? toolsBox.right - box.left + 8
        : 0;
    return right > 0 && right < width / 2 ? right : 0;
  }

  boardImageBounds(screen = false) {
    const container = this.stageContainer.current;
    const width = this.state.containerWidth;
    const height = this.state.containerHeight;
    if (!container || !(width > 0) || !(height > 0)) return null;
    const box = container.getBoundingClientRect();
    const top = box.top;
    const bar = document.querySelector(
      '.modern-model__page-icon, .clasic-model__page-icon'
    );
    const barTop = bar ? bar.getBoundingClientRect().top - top : height;
    const bottom = barTop > 0 ? Math.min(height, barTop) : height;
    // La barra de herramientas de la izquierda (si se ve)
    const left = this.toolsRight();
    // En el móvil la pizarra va reducida (boardFit) y empieza en boardBaseX:
    // en sus coordenadas (screen: en píxeles de la pantalla, para boardClip)
    const reduced = !screen && !this.props.isBookPage;
    const base = (reduced && this.state.baseScale) || 1;
    const origin = (reduced && this.state.boardBaseX) || 0;
    const originY = (reduced && this.state.boardBaseY) || 0;
    return {
      x: (left - origin) / base,
      y: -originY / base,
      width: (width - left) / base,
      height: bottom / base
    };
  }

  renderFile({ file }, status) {
    // Donde la dejó este usuario con la mano; si no la ha movido, donde se subió
    const own = getLocalImagePos(file.id);
    const x = Number(own ? own.x : file.imageX);
    const y = Number(own ? own.y : file.imageY);
    // La imagen mide y se coloca igual en la pizarra y con el libro abierto
    // (por encima de la fila de iconos de abajo), para que lo marcado encima
    // caiga en su sitio. En el libro, al arrastrarla no sale del lienzo
    // (bookPaper: el lienzo al 100%, en las coordenadas de la imagen), y lo
    // que sobresalga lo recorta el lienzo.
    const paper = this.props.isBookPage ? this.state.bookPaper : null;
    const boardBounds = this.boardImageBounds();
    const bounds = paper || boardBounds;
    return (
      <URLImage
        key={file.id}
        fileId={file.id}
        onSelect={() => this.setState({ activeImageId: file.id })}
        status={status}
        src={file.url}
        // Con un lienzo fijo para que la imagen mida lo mismo en todas las
        // pantallas (boardImageArea). También con el libro abierto: lo que el
        // profesor marcó encima en la pizarra se ve igual sobre el libro, y si
        // la imagen se midiera con el lienzo del libro (más pequeño) las marcas
        // ya no caían sobre ella
        area={boardImageArea(
          boardBounds || {
            width: this.state.containerWidth,
            height: this.state.containerHeight
          }
        )}
        // Las imágenes de antes, con su tamaño de siempre
        legacySize={isLegacyImage(file)}
        bounds={bounds}
        placeBounds={boardBounds}
        x={Number.isFinite(x) ? x : 40}
        y={Number.isFinite(y) ? y : 45}
        ref={this.imageRef}
        alt="whiteboard-img"
        name={BOARD_FILE_NODE}
        // Con una herramienta de dibujo se dibuja encima; si no, se arrastra
        draggable={!DRAWING_TOOLS.includes(this.props.whiteBoardContext.selectedTool)}
        onDragMove={this.handleFileDragMove}
        onDragEnd={this.handleFileDragEnd}
        onSize={this.handleImageSize}
        onLoad={() => this.onLoadImage(file.id)}
      />
    );
  }

  handleImageSize = (id, size) => {
    this.setState(state => ({ imageSizes: { ...state.imageSizes, [id]: size } }));
  };

  // Lo escrito encima va con la imagen también mientras se arrastra
  handleFileDragMove = e => {
    const id = e.target.getAttr('fileId');
    if (!id) return;
    this.setState({ imageDrag: { id, x: e.target.x(), y: e.target.y() } });
  };

  /**
   * Las imágenes de la pizarra para imageAttach: dónde están sin mover (lo que
   * ven todos), su tamaño y cuánto las ha movido este usuario (dx, dy), en
   * las mismas coordenadas que lo dibujado en la pizarra
   */
  boardImages() {
    const sizes = this.state.imageSizes || {};
    const bounds = this.boardImageBounds();
    const drag = this.state.imageDrag;
    const num = (v, d) =>
      Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d;
    return (this.props.canvasImages || [])
      .map(image => {
        const file = image && image.file;
        const size = file && sizes[file.id];
        if (!size || !(size.width > 0)) return null;
        // Donde se veía sin moverla antes del límite de la barra de la
        // izquierda (ahí se escribió lo de encima) y donde se ve ahora
        const raw = { x: num(file.imageX, 40), y: num(file.imageY, 45) };
        const before = bounds
          ? { ...bounds, x: 0, width: bounds.width + bounds.x }
          : bounds;
        const base = keepInside(raw, size, before);
        const own = getLocalImagePos(file.id);
        const now =
          drag && drag.id === file.id
            ? { x: drag.x, y: drag.y }
            : keepInside(own || raw, size, bounds);
        return {
          id: file.id,
          x: base.x,
          y: base.y,
          width: size.width,
          height: size.height,
          dx: now.x - base.x,
          dy: now.y - base.y
        };
      })
      .filter(Boolean);
  }

  render() {
    const { selectedTool, isOpenExam } = this.props.whiteBoardContext;
    const { scale, showZoomCartel } = this.state;
    // Paso 12: la transformación del Stage, para dejar fijo el lienzo del libro
    const bookView = {
      scale,
      scaleY: scale * (this.state.aspect || 1),
      x: this.state.stageX,
      y: this.state.stageY,
      offsetX: this.state.offsetX,
      offsetY: this.state.offsetY
    };
    // Paso 12: lo de la pizarra (imágenes, dibujos) va con sus medidas de la
    // pizarra: al 100% en el mismo sitio de la pantalla que en ella, y con el
    // zoom del libro crece y se mueve igual que el slide
    const { bookBase } = this.state;
    const boardView = bookBase
      ? {
          scale: this.state.baseScale || 1,
          scaleY: (this.state.baseScale || 1) * (this.state.aspect || 1),
          x: bookBase.x,
          y: bookBase.y,
          offsetX: 0,
          offsetY: 0
        }
      : bookView;
    // Paso 12: el slide llena el lienzo; los elementos se separan en el eje
    // que sobra y los trazos siguen a su elemento (bookLayout.js)
    // Lo escrito encima de cada imagen de la pizarra va con ella cuando este
    // usuario la mueve (imageAttach.js); también lo usa el puntero
    const attachImages = this.boardImages();
    const clip = this.boardImageBounds(true);
    this.attachImages = attachImages;
    const slideLayout =
      this.props.isBookPage && this.props.bookSlide
        ? slideLayoutFor(this.props.bookSlide.shapes, this.state.bookContent)
        : null;
    // El libro en la pantalla de referencia (boardDrawingsOnBook.js)
    const bookReference =
      this.props.isBookPage && this.props.bookSlide
        ? boardReference(this.props.bookSlide.shapes)
        : null;
    // Lo dibujado en la pizarra que se ve encima del libro
    const boardDrawings = this.props.isBookPage
      ? splitBoardDrawings(
          withImageOffsets(this.props.boardDrawings, attachImages),
          bookReference
        )
      : { onImage: null, free: null, reference: null };
    const { showExam } = this.props.examPro;

    let status = showExam || isOpenExam ? false : true;

    const stageStyles = css`src="/static/icons/save2.svg"
      background: transparent;
      position: fixed;
      ${this.getCursor()};
    `;

    return (
      <Fragment>
        {/* Tool components */}
        <PencilTool ref={this.pencilTool} />
        <EraserTool ref={this.eraserTool} />
        <ZoomTool
          containerWidth={this.state.containerWidth}
          containerHeight={this.state.containerHeight}
          onZoomChange={this.handleZoomChange}
          currentTool={this.props.whiteBoardContext.selectedTool}
          ref={this.zoomTool}
          scale={scale}
          aspect={this.state.aspect || 1}
          onShowZoomCartel={this.handleShowZoomCartel}
          onHideZoomCartel={this.handleHideZoomCartel}
        />
        <HandTool
          ref={this.handTool}
          onStageMove={this.handleStageMove}
          // Mueve lo dibujado (en la pizarra, lo de fuera de las imágenes: lo de
          // encima va con su imagen); en la pizarra, sin nada debajo, corre la vista
          moveItems
          pan={!this.props.isBookPage}
          onItemMove={this.handleItemMove}
          onItemMoveEnd={this.handleItemMoveEnd}
        />
        <TextTool
          ref={this.textTool}
          stageRef={this.stage}
          containerWidth={this.state.containerWidth}
        />
        <CircleTool ref={this.circleTool} />
        <SquareTool ref={this.squareTool} />
        <SegmentTool ref={this.segmentTool} />
        <ArrowTool ref={this.arrowTool} />
        <CurvedArrowTool ref={this.curvedArrowTool} />
        <NoteTool ref={this.noteTool} />

        <div
          className={classNames(
            'd-flex',
            'noselect',
            'current-page-indicator-modern',
            // Paso 12: en el libro, debajo de su cabecera (la ✕ de la imagen
            // caía encima de la 🏠) y a la derecha del audio
            { 'current-page-indicator--book': this.props.isBookPage }
            // ,{
            //   'current-page-indicator-modern': this.props.isCrystalTheme,
            //   'current-page-indicator-clasic': !this.props.isCrystalTheme
            // }
          )}
          style={{ flexDirection: window.innerWidth < 750 ? 'column' : 'row' }}
        >
          <div className="whiteboard-container-info">
            {/* En el libro la información la da su cabecera (como en producción) */}
            {!this.props.isBookPage && <WhiteBoardInfo page={this.props.page} />}
            {/* Los botones de visita del admin son de la pizarra: en el libro
                salían debajo de su 🏠. Se ocultan sin desmontarlos (al
                montarse registran la visita a la clase) */}
            <div style={this.props.isBookPage ? { display: 'none' } : undefined}>
              <AdminVisits />
            </div>
          </div>

          <SaveImageButtons
            state={{ ...this.state }}
            setState={this.setStateCall}
            canvasImage={this.activeImage()}
            deleteImage={() => this.props.deleteCanvasImage(this.activeImage()?.file)}
            setOpenGallery={this.props.setOpenGallery}
            showMessage={this.state.savedFile}
          />
        </div>

        <div
          id="capture"
          ref={this.stageContainer}
          onDragOver={this.handleDragOver}
          onDrop={this.handleDrop}
          style={{
            zIndex: 1,
            pointerEvents:
              showExam || isOpenExam
                ? selectedTool === 'POINTER'
                  ? 'none'
                  : 'auto'
                : 'auto'
          }}
          className={this.props.isBookPage ? 'noselect' : 'noselect capture--above-bar'}
        >
          {showZoomCartel && (
            <div className="zoomScale">
              {Math.round((scale / (this.state.baseScale || 1)) * 100)}%
            </div>
          )}

          {(this.props.canvasAudio || this.state.canvasAudio?.url) && (
            <div className={`${status ? '' : 'ds-play'}`}>
              <AudioPlayerDashboard
                className={`audio-player-dashboard`}
                url={this.props.canvasAudio?.file.url || this.state.canvasAudio?.url}
                name={this.props.canvasAudio?.file.name || this.state.canvasAudio?.name}
                isCrystal={this.props.isCrystalTheme}
                onPaper={!!this.props.isBookPage}
                deleteCanvasAudio={
                  this.props.canvasAudio ? this.props.deleteCanvasAudio : null
                }
                draggable
                onDragStart={this.handleDragStart}
                onDrag={this.handleDrag}
                onDragEnd={this.handleDragEnd}
                toggleHideElements={this.props.toggleHideElements}
                selectedTool={this.props.selectedTool}
                whiteBoardSocket={this.whiteBoardSocket}
                setIsVisible={this.props.setIsVisible}
                isVisible={this.props.isVisible}
              />
            </div>
          )}
          <Stage
            ref={this.stage}
            css={stageStyles}
            width={this.state.containerWidth}
            height={this.state.containerHeight}
            scaleX={scale}
            scaleY={scale * (this.state.aspect || 1)}
            baseScale={this.state.baseScale || 1}
            bookLayout={slideLayout?.layout || null}
            offsetX={this.state.offsetX}
            offsetY={this.state.offsetY}
            x={this.state.stageX}
            y={this.state.stageY}
            onWheel={this.handleWheel}
            onMouseDown={e => {
              this.onCanvasEvent(e, this.onMouseDown);
            }}
            onTouchStart={e => {
              this.onCanvasEvent(e, this.onMouseDown);
            }}
            onMouseMove={e => {
              this.onCanvasEvent(e, this.onMouseMove);
            }}
            onTouchMove={e => {
              this.onCanvasEvent(e, this.onMouseMove);
            }}
            onMouseUp={e => {
              this.onCanvasEvent(e, this.onMouseUp);
            }}
            onPointerUp={e => {
              this.onCanvasEvent(e, this.onMouseUp);
            }}
            onTouchEnd={e => {
              this.onCanvasEvent(e, this.onMouseUp);
            }}
            onPointerCancel={e => {
              this.onCanvasEvent(e, this.onMouseUp);
            }}
            onMouseLeave={e => {
              this.onCanvasEvent(e, this.onMouseLeave);
            }}
          >
            {/* Paso 12: en las páginas del libro, el slide de fondo */}
            {this.props.isBookPage && this.props.bookSlide && (
              <BookSlideLayer
                shapes={this.props.bookSlide.shapes}
                layout={slideLayout}
                screen={this.state.bookPaper}
                view={bookView}
                paperOpacity={this.props.whiteBoardContext?.paperOpacity}
              />
            )}
            {/* El slide que se va al pasar de slide (foto) */}
            {this.state.transitionImage && (
              <Layer listening={false}>
                <Image {...this.state.transitionImage} />
              </Layer>
            )}
            {/* Paso 12: la imagen subida es de la pizarra. Con el libro abierto
                va encima del slide, en el mismo sitio de la pantalla que en la
                pizarra (InScreen deshace la escala del libro al 100%) y crece
                con el zoom */}
            <Layer ref={this.fileLayer}>
              <Group ref={this.fileGroup}>
                {this.props.isBookPage ? (
                  // Recortada al lienzo del libro: con zoom tampoco se sale
                  <PaperClip view={bookView} screen={this.state.bookPaper}>
                    <InScreen view={boardView}>
                      {(this.props.canvasImages || []).map(image =>
                        this.renderFile(image, status)
                      )}
                    </InScreen>
                  </PaperClip>
                ) : (
                  // En la pizarra, solo dentro de la zona de escribir (no por
                  // encima de los iconos)
                  <Group {...this.boardClip(clip)}>
                    {(this.props.canvasImages || []).map(image =>
                      this.renderFile(image, status)
                    )}
                  </Group>
                )}
              </Group>
            </Layer>
            {/* Paso 12: lo dibujado en la pizarra, encima del libro (capa
                propia: su goma no borra el slide ni las imágenes) */}
            {this.props.isBookPage && (
              <Layer ref={this.boardLayer} listening={false}>
                <Group ref={this.boardGroup}>
                  {/* Recortado al lienzo del libro, como las imágenes */}
                  <PaperClip view={bookView} screen={this.state.bookPaper}>
                    {/* Lo escrito encima de una imagen subida va con ella, en
                        el mismo sitio de la pantalla */}
                    <InScreen view={boardView}>
                      <RenderedShapes
                        shapes={boardDrawings.onImage || {}}
                        movable={false}
                      />
                    </InScreen>
                    {/* Lo demás va con la ficha del slide sobre la que cae, igual
                        en la PC y en el celular (boardDrawingsOnBook.js) */}
                    <BoardOnBook
                      shapes={boardDrawings.free}
                      reference={boardDrawings.reference}
                      layout={slideLayout?.layout || null}
                    />
                  </PaperClip>
                </Group>
              </Layer>
            )}
            <Layer>
              {/* Paso 12: en el libro los trazos solo se ven dentro del lienzo */}
              <PaperClip
                view={bookView}
                screen={this.props.isBookPage ? this.state.bookPaper : null}
              >
                {/* En la pizarra, lo dibujado no sale de la zona de escribir */}
                <Group {...(this.props.isBookPage ? {} : this.boardClip(clip))}>
                  <RenderedShapes
                    shapes={
                      this.props.isBookPage
                        ? withReferenceEnds(this.props.shapes, bookReference)
                        : withImageOffsets(this.props.shapes, attachImages)
                    }
                    layout={slideLayout?.layout || null}
                    movable={selectedTool === TOOLS.HAND || selectedTool === TOOLS.BUCKET}
                    // Con la mano, lo que está encima de una imagen se agarra con ella
                    lockOnImage={selectedTool === TOOLS.HAND}
                  />
                </Group>
              </PaperClip>
            </Layer>
          </Stage>
        </div>
        <ModalSaveImage
          show={this.state.modalOpen}
          onHide={this.resetModeModal}
          canvasImage={this.activeImage()}
          savedFile={this.setSavedFile}
          isCrystalTheme={this.props.isCrystalTheme}
        />
      </Fragment>
    );
  }
}

const mapStateToProps = state => ({
  classRoomId: state.whiteBoard.classRoomId,
  page: state.whiteBoard.page,
  shapes: whiteBoardShapesSelector(state),
  boardDrawings: boardDrawingsSelector(state),
  rawShapes: state.whiteBoard.shapes,
  canvasImages: whiteBoardImageListSelector(state),
  lastOwnFileId: state.whiteBoard.lastOwnFileId,
  canvasAudio: whiteBoardAudioSelector(state),
  bookSync: state.whiteBoard.bookSync
});

const mapDispatchToProps = dispatch => {
  const {
    fetchPageData,
    clearAll,
    deleteCanvasImage,
    setOpenGallery,
    deleteCanvasAudio,
    toggleHideElements,
    setCanvasImage,
    setCanvasAudio,
    notifyDrawEvent,
    notifyEvent
  } = Actions;

  return {
    dispatch,
    ...bindActionCreators(
      {
        fetchPageData,
        clearAll,
        deleteCanvasImage,
        setOpenGallery,
        deleteCanvasAudio,
        toggleHideElements,
        setCanvasImage,
        setCanvasAudio,
        notifyDrawEvent,
        notifyEvent
      },
      dispatch
    )
  };
};

export default connect(mapStateToProps, mapDispatchToProps)(Canvas);
