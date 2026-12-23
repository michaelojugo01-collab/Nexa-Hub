import { readFileSync } from 'node:fs';

import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import * as formats from 'ajv-formats';
import type { Request } from 'express';

/**
 * The contract at work: finds the operation a request is for and checks what comes in and goes
 * out. It reads `openapi.yaml` (as JSON, `pnpm generate`); there is no second description of it.
 */
type Schema = Record<string, unknown>;
type Ref = { $ref: string };
type Parameter = { name: string; in: string; required?: boolean; schema: Schema };
type Content = { content?: Record<string, { schema?: Schema }> };
type RawOperation = {
  operationId: string;
  tags: string[];
  security?: Record<string, string[]>[];
  parameters?: (Parameter | Ref)[];
  requestBody?: (Content & { required?: boolean }) | Ref;
  responses: Record<string, Content | Ref>;
};
type OpenApi = {
  info: { version: string };
  security?: Record<string, string[]>[];
  paths: Record<string, Record<string, unknown>>;
};

export type Operation = {
  id: string;
  method: string;
  path: string;
  tag: string;
  /** Which sign-ins it accepts: `bearerAuth`, `adminBearer`. Empty = open to everyone. */
  security: string[];
  /** Moves money or stock: needs an `Idempotency-Key`. */
  keyed: boolean;
};

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const JSON_TYPE = 'application/json';

export class Contract {
  readonly version: string;
  readonly operations: Operation[] = [];
  private readonly routes: { method: string; match: RegExp; names: string[]; op: Operation }[] = [];
  private readonly raw = new Map<string, RawOperation>();
  private readonly checks = new Map<string, ValidateFunction>();
  /** Addresses and headers are text, so "20" may be a number there. Bodies must be exact. */
  private readonly text: Ajv2020;
  private readonly strict: Ajv2020;

  constructor(private readonly doc: OpenApi) {
    this.version = doc.info.version;
    const make = (coerceTypes: boolean | 'array') => {
      // OpenAPI adds words JSON Schema doesn't know (example, discriminator…): not strict.
      const ajv = new Ajv2020({ strict: false, allErrors: true, coerceTypes });
      (formats.default as unknown as (a: Ajv2020) => void)(ajv);
      for (const name of ['pdf', 'csv', 'files']) ajv.addFormat(name, true);
      return ajv.addSchema(doc, 'nexa');
    };
    this.text = make('array');
    this.strict = make(false);

    for (const [path, item] of Object.entries(doc.paths))
      for (const method of METHODS) {
        const raw = item[method] as RawOperation | undefined;
        if (!raw) continue;
        const parameters = [
          ...((item.parameters as (Parameter | Ref)[] | undefined) ?? []),
          ...(raw.parameters ?? []),
        ].map((p) => this.follow<Parameter>(p));
        const op: Operation = {
          id: raw.operationId,
          method: method.toUpperCase(),
          path,
          tag: raw.tags[0]!,
          security: (raw.security ?? doc.security ?? []).flatMap((s) => Object.keys(s)),
          keyed: parameters.some((p) => p.name === 'Idempotency-Key'),
        };
        this.raw.set(op.id, { ...raw, parameters });
        this.operations.push(op);
        const names = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
        const match = new RegExp(
          `^${path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '([^/]+)')}/?$`,
        );
        this.routes.push({ method: op.method, match, names, op });
      }
    // "/orders/summary" before "/orders/{id}".
    this.routes.sort((a, b) => a.names.length - b.names.length);
  }

