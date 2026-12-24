import { audioAllowedExtensions } from '../../../utils/allowedExtensions';

export const isAudioFile = file => {
  if (!file) return false;

  const mimeType = (file.type || '').toLowerCase();
  const extension = (file.name || '').split('.').pop()?.toLowerCase();

  return (
    mimeType.startsWith('audio/') ||
    mimeType === 'video/mp4' ||
    mimeType === 'video/quicktime' ||
    mimeType === 'video/x-m4a' ||
    mimeType === 'application/ogg' ||
    audioAllowedExtensions.includes(extension)
  );
};

export const isImageFile = file => {
  if (!file) return false;
  return (file.type || '').toLowerCase().startsWith('image/');
};

export const getDroppedFileType = file => {
  if (isAudioFile(file)) return 'audio';
  if (isImageFile(file)) return 'image';
  return null;
};
