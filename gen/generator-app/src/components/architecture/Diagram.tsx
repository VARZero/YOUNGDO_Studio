import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { affects, rowKey, type Model, type Selection, type Field } from './model';

interface Box {
  id: string;
  l: number;
  r: number;
  t: number;
  b: number;
  cx: number;
  cy: number;
  body: ReactNode;
  vars: string;
  cls: string;
  kind: string;
  tone?: string;
  label?: string;
}
interface Wire {
  a: string;
  b: string;
  pts: number[][];
  t: string;
  x: number;
  y: number;
  type: string;
  rot: number;
  on: boolean;
}
const primary: Partial<Record<Field, string>> = {
  paths: 'rs',
  isa: 'decoder',
  iw: 'decoder',
  imm: 'decoder',
  micro: 'decoder',
  regs: 'nel',
  iwid: 'ist',
  banks: 'ist',
  isolation: 'ctrl',
  enabled: 'lsq',
  mode: 'lsq',
  d: 'decoder',
  dec: 'decoder',
  f: 'fcl',
  s: 'fcl',
  r: 'fcl',
  p: 'prm',
  buf: 'prm',
  u: 'prm',
  i: 'ist',
  fifo: 'rs',
  l: 'lsq',
  pred: 'predict',
};
interface Props {
  c: Model;
  ko: boolean;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}

export function Diagram(props: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="diagram-scroll">
      {width > 0 && <Board {...props} width={Math.max(356, width)} />}
    </div>
  );
}

