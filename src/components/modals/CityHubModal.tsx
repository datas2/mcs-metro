import { useRef } from 'react';
import {
  Building2,
  CheckCircle2,
  Compass,
  Download,
  FolderOpen,
  Layers,
  Save,
  Search,
  Trash2,
  Trophy,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import type {
  CityPole,
  CityPreset,
  GameDifficultyMode,
  GameNetworkSave,
  MapVisualLayers,
} from '../../../shared/types';
import type { BaseMapStyle } from '../MetroMap';
import { formatCurrencyMillions } from '../../utils/geo';
import type { Language } from '../../utils/i18n';
import {
  CITY_EVENT_CATALOG,
  getLocalizedEventText,
  type CityEvent,
  type CityEventType,
  type CityGoal,
} from '../../utils/eventsAndGoals';

export type CityHubTab = 'profile' | 'poles' | 'goals' | 'events' | 'files' | 'map';

interface CitySearchCandidate {
  id: string;
  name: string;
  state: string;
  displayName: string;
  lat: number;
  lng: number;
  populationCount?: number;
}

interface CityHubModalProps {
  lang?: Language;
  city: CityPreset;
  cities: CityPreset[];
  activeTab: CityHubTab;
  onTabChange: (tab: CityHubTab) => void;
  goals: CityGoal[];
  satisfactionPct: number;
  difficultyMode: GameDifficultyMode;
  onChangeDifficultyMode: (mode: GameDifficultyMode) => void;
  activeEvent: CityEvent | null;
  onToggleEvent: (ev: CityEvent | null) => void;
  onFocusPole: (pole: CityPole) => void;
  // Files & Saves
  savedMaps: GameNetworkSave[];
  citySearchQuery: string;
  onCitySearchQueryChange: (q: string) => void;
  citySearchResults: CitySearchCandidate[];
  isSearchingCity: boolean;
  isBuildingCustomCity: boolean;
  onSearchCity: (e: React.FormEvent) => void;
  onSelectCustomCity: (res: CitySearchCandidate) => void;
  onStartNewCity: (city: CityPreset) => void;
  onSaveNetwork: () => void;
  onLoadSave: (save: GameNetworkSave) => void;
  onDeleteSave: (id: string) => void;
  onExportJson: () => void;
  onExportGeoJson: () => void;
  onImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  // Map Layers
  baseMapStyle: BaseMapStyle;
  onChangeBaseMapStyle: (style: BaseMapStyle) => void;
  showStationLabels: boolean;
  onChangeShowStationLabels: (val: boolean) => void;
  mapLayers: MapVisualLayers;
  onChangeMapLayers: (updater: (prev: MapVisualLayers) => MapVisualLayers) => void;
  tracestrackKey: string;
  onChangeTracestrackKey: (key: string) => void;
  onSaveTracestrackKey: (key: string) => void;
  onClose: () => void;
}

export default function CityHubModal({
  lang = 'pt',
  city,
  cities,
  activeTab,
  onTabChange,
  goals,
  satisfactionPct,
  difficultyMode,
  onChangeDifficultyMode,
  activeEvent,
  onToggleEvent,
  onFocusPole,
  savedMaps,
  citySearchQuery,
  onCitySearchQueryChange,
  citySearchResults,
  isSearchingCity,
  isBuildingCustomCity,
  onSearchCity,
  onSelectCustomCity,
  onStartNewCity,
  onSaveNetwork,
  onLoadSave,
  onDeleteSave,
  onExportJson,
  onExportGeoJson,
  onImportFile,
  baseMapStyle,
  onChangeBaseMapStyle,
  showStationLabels,
  onChangeShowStationLabels,
  mapLayers,
  onChangeMapLayers,
  tracestrackKey,
  onChangeTracestrackKey,
  onSaveTracestrackKey,
  onClose,
}: CityHubModalProps) {
  const completedCount = goals.filter((g) => g.completed).length;
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const isEn = lang === 'en';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              <Compass size={16} className="inline-icon" /> {city.name}, {city.state}
            </h2>
            <span className="muted">
              {city.population} • {city.description}
            </span>
          </div>
          <button className="btn-icon-only" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="dossier-tabs">
          <button
            className={`dossier-tab ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => onTabChange('profile')}
          >
            {isEn ? 'Urban Profile' : 'Perfil Urbano'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'poles' ? 'active' : ''}`}
            onClick={() => onTabChange('poles')}
          >
            {isEn ? 'Hubs' : 'Polos'} ({city.poles.length})
          </button>
          <button
            className={`dossier-tab ${activeTab === 'goals' ? 'active' : ''}`}
            onClick={() => onTabChange('goals')}
          >
            <Trophy size={12} className="inline-icon" />{' '}
            {isEn ? 'Goals' : 'Metas'} ({completedCount}/{goals.length})
          </button>
          <button
            className={`dossier-tab ${activeTab === 'events' ? 'active' : ''}`}
            onClick={() => onTabChange('events')}
          >
            <Zap size={12} className="inline-icon" />{' '}
            {isEn ? 'Events' : 'Eventos'}
            {activeEvent ? (isEn ? ' (Active)' : ' (Ativo)') : ''}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'files' ? 'active' : ''}`}
            onClick={() => onTabChange('files')}
          >
            <FolderOpen size={12} className="inline-icon" />{' '}
            {isEn ? 'File & Cities' : 'Arquivo & Cidades'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'map' ? 'active' : ''}`}
            onClick={() => onTabChange('map')}
          >
            <Layers size={12} className="inline-icon" />{' '}
            {isEn ? 'Map Layers' : 'Mapa & Camadas'}
          </button>
        </div>

        {activeTab === 'profile' && (
          <div className="dossier-profile">
            <div className="dossier-stats-row">
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Public Satisfaction' : 'Satisfação Popular'}
                </span>
                <strong>
                  {satisfactionPct}%{' '}
                  {satisfactionPct === 0
                    ? isEn
                      ? '(No active lines)'
                      : '(Sem linhas ativas)'
                    : satisfactionPct >= 75
                      ? isEn
                        ? '(Great — subsidy active)'
                        : '(Ótima — subsídio ativo)'
                      : satisfactionPct >= 55
                        ? isEn
                          ? '(Fair)'
                          : '(Regular)'
                        : isEn
                          ? '(Critical)'
                          : '(Crítica)'}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Estimated Fleet' : 'Frota Estimada'}
                </span>
                <strong>{city.profile.carsFleet}</strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Topography' : 'Topografia'}
                </span>
                <strong>{city.profile.topography}</strong>
              </div>
            </div>

            <div className="modal-split-box">
              {(() => {
                const carPct = city.profile.modalSplitCarPct;
                const transitPct = city.profile.modalSplitTransitPct;
                const otherPct = Math.max(0, 100 - carPct - transitPct);
                return (
                  <>
                    <div className="modal-split-head">
                      <span>{isEn ? 'Current Modal Split' : 'Divisão Modal Atual'}</span>
                      <span className="muted" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b' }} />
                          {isEn ? 'Car' : 'Carro'} {carPct}%
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#34d399' }} />
                          {isEn ? 'Public Transit' : 'Transporte Público'} {transitPct}%
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255,255,255,0.28)' }} />
                          {isEn ? 'Walk / Bike / Other' : 'A pé / Bike / Outros'} {otherPct}%
                        </span>
                      </span>
                    </div>
                    <div className="modal-split-bar">
                      <div className="split-car" style={{ width: `${carPct}%` }} />
                      <div className="split-transit" style={{ width: `${transitPct}%` }} />
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="challenges-box">
              <div className="panel-title">
                {isEn ? 'Key Mobility Challenges' : 'Principais Desafios'}
              </div>
              <ul>
                {city.profile.mobilityChallenges.map((ch, idx) => (
                  <li key={idx}>{ch}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'poles' && (
          <div className="poles-list">
            {city.poles.map((pole) => (
              <button
                key={pole.id}
                className="pole-card"
                onClick={() => onFocusPole(pole)}
              >
                <div className="pole-card-head">
                  <strong>{pole.name}</strong>
                  <span className="pole-cat">{pole.category.toUpperCase()}</span>
                </div>
                <p className="pole-desc">{pole.description}</p>
                <div className="pole-meta">
                  <span>
                    ~{pole.dailyTripsGenerated.toLocaleString('pt-BR')}{' '}
                    {isEn ? 'trips/day' : 'viagens/dia'}
                  </span>
                  <span className="pole-cta">
                    {isEn ? 'Focus on map →' : 'Focar no mapa →'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {activeTab === 'goals' && (
          <div className="goals-list">
            {goals.map((g) => (
              <div
                key={g.id}
                className={`goal-card ${g.completed ? 'completed' : ''}`}
              >
                <div className="goal-head">
                  <strong>
                    {g.completed ? (
                      <CheckCircle2 size={14} className="inline-icon goal-done-icon" />
                    ) : null}{' '}
                    {g.title}
                  </strong>
                  <span className="goal-status">{g.currentText}</span>
                </div>
                <p className="muted">{g.description}</p>
                <div className="occ-bar">
                  <div
                    className={`occ-bar-fill ${g.completed ? 'normal' : 'high'}`}
                    style={{ width: `${g.progressPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'events' && (
          <div className="modal-form">
            <div className="mode-toggle" style={{ marginBottom: 6 }}>
              <button
                type="button"
                className={`mode-btn ${difficultyMode === 'realistic' ? 'active' : ''}`}
                onClick={() => onChangeDifficultyMode('realistic')}
              >
                {isEn ? 'Realistic Mode (Crises & Weather)' : 'Modo Realista (Crises & Clima)'}
              </button>
              <button
                type="button"
                className={`mode-btn ${difficultyMode === 'relaxed' ? 'active' : ''}`}
                onClick={() => onChangeDifficultyMode('relaxed')}
              >
                {isEn ? 'Free / Relaxed Mode' : 'Modo Livre / Relaxado'}
              </button>
            </div>
            <p className="muted">
              {difficultyMode === 'realistic'
                ? isEn
                  ? 'Crises, weather, and demand spikes occur automatically.'
                  : 'Crises, clima e picos surpresa ocorrem automaticamente e exigem resposta rápida.'
                : isEn
                  ? 'Automatic crises disabled. You can trigger events manually below:'
                  : 'Crises automáticas desativadas. Você pode ativar eventos manualmente abaixo:'}
            </p>
            <div className="events-list">
              {(Object.keys(CITY_EVENT_CATALOG) as CityEventType[]).map((evKey) => {
                const ev = CITY_EVENT_CATALOG[evKey];
                const isActive = activeEvent?.id === ev.id;
                const evText = getLocalizedEventText(ev, lang);
                return (
                  <button
                    key={ev.id}
                    className={`pole-card ${isActive ? 'event-selected' : ''}`}
                    onClick={() => onToggleEvent(isActive ? null : ev)}
                  >
                    <div className="pole-card-head">
                      <strong>{evText.title}</strong>
                      <span className="pole-cat">
                        {isActive ? (isEn ? 'ACTIVE' : 'ATIVO') : isEn ? 'TRIGGER' : 'ATIVAR'}
                      </span>
                    </div>
                    <p className="pole-desc">{evText.description}</p>
                  </button>
                );
              })}
            </div>
            {activeEvent && (
              <div className="modal-footer">
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => onToggleEvent(null)}
                >
                  {isEn ? 'End Active Event' : 'Encerrar Evento Atual'}
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'files' && (
          <div className="modal-form">
            <div className="export-import-row">
              <button className="btn btn-xs btn-primary" onClick={onSaveNetwork}>
                <Save size={12} />{' '}
                {isEn ? 'Save in Browser' : 'Salvar no Navegador'}
              </button>
              <button className="btn btn-xs btn-ghost" onClick={onExportJson}>
                <Download size={12} />{' '}
                {isEn ? 'Export Game (.json)' : 'Exportar Jogo (.json)'}
              </button>
              <button className="btn btn-xs btn-ghost" onClick={onExportGeoJson}>
                <Download size={12} />{' '}
                {isEn ? 'Export GeoJSON' : 'Exportar GeoJSON'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={12} />{' '}
                {isEn ? 'Import (.json)' : 'Importar (.json)'}
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.mcsmetro.json"
                style={{ display: 'none' }}
                onChange={onImportFile}
              />
            </div>

            {savedMaps.length === 0 ? (
              <p className="muted">
                {isEn
                  ? 'No saved maps in IndexedDB yet. Click Save in Browser or export a .json file.'
                  : 'Nenhum mapa salvo no navegador ainda. Clique em Salvar no Navegador ou exporte um arquivo .json.'}
              </p>
            ) : (
              <div className="saves-list">
                {savedMaps.map((s) => (
                  <div key={s.id} className="save-item">
                    <div>
                      <strong>{s.name}</strong>
                      <div className="muted">
                        {s.cityName} • {new Date(s.updatedAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <div className="save-item-actions">
                      <button
                        className="btn btn-xs btn-primary"
                        onClick={() => onLoadSave(s)}
                      >
                        {isEn ? 'Load' : 'Carregar'}
                      </button>
                      <button
                        className="btn btn-xs btn-danger"
                        onClick={() => onDeleteSave(s.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="panel-title" style={{ marginTop: 6 }}>
              <Building2 size={13} className="inline-icon" />{' '}
              {isEn ? 'New Map / Search City' : 'Novo Mapa / Buscar Cidade'}
            </div>

            <form onSubmit={onSearchCity} className="city-search-row">
              <input
                type="text"
                className="text-input"
                placeholder={
                  isEn
                    ? 'Search any city on OpenStreetMap (e.g. Tokyo, Lisbon, Curitiba)...'
                    : 'Buscar qualquer cidade no OpenStreetMap (ex: Sorocaba, Tóquio, Lisboa)...'
                }
                value={citySearchQuery}
                onChange={(e) => onCitySearchQueryChange(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSearchingCity || isBuildingCustomCity}
              >
                <Search size={14} />
                {isSearchingCity
                  ? isEn
                    ? 'Searching...'
                    : 'Buscando...'
                  : isEn
                    ? 'Search'
                    : 'Buscar'}
              </button>
            </form>

            {citySearchResults.length > 0 && (
              <div className="city-search-results">
                {citySearchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="city-search-item"
                    disabled={isBuildingCustomCity}
                    onClick={() => onSelectCustomCity(res)}
                  >
                    <strong>
                      {res.name}, {res.state}
                    </strong>
                    <span className="muted">{res.displayName}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="city-grid">
              {cities.map((c) => (
                <button
                  key={c.id}
                  className={`city-card ${city.id === c.id ? 'current' : ''}`}
                  onClick={() => onStartNewCity(c)}
                >
                  <div className="city-card-head">
                    <strong>
                      {c.name}, {c.state}
                    </strong>
                    <span className="city-pop">{c.population}</span>
                  </div>
                  <p className="city-desc">{c.description}</p>
                  <div className="city-budget">
                    {isEn ? 'Initial budget:' : 'Verba inicial:'}{' '}
                    {formatCurrencyMillions(c.initialBudgetMillions)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'map' && (
          <div className="modal-form">
            <div className="layer-options">
              {(
                [
                  {
                    id: 'tracestrack',
                    name: 'Tracestrack Topo (OpenStreetMap)',
                    desc: isEn
                      ? 'Detailed topographic map with contour lines.'
                      : 'Mapa topográfico detalhado com curvas de nível.',
                  },
                  {
                    id: 'opentopomap',
                    name: 'OpenTopoMap',
                    desc: isEn
                      ? 'Open topographic alternative based on OSM.'
                      : 'Alternativa topográfica aberta baseada em OSM.',
                  },
                  {
                    id: 'osm',
                    name: isEn ? 'OpenStreetMap Standard' : 'OpenStreetMap Padrão',
                    desc: isEn
                      ? 'Classic urban street map.'
                      : 'Mapa urbano clássico com ruas e bairros.',
                  },
                  {
                    id: 'positron',
                    name: isEn ? 'Carto Positron (Clean)' : 'Carto Claro (Planejamento)',
                    desc: isEn
                      ? 'Clean light canvas to highlight transit lines.'
                      : 'Fundo limpo para destacar as linhas de metrô e VLT.',
                  },
                ] as const
              ).map((layer) => (
                <button
                  key={layer.id}
                  className={`layer-option ${baseMapStyle === layer.id ? 'active' : ''}`}
                  onClick={() => onChangeBaseMapStyle(layer.id)}
                >
                  <strong>{layer.name}</strong>
                  <span>{layer.desc}</span>
                </button>
              ))}
            </div>

            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={showStationLabels}
                onChange={(e) => onChangeShowStationLabels(e.target.checked)}
              />
              <span>
                {isEn
                  ? 'Show fixed station names and queues on map'
                  : 'Exibir nomes e filas fixos nos pontos do mapa'}
              </span>
            </label>

            <div className="panel-title" style={{ marginTop: 6 }}>
              {isEn ? 'Map Life Layers' : 'Camadas de Vida no Mapa'}
            </div>
            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={mapLayers.showDemandHeatmap}
                onChange={(e) =>
                  onChangeMapLayers((prev) => ({
                    ...prev,
                    showDemandHeatmap: e.target.checked,
                  }))
                }
              />
              <span>
                {isEn
                  ? 'Demographic density layer (500m Hexagons)'
                  : 'Concentração demográfica (Hexágonos 500 m)'}
              </span>
            </label>
            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={mapLayers.showCriticalAlerts}
                onChange={(e) =>
                  onChangeMapLayers((prev) => ({
                    ...prev,
                    showCriticalAlerts: e.target.checked,
                  }))
                }
              />
              <span>
                {isEn
                  ? 'Pulsing alerts on critical stations (>85% load)'
                  : 'Alerta pulsante em estações críticas (>85% lotação)'}
              </span>
            </label>
            <label className="toggle-inline">
              <input
                type="checkbox"
                checked={mapLayers.showTransferFlow}
                onChange={(e) =>
                  onChangeMapLayers((prev) => ({
                    ...prev,
                    showTransferFlow: e.target.checked,
                  }))
                }
              />
              <span>
                {isEn
                  ? 'Transfer flow ring at multimodal hubs'
                  : 'Indicador de fluxo de baldeação em integrações'}
              </span>
            </label>

            <label className="form-label">
              {isEn ? 'Tracestrack API Key (optional)' : 'Tracestrack API Key (opcional)'}
              <input
                type="text"
                className="text-input"
                placeholder="Cole sua key do console.tracestrack.com"
                value={tracestrackKey}
                onChange={(e) => onChangeTracestrackKey(e.target.value)}
              />
            </label>

            <div className="modal-footer">
              <button
                className="btn btn-primary"
                onClick={() => onSaveTracestrackKey(tracestrackKey)}
              >
                {isEn ? 'Apply Layer' : 'Aplicar Camada'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
