import React, { Component } from 'react';
/** @jsxImportSource @emotion/react */
import { jsx, css } from '@emotion/react';
/** Cursor icons */
import { whiteBoardContext } from '../WhiteBoardProvider';
import { v1 as uuidv1 } from 'uuid';
import * as Actions from '../../../store/actions/WhiteBoardActions';
import { TOOLS } from '../../../enums/whiteBoard.enum';
import { bindActionCreators } from 'redux';
import {
  notifyDrawEvent,
  eraserMoving,
  eraserUp
} from '../../../store/actions/WhiteBoardActions';
import { connect } from 'react-redux';
import { WhiteBoardRepository } from './WhiteBoardRepository';
import { ToolTemplate } from './ToolTemplate';
import {
  getStagePointerPosition,
  boardSize,
  gestureAnchor,
  restartGesture
} from './utils';
import { roundPoint } from '../drawResync';

let currentId;
let payload = null;
// El trazo de la goma va en trozos como el del lápiz (antes uno solo, que en
// cada envío por el socket mandaba la pasada entera desde el principio)
const MAX_POINTS = 50;
let strokePath = '';
let strokePoints = 0;

class EraserTool extends ToolTemplate {
  static contextType = whiteBoardContext;

  constructor(props) {
    super(props);
    this.state = { path: '' };
  }

  eraserSize = baseSize => {
    return baseSize * 2 + 16;
  };

  onMouseDown = event => {
    this.whiteBoardEvent = new WhiteBoardRepository(payload);
    currentId = uuidv1();
    strokePath = '';
    strokePoints = 0;
  };

  onMouseMove = event => {
    const coordinates = roundPoint(
      getStagePointerPosition(event.currentTarget.getStage())
    );
    const data = `${strokePath}L${coordinates.x},${coordinates.y}`;
    strokePath = data;
    strokePoints += 1;
    this.setState({ path: data });
    payload = {
      classRoomId: this.props.classRoomId,
      page: this.props.page,
      ...gestureAnchor(),
      id: currentId,
      data,
      color: '#FFFFF',
      size: boardSize(event.currentTarget.getStage(), this.eraserSize(this.context.size)),
      shapeType: TOOLS.ERASER,
      eventType: Actions.ERASER_MOVING
    };
    this.props.eraserMoving(payload);
    this.props.notifyDrawEvent({ ...payload, eventType: Actions.ERASER_MOVING });
    window.sessionStorage.setItem('isNewWhiteboardModification', 'true');
    this.save(payload);
    if (strokePoints >= MAX_POINTS) {
      // Trozo nuevo que empieza donde acaba este (ancla nueva en el libro)
      this.whiteBoardEvent = null;
      currentId = uuidv1();
      const next = roundPoint(restartGesture(coordinates));
      strokePath = `M${next.x},${next.y}`;
      strokePoints = 0;
    }
  };

  onMouseUp = event => {
    strokePath = '';
    strokePoints = 0;
    this.setState({ path: '' });
  };

  render() {
    return null;
  }
}

// TODO move this to context, query classRoom and page with graphql
const mapStateToProps = state => {
  return {
    classRoomId: state.whiteBoard.classRoomId,
    page: state.whiteBoard.page
  };
};

const mapDispatchToProps = dispatch => {
  return bindActionCreators({ notifyDrawEvent, eraserMoving, eraserUp }, dispatch);
};

export default connect(mapStateToProps, mapDispatchToProps, null, { forwardRef: true })(
  EraserTool
);
