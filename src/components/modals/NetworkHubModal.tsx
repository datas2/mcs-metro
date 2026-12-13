import { BarChart3, Navigation, X } from 'lucide-react';
import { LINE_MODE_SPECS, type CityPreset, type LineMode, type Station } from '../../../shared/types';
import { formatCurrencyMillions } from '../../utils/geo';
import { formatCompactNumber } from '../../utils/impact';
import type { SimulatedRouteResult } from '../../utils/pathfinder';
import type { SimulationSnapshot } from '../../utils/simulation';
import type { ParsedClock } from '../../utils/timeDemand';

export type NetworkHubTab = 'overview' | 'modes' | 'environment' | 'route';

interface NetworkHubModalProps {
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
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              <BarChart3 size={16} className="inline-icon" /> Rede &amp; Métricas —{' '}
              {city.name}, {city.state}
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
            Visão Geral
          </button>
          <button
            className={`dossier-tab ${activeTab === 'modes' ? 'active' : ''}`}
            onClick={() => onTabChange('modes')}
          >
            Por Modal
          </button>
          <button
            className={`dossier-tab ${activeTab === 'environment' ? 'active' : ''}`}
            onClick={() => onTabChange('environment')}
          >
            Impacto Ambiental
          </button>
          <button
            className={`dossier-tab ${activeTab === 'route' ? 'active' : ''}`}
            onClick={() => onTabChange('route')}
          >
            <Navigation size={12} className="inline-icon" /> Simular Trajeto A → B
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="metrics-kpi-grid">
            <div className="dossier-stat-box">
              <span className="stat-label">Estações / Pontos</span>
              <strong>{stations.length}</strong>
              <span className="muted">
                {stationsBreakdown.byKind.bus_stop} pts • {stationsBreakdown.byKind.standard}{' '}
                est. • {stationsBreakdown.byKind.terminal} term.
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Extensão Total</span>
              <strong>{totalKm.toFixed(1)} km</strong>
              <span className="muted">{linesCount} linha(s) cadastrada(s)</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Frota Ativa</span>
              <strong>{totalFleetCount} veículos</strong>
              <span className="muted">Em operação neste horário</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Passageiros (Agora / Dia)</span>
              <strong>
                {formatCompactNumber(liveStats?.networkMetrics.totalActiveRiders ?? 0)} /{' '}
                {formatCompactNumber(liveStats?.networkMetrics.totalDailyRiders ?? 0)}
              </strong>
              <span className="muted">Demanda no horário atual</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Velocidade Média</span>
              <strong>{liveStats?.networkMetrics.avgSpeedKmh ?? 0} km/h</strong>
              <span className="muted">
                Intervalo médio: {liveStats?.networkMetrics.avgHeadwayMinutes ?? 0} min
              </span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Ocupação Média</span>
              <strong>{liveStats?.networkMetrics.avgOccupancyPct ?? 0}%</strong>
              <span className="muted">Capacidade utilizada da frota</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Cobertura Populacional</span>
              <strong>{populationCoveragePct}%</strong>
              <span className="muted">Da população de {city.name}</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Integração Multimodal</span>
              <strong>
                {liveStats?.networkMetrics.multimodalIntegrationPct ?? 0}%
              </strong>
              <span className="muted">Pontos integrados / terminais</span>
            </div>
          </div>
        )}

        {activeTab === 'modes' && (
          <div className="metrics-table-wrap">
            <table className="metrics-table">
              <thead>
                <tr>
                  <th>Modal</th>
                  <th>Pontos</th>
                  <th>Extensão</th>
                  <th>Frota</th>
                  <th>Pax / Dia</th>
                  <th>Carros / Dia</th>
                  <th>CO₂ / Ano</th>
                  <th>Saldo / Ciclo</th>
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
                        <strong>{LINE_MODE_SPECS[m].shortLabel}</strong>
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
              <span className="stat-label">Carros Fora das Ruas</span>
              <strong className="accent">
                -{formatCompactNumber(networkImpact.carsRemoved)}/dia
              </strong>
              <span className="muted">Veículos individuais substituídos</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">CO₂ Evitado / Ano</span>
              <strong className="accent">
                -{formatCompactNumber(networkImpact.annualCo2Saved)} t/ano
              </strong>
              <span className="muted">Redução líquida anual de emissões</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Custo CO₂ (Obras)</span>
              <strong className="amber">
                +{formatCompactNumber(networkImpact.constructionCo2)} t
              </strong>
              <span className="muted">Emissão incorporada na construção</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Payback Ambiental</span>
              <strong>
                {networkImpact.annualCo2Saved > 0
                  ? `${Math.max(1, Math.round((networkImpact.constructionCo2 / networkImpact.annualCo2Saved) * 12))} meses`
                  : '—'}
              </strong>
              <span className="muted">Tempo até compensar as obras</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Combustível Economizado</span>
              <strong className="accent">
                {formatCompactNumber(Math.round(networkImpact.carsRemoved * 3.8))} L/dia
              </strong>
              <span className="muted">Estimativa (~3,8 L/carro/dia)</span>
            </div>
            <div className="dossier-stat-box">
              <span className="stat-label">Árvores Equivalentes</span>
              <strong className="accent">
                {formatCompactNumber(networkImpact.annualCo2Saved * 45)} árvores
              </strong>
              <span className="muted">Capacidade anual de absorção</span>
            </div>
          </div>
        )}

        {activeTab === 'route' && (
          <div className="modal-form">
            {stations.length < 2 ? (
              <p className="muted">
                Crie e conecte pelo menos 2 estações para simular um trajeto.
              </p>
            ) : (
              <>
                <div className="form-row">
                  <label className="form-label flex-1">
                    Origem (A)
                    <select
                      className="text-input"
                      value={routeOriginId}
                      onChange={(e) => onRouteOriginChange(e.target.value)}
                    >
                      <option value="">Selecione...</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="form-label flex-1">
                    Destino (B)
                    <select
                      className="text-input"
                      value={routeDestId}
                      onChange={(e) => onRouteDestChange(e.target.value)}
                    >
                      <option value="">Selecione...</option>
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
                        Não há conexão na rede entre esses dois pontos (lembre-se que
                        linhas de ônibus comuns são sentido único).
                      </p>
                    ) : (
                      <>
                        <div className="route-kpis">
                          <div>
                            <span className="stat-label">Tempo na Rede</span>
                            <strong className="accent">
                              {simulatedRoute.totalMinutes} min
                            </strong>
                            <span className="muted">
                              vs {simulatedRoute.carMinutes} min de carro
                            </span>
                          </div>
                          <div>
                            <span className="stat-label">Tarifa Integrada</span>
                            <strong>
                              R${' '}
                              {simulatedRoute.totalFareBrl.toFixed(2).replace('.', ',')}
                            </strong>
                            <span className="muted">
                              {simulatedRoute.transfersCount} baldeação(ões)
                            </span>
                          </div>
                          <div>
                            <span className="stat-label">Distância</span>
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
                                  {LINE_MODE_SPECS[leg.mode].shortLabel} •{' '}
                                  {leg.stopsCount} parada(s) • ~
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
