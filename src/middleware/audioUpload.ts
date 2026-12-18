import type { RequestHandler } from 'express';
import multer, { memoryStorage, MulterError } from 'multer';

import { AUDIO_TYPES } from '../ai/transcribe';
import { ApiError } from '../utils/ApiError';

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

// The recording stays in memory only: it is never written to disk
const upload = multer({
  storage: memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 2, fieldSize: 100 },
  fileFilter: (_req, file, done) => {
    if (file.mimetype in AUDIO_TYPES) done(null, true);
    else done(new ApiError(415, 'This audio type is not supported'));
  },
}).single('audio');

export const audioUpload: RequestHandler = (req, res, next) => {
  upload(req, res, (error: unknown) => {
    if (error instanceof MulterError) {
      return next(
        error.code === 'LIMIT_FILE_SIZE'
          ? new ApiError(413, 'The recording is too big')
          : ApiError.badRequest('Send one audio file in the field "audio"'),
      );
    }
    if (error) return next(error instanceof ApiError ? error : ApiError.badRequest('Could not read the upload'));
    if (!req.file?.size) return next(ApiError.badRequest('No audio was sent'));
    next();
  });
};
