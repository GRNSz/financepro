import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
/** Marca uma rota como pública (sem token). Use só em /health e no webhook. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
