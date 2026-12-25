import { useRef, useState, type ReactNode } from 'react';
import type { SchedulerConfig } from '../../utils/rtlGenerator';
import type { DecoderParamConfig, InstructionConfig } from '../../utils/decoderGenerator';
import { Diagram } from './Diagram';
import { Execution } from './Execution';
import { Stepper } from './Stepper';
import { architecture, type Selection, type Field } from './model';
import { parameters } from './details';
import './Architecture.css';

interface Props {
  config: SchedulerConfig;
  onConfigChange: (c: SchedulerConfig) => void;
  decoderConfig: DecoderParamConfig;
  onDecoderChange: (c: DecoderParamConfig) => void;
  instructions: InstructionConfig[];
  ko: boolean;
  error: string | null;
}
const related: Record<string, Field[]> = {
  im: ['iw', 'd', 'dec'],
  req: ['d', 'f'],
  decoder: ['isa', 'iw', 'regs', 'imm', 'micro', 'dec', 'd'],
  nel: ['regs', 'd', 'p'],
  prm: ['p', 'buf', 'u', 'r'],
  fcl: ['f', 's', 'r'],
  ist: ['i', 'iwid', 'banks'],
  rs: ['fifo', 'iwid'],
  lsq: ['path', 'l', 'mode', 'enabled'],
  predict: ['pred'],
  ctrl: ['pred', 's', 'regs'],
  csr: ['isolation'],
  issue: ['f', 'fifo'],
  guard: ['f', 'p'],
  result: ['p', 'f'],
  wb: ['f', 'p'],
  rf: ['p'],
  dm: ['path'],
  xf: ['p', 'f'],
};
export function Architecture({
  config,
  onConfigChange,
  decoderConfig,
  onDecoderChange,
  ko,
  instructions,
  error,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const c = architecture(config, decoderConfig),
    { o } = c;
  const [selection, onSelect] = useState<Selection>({});
  const { part, field, before } = selection;
  const pick = (key: Field) => onSelect({ field: key });
  function change(key: Field, patch: Partial<SchedulerConfig>, id?: string) {
    onSelect({ field: key, before: c, id });
    onConfigChange({ ...config, ...patch });
  }
  function decode(key: Field, patch: Partial<DecoderParamConfig>) {
    onSelect({ field: key, before: c });
    onDecoderChange({ ...decoderConfig, ...patch });
  }
  const t = (kr: string, en: string) => (ko ? kr : en);
  const help: Record<string, string> = {
    isa: t('생성할 디코더 모듈 이름입니다.', 'Names the generated decoder module.'),
    iw: t('명령 메모리 응답과 디코더 입력 폭입니다.', 'Instruction width for memory responses and decoder inputs.'),
    regs: t('논리 레지스터 수가 리네임 맵 크기를 결정합니다.', 'The register count sets the rename map size.'),
    imm: t('즉시값은 디코드와 발행 데이터에 포함됩니다.', 'Immediate bits travel from decode through issue.'),
    micro: t('연산 필드가 디코더에서 실행기까지 전달됩니다.', 'Micro-op bits travel from the decoder to EX.'),
    dec: t(
      '외부 입력을 선택하면 레인마다 디코드 필드 10개를 직접 공급합니다.',
      'External mode requires ten decoded fields per lane.',
    ),
    d: t(
      'IM 응답, 디코더, NEL 등록 폭이 함께 바뀝니다. 대기는 명령당 두 소스입니다.',
      'IM, decoder and NEL widths track decode lanes. Each instruction has two source operands.',
    ),
    p: t(
      'PHY 번호 폭에 따라 명령과 완료 포트의 폭도 바뀝니다.',
      'PHY index width affects both issue and completion buses.',
    ),
    i: t('IST 엔트리 번호가 대기와 준비 신호에 포함됩니다.', 'Wait and ready signals carry the IST entry index.'),
    iwid: t('자동이면 전체 EX 레인 수를 따릅니다.', 'Automatic issue width follows the total EX lane count.'),
    banks: t(
      '자동이면 디코드 폭과 IST 발행 폭 중 큰 값을 수용하는 2의 거듭제곱입니다.',
      'Auto selects the next power of two covering both decode and IST issue.',
    ),
    fifo: t('경로별 준비 명령 FIFO 깊이입니다.', 'Ready instruction FIFO depth per path.'),
    enabled: t('LSQ를 끄면 외부에서 메모리 순서를 관리합니다.', 'With LSQ off, your memory system enforces ordering.'),
    path: t(
      '메모리 경로의 인덱스입니다. 실제 메모리 버스 수는 외부 설계에서 정합니다.',
      'Index of the memory path. Your design determines the number of memory buses.',
    ),
    l: t('순서 태그와 준비된 메모리 명령을 대조합니다.', 'Matches order tags with ready memory operations.'),
    mode: t(
      '사용자 LSQ는 ZIP의 RTL/custom_lsq/oryukdo_custom_lsq.sv를 교체하세요.',
      'For a custom LSQ, replace RTL/custom_lsq/oryukdo_custom_lsq.sv in the ZIP.',
    ),
    pred:
      c.pred === 'external'
        ? t('외부 질의·응답·학습 포트를 사용합니다.', 'External prediction uses request, response and update ports.')
        : t('내장 예측기는 미분기를 가정합니다.', 'The built-in predictor assumes not taken.'),
    isolation: t('CPU 내부 BRAM 피드백 연결 시 해제하세요.', 'Disable isolation for CPU BRAM feedback.'),
    paths: t('경로 순서대로 발행과 완료 레인을 배정합니다.', 'Path order sets issue and WBC lane numbers.'),
    im: 'i_im_recv_pc · i_im_recv_inst',
    req: 'o_im_req_pc · Flow ID + PC',
    decoder: c.dec === 'external' ? 'i_nel_decode_*' : c.isa + '_decoder × ' + c.d,
    fcl: t(
      'PC 요청, 윈도 할당, 완료 태그 수집과 이전 PHY 반환을 담당합니다.',
      'Requests PCs, allocates windows, collects completion tags and returns old PHYs.',
    ),
    nel: t(
      '첫 제어 명령까지 유지하고 두 소스를 매핑한 뒤 IST에 등록합니다.',
      'Retains lanes through the first control instruction, maps both sources and registers them in IST.',
    ),
    prm: t(
      '물리 레지스터 할당과 반환을 관리하고 대기 중인 IST 항목을 깨웁니다.',
      'Manages PHY allocation, release and wakeup for waiting IST entries.',
    ),
    ist: t('두 소스가 준비되면 RS로 발행합니다.', 'Issues to RS when both sources are ready.'),
    rs: t('신규 명령과 IST 발행 명령을 EX 경로별로 분배합니다.', 'Routes new and IST-issued instructions to EX paths.'),
    wb: o ? 'WBC → NEL · PHY　/　WBC → FCL · Tag + Branch' : 'WBC → NEL + PRM · PHY　/　WBC → FCL · Tag + Branch',
    result: o
      ? 'PRM = EX ×' + c.e + ' + Issue cancel ×' + c.e + ' + Fault ×' + c.e + ' + LSQ cancel + Bus fault'
      : 'EX → WBC · Tag + PHY',
    ctrl: t(
      '예측과 분기 결과를 대조해 후속 명령을 취소하고 맵과 PC를 복원합니다.',
      'Compares prediction and outcome, squashes younger instructions and restores the map and PC.',
    ),
    csr: t(
      '트랩 요청·EPC·원인·TVAL을 받아 완료와 벡터 PC를 반환합니다.',
      'Return completion and vector PC for trap requests carrying EPC, cause and TVAL.',
    ),
    issue: t('취소 경계 뒤의 발행을 막고 폐기 태그를 반환합니다.', 'Blocks younger issues and returns discarded tags.'),
    guard: t(
      '수락한 결과만 WBC와 RF에 허용합니다. 폐기된 결과도 PRM 대기 해제에 사용합니다.',
      'Only accepted results reach WBC and RF. Discards also release PRM waits.',
    ),
    rf: t(
      '실행기가 소스 PHY로 값을 읽고 목적지 PHY에 연산값을 씁니다.',
      'EX reads sources and writes values to the destination PHY in your register file.',
    ),
    xf: o ? 'o_wbc_accept → RF write enable' : 'EX → RF · Data　/　EX → WBC · Tag + PHY',
  };
  help.predict = help.pred;
  help.dm = help.path;
  help.lsq = help.l;
  const fields: Record<string, { label: string; rtl: string; control: ReactNode }> = {};
  function row(k: Field, label: string, rtl: string, control: ReactNode) {
    fields[k] = { label, rtl, control };
  }
  function numeric(
    k: Field,
    label: string,
    rtl: string,
    value: number | undefined,
    set: (n: number | undefined) => void,
    min = 1,
    fallback?: number,
    aria = label,
  ) {
    row(
      k,
      label,
      rtl,
      <>
        {fallback !== undefined && (
          <button
            className="auto"
            aria-label={label + ' Auto'}
            aria-pressed={value === undefined}
            onClick={() => set(value === undefined ? fallback : undefined)}
          >
            {t('자동', 'Auto')}
          </button>
        )}
        <Stepper
          ko={ko}
          label={aria}
          min={min}
          value={value}
          fallback={fallback}
          onChange={set}
          onFocus={() => pick(k)}
        />
      </>,
    );
  }
  row(
    'isa',
    t('ISA 이름', 'ISA name'),
    'isaName',
    <div className="adjust">
      <input
        className="word"
        aria-label={t('ISA 이름', 'ISA name')}
        value={c.isa}
        onFocus={() => pick('isa')}
        onChange={(e) => decode('isa', { isaName: e.target.value })}
      />
    </div>,
  );
  numeric('iw', t('명령어 폭', 'Instruction bits'), 'IS_INST_BITWIDTH', c.iw, (n) =>
    decode('iw', { instBitWidth: n! }),
  );
  numeric(
    'regs',
    t('논리 레지스터', 'ISA registers'),
    'IS_INST_REGS',
    c.regs,
    (n) => decode('regs', { instRegs: n! }),
    2,
  );
  numeric('imm', t('즉시값 폭', 'Immediate bits'), 'IS_INST_IMM', c.imm, (n) => decode('imm', { instImm: n! }));
  numeric('micro', t('μOP 폭', 'μOP bits'), 'EX_INST_MICROOP_BITWIDTH', c.micro, (n) =>
    decode('micro', { microopBitWidth: n! }),
  );
  row(
    'dec',
    t('디코더 위치', 'Decoder'),
    'decoderSource',
    <select
      aria-label={t('디코더 위치', 'Decoder source')}
      value={c.dec}
      onFocus={() => pick('dec')}
      onChange={(e) => change('dec', { decoderSource: e.target.value as SchedulerConfig['decoderSource'] })}
    >
      <option value="generated">{t('생성', 'Generated')}</option>
      <option value="external">{t('외부', 'External')}</option>
    </select>,
  );
  numeric('d', t('디코드 폭', 'Decode width'), 'STRUCT_DECODE_NEW_INST', c.d, (n) => change('d', { decodeWidth: n! }));
  const keys = {
    flowWindows: 'f',
    flowPcMaxRange: 's',
    unallocatePhyreg: 'r',
    prmBuffer: 'buf',
    prmUpdate: 'u',
  } as const;
  const names = {
    f: t('Flow 윈도', 'Windows'),
    s: t('윈도당 슬롯', 'Slots / window'),
    r: t('PHY 반환 폭', 'PHY returns'),
    buf: t('PRM 버퍼', 'PRM slots'),
    u: t('준비 통지 폭', 'Ready width'),
  };
  for (const p of parameters) {
    const k = keys[p.key];
    help[k] = ko ? p.helpKo : p.helpEn;
    numeric(k, names[k], p.rtl, c[k], (n) => change(k, { [p.key]: n }), p.min, undefined, p.rtl);
  }
  numeric('p', t('물리 레지스터', 'Physical registers'), 'STRUCT_PHYREGS', c.p, (n) => change('p', { phyRegs: n! }));
  numeric(
    'i',
    t('IST 엔트리', 'IST entries'),
    'STRUCT_INST_STATE_ENTRIES',
    c.i,
    (n) => change('i', { robEntries: n! }),
    2,
  );
  numeric(
    'iwid',
    t('IST 발행 폭', 'IST issue width'),
    'STRUCT_IST_ISSUE_WIDTH',
    c.iwid,
    (n) => change('iwid', { istIssueWidth: n }),
    1,
    c.issueCount,
  );
  numeric(
    'banks',
    t('IST 뱅크', 'IST SRAM banks'),
    'STRUCT_IST_BANKS',
    c.banks,
    (n) => change('banks', { istBanks: n }),
    1,
    c.bank,
  );
  numeric(
    'fifo',
    t('RS FIFO 깊이', 'RS FIFO depth'),
    'STRUCT_RS_FIFO_WIDTH',
    c.fifo,
    (n) => change('fifo', { rsFifoEntries: n }),
    1,
    undefined,
    t('경로별 RS FIFO 엔트리', 'RS FIFO entries per path'),
  );
  row(
    'enabled',
    t('LSQ 켜기', 'Enable LSQ'),
    'ENABLE_LSQ',
    <input
      type="checkbox"
      aria-label={t('LSQ 켜기', 'Enable LSQ')}
      checked={c.enabled}
      onChange={(e) => change('enabled', { enableMemoryOrder: e.target.checked })}
    />,
  );
  row(
    'mode',
    t('LSQ 구현', 'LSQ mode'),
    'lsqMode',
    <select
      aria-label={t('LSQ 구현', 'LSQ implementation')}
      value={c.mode}
      onFocus={() => pick('mode')}
      onChange={(e) => change('mode', { lsqMode: e.target.value as SchedulerConfig['lsqMode'] })}
    >
      <option value="builtin">{t('내장', 'Built-in')}</option>
      <option value="custom">{t('사용자 RTL', 'Custom RTL')}</option>
    </select>,
  );
  numeric('l', t('LSQ 엔트리', 'LSQ entries'), 'STRUCT_LSQ_ENTRIES', c.l, (n) => change('l', { lsqEntries: n }), c.d);
  row(
    'path',
    t('메모리 경로', 'Memory path'),
    'STRUCT_LSQ_EX_PATH',
    <select
      aria-label={t('메모리 EX 경로', 'Memory EX path')}
      value={c.mem?.id ?? ''}
      onFocus={() => pick('path')}
      onChange={(e) => change('path', { memoryCoreId: e.target.value })}
    >
      {!c.mem && <option value="">{t('선택', 'Select')}</option>}
      {c.units.map((p) => (
        <option key={p.id} value={p.id}>
          P{p.index} · {p.name}
        </option>
      ))}
    </select>,
  );
  row(
    'pred',
    t('분기예측기', 'Predictor'),
    'USE_CUSTOM_BRANCH_PREDICTOR',
    <select
      aria-label={t('분기예측기', 'Branch predictor mode')}
      value={c.pred}
      onFocus={() => pick('pred')}
      onChange={(e) => change('pred', { predictorMode: e.target.value as SchedulerConfig['predictorMode'] })}
    >
      <option value="static">{t('내장 미분기', 'Static NT')}</option>
      <option value="external">{t('외부', 'External')}</option>
    </select>,
  );
  row(
    'isolation',
    t('포트 격리', 'Port isolation'),
    'ASYNC_PORT_ISOLATION',
    <input
      type="checkbox"
      aria-label={t('독립 모듈 비동기 포트 격리', 'Standalone asynchronous port isolation')}
      checked={c.isolation}
      onChange={(e) => change('isolation', { asyncPortIsolation: e.target.checked })}
    />,
  );
  const groups: [string, string, Field[]][] = [
    [t('ISA · 디코드', 'ISA · Decode'), 'Decoder', ['isa', 'iw', 'regs', 'imm', 'micro', 'dec', 'd']],
    [t('인출 · 반환', 'Fetch · Return'), 'FCL', ['f', 's', 'r']],
    [t('리네임 · 매핑', 'Rename · Map'), 'NEL / PRM', ['p', 'buf', 'u']],
    [t('명령 상태', 'Instruction state'), 'IST', ['i', 'iwid', 'banks']],
    [t('발행 · 실행', 'Issue'), 'RS', ['fifo']],
    [t('메모리 순서', 'Memory order'), 'LSQ', [o ? 'mode' : 'enabled', 'path', 'l']],
  ];
  if (o) groups.push([t('예측 · 연동', 'Prediction · I/O'), 'Gen3', ['pred', 'isolation']]);
  const name = field ? (fields[field]?.rtl ?? 'STRUCT_RS_OUT_ENTRY') : part?.toUpperCase();
  const metrics: [keyof typeof c, string][] = [
    ['e', 'EX'],
    ['issueCount', 'IST'],
    ['bank', t('뱅크', 'Banks')],
    ['tag', 'Tag'],
    ['pw', 'PHY'],
    ['x', 'Issue bits'],
    ['pathWidth', 'Path ID'],
  ];
  const delta = before
    ? metrics
        .filter(([k]) => c[k] !== before[k])
        .map(([k, title]) => title + ' ' + before[k] + ' → ' + c[k])
        .join(' · ')
    : '';
  const goTo = (selectors: string[]) => {
    for (const selector of selectors) {
      const target = root.current?.querySelector(selector);
      if (target) {
        target.scrollIntoView({ block: 'center', inline: 'center' });
        return;
      }
    }
  };
  return (
    <main id="yd-expath" ref={root}>
      <header>
        <h1>{o ? 'ORYUKDO · Gen3' : 'EULSUKDO · Gen2'}</h1>
        <div className="legend">
          <span>{t('생성 RTL', 'Generated RTL')}</span>
          <span>{t('직접 연결', 'User RTL')}</span>
          <span>{t('완료 · 복구', 'Completion · Recovery')}</span>
          <span>{t('채널 × 비트', 'Channels × Bits')}</span>
        </div>
      </header>
      <div className="tool">
        <div id="effect" aria-live="polite">
          {name ? (
            <>
              <b>{name}</b> {delta || help[field ?? part!]}
            </>
          ) : (
            t(
              '값을 바꾸면 연결된 블록과 배선이 강조됩니다. 블록을 누르면 관련 설정이 표시됩니다.',
              'Edit a value to highlight affected blocks and wires. Select a block to see its settings.',
            )
          )}
        </div>
        <div className="jumps">
          <button onClick={() => goTo(['.param.selected', '.param.related', '#params h3'])}>
            {t('설정', 'Settings')}
          </button>
          <button onClick={() => goTo(['#dieboard .chosen', '#boundary'])}>{t('구조도', 'Diagram')}</button>
          <button onClick={() => goTo(['.exrow.isfocus', '.exhead'])}>EX</button>
        </div>
        <button id="showall" disabled={!name} onClick={() => onSelect({})}>
          {t('전체 보기', 'Show all')}
        </button>
      </div>
      {error && (
        <div role="alert" className="studio-error">
          {error}
        </div>
      )}
      <div className="workbench">
        <aside id="params" aria-label={t('전체 구조 파라미터', 'Structure parameters')}>
          {groups.map(([title, tag, items]) => (
            <section className="set" key={tag}>
              <h3>
                {title}
                <small>{tag}</small>
              </h3>
              {items.map((k) => {
                const { label, rtl, control } = fields[k];
                const autoChanged =
                  before &&
                  ((k === 'banks' && before.bank !== c.bank) ||
                    (k === 'iwid' && before.issueCount !== c.issueCount) ||
                    (k === 'path' && before.path !== c.path));
                const linked = autoChanged || (part && related[part]?.includes(k));
                return (
                  <div
                    className={'param ' + (k === field ? 'selected' : linked ? 'related' : '')}
                    key={k}
                    title={rtl + ' · ' + help[k]}
                    data-field={k}
                  >
                    <button
                      className="pick"
                      aria-pressed={k === field}
                      onClick={() => onSelect(k === field ? {} : { field: k })}
                    >
                      {label}
                    </button>
                    {control}
                  </div>
                );
              })}
            </section>
          ))}
          <div className="editnote">
            <button
              onClick={() => {
                onSelect({});
                onConfigChange({ ...config, ...Object.fromEntries(parameters.map((p) => [p.key, p.initial])) });
              }}
            >
              {t('PRM / FCL 상세 설정 기본값 복원', 'Reset PRM / FCL details')}
            </button>
          </div>
        </aside>
        <section className="schematic" aria-label={t('코어와 외부 연결', 'Core and external interfaces')}>
          <Diagram {...{ c, ko, selection, onSelect }} />
          <div id="iolegend">
            <b>{t('직접 구현', 'User RTL')}</b>
            <span>
              IM · EX ×{c.e} · RF · {t('데이터 메모리', 'Data memory')}
              {c.dec === 'external' && ' · Decoder'}
              {o && ' · CSR / Trap'}
              {o && c.pred === 'external' && ' · Predictor'}
              {o && c.mode === 'custom' && ' · LSQ*'}
            </span>
            <small>
              Tag = Flow ID {c.tag - 32} b + PC 32 b · PHY {c.pw} b
            </small>
          </div>
        </section>
      </div>
      <Execution
        {...{ ko, c, selection, onSelect, config, instructions }}
        update={(patch, id) => change('paths', patch, id)}
      />
    </main>
  );
}
