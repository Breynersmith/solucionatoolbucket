import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import RenderedShapes from './RenderedShapes';

// Se guardan las props con las que se pinta cada figura
const rendered = [];
jest.mock('react-konva', () => {
  const React = require('react');
  const make = name => props => {
    rendered.push({ name, props });
    return React.createElement(React.Fragment, null, props.children);
  };
  return new Proxy({}, { get: (target, name) => make(name) });
});
jest.mock('konva', () => ({}));

const circle = {
  id: 'c1',
  shapeType: 'CIRCLE',
  page: 1831162003,
  x: 100,
  y: 50,
  radiusX: 76,
  radiusY: 40,
  color: 'Black',
  size: 4,
  opacity: 1
};

const ellipseProps = shapes => {
  rendered.length = 0;
  const div = document.createElement('div');
  act(() => {
    ReactDOM.render(<RenderedShapes shapes={shapes} />, div);
  });
  ReactDOM.unmountComponentAtNode(div);
  return rendered.find(r => r.name === 'Ellipse').props;
};

describe('Círculos de la pizarra', () => {
  test('un círculo guardado (sin radius) no lleva radius: en Konva lo dejaría con radio 0', () => {
    const props = ellipseProps({ c1: circle });
    expect('radius' in props).toBe(false);
    expect(props.radiusX).toBe(76);
    expect(props.radiusY).toBe(40);
  });

  test('si la figura trae radius, se respeta', () => {
    const props = ellipseProps({ c1: { ...circle, radius: { x: 5, y: 6 } } });
    expect(props.radius).toEqual({ x: 5, y: 6 });
  });
});
