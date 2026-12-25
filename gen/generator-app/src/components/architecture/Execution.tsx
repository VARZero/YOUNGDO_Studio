import { useState, type CSSProperties } from 'react';
import { changed, type Model, type Selection, type Unit } from './model';
import type { SchedulerConfig, CoreTypeConfig } from '../../utils/rtlGenerator';
import type { InstructionConfig } from '../../utils/decoderGenerator';
import { Stepper } from './Stepper';

interface Props {
  ko: boolean;
  c: Model;
  selection: Selection;
  onSelect: (s: Selection) => void;
  config: SchedulerConfig;
  instructions: InstructionConfig[];
  update: (patch: Partial<SchedulerConfig>, id?: string) => void;
}
const colors = ['#ff8052', '#48b4d5', '#ffcc00', '#a697df', '#6bc6a1', '#df729c'];
function lanes(p: Unit) {
  return p.count === 1 ? String(p.start) : p.start + '–' + (p.start + p.count - 1);
}

export function Execution({ ko, c, selection, onSelect, config, instructions, update }: Props) {
  const [warning, setWarning] = useState('');
  const active = selection.field === 'paths' ? selection.id : undefined;
  const list = config.coresList;
  function select(p: Unit, toggle = false) {
    setWarning('');
    onSelect(toggle && active === p.id ? {} : { field: 'paths', id: p.id });
  }
  function patch(p: Unit, change: Partial<CoreTypeConfig>) {
    setWarning('');
    update({ coresList: list.map((v) => (v.id === p.id ? { ...v, ...change } : v)) }, p.id);
  }
  function add() {
    setWarning('');
    let serial = c.n + 1;
    while (list.some((p) => p.name === 'EX_PATH_' + serial)) serial++;
    const id = 'core-' + Date.now();
    update(
      { coresList: [...list, { id, name: 'EX_PATH_' + serial, count: 1, stroke: colors[c.n % colors.length] }] },
      id,
    );
  }
  function move(p: Unit, offset: number) {
    setWarning('');
    const next = [...list],
      i = p.index,
      j = i + offset;
    [next[i], next[j]] = [next[j], next[i]];
    update({ coresList: next }, p.id);
  }
  function remove(p: Unit) {
    select(p);
    if (p.mem) {
      setWarning(ko ? '먼저 다른 경로를 메모리로 지정하세요.' : 'Assign memory to another path first.');
      return;
    }
    const mapped = instructions.filter((inst) => inst.exPathId === p.id);
    if (mapped.length) {
      setWarning(
        (ko
          ? '디코더 / ISA에서 다음 명령의 EX 경로를 먼저 바꾸세요. '
          : 'Remap these instructions in Decoder / ISA first. ') + mapped.map((v) => v.name).join(', '),
      );
      return;
    }
    update({ coresList: list.filter((v) => v.id !== p.id) });
  }
  const old = selection.field === 'paths' ? selection.before : undefined;
  return (
    <section className="exeditor" id="execution" aria-label={ko ? 'EX 실행 경로 설정' : 'Execution paths'}>
      <div className="exhead">
        <h2>{ko ? 'EX 실행 경로' : 'EX paths'}</h2>
        <span id="extotals">
          <span>
            {ko ? '경로' : 'Paths'} <b>{c.n}</b>
          </span>
          <span>
            ID <b>{c.pathWidth} b</b>
          </span>
          <span>
            {ko ? '발행' : 'Issue'}{' '}
            <b>
              {c.e}×{c.x} b
            </b>
          </span>
          <span>
            WBC{' '}
            <b>
              {c.e}×{c.res} b
            </b>
          </span>
          <span>
            {ko ? '분기 판정' : 'Branch'} <b>1×{c.br} b</b>
          </span>
        </span>
        <button className="addpath" onClick={add}>
          {ko ? '＋ 경로 추가' : '+ Add EX path'}
        </button>
      </div>
      <div id="exlanes">
        {c.units.map((p) => (
          <button
            key={p.id}
            aria-pressed={active === p.id}
            aria-label={'P' + p.index + ' ' + p.name + ' · L' + lanes(p)}
            onClick={() => select(p, true)}
            style={{ '--tone': p.stroke, '--count': Math.max(1, Math.min(8, p.count)) } as CSSProperties}
          >
            {p.count > 32 ? (
              <i>L{lanes(p)}</i>
            ) : (
              Array.from({ length: p.count }, (_, j) => <i key={j}>L{p.start + j}</i>)
            )}
          </button>
        ))}
      </div>
      <div className="exgrid colhead">
        {(ko
          ? ['경로 ID', '외부 실행기 이름', '레인 수', '발행 · WBC', '메모리 경로', '순서 · 삭제']
          : ['Path ID', 'External unit', 'Lanes', 'Issue · WBC', 'Memory', 'Order · Delete']
        ).map((v) => (
          <span key={v}>{v}</span>
        ))}
      </div>
      {c.units.map((p) => {
        const label = 'P' + p.index + ' ' + p.name + ' ';
        return (
          <div
            key={p.id}
            className={'exgrid exrow ' + (active === p.id ? 'isfocus' : changed(p, selection) ? 'indirect' : '')}
            style={{ '--tone': p.stroke } as CSSProperties}
          >
            <button className="exid" aria-pressed={active === p.id} onClick={() => select(p, true)}>
              <i />P{p.index}
            </button>
            <input
              className="name"
              aria-label={'P' + p.index + (ko ? ' 실행기 이름' : ' unit name')}
              value={p.name}
              onFocus={() => select(p)}
              onChange={(e) => patch(p, { name: e.target.value })}
              onBlur={() => {
                if (!p.name.trim()) patch(p, { name: 'EX_PATH_' + (p.index + 1) });
              }}
            />
            <Stepper
              label={label + (ko ? '레인 수' : 'lanes')}
              ko={ko}
              value={p.count}
              max={8}
              onFocus={() => select(p)}
              onChange={(v) => patch(p, { count: Math.min(v ?? 1, 8) })}
            />
            <div className="exrange">
              <small>WBC</small>L{lanes(p)}
            </div>
            <button
              className="memory"
              aria-label={label + (ko ? '메모리 지정' : 'assign memory')}
              aria-pressed={p.mem}
              onClick={() => {
                setWarning('');
                update({ memoryCoreId: p.id }, p.id);
              }}
            >
              {p.mem ? (ko ? '메모리' : 'Memory') : ko ? '지정' : 'Assign'}
            </button>
            <div className="exacts">
              <button aria-label={label + (ko ? '위로' : 'move up')} disabled={!p.index} onClick={() => move(p, -1)}>
                ↑
              </button>
              <button
                aria-label={label + (ko ? '아래로' : 'move down')}
                disabled={p.index === c.n - 1}
                onClick={() => move(p, 1)}
              >
                ↓
              </button>
              <button aria-label={label + (ko ? '삭제' : 'remove')} disabled={c.n <= 2} onClick={() => remove(p)}>
                ×
              </button>
            </div>
          </div>
        );
      })}
      <div id="exreport" aria-live="polite">
        {warning && active ? (
          <b>{warning}</b>
        ) : (
          <span>
            {c.mem ? 'P' + c.mem.index + ' ' + c.mem.name + ' · ' : ''}
            {c.queue ? (c.mode === 'custom' ? 'Custom LSQ' : 'LSQ') : ko ? 'LSQ 우회' : 'LSQ bypass'}
            {old && old.e !== c.e && '　Issue / WBC ' + old.e + ' → ' + c.e}
            {old && old.pathWidth !== c.pathWidth && '　ID ' + old.pathWidth + ' → ' + c.pathWidth + ' b'}
          </span>
        )}
        <code>STRUCT_RS_OUT_ENTRY = {'{' + list.map((p) => p.count).join(', ') + '}'}</code>
      </div>
    </section>
  );
}
