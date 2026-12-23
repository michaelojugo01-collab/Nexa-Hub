import { readFileSync } from 'node:fs';

import { Controller, Get, Header } from '@nestjs/common';

import { contractFile } from '../contract/contract.js';

/** The contract's pages, on a laptop and staging only (`ApiModule` leaves this out in production). */
@Controller('docs')
export class DocsController {
  private readonly page = readFileSync(contractFile('api-docs.html'), 'utf8').replaceAll(
    '"/redoc.standalone.js"',
    '"/docs/redoc.standalone.js"',
  );
  private readonly script = readFileSync(contractFile('redoc.standalone.js'), 'utf8');

  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  html() {
    return this.page;
  }

  @Get('redoc.standalone.js')
  @Header('Content-Type', 'text/javascript; charset=utf-8')
  js() {
    return this.script;
  }
}
