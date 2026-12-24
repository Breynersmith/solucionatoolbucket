import { getDroppedFileType, isAudioFile } from './fileDropUtils';

describe('fileDropUtils', () => {
  it('detects images and audio files', () => {
    expect(getDroppedFileType({ type: 'image/png', name: 'photo.png' })).toBe('image');
    expect(getDroppedFileType({ type: 'audio/mpeg', name: 'song.mp3' })).toBe('audio');
    expect(getDroppedFileType({ type: 'video/mp4', name: 'clip.mp4' })).toBe('audio');
    expect(getDroppedFileType({ type: 'text/plain', name: 'notes.txt' })).toBe(null);
  });

  it('recognizes audio files from extensions when mime is empty', () => {
    expect(isAudioFile({ type: '', name: 'voice.wav' })).toBe(true);
    expect(isAudioFile({ type: '', name: 'demo.mp3' })).toBe(true);
    expect(isAudioFile({ type: '', name: 'image.png' })).toBe(false);
  });
});
