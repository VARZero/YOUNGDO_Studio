import { useState, type ChangeEvent, type RefObject } from 'react';
import { DecoderCustomizer } from './DecoderCustomizer';
import { CodePreview } from './CodePreview';
import { IntegrationGuide } from './IntegrationGuide';
import { Architecture } from './architecture/Architecture';
import { sourceVersions, type SchedulerConfig } from '../utils/rtlGenerator';
import type { DecoderParamConfig, InstructionConfig, InstructionFormat } from '../utils/decoderGenerator';
import { type Language, localizedError, tr } from '../utils/locale';
import './Studio.css';
import './Youngdo.css';

type Section = 'architecture' | 'decoder' | 'execution' | 'recovery' | 'validate';

interface StudioProps {
  language: Language;
  onLanguageChange: (value: Language) => void;
  config: SchedulerConfig;
  onConfigChange: (value: SchedulerConfig) => void;
  decoderConfig: DecoderParamConfig;
  onDecoderChange: (value: DecoderParamConfig) => void;
  formats: InstructionFormat[];
  onFormatsChange: (value: InstructionFormat[]) => void;
  instructions: InstructionConfig[];
  onInstructionsChange: (value: InstructionConfig[]) => void;
  projectName: string;
  onProjectNameChange: (value: string) => void;
  generatedCode: string;
  generatedDecoderCode: string | null;
  downloadError: string | null;
  onDownloadProject: () => void;
  onExportJSON: () => void;
  onImportJSON: (event: ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
}

const NAV: { key: Section; title: string }[] = [
  { key: 'architecture', title: 'Architecture' },
  { key: 'decoder', title: 'Decoder / ISA' },
  { key: 'execution', title: 'EX modules' },
  { key: 'recovery', title: 'ORYUKDO integration' },
  { key: 'validate', title: 'Validate & export' },
];
export function Studio(props: StudioProps) {
  const {
    language, onLanguageChange,
    config, onConfigChange, decoderConfig, onDecoderChange, formats, onFormatsChange,
    instructions, onInstructionsChange, projectName, onProjectNameChange, generatedCode, generatedDecoderCode,
    downloadError, onDownloadProject, onExportJSON, onImportJSON, fileInputRef,
  } = props;
  const [selectedSection, setSection] = useState<Section>('architecture');
  const [showSource, setShowSource] = useState(false);
  const [showReferenceEditor, setShowReferenceEditor] = useState(false);
  const isOryukdo = config.platform === 'oryukdo';
  const section = !isOryukdo && selectedSection === 'recovery' ? 'architecture' : selectedSection;
  const changePlatform = (platform: 'eulsukdo' | 'oryukdo') => {
    window.scrollTo(0, 0);
    if (platform === (config.platform ?? 'eulsukdo')) {
      setSection('architecture');
      return;
    }
    onConfigChange({ ...config, platform, predictorMode: platform === 'eulsukdo' ? 'static' : config.predictorMode ?? 'static',
      ...(platform === 'oryukdo' ? { decodeWidth: 3, robEntries: 128, phyRegs: 64, prmBuffer: 4, unallocatePhyreg: 4, istBanks: undefined, lsqEntries: 32, enableMemoryOrder: true, memoryCoreId: config.memoryCoreId ?? config.coresList.find(core => core.name.toLowerCase() === 'memory')?.id } : { unallocatePhyreg: 4, enableMemoryOrder: false, lsqMode: undefined }) });
    setSection('architecture');
  };
  const coreCount = config.coresList.reduce((sum, core) => sum + core.count, 0);
  const memoryIndex = config.coresList.findIndex(core => core.id === config.memoryCoreId);
  const checks = [
    { title: 'Issue / WBC lane totals', ok: coreCount > 0 && config.coresList.every(core => core.count > 0) },
    { title: 'LSQ path and capacity', ok: !(isOryukdo || config.enableMemoryOrder) || (memoryIndex >= 0 && Number.isSafeInteger(config.lsqEntries ?? 32) && (config.lsqEntries ?? 32) >= config.decodeWidth) },
    ...(isOryukdo ? [{ title: 'Flow ID + PC recovery', ok: true }] : []),
  ];
  const patch = (update: Partial<SchedulerConfig>) => onConfigChange({ ...config, ...update });
  const openSection = (key: Section) => {
    setSection(key);
    requestAnimationFrame(() => {
      if (key === 'execution') document.getElementById('execution')?.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
    });
  };
  const openValidation = () => { setShowSource(false); setSection('validate'); };
  const t = (value: string) => tr(language, value);
  const displayError = localizedError(language, downloadError);
  const externalDecode = config.decoderSource === 'external';
  const decodeSignals = [
    ['rd', `D × ${Math.ceil(Math.log2(decoderConfig.instRegs))}`, 'Destination register'],
    ['rs', `D × ${decoderConfig.instOperands} × ${Math.ceil(Math.log2(decoderConfig.instRegs))}`, 'Source registers'],
    ['imm', `D × ${decoderConfig.instImm}`, 'Immediate value'],
    ['microop', `D × ${decoderConfig.microopBitWidth}`, 'Micro operation'],
    ['expath', `D × ${Math.max(1, Math.ceil(Math.log2(config.coresList.length)))}`, 'EX path index'],
    ['exception', 'D', 'Decode exception'],
    ['newreg', 'D', 'Destination allocation'],
    ['jump', 'D', 'Jump flag'],
    ['jump_reg', 'D', 'Register jump flag'],
    ['branch', 'D', 'Branch flag'],
  ];

  return <div className="studio-app">
    <header className="studio-header">
      <div className="studio-brand"><span className="studio-brand-mark" /> <strong>YOUNGDO Studio</strong><span className="studio-brand-badge">{t('Processor structure generator')}</span></div>
      <div className="studio-header-actions">
        <div className="studio-language" role="group" aria-label={t('Language')}>
          <button lang="ko" aria-pressed={language === 'ko'} className={language === 'ko' ? 'selected' : ''} onClick={() => onLanguageChange('ko')}>한국어</button>
          <button lang="en" aria-pressed={language === 'en'} className={language === 'en' ? 'selected' : ''} onClick={() => onLanguageChange('en')}>English</button>
        </div>
        <label className="studio-project">{t('Project')} <input aria-label={t('Project name')} value={projectName} maxLength={64} onChange={e => onProjectNameChange(e.target.value)} /></label>
        <button className="studio-button" onClick={onExportJSON}>{t('Export JSON')}</button>
        <button className="studio-button" onClick={() => fileInputRef.current?.click()}>{t('Import JSON')}</button>
        <a className="studio-button" href={`${import.meta.env.BASE_URL}auto_create/`}>{language === 'ko' ? '에이전트 자동 생성' : 'Agent auto-create'}</a>
        <button className="studio-button studio-button-primary" onClick={onDownloadProject} disabled={!!downloadError}>{t('Generate ZIP')} <span aria-hidden="true">→</span></button>
        <input ref={fileInputRef} type="file" accept=".json" hidden onChange={onImportJSON} />
      </div>
    </header>
    <div className="studio-layout">
      <aside className="studio-sidebar">
        <div className="studio-eyebrow">01 / {t('Choose platform')}</div>
        <div className="studio-profile-list">
          <button aria-pressed={!isOryukdo} className={!isOryukdo ? 'selected' : ''} onClick={() => changePlatform('eulsukdo')}>
            <span className="studio-radio" /><span><strong>EULSUKDO</strong><small>{t('Application OoO engine')}</small></span>
          </button>
          <button aria-pressed={isOryukdo} className={isOryukdo ? 'selected' : ''} onClick={() => changePlatform('oryukdo')}>
            <span className="studio-radio" /><span><strong>ORYUKDO</strong><small>{t('Precise recovery')}</small></span>
          </button>
        </div>
        <div className="studio-separator" />
        <div className="studio-eyebrow">{t('Workspace')}</div>
        <nav aria-label={t('Generator sections')} className="studio-nav">{NAV.filter(item => item.key !== 'recovery' || isOryukdo).map((item, index) =>
          <button key={item.key} className={section === item.key ? 'active' : ''} onClick={() => openSection(item.key)}>
            <span>{String(index + 1).padStart(2, '0')}</span>{t(item.title)}
          </button>)}</nav>
        <div className="studio-separator" />
        <div className="studio-profile-check"><strong>{t('PROFILE CHECK')}</strong><span>{displayError ?? t('Ports and widths consistent')}</span></div>
      </aside>

      <div className="studio-workspace">
        {section === 'architecture' || section === 'execution' ? <>
          <Architecture key={config.platform} ko={language === 'ko'} error={displayError}
            {...{ config, onConfigChange, decoderConfig, onDecoderChange, instructions }} />
          <div className="studio-export-summary"><span className="studio-eyebrow">{t('Files to export')}</span><strong>top.sv &nbsp; {!externalDecode && 'decoder.sv　'} RTL/</strong><small>{t('The ZIP contains the selected Gen2/Gen3 top and RTL. Supply EX and memory in your project.')}</small><small>{isOryukdo ? 'VARZero/ORYUKDO · gen3' : 'VARZero/EULSUKDO · gen2'} · {sourceVersions[isOryukdo ? 'oryukdo' : 'eulsukdo'].commit.slice(0, 12)}</small></div>
        </> : section === 'decoder' ? <div className="studio-decoder-page">
          <div className="studio-page-heading"><div><span className="studio-eyebrow">02 / {t('Decoder / ISA')}</span><h1>{t('Instruction source')}</h1><p>{t('Generate a decoder from your ISA settings or connect decoded signals from your own module.')}</p></div></div>
          <div className="studio-decoder-sources" role="group" aria-label={t('Instruction input mode')}>
            <button className={!externalDecode ? 'selected' : ''} aria-pressed={!externalDecode} onClick={() => patch({ decoderSource: 'generated' })}>
              <span className="studio-source-icon">01</span><span><strong>{t('Generate ISA decoder')}</strong><small>{t('Instruction bits → generated decoder → scheduler')}</small></span><span className="studio-source-radio" />
            </button>
            <button className={externalDecode ? 'selected' : ''} aria-pressed={externalDecode} onClick={() => patch({ decoderSource: 'external' })}>
              <span className="studio-source-icon">02</span><span><strong>{t('Connect external decoder')}</strong><small>{t('Custom decoder or predecoded source → scheduler ports')}</small></span><span className="studio-source-radio" />
            </button>
          </div>
          <div className="studio-decoder-overview">
            <div><span className="studio-eyebrow">{t('Input lanes')}</span><strong>{config.decodeWidth}</strong><small>{t('Decoded bundles per cycle')}</small></div>
            <div><span className="studio-eyebrow">{t('ISA width')}</span><strong>{decoderConfig.instBitWidth} {t('bits')}</strong><small>{decoderConfig.isaName}</small></div>
            <div><span className="studio-eyebrow">{t('EX paths')}</span><strong>{config.coresList.length}</strong><small>{config.coresList.map(core => core.name).join(' · ')}</small></div>
          </div>
          {externalDecode ? <div className="studio-decode-signals">
            <div className="studio-section-heading"><div><span className="studio-eyebrow">{t('External interface')}</span><h2>{t('External decode signals')}</h2></div><button className="studio-text-button" onClick={() => setShowReferenceEditor(value => !value)}>{showReferenceEditor ? t('Hide ISA reference') : t('Open ISA reference editor')} →</button></div>
            <p>{isOryukdo ? t('Supply i_nel_decode_* with i_im_recv_pc/inst; hold until o_im_recv_inst_get.') : t('The exported top exposes these i_nel_decode_* buses directly. Supply all lanes from your decoder, predecoder or custom instruction source. The optional ISA reference editor does not affect this mode or add a decoder to the ZIP.')}</p>
            <div className="studio-table-wrap"><table><thead><tr><th>{t('Port')}</th><th>{t('Width')}</th><th>{t('Meaning')}</th></tr></thead><tbody>{decodeSignals.map(([port, width, meaning]) => <tr key={port}><td><code>{'i_nel_decode_'}{port}</code></td><td>{width}</td><td>{t(meaning)}</td></tr>)}</tbody></table></div>
            <div className="studio-note">{isOryukdo ? t('ORYUKDO Gen3 uses Flow ID + PC tags and backend recovery boundaries.') : t('Instruction memory handshake and PC remain top-level connections.')}</div>
          </div> : <div className="studio-decoder-editor-heading"><span className="studio-eyebrow">{t('ISA editor')}</span><h2>{t('Formats and instructions')}</h2><p>{t('Edit fields and EX mappings below. The decoder is instantiated once per input lane in the exported top.')}</p><button className="studio-text-button" onClick={() => { setShowSource(true); setSection('validate'); }}>{t('View generated RTL in Validate & export')} →</button></div>}
          {isOryukdo && !externalDecode && <p className="studio-note">{t('Generated decode reads i_im_recv_inst. Supply side-effect and execution-fault metadata through the Gen3 sideband ports.')}</p>}
          {(!externalDecode || showReferenceEditor) && <DecoderCustomizer language={language} decConfig={decoderConfig} onChangeDecConfig={onDecoderChange} formats={formats} onChangeFormats={onFormatsChange} instructions={instructions} onChangeInstructions={onInstructionsChange} coresList={config.coresList} />}
        </div> : <div className="studio-main-grid">
          <main className="studio-center">
            {section === 'recovery' && <>
              <div className="studio-page-heading"><span className="studio-eyebrow">04 / ORYUKDO</span><h1>{t('CPU integration')}</h1><p>{t('Recovery and the predictor interface are included. Supply the CSR and trap controller in your project.')}</p></div>
              <div className="studio-form-card"><div><span className="studio-eyebrow">{t('Recovery mode')}</span><h2>{t('ORYUKDO recovery enabled')}</h2><p>{t('Flow tags, checkpoint recovery, window commit and ordered exceptions.')}</p></div><strong>{t('Included')}</strong></div>
              <div className="studio-form-card"><div><span className="studio-eyebrow">{t('Prediction module')}</span><h2>{t('Branch predictor')}</h2><p>{t('Static mode predicts the next instruction. External mode waits for the custom predictor; no static fallback.')}</p></div><select aria-label={t('Branch predictor mode')} value={isOryukdo ? config.predictorMode ?? 'static' : 'static'} disabled={!isOryukdo} onChange={e => patch({ predictorMode: e.target.value as 'static' | 'external' })}><option value="static">{t('Static not taken')}</option><option value="external">{t('External interface')}</option></select></div>
              <div className="studio-form-card"><div><span className="studio-eyebrow">{t('User module')}</span><h2>{t('CSR / trap control')}</h2><p>{t('No CSR register file or CSR instruction unit is generated. Connect your interrupt policy, trap vector, EPC storage and return logic to the exported ports.')}</p></div><span className="studio-status-warning">{t('User supplied RTL')}</span></div>
            </>}
            {section === 'validate' && <>
              <div className="studio-page-heading"><span className="studio-eyebrow">{isOryukdo ? '05' : '04'} / {t('Validate & export')}</span><h1>{t('Review and export')}</h1><p>{t('Check the settings and generated RTL, then download the source ZIP.')}</p></div>
              <div className="studio-validation-grid"><div className="studio-metric"><span>{t('Platform')}</span><strong>{isOryukdo ? 'ORYUKDO' : 'EULSUKDO'}</strong></div><div className="studio-metric"><span>{t('Decoder / EX')}</span><strong>{config.decodeWidth} / {coreCount}</strong></div><div className="studio-metric"><span>{t('IST')}</span><strong>{config.robEntries}</strong></div><div className="studio-metric"><span>LSQ</span><strong>{isOryukdo ? config.lsqMode === 'custom' ? t('User LSQ RTL') : `${config.lsqEntries ?? 32} / ${t('Built-in LSQ')}` : config.enableMemoryOrder ? `${config.lsqEntries ?? 32} / ${config.coresList[memoryIndex]?.name ?? t('Select a path')}` : t('OFF')}</strong></div></div>
              {displayError && <div className="studio-error" role="alert">{displayError}</div>}
              <div className="studio-validation-actions"><button className="studio-button" onClick={() => setShowSource(!showSource)}>{showSource ? t('Hide source') : t('Inspect generated RTL')}</button><button className="studio-button studio-button-primary" onClick={onDownloadProject} disabled={!!downloadError}>{t('Generate ZIP')} →</button></div>
              {showSource && <div className="studio-preview"><CodePreview key={isOryukdo ? 'oryukdo' : 'eulsukdo'} platform={config.platform} language={language} code={generatedCode} decoderCode={generatedDecoderCode} decoderFileName={`${decoderConfig.isaName}_decoder.sv`} /></div>}
              <div className="studio-note">{t('Settings are checked here. Connect EX and memory, then verify the exported RTL in your system.')}</div>
              <IntegrationGuide language={language} config={config} />
            </>}
          </main>
          <aside className="studio-details">
            <span className="studio-eyebrow">{t('External modules')}</span>
            {isOryukdo && <button className="studio-socket" onClick={() => setSection('recovery')}><span className="studio-dot mint" /><strong>{t('Branch predictor')}</strong><small>{config.predictorMode === 'external' ? t('External interface; no fallback') : t('Static not taken')}</small><em>{t('request / decision / update')}</em></button>}
            <button className="studio-socket" onClick={() => openSection('execution')}><span className="studio-dot orange" /><strong>{t('EX implementations')}</strong><small>{t('External RTL slots')} ×{coreCount}</small><em>{isOryukdo ? t('flow / accept / recovery') : t('result / completion')}</em></button>
            {isOryukdo && <button className="studio-socket" onClick={() => setSection('recovery')}><span className="studio-dot violet" /><strong>{t('CSR / trap control')}</strong><small>{t('User supplied RTL')}</small><em>{t('fault / interrupt / vector / EPC')}</em></button>}
            <span className="studio-eyebrow studio-details-heading">{t('Connection checks')}</span>
            <div className="studio-checks">{checks.map(check => <div key={check.title}><span className={check.ok ? 'pass' : 'fail'}>{check.ok ? '✓' : '!'}</span>{t(check.title)}</div>)}{isOryukdo && <div><span className="pending">·</span>{t('CSR is supplied by your project')}</div>}<small>{displayError ?? t('Settings look valid · connect external modules during integration')}</small></div>
            <button className="studio-export-card" onClick={openValidation}><span className="studio-eyebrow">{t('Export')}</span><strong>{t('Configuration JSON')}</strong><strong>{t('Top and interface ports')}</strong><small>{t('Review files →')}</small></button>
          </aside>
        </div>}
      </div>
    </div>
  </div>;
}
