import { z } from 'zod';
import { UPLOAD_FOLDERS } from '../../application/dtos/upload.dto';

export const uploadImageSchema = z.object({
  query: z.object({
    folder: z.enum(UPLOAD_FOLDERS).optional(),
  }),
});
