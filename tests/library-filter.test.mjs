import test from 'node:test';
import assert from 'node:assert/strict';
import {countMedia, searchLibrary} from '../services/libraryFilter.ts';

const items = [
  {name: 'Avisos.txt', type: 'text', eventName: 'Reunião'},
  {name: 'Ensaio.mp4', type: 'video', eventName: 'Domingo'},
  {name: 'Banner.png', type: 'image', eventName: 'Ensaio'},
  {name: 'Roteiro.pdf', type: 'pdf', eventName: 'Domingo'},
  {name: 'Voz.mp3', type: 'audio', eventName: 'Reunião'},
];

test('search matches names and events in the original order and trims whitespace', () => {
  assert.deepEqual(searchLibrary(items, '  ENSAIO '), [items[1], items[2]]);
  assert.deepEqual(searchLibrary(items, 'REUNIÃO'), [items[0], items[4]]);
  assert.deepEqual(searchLibrary(items, '  '), items);
});

test('the counters include every media type and reflect the current search', () => {
  assert.deepEqual(countMedia(items), {all: 5, text: 1, video: 1, image: 1, pdf: 1, audio: 1});
  assert.deepEqual(countMedia(searchLibrary(items, 'domingo')), {
    all: 2,
    text: 0,
    video: 1,
    image: 0,
    pdf: 1,
    audio: 0,
  });
  assert.deepEqual(countMedia(searchLibrary(items, 'ausente')), {
    all: 0,
    text: 0,
    video: 0,
    image: 0,
    pdf: 0,
    audio: 0,
  });
});
