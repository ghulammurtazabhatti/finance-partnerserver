import type { RequestHandler } from 'express';
import multer, { memoryStorage, MulterError } from 'multer';

import { ApiError } from '../utils/ApiError';

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// The photo stays in memory only: it is never written to disk
const upload = multer({
  storage: memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0 },
  fileFilter: (_req, file, done) => {
    if (PHOTO_TYPES.includes(file.mimetype)) done(null, true);
    else done(new ApiError(415, 'This picture type is not supported'));
  },
}).single('image');

export const photoUpload: RequestHandler = (req, res, next) => {
  upload(req, res, (error: unknown) => {
    if (error instanceof MulterError) {
      return next(
        error.code === 'LIMIT_FILE_SIZE'
          ? new ApiError(413, 'The photo is too big')
          : ApiError.badRequest('Send one photo in the field "image"'),
      );
    }
    if (error) return next(error instanceof ApiError ? error : ApiError.badRequest('Could not read the upload'));
    if (!req.file?.size) return next(ApiError.badRequest('No photo was sent'));
    next();
  });
};
