import { Controller, Get, type Type } from '@nestjs/common';

/** `GET /health/<module>`: the module is loaded. `built` turns true with its first real endpoint. */
export function moduleHealth(name: string, built = false): Type {
  @Controller(`health/${name}`)
  class ModuleHealthController {
    @Get()
    health() {
      return { module: name, status: 'ok', built };
    }
  }
  return ModuleHealthController;
}
