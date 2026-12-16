import { useMemo } from 'react';
import { BarChart3, Landmark, TrendingUp, Wallet, X } from 'lucide-react';
import {
  INTERCITY_TIER_SPECS,
  LINE_MODE_SPECS,
  getTotalFleetRenewalCostMillions,
  type BudgetMode,
  type IntercitySpeedTier,
  type LineMode,
  type LoanRecord,
  type Station,
  type TariffConfig,
  type TransitLine,
} from '../../../shared/types';
import { formatCurrencyMillions } from '../../utils/geo';
import { getModeLabel, type Language } from '../../utils/i18n';
import type { SimulationSnapshot } from '../../utils/simulation';

export type FinanceHubTab = 'overview' | 'performance';

export interface CashflowHistoryEntry {
  id: string;
  timeLabel: string;
  netMillions: number;
  revenueMillions: number;
  costMillions: number;
}

interface FinanceHubModalProps {
  lang?: Language;
  activeTab: FinanceHubTab;
  onTabChange: (tab: FinanceHubTab) => void;
  budgetMillions: number;
  budgetMode: BudgetMode;
  onChangeBudgetMode: (mode: BudgetMode) => void;
  liveStats: SimulationSnapshot | null;
  lines: TransitLine[];
  stations: Station[];
  tariffConfig: TariffConfig;
  onChangeTariffConfig: (updater: (prev: TariffConfig) => TariffConfig) => void;
  loans: LoanRecord[];
  onTakeLoan: (principalMillions: number, interestRatePct: number, label: string) => void;
  onRepayLoan: (loanId: string) => void;
  onRenewFleet: () => void;
  cashflowHistory: CashflowHistoryEntry[];
  onApplyAndClose: () => void;
  onClose: () => void;
}

