import type { SchedulerConfig } from '../../utils/rtlGenerator';
import type { DecoderParamConfig } from '../../utils/decoderGenerator';

// Packet widths follow the packed scheduler ports. The result contains the
// destination PHY and completion tag. Register data stays outside the scheduler.
const bits = (n: number) => Math.ceil(Math.log2(Math.max(1, n)));
export function architecture(config: SchedulerConfig, decoder: DecoderParamConfig) {
  const o = config.platform === 'oryukdo',
    enabled = o || !!config.enableMemoryOrder;
  const d = config.decodeWidth,
    f = config.flowWindows,
    s = config.flowPcMaxRange ?? 16,
    p = config.phyRegs,
    i = config.robEntries,
    regs = decoder.instRegs,
    micro = decoder.microopBitWidth,
    imm = decoder.instImm;
  let e = 0;
  const units = config.coresList.map((core, index) => {
    const start = e;
    e += core.count;
    return { ...core, index, start, mem: core.id === config.memoryCoreId };
  });
  const mem = units.find((u) => u.mem);
  const n = units.length,
    pathWidth = bits(n),
    pw = bits(p),
    tag = 32 + bits(f),
    aw = pw + bits(i);
  const x = tag + pathWidth + micro + imm + 3 * pw;
  const issueCount = config.istIssueWidth ?? e,
    bank = config.istBanks ?? 2 ** bits(Math.max(d, issueCount));
  return {
    o,
    d,
    f,
    s,
    p,
    i,
    regs,
    micro,
    imm,
    units,
    mem,
    e,
    n,
    path: mem?.index,
    pathWidth,
    pw,
    tag,
    aw,
    x,
    isa: decoder.isaName,
    iw: decoder.instBitWidth,
    dec: config.decoderSource ?? 'generated',
    buf: config.prmBuffer,
    u: config.prmUpdate,
    r: config.unallocatePhyreg,
    fifo: config.rsFifoEntries ?? 128,
    iwid: config.istIssueWidth,
    banks: config.istBanks,
    issueCount,
    bank,
    pred: config.predictorMode ?? 'static',
    isolation: config.asyncPortIsolation !== false,
    mode: config.lsqMode ?? 'builtin',
    enabled,
    l: config.lsqEntries ?? 32,
    queue: enabled && !!mem,
    ne: x + 2,
    res: tag + pw,
    br: tag + 32,
    rs: d + issueCount,
    decBits: 5 + pathWidth + 3 * bits(regs) + micro + imm,
    wait: 2 * d,
    wake: o ? 3 * e + 2 : e,
    slots: s * f,
    mp: regs * pw,
  };
}
export type Model = ReturnType<typeof architecture>;
export type Unit = Model['units'][number];
export type Field = Exclude<keyof Model, 'units' | 'mem'> | 'paths';
export interface Selection {
  field?: Field;
  part?: string;
  id?: string;
  before?: Model;
}
export const rowKey = (p: Unit) => 'unit' + p.index;

export function changed(p: Unit, selection: Selection) {
  const { before, id } = selection;
  const old = before?.units.find((u) => u.id === p.id);
  return before
    ? !old ||
        old.index !== p.index ||
        old.start !== p.start ||
        old.count !== p.count ||
        old.name !== p.name ||
        old.mem !== p.mem
    : p.id === id;
}

const dependencies: Partial<Record<Field, Field[]>> = {
  imm: ['decBits', 'ne', 'x'],
  regs: ['mp', 'decBits'],
  micro: ['decBits', 'ne', 'x'],
  iwid: ['issueCount', 'rs', 'bank'],
  banks: ['bank'],
  d: ['rs', 'wait', 'bank'],
  f: ['slots', 'tag', 'x', 'ne', 'res', 'br'],
  s: ['slots'],
  p: ['pw', 'aw', 'x', 'ne', 'res', 'mp'],
  i: ['aw'],
  paths: ['e', 'wake'],
  enabled: ['queue'],
  path: ['queue'],
};
// Preview dependencies on focus, then compare actual values so crossing a
// bit-width boundary highlights only the buses that really changed.
export function affects(c: Model, selection: Selection, key: string) {
  const { field, before } = selection;
  if (!field) return false;
  if (key.startsWith('unit')) return c.units.some((p) => rowKey(p) === key && changed(p, selection));
  if (key === field) return true;
  const metric = key as keyof Model;
  if (before) return c[metric] !== before[metric];
  if (key === 'bank' && c.banks !== undefined) return false;
  if (field === 'paths' && c.iwid === undefined && ['rs', 'issueCount', 'bank'].includes(key)) return true;
  return dependencies[field]?.includes(metric as Field) ?? false;
}
