import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { PinoLogger } from 'nestjs-pino';

/** The pattern to copy for a real queue. It does nothing. Try it: `pnpm --filter @nexa/api job:example`. */
export const EXAMPLE_QUEUE = 'example';
export type ExampleJob = { note: string };

export const exampleQueue = BullModule.registerQueue({ name: EXAMPLE_QUEUE });

/** The API side: puts work in. */
@Injectable()
export class ExampleJobs {
  constructor(@InjectQueue(EXAMPLE_QUEUE) private readonly queue: Queue<ExampleJob>) {}

  /** The same `id` twice is one job: that is how a repeat is stopped here. */
  add(id: string, note: string) {
    return this.queue.add('noop', { note }, { jobId: id });
  }
}

/** The worker side: does it. */
@Processor(EXAMPLE_QUEUE)
export class ExampleProcessor extends WorkerHost {
  constructor(@Inject(PinoLogger) private readonly logger: PinoLogger) {
    super();
  }

  async process(job: Job<ExampleJob>) {
    this.logger.info({ job: job.id, queue: EXAMPLE_QUEUE }, 'example job: nothing to do');
    return { done: true };
  }
}