  find(method: string, path: string): { op: Operation; params: Record<string, string> } | null {
    for (const { match, method: m, names, op } of this.routes) {
      const found = m === method ? match.exec(path) : null;
      if (!found) continue;
      try {
        return {
          op,
          params: Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(found[i + 1]!)])),
        };
      } catch {
        return null; // a broken %-code
      }
    }
    return null;
  }

  /** What is wrong with a request; empty = fine. Never repeats what was sent. */
  checkRequest(
    op: Operation,
    sent: {
      params: Record<string, string>;
      query: Record<string, unknown>;
      headers: Record<string, unknown>;
      body: unknown;
    },
  ): string[] {
    const raw = this.raw.get(op.id)!;
    const problems: string[] = [];
    for (const place of ['path', 'query', 'header'] as const) {
      const own = (raw.parameters as Parameter[]).filter((p) => p.in === place);
      if (!own.length) continue;
      const nameOf = (p: Parameter) => (place === 'header' ? p.name.toLowerCase() : p.name);
      const check = this.compiled(`${op.id} ${place}`, this.text, {
        type: 'object',
        required: own.filter((p) => p.required).map(nameOf),
        properties: Object.fromEntries(own.map((p) => [nameOf(p), absolute(p.schema)])),
      });
      const from = { path: sent.params, query: sent.query, header: sent.headers }[place];
      const given = Object.fromEntries(own.map((p) => [nameOf(p), from[nameOf(p)]]));
      for (const key of Object.keys(given)) if (given[key] === undefined) delete given[key];
      if (!check(given)) problems.push(...explain(check, place));
    }
    if (raw.requestBody) {
      const wanted = this.follow<Content & { required?: boolean }>(raw.requestBody);
      const schema = wanted.content?.[JSON_TYPE]?.schema;
      if (sent.body === undefined) {
        if (wanted.required) problems.push('body: is missing');
      } else if (schema) {
        const check = this.compiled(`${op.id} body`, this.strict, absolute(schema));
        if (!check(sent.body)) problems.push(...explain(check, 'body'));
      }
    }
    return problems;
  }

  /** What is wrong with an answer; empty = fine. */
  checkAnswer(op: Operation, status: number, body: unknown): string[] {
    const responses = this.raw.get(op.id)!.responses;
    const found = responses[String(status)] ?? responses.default;
    if (!found) return [`status ${status} isn’t in the contract`];
    const schema = this.follow<Content>(found).content?.[JSON_TYPE]?.schema;
    if (!schema) return body === undefined ? [] : ['the contract has no body here'];
    const check = this.compiled(`${op.id} ${status}`, this.strict, absolute(schema));
    // As it leaves: dates are text, undefined is gone.
    const sent: unknown = body === undefined ? undefined : JSON.parse(JSON.stringify(body));
    return check(sent) ? [] : explain(check, 'answer');
  }

  /** Compiled when first used: 536 operations at start would cost seconds. */
  private compiled(key: string, ajv: Ajv2020, schema: Schema) {
    let check = this.checks.get(key);
    if (!check) this.checks.set(key, (check = ajv.compile(schema)));
    return check;
  }

  private follow<T>(value: T | Ref): T {
    if (!value || typeof value !== 'object' || !('$ref' in value)) return value as T;
    const steps = value.$ref.replace('#/', '').split('/');
    const at = steps.reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], this.doc);
    return this.follow(at as T | Ref);
  }
}

/** `#/components/…` means "in the contract", also from a schema we take out of it. */
function absolute(schema: Schema): Schema {
  return JSON.parse(JSON.stringify(schema).replaceAll('"$ref":"#/', '"$ref":"nexa#/')) as Schema;
}

const explain = (check: ValidateFunction, place: string) =>
  (check.errors ?? []).map((e) => `${place}${e.instancePath}: ${e.message ?? 'is wrong'}`);

export const contractFile = (name: string) => new URL(`../../contract/${name}`, import.meta.url);

export const loadContract = () =>
  new Contract(JSON.parse(readFileSync(contractFile('openapi.json'), 'utf8')) as OpenApi);

const found = new WeakMap<object, Operation>();
export const contractOf = (req: Request) => found.get(req);
export const rememberContract = (req: Request, op: Operation) => found.set(req, op);

const reached = new WeakSet<object>();
/** A handler exists for this request (set by the guard, which runs just before it). */
export const markReached = (req: Request) => void reached.add(req);
export const wasReached = (req: Request) => reached.has(req);
