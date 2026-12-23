import { Global, Module } from '@nestjs/common';

import { Contract, loadContract } from './contract.js';

@Global()
@Module({
  providers: [{ provide: Contract, useFactory: loadContract }],
  exports: [Contract],
})
export class ContractModule {}
