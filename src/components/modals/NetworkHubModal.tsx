import { BarChart3, Navigation, X } from 'lucide-react';
import { LINE_MODE_SPECS, type CityPreset, type LineMode, type Station } from '../../../shared/types';
import { formatCurrencyMillions } from '../../utils/geo';
import { getModeLabel, type Language } from '../../utils/i18n';
import { formatCompactNumber } from '../../utils/impact';
import type { SimulatedRouteResult } from '../../utils/pathfinder';
import type { SimulationSnapshot } from '../../utils/simulation';
import type { ParsedClock } from '../../utils/timeDemand';

export type NetworkHubTab = 'overview' | 'modes' | 'environment' | 'route';

interface NetworkHubModalProps {
  lang?: Language;
  city: CityPreset;
  clock: ParsedClock;
  activeTab: NetworkHubTab;
  onTabChange: (tab: NetworkHubTab) => void;
  stations: Station[];
  linesCount: number;
  totalKm: number;
  totalFleetCount: number;
  populationCoveragePct: number;
  liveStats: SimulationSnapshot | null;
  stationsBreakdown: {
    byKind: {
      bus_stop: number;
      pier: number;
      standard: number;
      regional_station: number;
      terminal: number;
    };
    byMode: Record<LineMode, number>;
  };
  kmByMode: Record<LineMode, number>;
  fleetByMode: Record<LineMode, number>;
  impactByMode: {
    cars: Record<LineMode, number>;
    co2Saved: Record<LineMode, number>;
    co2Cost: Record<LineMode, number>;
  };
  networkImpact: {
    carsRemoved: number;
    annualCo2Saved: number;
    constructionCo2: number;
  };
  routeOriginId: string;
  routeDestId: string;
  onRouteOriginChange: (id: string) => void;
  onRouteDestChange: (id: string) => void;
  simulatedRoute: SimulatedRouteResult | null;
  onClose: () => void;
}

