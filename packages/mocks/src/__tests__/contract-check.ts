import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/**
 * Checks answers against `openapi.yaml` (audit C-03). `contract-setup.ts` runs it on every answer the
 * mock server gives in every test, so the contract the backend is built from stays true.
 *
 * A small reader of the parts of JSON Schema the contract uses; an unknown keyword is an error, not a pass.
 */
export type Schema = Record<string, unknown> & {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  const?: unknown;
  allOf?: Schema[];
  oneOf?: Schema[];
  anyOf?: Schema[];
  additionalProperties?: boolean | Schema;
};
type Answer = { $ref?: string; content?: Record<string, { schema?: Schema }> };
type Parameter = {
  $ref?: string;
  name: string;
  in: string;
  required?: boolean;
  schema?: Schema;
};
type Operation = {
  operationId: string;
  parameters?: Parameter[];
  requestBody?: Answer & { required?: boolean };
  responses: Record<string, Answer>;
  'x-error-codes'?: unknown;
};
type Contract = {
  paths: Record<string, Record<string, Operation>>;
  components: Record<string, Record<string, unknown>>;
};

const here = createRequire(import.meta.url);
/** The YAML reader that comes with the types generator: no library of our own. */
function readYaml(text: string): unknown {
  const generator = createRequire(
    createRequire(here.resolve('@nexa/api-contract/openapi.yaml')).resolve('openapi-typescript'),
  );
  const core = createRequire(generator.resolve('@redocly/openapi-core'));
  return (core('js-yaml') as { load: (t: string) => unknown }).load(text);
}

export const contract = readYaml(
  readFileSync(here.resolve('@nexa/api-contract/openapi.yaml'), 'utf8'),
) as Contract;

function deref<T extends { $ref?: string }>(node: T): T {
  let at = node;
  while (at.$ref) {
    const [, , kind, name] = at.$ref.split('/');
    at = contract.components[kind!]![name!] as T;
  }
  return at;
}

const KNOWN = new Set(
  (
    '$ref type properties required items enum const allOf oneOf anyOf additionalProperties discriminator ' +
    'format pattern minimum maximum minLength maxLength minItems maxItems uniqueItems minProperties ' +
    'description example examples default title deprecated readOnly writeOnly'
  ).split(' '),
);

const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const fitsType = (type: string, v: unknown) =>
  type === 'integer' ? Number.isInteger(v) : type === typeOf(v);
const FORMATS: Record<string, RegExp> = {
  'date-time': /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/,
  date: /^\d{4}-\d\d-\d\d$/,
  uri: /^[a-z][a-z0-9+.-]*:\S+$/i,
  email: /^\S+@\S+$/,
};
const short = (v: unknown) => JSON.stringify(v)?.slice(0, 60);

/** Every property the schema names for this value; null when it takes any name. */
function namesFor(schema: Schema, value: unknown): Set<string> | null {
  const s = deref(schema);
  if (s.additionalProperties) return null;
  const names = new Set(Object.keys(s.properties ?? {}));
  const parts = [
    ...(s.allOf ?? []),
    ...(s.oneOf ?? s.anyOf ?? []).filter((part) => check(part, value).length === 0),
  ];
  for (const part of parts) {
    const more = namesFor(part, value);
    if (!more) return null;
    more.forEach((n) => names.add(n));
  }
  // An object with nothing described is free-form.
  return names.size || s.properties ? names : null;
}

/** What is wrong with `value`, as "path: problem". `whole` also reports names the contract lacks. */
export function check(schema: Schema, value: unknown, at = 'body', whole = false): string[] {
  const s = deref(schema);
  const unknown = Object.keys(s).filter((k) => !KNOWN.has(k) && !k.startsWith('x-'));
  if (unknown.length) return [`${at}: this check can’t read "${unknown.join(', ')}" yet`];
  const out: string[] = [];

  if (s.type && ![s.type].flat().some((t) => fitsType(t, value)))
    return [`${at}: should be ${[s.type].flat().join(' or ')}, got ${short(value)}`];
  if (s.enum && !s.enum.includes(value)) out.push(`${at}: ${short(value)} isn’t in the list`);
  if ('const' in s && s.const !== value) out.push(`${at}: should be ${short(s.const)}`);

  if (typeof value === 'string') {
    const format = FORMATS[String(s.format)];
    if (format && !format.test(value)) out.push(`${at}: ${short(value)} isn’t a ${s.format}`);
    if (s.pattern && !new RegExp(String(s.pattern), 'u').test(value))
      out.push(`${at}: ${short(value)} doesn’t match ${s.pattern}`);
    const length = [...value].length;
    if (length < Number(s.minLength ?? 0) || length > Number(s.maxLength ?? Infinity))
      out.push(`${at}: ${length} characters is outside the limits`);
  }
  if (
    typeof value === 'number' &&
    (value < Number(s.minimum ?? -Infinity) || value > Number(s.maximum ?? Infinity))
  )
    out.push(`${at}: ${value} is outside the limits`);

  if (Array.isArray(value)) {
    if (value.length < Number(s.minItems ?? 0) || value.length > Number(s.maxItems ?? Infinity))
      out.push(`${at}: ${value.length} items is outside the limits`);
    if (s.items) value.forEach((v) => out.push(...check(s.items!, v, `${at}[]`, whole)));
  } else if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    if (Object.keys(object).length < Number(s.minProperties ?? 0)) out.push(`${at}: is empty`);
    for (const name of s.required ?? [])
      if (object[name] === undefined) out.push(`${at}.${name}: missing`);
    for (const [name, v] of Object.entries(object)) {
      const own = s.properties?.[name];
      if (own) out.push(...check(own, v, `${at}.${name}`, whole));
      else if (typeof s.additionalProperties === 'object')
        out.push(...check(s.additionalProperties, v, `${at}.*`, whole));
    }
    if (whole) {
      const names = namesFor(s, value);
      if (names)
        for (const name of Object.keys(object))
          if (!names.has(name)) out.push(`${at}.${name}: not in the contract`);
    }
  }

  // The names were checked above for the whole object, so its parts only check what they describe…
  for (const part of s.allOf ?? []) out.push(...deeper(check(part, value, at, whole), at));
  const choices = s.oneOf ?? s.anyOf;
  if (choices) {
    const tries = choices.map((part) => check(part, value, at));
    const fits = tries.findIndex((t) => t.length === 0);
    if (fits < 0) out.push(...tries.sort((a, b) => a.length - b.length)[0]!);
    else if (whole) out.push(...deeper(check(choices[fits]!, value, at, true), at));
  }
  return [...new Set(out)];
}