export default function FinanceHubModal({
  lang = 'pt',
  activeTab,
  onTabChange,
  budgetMillions,
  budgetMode,
  onChangeBudgetMode,
  liveStats,
  lines,
  stations,
  tariffConfig,
  onChangeTariffConfig,
  loans,
  onTakeLoan,
  onRepayLoan,
  onRenewFleet,
  cashflowHistory,
  onApplyAndClose,
  onClose,
}: FinanceHubModalProps) {
  const isEn = lang === 'en';

  const performanceData = useMemo(() => {
    const grossInflow =
      (liveStats?.economy.revenuePerCycleMillions ?? 0) +
      (liveStats?.economy.subsidyPerCycleMillions ?? 0);
    const totalOutflow =
      (liveStats?.economy.operatingCostPerCycleMillions ?? 0) +
      (liveStats?.economy.maintenancePerCycleMillions ?? 0);
    const netCycle = liveStats?.economy.netPerCycleMillions ?? 0;

    const operatingMarginPct =
      grossInflow > 0 ? Math.round(((grossInflow - totalOutflow) / grossInflow) * 100) : 0;

    const totalInvestedMillions = Number(
      (
        stations.reduce((acc, s) => acc + (s.buildCostMillions ?? 18), 0) +
        lines.reduce(
          (acc, l) =>
            acc +
            (l.segments.length > 0 ? LINE_MODE_SPECS[l.mode].implementationCostMillions : 0) +
            l.segments.reduce((sAcc, seg) => sAcc + seg.costMillions, 0),
          0
        )
      ).toFixed(1)
    );

    const estimatedPaybackCycles =
      netCycle > 0.05 && totalInvestedMillions > 0
        ? Math.ceil(totalInvestedMillions / netCycle)
        : null;

    const totalDailyRiders = liveStats?.economy.totalDailyRiders ?? 0;
    const revPerThousandRiders =
      totalDailyRiders > 0 ? Number(((grossInflow / totalDailyRiders) * 1000).toFixed(3)) : 0;
    const costPerThousandRiders =
      totalDailyRiders > 0 ? Number(((totalOutflow / totalDailyRiders) * 1000).toFixed(3)) : 0;

    const lineRows = lines
      .filter((l) => l.segments.length > 0)
      .map((line) => {
        const st = liveStats?.lineStats[line.id];
        const rev = st?.revenuePerCycleMillions ?? 0;
        const cost = st?.operatingCostPerCycleMillions ?? 0;
        const net = Number((rev - cost).toFixed(2));
        return {
          line,
          dailyRiders: st?.dailyRiders ?? 0,
          occupancyPct: st?.occupancyPct ?? 0,
          revenue: rev,
          cost,
          net,
        };
      })
      .sort((a, b) => b.net - a.net);

    const chronologicalHistory = [...cashflowHistory].reverse();

    return {
      grossInflow,
      totalOutflow,
      operatingMarginPct,
      totalInvestedMillions,
      estimatedPaybackCycles,
      revPerThousandRiders,
      costPerThousandRiders,
      lineRows,
      chronologicalHistory,
    };
  }, [liveStats, stations, lines, cashflowHistory]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              <Wallet size={16} className="inline-icon" />{' '}
              {isEn ? 'Finance & Tariff Center' : 'Central Financeira & Tarifas'}
            </h2>
            <span className="muted">
              {isEn
                ? 'Manage fares, free transfers, loans, and track financial performance.'
                : 'Gerencie tarifas, integrações gratuitas, empréstimos e acompanhe a performance financeira.'}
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
            <Wallet size={12} className="inline-icon" />{' '}
            {isEn ? 'Cashflow, Fares & Loans' : 'Caixa, Tarifas & Empréstimos'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'performance' ? 'active' : ''}`}
            onClick={() => onTabChange('performance')}
          >
            <TrendingUp size={12} className="inline-icon" />{' '}
            {isEn ? 'Performance & Tracking' : 'Performance & Acompanhamento'}
          </button>
        </div>

        {activeTab === 'overview' && (
          <>
            <div className="mode-toggle" style={{ marginBottom: 4 }}>
              <button
                type="button"
                className={`mode-btn ${budgetMode === 'realistic' ? 'active' : ''}`}
                onClick={() => onChangeBudgetMode('realistic')}
              >
                {isEn ? 'Realistic Budget' : 'Orçamento Realista'}
              </button>
              <button
                type="button"
                className={`mode-btn ${budgetMode === 'creative' ? 'active' : ''}`}
                onClick={() => onChangeBudgetMode('creative')}
              >
                {isEn ? 'Creative Mode (Unlimited Debt)' : 'Modo Criativo (Sem Limites)'}
              </button>
            </div>

            <div className="finance-kpis">
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {budgetMode === 'creative'
                    ? isEn
                      ? 'Network Build Cost'
                      : 'Custo da Malha'
                    : isEn
                      ? 'Current Budget'
                      : 'Orçamento Atual'}
                </span>
                <strong
                  className={
                    budgetMode === 'creative'
                      ? 'accent'
                      : budgetMillions < 0
                        ? 'amber'
                        : 'accent'
                  }
                >
                  {budgetMode === 'creative'
                    ? formatCurrencyMillions(performanceData.totalInvestedMillions)
                    : formatCurrencyMillions(budgetMillions)}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">{isEn ? 'Revenue / Cycle' : 'Receita / Ciclo'}</span>
                <strong className="accent">
                  +{formatCurrencyMillions(liveStats?.economy.revenuePerCycleMillions ?? 0)}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Municipal Subsidy' : 'Subsídio Municipal'}
                </span>
                <strong className="accent">
                  +{formatCurrencyMillions(liveStats?.economy.subsidyPerCycleMillions ?? 0)}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Fleet Cost / Cycle' : 'Custo Frota / Ciclo'}
                </span>
                <strong className="amber">
                  -{formatCurrencyMillions(liveStats?.economy.operatingCostPerCycleMillions ?? 0)}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Fleet Maintenance' : 'Manutenção Frota'}
                </span>
                <strong className="amber">
                  -{formatCurrencyMillions(liveStats?.economy.maintenancePerCycleMillions ?? 0)}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Net Balance / Cycle' : 'Saldo Líquido / Ciclo'}
                </span>
                <strong
                  className={
                    (liveStats?.economy.netPerCycleMillions ?? 0) >= 0 ? 'accent' : 'amber'
                  }
                >
                  {(liveStats?.economy.netPerCycleMillions ?? 0) >= 0 ? '+' : ''}
                  {formatCurrencyMillions(liveStats?.economy.netPerCycleMillions ?? 0)}
                </strong>
              </div>
            </div>

            {liveStats && liveStats.economy.totalDailyRiders > 0 && (
              <div className="finance-mode-breakdown">
                {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((m) => {
                  const netMode =
                    liveStats.economy.revenueByModeMillions[m] -
                    liveStats.economy.operatingCostByModeMillions[m];
                  return (
                    <div key={m} className="finance-mode-chip">
                      <span>{getModeLabel(lang, m)}</span>
                      <strong className={netMode >= 0 ? 'accent' : 'amber'}>
                        {netMode >= 0 ? '+' : ''}{formatCurrencyMillions(netMode)}
                      </strong>
                    </div>
                  );
                })}
              </div>
            )}

            {cashflowHistory.length > 0 && (
              <div className="finance-section">
                <div className="panel-title">
                  {isEn ? 'Recent Cashflow Cycles' : 'Últimos Ciclos (Extrato)'}
                </div>
                <div className="express-stop-grid">
                  {cashflowHistory.map((item) => (
                    <span
                      key={item.id}
                      className={`express-stop-chip ${item.netMillions >= 0 ? 'is-express' : ''}`}
                      title={`+${item.revenueMillions} mi / -${item.costMillions} mi`}
                    >
                      {item.timeLabel}: {item.netMillions >= 0 ? '+' : ''}
                      {formatCurrencyMillions(item.netMillions)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="finance-section">
              <div className="panel-title">{isEn ? 'Fare Policy' : 'Modelo Tarifário'}</div>
              <div className="mode-toggle">
                <button
                  type="button"
                  className={`mode-btn ${tariffConfig.pricingMode === 'unified' ? 'active' : ''}`}
                  onClick={() =>
                    onChangeTariffConfig((prev) => ({ ...prev, pricingMode: 'unified' }))
                  }
                >
                  {isEn ? 'Unified Fare' : 'Tarifa Única'}
                </button>
                <button
                  type="button"
                  className={`mode-btn ${tariffConfig.pricingMode === 'per_mode' ? 'active' : ''}`}
                  onClick={() =>
                    onChangeTariffConfig((prev) => ({ ...prev, pricingMode: 'per_mode' }))
                  }
                >
                  {isEn ? 'Per Mode Fare' : 'Tarifa por Modal'}
                </button>
              </div>

              {tariffConfig.pricingMode === 'unified' ? (
                <label className="form-label">
                  {isEn
                    ? 'Single fare for all modes (R$)'
                    : 'Valor único para todos os sistemas (R$)'}
                  <input
                    type="number"
                    className="text-input"
                    min={1}
                    max={20}
                    step={0.1}
                    value={tariffConfig.unifiedFareBrl}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value) || 1);
                      onChangeTariffConfig((prev) => ({ ...prev, unifiedFareBrl: val }));
                    }}
                  />
                </label>
              ) : (
                <div className="fare-mode-grid">
                  {(Object.keys(LINE_MODE_SPECS) as LineMode[])
                    .filter((m) => m !== 'intercity')
                    .map((modeKey) => (
                      <label key={modeKey} className="form-label">
                        {getModeLabel(lang, modeKey)} (R$)
                        <input
                          type="number"
                          className="text-input"
                          min={1}
                          max={20}
                          step={0.1}
                          value={tariffConfig.faresByModeBrl[modeKey]}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            onChangeTariffConfig((prev) => ({
                              ...prev,
                              faresByModeBrl: { ...prev.faresByModeBrl, [modeKey]: val },
                            }));
                          }}
                        />
                      </label>
                    ))}
                </div>
              )}
            </div>

            <div className="finance-section">
              <div className="panel-header-row">
                <span className="panel-title">
                  {isEn
                    ? 'Intercity Fares (Base + R$/km)'
                    : 'Tarifas Intermunicipais (Base + R$/km)'}
                </span>
                <label className="toggle-inline">
                  <input
                    type="checkbox"
                    checked={tariffConfig.intercityUrbanIntegration}
                    onChange={(e) =>
                      onChangeTariffConfig((prev) => ({
                        ...prev,
                        intercityUrbanIntegration: e.target.checked,
                      }))
                    }
                  />
                  <span>{isEn ? 'Integrate with urban network' : 'Integrar com rede urbana'}</span>
                </label>
              </div>
              <div className="intercity-fare-grid">
                {(Object.keys(INTERCITY_TIER_SPECS) as IntercitySpeedTier[]).map((tierKey) => {
                  const spec = INTERCITY_TIER_SPECS[tierKey];
                  const rule = tariffConfig.intercityFares?.[tierKey] ?? {
                    baseBrl: spec.defaultBaseFareBrl,
                    perKmBrl: spec.defaultPerKmBrl,
                  };
                  return (
                    <div key={tierKey} className="intercity-fare-card">
                      <strong>{spec.label}</strong>
                      <div className="form-row">
                        <label className="form-label flex-1">
                          Base (R$)
                          <input
                            type="number"
                            className="text-input"
                            min={5}
                            max={200}
                            step={1}
                            value={rule.baseBrl}
                            onChange={(e) => {
                              const val = Math.max(1, Number(e.target.value) || 1);
                              onChangeTariffConfig((prev) => ({
                                ...prev,
                                intercityFares: {
                                  ...prev.intercityFares,
                                  [tierKey]: { ...rule, baseBrl: val },
                                },
                              }));
                            }}
                          />
                        </label>
                        <label className="form-label flex-1">
                          {isEn ? 'Per km (R$)' : 'Por km (R$)'}
                          <input
                            type="number"
                            className="text-input"
                            min={0.1}
                            max={5}
                            step={0.05}
                            value={rule.perKmBrl}
                            onChange={(e) => {
                              const val = Math.max(0.05, Number(e.target.value) || 0.1);
                              onChangeTariffConfig((prev) => ({
                                ...prev,
                                intercityFares: {
                                  ...prev.intercityFares,
                                  [tierKey]: { ...rule, perKmBrl: val },
                                },
                              }));
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="finance-section">
              <div className="panel-header-row">
                <span className="panel-title">
                  {isEn ? 'Transfer Rules' : 'Regras de Integração'}
                </span>
                <label className="toggle-inline">
                  <input
                    type="checkbox"
                    checked={tariffConfig.integrationEnabled}
                    onChange={(e) =>
                      onChangeTariffConfig((prev) => ({
                        ...prev,
                        integrationEnabled: e.target.checked,
                      }))
                    }
                  />
                  <span>{isEn ? 'Allow free transfers' : 'Aceitar integrações gratuitas'}</span>
                </label>
              </div>

              {tariffConfig.integrationEnabled ? (
                <div className="integration-rules-grid">
                  <label className="form-label">
                    {isEn ? 'Free transfer window' : 'Tempo de integração gratuita'}
                    <select
                      className="text-input"
                      value={tariffConfig.integrationWindowMinutes}
                      onChange={(e) =>
                        onChangeTariffConfig((prev) => ({
                          ...prev,
                          integrationWindowMinutes: Number(e.target.value),
                        }))
                      }
                    >
                      <option value={60}>60 min (1h)</option>
                      <option value={90}>90 min (1h30)</option>
                      <option value={120}>120 min (2h)</option>
                      <option value={180}>180 min (3h)</option>
                    </select>
                  </label>

                  <label className="form-label">
                    {isEn ? 'Max transfers per trip' : 'Integrações por viagem'}
                    <select
                      className="text-input"
                      value={tariffConfig.maxFreeIntegrations}
                      onChange={(e) =>
                        onChangeTariffConfig((prev) => ({
                          ...prev,
                          maxFreeIntegrations: Number(e.target.value),
                        }))
                      }
                    >
                      <option value={1}>{isEn ? 'Up to 1 free' : 'Até 1 gratuita'}</option>
                      <option value={2}>{isEn ? 'Up to 2 free' : 'Até 2 gratuitas'}</option>
                      <option value={3}>{isEn ? 'Up to 3 free' : 'Até 3 gratuitas'}</option>
                      <option value={0}>{isEn ? 'Unlimited in window' : 'Ilimitadas no tempo'}</option>
                    </select>
                  </label>
                </div>
              ) : (
                <p className="muted">
                  {isEn
                    ? 'Transfers disabled: riders pay a new fare on each line change.'
                    : 'Integração desativada: passageiros pagam nova tarifa a cada troca de linha.'}
                </p>
              )}
            </div>

            <div className="finance-section">
              <div className="panel-header-row">
                <span className="panel-title">
                  <Landmark size={13} className="inline-icon" />{' '}
                  {isEn ? 'Loans & Fleet Renewal' : 'Empréstimos & Renovação de Frota'}
                </span>
                <button className="btn btn-xs btn-ghost" onClick={onRenewFleet}>
                  {isEn ? 'Renew Fleet' : 'Renovar Frota'} (
                  {formatCurrencyMillions(getTotalFleetRenewalCostMillions(lines))})
                </button>
              </div>
              <div className="loan-grid">
                <div className="loan-card">
                  <strong>{isEn ? 'Basic Credit' : 'Linha de Crédito Básica'}</strong>
                  <span className="muted">R$ 100 mi • {isEn ? '6% interest' : 'Juros 6%'}</span>
                  <button
                    className="btn btn-xs btn-primary"
                    onClick={() => onTakeLoan(100, 6, isEn ? 'Basic Credit' : 'Crédito Básico')}
                  >
                    {isEn ? 'Borrow R$ 100M' : 'Solicitar R$ 100 mi'}
                  </button>
                </div>
                <div className="loan-card">
                  <strong>{isEn ? 'Metro Fund' : 'Fundo Metroviário'}</strong>
                  <span className="muted">R$ 300 mi • {isEn ? '8% interest' : 'Juros 8%'}</span>
                  <button
                    className="btn btn-xs btn-primary"
                    onClick={() => onTakeLoan(300, 8, isEn ? 'Metro Fund' : 'Fundo Metroviário')}
                  >
                    {isEn ? 'Borrow R$ 300M' : 'Solicitar R$ 300 mi'}
                  </button>
                </div>
                <div className="loan-card">
                  <strong>{isEn ? 'Mobility Bond' : 'PAC Mobilidade'}</strong>
                  <span className="muted">R$ 600 mi • {isEn ? '10% interest' : 'Juros 10%'}</span>
                  <button
                    className="btn btn-xs btn-primary"
                    onClick={() => onTakeLoan(600, 10, isEn ? 'Mobility Bond' : 'PAC Mobilidade')}
                  >
                    {isEn ? 'Borrow R$ 600M' : 'Solicitar R$ 600 mi'}
                  </button>
                </div>
              </div>
              {loans.length > 0 && (
                <div className="express-stop-grid" style={{ marginTop: 8 }}>
                  {loans.map((loan) => (
                    <button
                      key={loan.id}
                      className="btn btn-xs btn-ghost"
                      onClick={() => onRepayLoan(loan.id)}
                    >
                      {loan.label}: {isEn ? 'rem.' : 'resta'} R$ {loan.remainingMillions.toFixed(1)} mi (
                      {isEn ? 'Pay off' : 'Quitar'})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'performance' && (
          <>
            <div className="finance-kpis">
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Operating Margin' : 'Margem Operacional'}
                </span>
                <strong
                  className={performanceData.operatingMarginPct >= 0 ? 'accent' : 'amber'}
                >
                  {performanceData.operatingMarginPct}%
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Capital Invested' : 'Capital Investido'}
                </span>
                <strong>{formatCurrencyMillions(performanceData.totalInvestedMillions)}</strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Estimated Payback' : 'Payback Estimado'}
                </span>
                <strong className="accent">
                  {performanceData.estimatedPaybackCycles !== null
                    ? `${performanceData.estimatedPaybackCycles} ${isEn ? 'cycles' : 'ciclos'}`
                    : isEn
                      ? 'N/A (deficit)'
                      : 'N/D (déficit)'}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">
                  {isEn ? 'Rev / Cost per 1k pax' : 'Rec / Custo p/ 1 mil pax'}
                </span>
                <strong>
                  +{performanceData.revPerThousandRiders.toFixed(2)} / -
                  {performanceData.costPerThousandRiders.toFixed(2)} mi
                </strong>
              </div>
            </div>

            <div className="finance-section">
              <div className="panel-title">
                <BarChart3 size={13} className="inline-icon" />{' '}
                {isEn
                  ? 'Cycle Cashflow Evolution (Revenue vs. Cost)'
                  : 'Evolução por Ciclo (Receita vs. Custo)'}
              </div>
              {performanceData.chronologicalHistory.length === 0 ? (
                <p className="muted">
                  {isEn
                    ? 'Run the simulation for at least 1 cycle (12s) to track cashflow history.'
                    : 'Deixe a simulação rodar por pelo menos 1 ciclo (12s) para acompanhar a evolução.'}
                </p>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${performanceData.chronologicalHistory.length}, 1fr)`,
                    gap: 8,
                    alignItems: 'end',
                    height: 110,
                    padding: '10px 8px 4px',
                    borderRadius: 10,
                    background: 'rgba(15, 23, 42, 0.55)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                  }}
                >
                  {(() => {
                    const maxVal = Math.max(
                      1,
                      ...performanceData.chronologicalHistory.flatMap((c) => [
                        c.revenueMillions,
                        c.costMillions,
                      ])
                    );
                    return performanceData.chronologicalHistory.map((item) => {
                      const revH = Math.max(6, Math.round((item.revenueMillions / maxVal) * 72));
                      const costH = Math.max(6, Math.round((item.costMillions / maxVal) * 72));
                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 4,
                          }}
                          title={`${item.timeLabel}: +${item.revenueMillions} mi / -${item.costMillions} mi`}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 74 }}>
                            <div
                              style={{
                                width: 10,
                                height: revH,
                                borderRadius: 3,
                                background: '#34d399',
                              }}
                            />
                            <div
                              style={{
                                width: 10,
                                height: costH,
                                borderRadius: 3,
                                background: '#f59e0b',
                              }}
                            />
                          </div>
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>{item.timeLabel}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>

            <div className="finance-section">
              <div className="panel-title">
                {isEn
                  ? 'Financial Performance by Line (Profit / Deficit)'
                  : 'Ranking Financeiro por Linha (Lucro / Déficit)'}
              </div>
              {performanceData.lineRows.length === 0 ? (
                <p className="muted">
                  {isEn
                    ? 'Build and connect at least one line to inspect line-level ROI.'
                    : 'Conecte pelo menos uma linha para acompanhar o resultado por linha.'}
                </p>
              ) : (
                <div className="poles-list" style={{ maxHeight: 240 }}>
                  {performanceData.lineRows.map((row) => (
                    <div key={row.line.id} className="pole-card" style={{ cursor: 'default' }}>
                      <div className="pole-card-head">
                        <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            className="line-swatch"
                            style={{ backgroundColor: row.line.color }}
                          />
                          {row.line.code} — {row.line.name}
                        </strong>
                        <span className={row.net >= 0 ? 'accent' : 'amber'}>
                          {row.net >= 0 ? '+' : ''}{formatCurrencyMillions(row.net)}/
                          {isEn ? 'cycle' : 'ciclo'}
                        </span>
                      </div>
                      <div className="pole-meta">
                        <span>
                          {getModeLabel(lang, row.line.mode)} •{' '}
                          {row.dailyRiders.toLocaleString('pt-BR')} pax/{isEn ? 'day' : 'dia'} •{' '}
                          {row.occupancyPct}% {isEn ? 'load' : 'lotação'}
                        </span>
                        <span className="muted">
                          +{row.revenue.toFixed(2)} / -{row.cost.toFixed(2)} mi
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onApplyAndClose}>
            {isEn ? 'Apply Financial Rules' : 'Aplicar Regras Financeiras'}
          </button>
        </div>
      </div>
    </div>
  );
}
