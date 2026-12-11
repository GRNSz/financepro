import { Controller, Get, Post } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';

@Public()
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok' };
  }

  // Existe só para exercitar o limite de body no teste de baseline.
  @Post()
  echo() {
    return { status: 'ok' };
  }
}