/** …so an unknown name directly on the object is left to the whole object's own check. */
const deeper = (problems: string[], at: string) =>
  problems.filter(
    (p) => !(p.endsWith(': not in the contract') && /^\.[^.[]+: /.test(p.slice(at.length))),
  );

const routes = Object.entries(contract.paths).flatMap(([path, methods]) =>
  Object.entries(methods)
    .filter(([method]) => /^(get|post|put|patch|delete)$/.test(method))
    .map(([method, operation]) => ({
      method: method.toUpperCase(),
      re: new RegExp(
        `^${path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '([^/]+)')}$`,
      ),
      names: [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!),
      wild: (path.match(/\{/g) ?? []).length,
      operation,
      // Parameters may sit on the path, for every method.
      parameters: [
        ...((methods as unknown as { parameters?: Parameter[] }).parameters ?? []),
        ...(operation.parameters ?? []),
      ].map((p) => deref(p)),
    })),
);
routes.sort((a, b) => a.wild - b.wild); // `/me` before `/{id}`

export const operationIds = routes.map((r) => r.operation.operationId);

export function operationFor(method: string, url: string) {
  const path = url.replace(/^[a-z]+:\/\/[^/]+/i, '').split('?')[0]!;
  return routes.find((r) => r.method === method.toUpperCase() && r.re.test(path))?.operation;
}

/** What is wrong with one answer. */
export function checkAnswer(op: Operation, status: number, body: unknown): string[] {
  // Any endpoint can say this (the contract's introduction).
  if (status === 503 && (body as { code?: string } | null)?.code === 'MAINTENANCE') return [];
  const answer = op.responses[status] ?? op.responses.default;
  if (!answer) {
    const code = String((body as { code?: string } | null)?.code);
    return JSON.stringify(op['x-error-codes'] ?? '').includes(code)
      ? []
      : [`${status} ${status < 400 ? '' : code}: this answer isn’t in the contract`];
  }
  const media = deref(answer).content?.['application/json'];
  if (!media?.schema)
    return body === null || body === undefined ? [] : [`${status}: should have no JSON body`];
  return check(media.schema, body, 'body', true).map((p) => `${status} ${p}`);
}

/** A query value arrives as text: read it as the type the contract gives it. */
function fromQuery(schema: Schema | undefined, text: string): unknown {
  const s = schema ? deref(schema) : {};
  const type = [s.type].flat()[0];
  if (type === 'integer' || type === 'number') return text.trim() === '' ? text : Number(text);
  if (type === 'boolean') return text === 'true' ? true : text === 'false' ? false : text;
  if (type === 'array') return text.split(',').map((t) => fromQuery(s.items, t));
  return text;
}

/**
 * What is wrong with one request the mock accepted. Refused ones aren't checked: tests send bad
 * requests on purpose.
 */
export function checkRequest(
  op: Operation,
  url: string,
  headers: Headers,
  body: unknown,
): string[] {
  const out: string[] = [];
  const route = routes.find((r) => r.operation === op)!;
  const known = route.parameters;
  const query = new URL(url, 'https://mock.local').searchParams;
  for (const [name, text] of query) {
    const p = known.find((k) => k.in === 'query' && k.name === name);
    if (!p) out.push(`request ?${name}: not in the contract`);
    else if (p.schema) out.push(...check(p.schema, fromQuery(p.schema, text), `request ?${name}`));
  }
  const values = route.re.exec(url.replace(/^[a-z]+:\/\/[^/]+/i, '').split('?')[0]!) ?? [];
  route.names.forEach((name, i) => {
    const p = known.find((k) => k.in === 'path' && k.name === name);
    const value = decodeURIComponent(values[i + 1] ?? '');
    if (!p) out.push(`request {${name}}: not in the contract`);
    else if (p.schema) out.push(...check(p.schema, value, `request {${name}}`));
  });
  for (const p of known) {
    if (!p.required) continue;
    if (p.in === 'query' && !query.has(p.name)) out.push(`request ?${p.name}: missing`);
    if (p.in === 'header' && !headers.has(p.name)) out.push(`request ${p.name} header: missing`);
  }
  const wanted = op.requestBody && deref(op.requestBody);
  const schema = wanted?.content?.['application/json']?.schema;
  if (body === undefined) {
    if (wanted?.required) out.push('request body: missing');
  } else if (schema) out.push(...check(schema, body, 'request body', true));
  else if (!wanted) out.push('request body: the contract has none');
  return out;
}