export default function NetworkHubModal({
  lang = 'pt',
  city,
  clock,
  activeTab,
  onTabChange,
  stations,
  linesCount,
  totalKm,
  totalFleetCount,
  populationCoveragePct,
  liveStats,
  stationsBreakdown,
  kmByMode,
  fleetByMode,
  impactByMode,
  networkImpact,
  routeOriginId,
  routeDestId,
  onRouteOriginChange,
  onRouteDestChange,
  simulatedRoute,
  onClose,
}: NetworkHubModalProps) {
  const isEn = lang === 'en';
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              <BarChart3 size={16} className="inline-icon" />{' '}
              {isEn ? 'Network & Metrics' : 'Rede & Métricas'} — {city.name}, {city.state}
            </h2>
            <span className="muted">
              {clock.formattedDate} • {clock.dayFull}, {clock.formattedTime} (
              {clock.periodLabel})
            </span>
          </div>
          <button className="btn-icon-only" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="dossier-tabs">
          <button
            className={`dossier-tab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => onTabChange('overview')}
          >
            {isEn ? 'Overview' : 'Visão Geral'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'modes' ? 'active' : ''}`}
            onClick={() => onTabChange('modes')}
          >
            {isEn ? 'By Mode' : 'Por Modal'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'environment' ? 'active' : ''}`}
            onClick={() => onTabChange('environment')}
          >
            {isEn ? 'Environmental Impact' : 'Impacto Ambiental'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'route' ? 'active' : ''}`}
            onClick={() => onTabChange('route')}
          >
            <Navigation size={12} className="inline-icon" />{' '}
            {isEn ? 'Simulate A → B Trip' : 'Simular Trajeto A → B'}
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="metrics-kpi-grid">
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Stations / Stops' : 'Estações / Pontos'}
              </span>
              <strong>{stations.length}</strong>
              <span className="muted">
                {stationsBreakdown.byKind.bus_stop} {isEn ? 'stops' : 'pts'} •{' '}
                {stationsBreakdown.byKind.standard} {isEn ? 'stn' : 'est.'} •{' '}
                {stationsBreakdown.byKind.terminal} {isEn ? 'hubs' : 'term.'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">{isEn ? 'Total Length' : 'Extensão Total'}</span>
              <strong>{totalKm.toFixed(1)} km</strong>
              <span className="muted">
                {linesCount} {isEn ? 'registered line(s)' : 'linha(s) cadastrada(s)'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">{isEn ? 'Active Fleet' : 'Frota Ativa'}</span>
              <strong>
                {totalFleetCount} {isEn ? 'vehicles' : 'veículos'}
              </strong>
              <span className="muted">
                {isEn ? 'Operating in this time slot' : 'Em operação neste horário'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Passengers (Now / Day)' : 'Passageiros (Agora / Dia)'}
              </span>
              <strong>
                {formatCompactNumber(liveStats?.networkMetrics.totalActiveRiders ?? 0)} /{' '}
                {formatCompactNumber(liveStats?.networkMetrics.totalDailyRiders ?? 0)}
              </strong>
              <span className="muted">
                {isEn ? 'Demand in current time slot' : 'Demanda no horário atual'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Average Speed' : 'Velocidade Média'}
              </span>
              <strong>{liveStats?.networkMetrics.avgSpeedKmh ?? 0} km/h</strong>
              <span className="muted">
                {isEn ? 'Avg headway:' : 'Intervalo médio:'}{' '}
                {liveStats?.networkMetrics.avgHeadwayMinutes ?? 0} min
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Average Load' : 'Ocupação Média'}
              </span>
              <strong>{liveStats?.networkMetrics.avgOccupancyPct ?? 0}%</strong>
              <span className="muted">
                {isEn ? 'Fleet capacity utilization' : 'Capacidade utilizada da frota'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Population Coverage' : 'Cobertura Populacional'}
              </span>
              <strong>{populationCoveragePct}%</strong>
              <span className="muted">
                {isEn ? `Of ${city.name}'s population` : `Da população de ${city.name}`}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Multimodal Integration' : 'Integração Multimodal'}
              </span>
              <strong>
                {liveStats?.networkMetrics.multimodalIntegrationPct ?? 0}%
              </strong>
              <span className="muted">
                {isEn ? 'Integrated stops / hubs' : 'Pontos integrados / terminais'}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'modes' && (
          <div className="metrics-table-wrap">
            <table className="metrics-table">
              <thead>
                <tr>
                  <th>{isEn ? 'Mode' : 'Modal'}</th>
                  <th>{isEn ? 'Stops' : 'Pontos'}</th>
                  <th>{isEn ? 'Length' : 'Extensão'}</th>
                  <th>{isEn ? 'Fleet' : 'Frota'}</th>
                  <th>{isEn ? 'Pax / Day' : 'Pax / Dia'}</th>
                  <th>{isEn ? 'Cars / Day' : 'Carros / Dia'}</th>
                  <th>{isEn ? 'CO₂ / Year' : 'CO₂ / Ano'}</th>
                  <th>{isEn ? 'Net / Cycle' : 'Saldo / Ciclo'}</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((m) => {
                  const rev = liveStats?.economy.revenueByModeMillions[m] ?? 0;
                  const cost = liveStats?.economy.operatingCostByModeMillions[m] ?? 0;
                  const net = rev - cost;
                  const paxDay = liveStats?.networkMetrics.dailyRidersByMode[m] ?? 0;
                  return (
                    <tr key={m}>
                      <td>
                        <strong>{getModeLabel(lang, m, 'short')}</strong>
                      </td>
                      <td>{stationsBreakdown.byMode[m]}</td>
                      <td>{kmByMode[m].toFixed(1)} km</td>
                      <td>{fleetByMode[m]}</td>
                      <td>{formatCompactNumber(paxDay)}</td>
                      <td>-{formatCompactNumber(impactByMode.cars[m])}</td>
                      <td>-{formatCompactNumber(impactByMode.co2Saved[m])} t</td>
                      <td className={net >= 0 ? 'pos' : 'neg'}>
                        {net >= 0 ? '+' : ''}
                        {formatCurrencyMillions(net)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'environment' && (
          <div className="metrics-kpi-grid">
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Cars Off Streets' : 'Carros Fora das Ruas'}
              </span>
              <strong className="accent">
                -{formatCompactNumber(networkImpact.carsRemoved)}/{isEn ? 'day' : 'dia'}
              </strong>
              <span className="muted">
                {isEn ? 'Private cars replaced' : 'Veículos individuais substituídos'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'CO₂ Avoided / Year' : 'CO₂ Evitado / Ano'}
              </span>
              <strong className="accent">
                -{formatCompactNumber(networkImpact.annualCo2Saved)} t/
                {isEn ? 'yr' : 'ano'}
              </strong>
              <span className="muted">
                {isEn
                  ? 'Annual net emissions reduction'
                  : 'Redução líquida anual de emissões'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'CO₂ Cost (Construction)' : 'Custo CO₂ (Obras)'}
              </span>
              <strong className="amber">
                +{formatCompactNumber(networkImpact.constructionCo2)} t
              </strong>
              <span className="muted">
                {isEn
                  ? 'Embodied construction emissions'
                  : 'Emissão incorporada na construção'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Environmental Payback' : 'Payback Ambiental'}
              </span>
              <strong>
                {networkImpact.annualCo2Saved > 0
                  ? `${Math.max(1, Math.round((networkImpact.constructionCo2 / networkImpact.annualCo2Saved) * 12))} ${isEn ? 'months' : 'meses'}`
                  : '—'}
              </strong>
              <span className="muted">
                {isEn
                  ? 'Time to offset construction carbon'
                  : 'Tempo até compensar as obras'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Fuel Saved' : 'Combustível Economizado'}
              </span>
              <strong className="accent">
                {formatCompactNumber(Math.round(networkImpact.carsRemoved * 3.8))} L/
                {isEn ? 'day' : 'dia'}
              </strong>
              <span className="muted">
                {isEn ? 'Estimate (~3.8 L/car/day)' : 'Estimativa (~3,8 L/carro/dia)'}
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">
                {isEn ? 'Equivalent Trees' : 'Árvores Equivalentes'}
              </span>
              <strong className="accent">
                {formatCompactNumber(networkImpact.annualCo2Saved * 45)}{' '}
                {isEn ? 'trees' : 'árvores'}
              </strong>
              <span className="muted">
                {isEn ? 'Annual carbon absorption' : 'Capacidade anual de absorção'}
              </span>
            </div>
          </div>
        )}

        {activeTab === 'route' && (
          <div className="modal-form">
            {stations.length < 2 ? (
              <p className="muted">
                {isEn
                  ? 'Create and connect at least 2 stations to simulate a route.'
                  : 'Crie e conecte pelo menos 2 estações para simular um trajeto.'}
              </p>
            ) : (
              <>
                <div className="form-row">
                  <label className="form-label flex-1">
                    {isEn ? 'Origin (A)' : 'Origem (A)'}
                    <select
                      className="text-input"
                      value={routeOriginId}
                      onChange={(e) => onRouteOriginChange(e.target.value)}
                    >
                      <option value="">{isEn ? 'Select...' : 'Selecione...'}</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="form-label flex-1">
                    {isEn ? 'Destination (B)' : 'Destino (B)'}
                    <select
                      className="text-input"
                      value={routeDestId}
                      onChange={(e) => onRouteDestChange(e.target.value)}
                    >
                      <option value="">{isEn ? 'Select...' : 'Selecione...'}</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {simulatedRoute && (
                  <div className="route-result-box">
                    {!simulatedRoute.reachable ? (
                      <p className="muted">
                        {isEn
                          ? 'No network path between these two stops (remember standard bus lines are one-way).'
                          : 'Não há conexão na rede entre esses dois pontos (lembre-se que linhas de ônibus comuns são sentido único).'}
                      </p>
                    ) : (
                      <>
                        <div className="route-kpis">
                          <div>
                            <span className="stat-label">
                              {isEn ? 'Transit Time' : 'Tempo na Rede'}
                            </span>
                            <strong className="accent">
                              {simulatedRoute.totalMinutes} min
                            </strong>
                            <span className="muted">
                              {isEn
                                ? `vs ${simulatedRoute.carMinutes} min by car`
                                : `vs ${simulatedRoute.carMinutes} min de carro`}
                            </span>
                          </div>
                          <div>
                            <span className="stat-label">
                              {isEn ? 'Integrated Fare' : 'Tarifa Integrada'}
                            </span>
                            <strong>
                              R${' '}
                              {simulatedRoute.totalFareBrl.toFixed(2).replace('.', ',')}
                            </strong>
                            <span className="muted">
                              {simulatedRoute.transfersCount}{' '}
                              {isEn ? 'transfer(s)' : 'baldeação(ões)'}
                            </span>
                          </div>
                          <div>
                            <span className="stat-label">
                              {isEn ? 'Distance' : 'Distância'}
                            </span>
                            <strong>{simulatedRoute.totalDistanceKm} km</strong>
                          </div>
                        </div>
                        <div className="route-legs-list">
                          {simulatedRoute.legs.map((leg, idx) => (
                            <div key={idx} className="route-leg-item">
                              <span
                                className="line-badge"
                                style={{ backgroundColor: leg.lineColor }}
                              >
                                {leg.lineCode}
                              </span>
                              <div className="route-leg-text">
                                <strong>
                                  {leg.fromStation.name} → {leg.toStation.name}
                                </strong>
                                <span className="muted">
                                  {getModeLabel(lang, leg.mode, 'short')} •{' '}
                                  {leg.stopsCount} {isEn ? 'stop(s)' : 'parada(s)'} • ~
                                  {Math.round(leg.travelMinutes)} min
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