function Board({ c, ko, selection, onSelect, width }: Props & { width: number }) {
  const { o } = c;
  const { field: key, part, id: currentId, before: from } = selection;
  const field = !!key,
    focus = part || field,
    exMode = key === 'paths';
  const narrow = width < 595,
    tiny = width < 465,
    wide = width >= 760;
  const chosen = c.units.find((p) => p.id === currentId);
  const memKey = c.mem ? rowKey(c.mem) : 'rs';
  const selected = key
    ? exMode && chosen
      ? rowKey(chosen)
      : key === 'path' || (!c.queue && ['enabled', 'l'].includes(key))
        ? memKey
        : primary[key]
    : part;
  const relevant = (v: string) => affects(c, selection, v);
  const touches = (vars: string) => vars.split(' ').some(relevant);
  const nodes: Box[] = [],
    edges: Wire[] = [],
    boxes: Record<string, Box> = {};
  const node = (
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    body: ReactNode,
    vars = '',
    cls = '',
    kind = 'tile',
  ) => {
    const n: Box = { id, body, vars, cls, kind, l: x, r: x + w, t: y, b: y + h, cx: x + w / 2, cy: y + h / 2 };
    boxes[id] = n;
    nodes.push(n);
    return n;
  };
  const pin = (
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    title: ReactNode,
    detail: string,
    vars: string,
  ) =>
    node(
      id,
      x,
      y,
      w,
      h,
      <>
        {title}
        <small>{detail}</small>
      </>,
      vars,
      '',
      'pin',
    );
  const num = (v: Field, t: ReactNode = c[v as Exclude<Field, 'paths'>]) => (
    <span className={'num ' + (relevant(v) ? 'changed' : '')}>{t}</span>
  );
  const line = (a: ReactNode, b?: ReactNode) => (
    <div className="line">
      <b>{a}</b>
      {b && <span>{b}</span>}
    </div>
  );
  const sub = (a: ReactNode) => <div className="secondary">{a}</div>;
  const group = (arr: [string, Field, ReactNode][]) => (
    <div className="group">
      {arr.map(([a, v, t]) => (
        <span key={v}>
          {a}
          <b className={relevant(v) ? 'changed' : ''}>{t}</b>
        </span>
      ))}
    </div>
  );
  const bars = (n: number) => (
    <div className="lanes">
      {Array.from({ length: Math.min(n, 32) }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
  function edge(
    a: string,
    b: string,
    pts: number[][],
    t: string,
    x: number,
    y: number,
    vars = '',
    type = 'tr',
    rot = 0,
  ) {
    edges.push({ a, b, pts, t, x, y, type, rot, on: field ? touches(vars) : part === a || part === b });
  }
  const vertical = (a: string, b: string, x: number, t: string, vars: string, type = 'tr', up = false) => {
    const y1 = up ? boxes[a].t : boxes[a].b,
      y2 = up ? boxes[b].b : boxes[b].t;
    edge(
      a,
      b,
      [
        [x, y1],
        [x, y2],
      ],
      t,
      x,
      (y1 + y2) / 2,
      vars,
      type,
    );
  };
  const bus = (k: keyof Model, v: keyof Model) => c[k] + '×' + c[v];

  // Reserve two vertical return buses on the right and a recovery bus on the left.
  const span = width - 2 * (tiny ? 6 : 14),
    pad = (width - span) / 2,
    X = (f: number) => Math.round(pad + span * f);
  const L = pad + Math.max(tiny ? 16 : 34, Math.round(span * 0.048)),
    R = width - pad - Math.max(33, Math.round(span * 0.074)),
    M = X(tiny ? 0.421 : 0.439),
    fr = X(tiny ? 0.491 : 0.522);
  const split = R - Math.max(63, Math.round(span * 0.244)),
    rsRight = split - Math.max(14, Math.round(span * 0.053)),
    extY = 9,
    extH = tiny ? 53 : 41,
    capY = extY + extH + 19;
  const top = capY + (narrow ? 40 : 35),
    ctY = top,
    first = top + (o ? (tiny ? 153 : 139) : 0);
  const hd = narrow ? 103 : 95,
    second = first + hd + (narrow ? 54 : 43),
    secondH = narrow ? 96 : 88;
  const ipY = second + secondH + (narrow ? 71 : 65),
    ipH = tiny ? 79 : 68;
  const rsY = ipY + ipH + 43,
    rsH = tiny ? 59 : 50,
    branchY = rsY + rsH + 27,
    bh = narrow ? 67 : 56;
  const gap = tiny ? 4 : 7,
    available = rsRight - L;
  const capacity = Math.max(3, Math.floor((available + gap) / (tiny ? 52 : 70)));
  const columns = c.units.map((p) => [p]);
  while (columns.length > capacity) {
    let ix = -1,
      size = Infinity;
    for (let j = 0; j + 1 < columns.length; j++) {
      if (columns[j][0].mem || columns[j + 1][0].mem) continue;
      const sum = columns[j].length + columns[j + 1].length;
      if (sum < size) {
        size = sum;
        ix = j;
      }
    }
    if (ix < 0) break;
    columns.splice(ix, 2, columns[ix].concat(columns[ix + 1]));
  }
  const spanHeight = Math.max(bh, ...columns.map((arr) => arr.length * 18 + 14));
  const mid = branchY + spanHeight + (c.queue ? 18 : 0),
    gateY = mid + (c.queue ? 64 : 0),
    bot = gateY + (o ? 72 : 0) + 27;
  const fbd = width - pad - Math.max(6, Math.round(span * 0.017)),
    fpr = R + (fbd - R) * 0.5,
    fleft = pad + Math.max(5, Math.round(span * 0.017));
  const imEnd = o ? X(0.258) : M,
    pcEnd = o ? X(0.473) : R,
    reqX = o ? X(0.348) : X(0.7);

  const external = c.dec === 'external',
    predict = c.pred === 'external';
  pin(
    'im',
    L,
    extY,
    imEnd - L,
    extH,
    external
      ? tiny
        ? 'IM + DEC'
        : ko
          ? 'IM · 외부 디코더'
          : 'IM · Ext. decode'
      : narrow
        ? 'IM'
        : ko
          ? 'IM · 명령 응답'
          : 'IM · Instructions',
    narrow ? c.d + '×' + c.iw + ' b' : c.d + '×' + c.iw + ' b + ' + bus('d', 'tag'),
    'd dec tag iw isolation',
  );
  pin(
    'req',
    imEnd + 5,
    extY,
    pcEnd - imEnd - 5,
    extH,
    ko ? 'PC 요청' : 'PC req',
    bus('d', 'tag') + ' b',
    'd tag isolation',
  );
  if (o) {
    const pt = X(0.69);
    pin(
      'predict',
      pcEnd + 5,
      extY,
      pt - pcEnd - 6,
      extH,
      narrow ? (ko ? '예측기' : 'BP') : ko ? '외부 예측기' : 'Predictor',
      predict ? '↕ 1 ch' : ko ? '미사용' : 'Off',
      'pred isolation',
    );
    pin('csr', pt + 4, extY, R - pt - 4, extH, tiny ? 'CSR' : ko ? 'CSR · 트랩' : 'CSR · Trap', '↕ 1 ch', 'isolation');
    if (!predict) boxes.predict.cls = 'standby';
    const mode = predict ? (ko ? '외부' : 'Ext.') : ko ? '미분기' : 'NT';
    node(
      'ctrl',
      X(0.43),
      ctY,
      R - X(0.43),
      first - ctY - 40,
      <>
        {line(
          narrow
            ? ko
              ? '분기 · 복구'
              : 'Branch recovery'
            : ko
              ? '분기 예측 · 복구 · 커밋'
              : 'Predict · recover · commit',
        )}
        {tiny ? (
          <>
            {sub(mode + ' · Map ' + c.mp + ' b')}
            {sub(ko ? '후속 취소 · 맵 복원' : 'Squash · restore map')}
            {sub('Commit ' + c.s + ' b · Trap')}
          </>
        ) : (
          <>
            {group([
              [ko ? '예측' : 'Predict', 'pred', mode],
              [ko ? '맵 복원' : 'Restore', 'mp', c.mp + ' b'],
              [ko ? '커밋' : 'Commit', 's', c.s + ' b'],
            ])}
            {sub(ko ? '후속 취소 · 예외 처리' : 'Squash younger ops · traps')}
          </>
        )}
      </>,
      'pred mp s tag isolation',
      'control',
    );
    if (predict) {
      vertical('predict', 'ctrl', boxes.predict.cx, tiny ? '↕' : ko ? '응답' : 'Reply', 'pred tag', 'vio');
      vertical('ctrl', 'predict', boxes.predict.cx + Math.min(30, span * 0.07), '', 'pred tag', 'vio', true);
    }
    vertical('ctrl', 'csr', boxes.csr.cx - 9, tiny ? 'Trap' : ko ? 'EPC · 원인' : 'EPC · Cause', '', 'vio', true);
    vertical('csr', 'ctrl', boxes.csr.cx + 10, '', '', 'vio');
  }
  const dx = X(0.23);
  node(
    'decoder',
    L,
    first,
    M - L,
    hd,
    <>
      {line(
        external ? 'Decode' : tiny ? 'Decode' : 'ISA Decoder',
        external ? (ko ? '외부' : 'Ext.') : num('d', '×' + c.d),
      )}
      {!external && bars(c.d)}
      {sub(
        external ? (
          tiny ? (
            '10 fields'
          ) : (
            'i_nel_decode_*'
          )
        ) : (
          <>
            {ko ? '경로' : 'Path'} {num('pathWidth')} b · μOP{!narrow && ' · RD / RS · IMM'}
          </>
        ),
      )}
      {sub(
        <>
          {external ? c.d + '×' : ko ? '10 필드 · ' : '10 fields · '}
          {num('decBits')} b
        </>,
      )}
    </>,
    'd dec isa iw imm micro regs decBits pathWidth n',
    external ? 'interface' : '',
  );
  node(
    'fcl',
    fr,
    first,
    R - fr,
    hd,
    <>
      {line('FCL', tiny ? 'PC' : ko ? 'PC 생성 · 윈도 관리' : 'PC · Windows')}
      <div
        className="slots"
        style={{ '--f': Math.max(1, Math.min(16, c.f)), height: c.f > 16 ? 22 : 16 } as CSSProperties}
      >
        {Array.from({ length: Math.min(32, c.f) }, (_, j) => (
          <i
            key={j}
            style={{ backgroundSize: '100% ' + 100 / Math.max(1, Math.min(c.f > 16 ? 5 : 9, c.s / 4)) + '%' }}
          />
        ))}
      </div>
      {sub(
        <>
          {num('f')} FDU × {num('s')} {ko ? '슬롯' : 'slots'}
          {!narrow && ' · ' + c.slots}
        </>,
      )}
      {sub(
        <>
          {!tiny && 'HEAD / TAIL · '}
          {ko ? '태그' : 'Tag'} {num('tag')} b
        </>,
      )}
    </>,
    'd f s tag r res e br',
  );
  node(
    'nel',
    L,
    second,
    M - L,
    secondH,
    <>
      {line('NEL', ko ? '리네임' : 'Rename')}
      {group([
        [ko ? '등록' : 'New', 'd', '×' + c.d],
        [ko ? '맵' : 'Map', 'mp', c.regs + '×' + c.pw],
      ])}
      {sub(ko ? (tiny ? '분기 뒤 제거' : '첫 제어 명령 뒤 레인 제거') : 'Trim after branch')}
    </>,
    'd pw e tag ne decBits mp regs',
  );
  node(
    'prm',
    fr,
    second,
    R - fr,
    secondH,
    <>
      {line('PRM', num('p', c.p + ' PHY'))}
      {group([
        [ko ? '버퍼' : 'Buf', 'buf', c.buf],
        [ko ? '준비' : 'Rdy', 'u', '×' + c.u],
        [ko ? '깨움' : 'Wake', 'wake', '×' + c.wake],
      ])}
      {sub(
        <>
          {num('pw')} b · {ko ? '할당 / 깨움' : 'Alloc / wake'}
        </>,
      )}
    </>,
    'p pw buf u wake wait aw d r',
  );
  node(
    'ist',
    L,
    ipY,
    R - L,
    ipH,
    <>
      {line(
        'IST',
        <>
          {num('i', c.i + ' entries')} {num('bank', c.bank + ' banks')}
        </>,
      )}
      {bars(c.bank)}
      {sub(
        <>
          {ko ? '소스 준비 확인 · 신규' : 'Check sources · New'} ×{c.d} + {ko ? '발행' : 'Issue'} ×{num('issueCount')}
        </>,
      )}
    </>,
    'i bank issueCount d aw pw ne u wait x iwid banks',
  );
  node(
    'rs',
    L,
    rsY,
    rsRight - L,
    rsH,
    <>
      {line(
        'RS',
        <>
          {num('n')} {ko ? '경로' : 'paths'}
        </>,
      )}
      {sub(
        <>
          FIFO {num('fifo')} · {ko ? '입력' : 'In'} {num('rs', '×' + c.rs)}
        </>,
      )}
    </>,
    'fifo rs x n paths',
  );
  // Combine adjacent paths when space is tight. The memory path always owns a column.
  const step = (available + gap) / columns.length;
  const groupInfo = columns.map((members, j) => {
    const x = L + step * j,
      w = step - gap,
      mem = members[0].mem;
    const first = members[0],
      last = members.at(-1)!,
      single = members.length === 1;
    const hit = members.find((p) => p.id === currentId) || first;
    const k = rowKey(hit),
      total = members.reduce((a, p) => a + p.count, 0);
    const ids = members.map(rowKey).join(' '),
      vars = ids + ' x' + (mem ? ' path' : '');
    const tag = 'P' + first.index + (single ? '' : '–' + last.index);
    const title = members.map((p) => 'P' + p.index + ' ' + p.name + ' ×' + p.count).join(' · ');

    const body = single ? (
      <>
        {line(w < 60 ? tag : first.name)}
        {bars(first.count)}
        {sub((w < 60 ? '' : tag + ' · ') + '×' + first.count)}
      </>
    ) : (
      members.map((p) => (
        <div key={p.id} className="laneitem" style={{ '--tone': p.stroke } as CSSProperties}>
          <i />
          <span>P{p.index}</span>
          <b>×{p.count}</b>
        </div>
      ))
    );
    const tile = node(k, x, branchY, w, spanHeight, body, vars + ' fifo', 'xbox');
    tile.tone = first.stroke;
    tile.label = title;
    vertical('rs', k, x + w / 2, '×' + total, vars);
    const ext = pin(
      'ex' + k,
      x,
      bot + 30,
      w,
      extH,
      <span className="shortname">{single ? first.name : tag}</span>,
      w < 71 ? '×' + total : total + '×' + c.x + ' b',
      vars,
    );
    ext.label = 'EX · ' + title;
    return { k, total, mem, vars, ids };
  });
  const wbH = narrow ? 95 : 82;
  node(
    'wb',
    split,
    rsY,
    R - split,
    wbH,
    <>
      {line('WBC', num('e', '×' + c.e))}
      {sub(<>Tag {num('tag')} b</>)}
      {sub(<>PHY {num('pw')} b</>)}
      {sub(
        <>
          {ko ? '분기' : 'BR'} {num('br', '1×' + c.br)}
        </>,
      )}
    </>,
    'e pw tag br res',
    'return',
  );
  const readyY = boxes.wb.b + 31;
  if (o)
    node(
      'guard',
      split,
      readyY,
      R - split,
      narrow ? 84 : 70,
      <>
        {line(narrow ? (ko ? '결과 필터' : 'Filter') : 'Result guard')}
        {sub((ko ? '수락' : 'Pass') + ' ×' + c.e)}
        {sub((ko ? '폐기' : 'Drop') + ' ×' + c.e)}
      </>,
      'e res tag',
      'control',
    );
  if (c.queue)
    node(
      'lsq',
      boxes[memKey].l,
      mid,
      boxes[memKey].r - boxes[memKey].l,
      48,
      <>
        {line(c.mode === 'custom' ? 'LSQ*' : 'LSQ')}
        {sub(num('l'))}
      </>,
      'l d x tag mode enabled path ' + memKey,
      c.mode === 'custom' ? 'interface' : '',
    );
  if (o)
    node(
      'issue',
      L,
      gateY,
      rsRight - L,
      51,
      <>
        {line(ko ? '발행 필터' : 'Issue guard', num('e', '×' + c.e))}
        {sub(ko ? '취소 경계 뒤 명령 폐기' : 'Drop younger ops')}
      </>,
      'e tag x',
      'control',
    );
  pin(
    'result',
    split,
    bot + 30,
    R - split,
    extH,
    narrow ? 'EX' : ko ? 'EX 결과 · 분기 판정' : 'EX · Branch',
    bus('e', 'res') + ' b' + (narrow ? '' : ' + 1×' + c.br + ' b'),
    'res e br',
  );
  const fcl = boxes.fcl,
    nel = boxes.nel,
    prm = boxes.prm,
    ist = boxes.ist,
    wb = boxes.wb,
    ram = boxes.im;
  const enter = o ? ram.cx : dx;
  vertical(
    'im',
    'decoder',
    enter,
    tiny ? '×' + c.d : external ? (ko ? '필드 ×' : 'Dec ×') + c.d : (ko ? '명령 ×' : 'Inst ×') + c.d,
    'd dec iw isolation',
  );
  if (width >= 590) {
    const t = L + 12;
    edge(
      'im',
      'nel',
      [
        [t, ram.b],
        [t, first - 7],
        [L - 9, first - 7],
        [L - 9, nel.t - 8],
        [t, nel.t - 8],
        [t, nel.t],
      ],
      (ko ? '태그 ×' : 'Tag ×') + c.d,
      L - 9,
      first + hd / 2,
      'd tag',
      'tr',
      -90,
    );
  }
  if (o)
    edge(
      'fcl',
      'req',
      [
        [fr + 12, first],
        [fr + 12, first - 27],
        [reqX, first - 27],
        [reqX, boxes.req.b],
      ],
      'PC',
      reqX,
      capY + 21,
      'd tag',
    );
  else vertical('fcl', 'req', reqX, 'PC ×' + c.d, 'd tag', 'tr', true);
  vertical(
    'decoder',
    'nel',
    tiny ? X(0.162) : X(0.2),
    narrow ? '×' + c.d : (ko ? '필드 ' : 'Dec ') + bus('d', 'decBits'),
    'd dec decBits n',
  );
  const ren = X(0.34),
    target = X(0.565);
  edge(
    'nel',
    'fcl',
    [
      [ren, nel.t],
      [ren, nel.t - 23],
      [target, nel.t - 23],
      [target, fcl.b],
    ],
    tiny ? (ko ? '등록 ×' : 'New ×') + c.d : (ko ? '등록 · 이전 PHY ×' : 'New · old PHY ×') + c.d,
    (ren + target) / 2,
    nel.t - 23,
    'd tag res',
  );
  vertical(
    'fcl',
    'prm',
    X(0.798),
    tiny ? (ko ? '반환 ×' : 'Free ×') + c.r : (ko ? 'PHY 반환 ' : 'Free PHY ') + bus('r', 'pw'),
    'r pw',
  );
  edge(
    'prm',
    'nel',
    [
      [prm.l, prm.cy + 8],
      [nel.r, prm.cy + 8],
    ],
    !wide ? '×' + c.d : (ko ? '할당 ×' : 'Alloc ×') + c.d,
    (prm.l + nel.r) / 2,
    prm.cy - 8,
    'd pw',
  );
  const inx = X(0.225),
    waitX = X(0.585),
    upX = X(0.795);
  const fbY = nel.b + 18;
  edge(
    'nel',
    'ist',
    [
      [inx, nel.b],
      [inx, ist.t],
    ],
    (narrow ? (ko ? '등록 ' : 'New ') : ko ? '신규 명령 ' : 'New ') + bus('d', 'ne'),
    inx,
    ist.t - 26,
    'd ne',
  );
  edge(
    'ist',
    'prm',
    [
      [waitX, ist.t],
      [waitX, prm.b],
    ],
    tiny ? (ko ? '대기 ×' : 'Wait ×') + c.wait : (ko ? '대기 ' : 'Wait ') + bus('wait', 'aw'),
    waitX,
    ist.t - 26,
    'wait aw',
  );
  edge(
    'prm',
    'ist',
    [
      [upX, prm.b],
      [upX, ist.t],
    ],
    tiny ? (ko ? '준비 ×' : 'Rdy ×') + c.u : (ko ? '준비 ' : 'Ready ') + bus('u', 'aw'),
    upX,
    ist.t - 26,
    'u aw',
  );
  vertical(
    'ist',
    'rs',
    boxes.rs.cx,
    (tiny ? (ko ? '입력 ' : 'In ') : ko ? 'RS 입력 ' : 'RS in ') + bus('rs', 'x'),
    'rs x',
  );
  const retX = L + Math.max(13, span * 0.06),
    retY = wb.cy - 7;
  edge(
    'wb',
    'nel',
    [
      [wb.l + 11, wb.t],
      [wb.l + 11, ist.b + 16],
      [R + 4, ist.b + 16],
      [R + 4, fbY],
      [retX, fbY],
      [retX, nel.b],
    ],
    (tiny ? (ko ? '완료 PHY ' : 'PHY ') : ko ? 'WBC → NEL 완료 PHY ' : 'WBC → NEL · PHY ') + bus('e', 'pw'),
    X(0.365),
    fbY,
    'e pw',
    'sig',
  );
  const raw = o ? 'result' : 'wb',
    wp = o ? boxes.guard.b + 23 : wb.cy + 12;
  edge(
    raw,
    'prm',
    [
      [o ? boxes.result.cx : wb.r, wp],
      [fpr, wp],
      [fpr, prm.cy],
      [prm.r, prm.cy],
    ],
    (tiny ? (ko ? '깨움 ' : 'Wake ') : ko ? 'PRM 깨우기 ' : 'PRM wake ') + bus('wake', 'pw'),
    fpr,
    prm.cy + (wp - prm.cy) * 0.59,
    'wake pw',
    'sig',
    -90,
  );
  edge(
    'wb',
    'fcl',
    [
      [wb.r, retY],
      [fbd, retY],
      [fbd, fcl.cy],
      [fcl.r, fcl.cy],
    ],
    tiny
      ? (ko ? '완료 ×' : 'Done ×') + c.e + (ko ? ' · 분기 ×1' : ' · BR ×1')
      : (ko ? '완료 ' : 'Done ') + bus('e', 'tag') + (ko ? ' 분기 1×' : ' · BR 1×') + c.br,
    fbd,
    fcl.cy + (retY - fcl.cy) * 0.26,
    'e tag br',
    'sig',
    -90,
  );
  if (o) {
    const ctr = boxes.ctrl;
    vertical(
      'ctrl',
      'fcl',
      X(0.78),
      tiny ? (ko ? '복귀 PC' : 'PC') : ko ? '예측 · 복귀 PC' : 'Redirect PC',
      'pred',
      'vio',
    );
    vertical('fcl', 'ctrl', X(0.657), '', 's tag mp', 'vio', true);
    edge(
      'ctrl',
      'nel',
      [
        [ctr.l, ctr.cy],
        [X(0.407), ctr.cy],
        [X(0.407), first - 12],
        [fleft, first - 12],
        [fleft, nel.cy],
        [nel.l, nel.cy],
      ],
      ko ? '맵 복원' : 'Restore',
      fleft,
      first + hd / 2,
      'mp',
      'vio',
      -90,
    );
    edge(
      'ctrl',
      'issue',
      [
        [ctr.l, ctr.cy],
        [X(0.407), ctr.cy],
        [X(0.407), first - 12],
        [fleft, first - 12],
        [fleft, boxes.issue.cy],
        [L, boxes.issue.cy],
      ],
      (ko ? '취소 경계 ' : 'Squash ') + c.tag + ' b',
      fleft,
      (ipY + rsY + rsH) / 2,
      'tag',
      'vio',
      -90,
    );
    const gb = (rsRight + split) / 2;
    edge(
      'ctrl',
      'guard',
      [
        [fleft, boxes.issue.cy],
        [fleft, boxes.issue.b + 10],
        [gb, boxes.issue.b + 10],
        [gb, boxes.guard.cy],
        [split, boxes.guard.cy],
      ],
      tiny ? '' : ko ? '취소 경계' : 'Squash',
      gb,
      boxes.guard.cy + 43,
      'tag',
      'vio',
      -90,
    );
    vertical('guard', 'wb', wb.cx, (narrow ? '×' : ko ? '수락 ×' : 'Pass ×') + c.e, 'e res', 'sig', true);
    vertical('result', 'guard', wb.cx, narrow ? '×' + c.e : 'EX ×' + c.e, 'e res', 'sig', true);
  } else vertical('result', 'wb', wb.cx, narrow ? '×' + c.e : (ko ? '결과 ×' : 'EX ×') + c.e, 'e res', 'sig', true);
  for (const { k, total, mem, vars } of groupInfo) {
    const lane = boxes[k],
      queue = mem && c.queue;
    if (queue) vertical(k, 'lsq', lane.cx, '', vars + ' l mode enabled');
    const last = queue ? 'lsq' : k;
    if (o) vertical(last, 'issue', lane.cx, '', vars + (mem ? ' l mode enabled' : ''));
    vertical(o ? 'issue' : last, 'ex' + k, lane.cx, '×' + total, vars + (mem ? ' l mode enabled' : ''));
  }
  if (c.queue) {
    const by = ipY - 9,
      leftRoom = boxes.lsq.l - L;
    const t =
      leftRoom > 135
        ? (ko ? '순서 태그 ' : 'Order tag ') + bus('d', 'tag')
        : leftRoom > 65
          ? (ko ? '순서 ×' : 'Order ×') + c.d
          : '';
    edge(
      'nel',
      'lsq',
      [
        [nel.l + 7, nel.b],
        [nel.l + 7, by],
        [L - 5, by],
        [L - 5, mid + 25],
        [boxes.lsq.l, mid + 25],
      ],
      t,
      L + leftRoom * 0.5,
      mid + 25,
      'd tag l mode path enabled',
      'tr',
    );
  }
  if (o) {
    const cy = boxes.ctrl.cy,
      brx = fbd;
    edge(
      'result',
      'ctrl',
      [
        [boxes.result.r - 9, boxes.result.t],
        [boxes.result.r - 9, bot - 5],
        [brx, bot - 5],
        [brx, retY],
        [brx + (narrow ? 3 : 6), retY],
        [brx + (narrow ? 3 : 6), fcl.cy - 9],
        [brx, fcl.cy - 9],
        [brx, cy],
        [boxes.ctrl.r, cy],
      ],
      ko ? '분기 판정 ×1' : 'Branch ×1',
      brx,
      (bot + retY) / 2,
      'br',
      'vio',
      -90,
    );
  }

  const end = bot + 30 + extH,
    outH = tiny ? 42 : 32;
  const memBox = boxes[memKey];
  const extra = (id: string, x: number, w: number, t: string, vars: string) =>
    node(id, x, end + 15 + (id === 'rf' ? outH + 9 : 0), w, outH, t, vars, 'extra', 'pin');
  extra(
    'rf',
    L,
    rsRight - L,
    tiny ? 'RF' : ko ? '데이터 RF · 소스 읽기 / 결과 쓰기' : 'Data RF · Read sources / write results',
    'pw e',
  );
  if (c.mem)
    extra(
      'dm',
      memBox.l,
      memBox.r - memBox.l,
      memBox.r - memBox.l < 80 ? 'DM' : ko ? '데이터 메모리' : 'Data RAM',
      memKey + ' path',
    );
  extra('xf', split, R - split, o ? (ko ? 'RF 허가 ×' : 'RF en ×') + c.e : 'Tag + PHY', 'res e');
  for (const { k, mem, ids } of groupInfo)
    vertical('ex' + k, mem ? 'dm' : 'rf', boxes[k].cx, '', ids + ' pw path', 'port');
  if (o) {
    const xp = boxes.guard.l + (narrow ? 7 : 14);
    edge(
      'guard',
      'xf',
      [
        [xp, boxes.guard.b],
        [xp, bot + 16],
        [split - 6, bot + 16],
        [split - 6, boxes.xf.cy],
        [split, boxes.xf.cy],
      ],
      '',
      0,
      0,
      'e',
      'port',
    );
  } else vertical('xf', 'result', boxes.xf.cx, '', 'res', 'port', true);
  if (o && field && key === 'isolation') {
    nodes.filter((n) => n.kind === 'pin' && !['rf', 'dm'].includes(n.id)).forEach((n) => (n.vars += ' isolation'));
    edges.filter((e) => boxes[e.a]?.kind === 'pin' || boxes[e.b]?.kind === 'pin').forEach((e) => (e.on = true));
  }
  const linked = new Set(edges.filter((e) => e.on).flatMap((v) => [v.a, v.b]));
  const nodeStyle = (n: Box) =>
    !focus ? '' : n.id === selected ? 'chosen' : linked.has(n.id) || touches(n.vars) ? 'linked' : 'muted';
  if (field && key === 'l' && !c.queue) linked.add(memKey);
  if (exMode && from && from.n !== c.n) {
    linked.add('decoder');
    linked.add('rs');
  }
  if (exMode && from && from.path !== c.path) linked.add('lsq');

  const capWidth = o ? (tiny ? 56 : wide ? 133 : 76) : tiny ? 65 : wide ? 147 : 108;
  const sorted = edges.sort((a, b) => Number(a.on) - Number(b.on));
  return (
    <div id="dieboard" style={{ width, height: end + outH * 2 + 35 }}>
      <div id="boundary" className="dotted" style={{ left: pad, top: capY, width: span, height: bot - capY }} />
      <svg aria-hidden="true">
        {sorted.map((e, i) => (
          <Trace key={i} wire={e} dim={!!focus && !e.on} />
        ))}
        {sorted.map((e, i) => e.t && <Trace key={i} wire={e} dim={!!focus && !e.on} label />)}
      </svg>
      {nodes.map((n) => {
        const unit = c.units.find((p) => n.id === rowKey(p) || n.id === 'ex' + rowKey(p));
        return (
          <button
            key={n.id}
            className={[n.kind, n.cls, nodeStyle(n)].join(' ')}
            data-part={n.id}
            aria-pressed={n.id === selected}
            aria-label={n.label}
            title={n.label}
            style={{ left: n.l, top: n.t, width: n.r - n.l, height: n.b - n.t, '--tone': n.tone } as CSSProperties}
            onClick={() => onSelect(n.id === selected ? {} : unit ? { field: 'paths', id: unit.id } : { part: n.id })}
          >
            {n.body}
          </button>
        );
      })}
      <div
        className="area"
        style={{
          left: width * (o ? 0.46 : 0.5) - capWidth / 2,
          top: capY - 10,
          width: capWidth,
          height: 21,
        }}
      >
        {o ? 'ORYUKDO' : 'EULSUKDO'}
        {tiny || (o && !wide) ? '' : wide && ko ? ' · 생성 RTL' : ' · RTL'}
      </div>
    </div>
  );
}

function Trace({ wire: e, dim, label }: { wire: Wire; dim: boolean; label?: boolean }) {
  const color = e.on ? 'var(--accent)' : 'var(--' + e.type + ')',
    cls = dim ? 'muted' : e.on ? 'strong' : '';
  if (label) {
    const w = Array.from(e.t).reduce((a, k) => a + (k.charCodeAt(0) > 255 ? 10.4 : 6.7), 0) + 5;
    return (
      <g className={cls} transform={'translate(' + e.x + ' ' + e.y + ') rotate(' + e.rot + ')'}>
        <rect x={-w / 2} y={-8.5} width={w} height={17} rx={3.5} fill={e.on ? 'var(--orange)' : 'var(--board)'} />
        <text fill={color}>{e.t}</text>
      </g>
    );
  }
  const [x, y] = e.pts.at(-1)!,
    [px, py] = e.pts.at(-2)!,
    angle = (Math.atan2(y - py, x - px) * 180) / Math.PI;
  const points = e.pts.map((p) => p.join(',')).join(' ');
  return (
    <g className={cls} data-wire={e.a + '-' + e.b}>
      <polyline points={points} fill="none" stroke="var(--board)" strokeWidth={4.8} />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={e.on ? 2.3 : 1.5}
        strokeLinejoin="round"
        strokeDasharray={e.type === 'tr' ? undefined : '5 3'}
      />
      <path d="M0 0L-6 -3.3V3.3Z" fill={color} transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'} />
    </g>
  );
}
