import { CheckCircle2, Compass, Trophy, X, Zap } from 'lucide-react';
import type { CityPole, CityPreset, GameDifficultyMode } from '../../../shared/types';
import type { Language } from '../../utils/i18n';
import {
  CITY_EVENT_CATALOG,
  type CityEvent,
  type CityEventType,
  type CityGoal,
} from '../../utils/eventsAndGoals';

export type CityHubTab = 'profile' | 'poles' | 'goals' | 'events';

interface CityHubModalProps {
  lang?: Language;
  city: CityPreset;
  activeTab: CityHubTab;
  onTabChange: (tab: CityHubTab) => void;
  goals: CityGoal[];
  satisfactionPct: number;
  difficultyMode: GameDifficultyMode;
  onChangeDifficultyMode: (mode: GameDifficultyMode) => void;
  activeEvent: CityEvent | null;
  onToggleEvent: (ev: CityEvent | null) => void;
  onFocusPole: (pole: CityPole) => void;
  onClose: () => void;
}

export default function CityHubModal({
  lang = 'pt',
  city,
  activeTab,
  onTabChange,
  goals,
  satisfactionPct,
  difficultyMode,
  onChangeDifficultyMode,
  activeEvent,
  onToggleEvent,
  onFocusPole,
  onClose,
}: CityHubModalProps) {
  const completedCount = goals.filter((g) => g.completed).length;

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
            {lang === 'en' ? 'Urban Profile' : 'Perfil Urbano'}
          </button>
          <button
            className={`dossier-tab ${activeTab === 'poles' ? 'active' : ''}`}
            onClick={() => onTabChange('poles')}
          >
            {lang === 'en' ? 'Hubs' : 'Polos'} ({city.poles.length})
          </button>
          <button
            className={`dossier-tab ${activeTab === 'goals' ? 'active' : ''}`}
            onClick={() => onTabChange('goals')}
          >
            <Trophy size={12} className="inline-icon" />{' '}
            {lang === 'en' ? 'Goals' : 'Metas'} ({completedCount}/{goals.length})
          </button>
          <button
            className={`dossier-tab ${activeTab === 'events' ? 'active' : ''}`}
            onClick={() => onTabChange('events')}
          >
            <Zap size={12} className="inline-icon" />{' '}
            {lang === 'en' ? 'Events' : 'Eventos'}
            {activeEvent ? (lang === 'en' ? ' (Active)' : ' (Ativo)') : ''}
          </button>
        </div>

        {activeTab === 'profile' && (
          <div className="dossier-profile">
            <div className="dossier-stats-row">
              <div className="dossier-stat-box">
                <span className="stat-label">Satisfação Popular</span>
                <strong>
                  {satisfactionPct}%{' '}
                  {satisfactionPct >= 75
                    ? '(Ótima — subsídio ativo)'
                    : satisfactionPct >= 55
                      ? '(Regular)'
                      : '(Crítica)'}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">Frota Estimada</span>
                <strong>{city.profile.carsFleet}</strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">Topografia</span>
                <strong>{city.profile.topography}</strong>
              </div>
            </div>

            <div className="modal-split-box">
              <div className="modal-split-head">
                <span>Divisão Modal Atual</span>
                <span className="muted">
                  Carro {city.profile.modalSplitCarPct}% • Transporte Público{' '}
                  {city.profile.modalSplitTransitPct}%
                </span>
              </div>
              <div className="modal-split-bar">
                <div
                  className="split-car"
                  style={{ width: `${city.profile.modalSplitCarPct}%` }}
                />
                <div
                  className="split-transit"
                  style={{ width: `${city.profile.modalSplitTransitPct}%` }}
                />
              </div>
            </div>

            <div className="challenges-box">
              <div className="panel-title">Principais Desafios</div>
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
                    ~{pole.dailyTripsGenerated.toLocaleString('pt-BR')} viagens/dia
                  </span>
                  <span className="pole-cta">Focar no mapa →</span>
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
            <div className="segmented" style={{ marginBottom: 6 }}>
              <button
                className={difficultyMode === 'realistic' ? 'active' : ''}
                onClick={() => onChangeDifficultyMode('realistic')}
              >
                Modo Realista (Crises & Clima)
              </button>
              <button
                className={difficultyMode === 'relaxed' ? 'active' : ''}
                onClick={() => onChangeDifficultyMode('relaxed')}
              >
                Modo Livre / Relaxado
              </button>
            </div>
            <p className="muted">
              {difficultyMode === 'realistic'
                ? 'Crises, clima e picos surpresa ocorrem automaticamente e exigem resposta rápida.'
                : 'Crises automáticas desativadas. Você pode ativar eventos manualmente abaixo:'}
            </p>
            <div className="events-list">
              {(Object.keys(CITY_EVENT_CATALOG) as CityEventType[]).map((evKey) => {
                const ev = CITY_EVENT_CATALOG[evKey];
                const isActive = activeEvent?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    className={`pole-card ${isActive ? 'event-selected' : ''}`}
                    onClick={() => onToggleEvent(isActive ? null : ev)}
                  >
                    <div className="pole-card-head">
                      <strong>{ev.title}</strong>
                      <span className="pole-cat">
                        {isActive ? 'ATIVO' : 'ATIVAR'}
                      </span>
                    </div>
                    <p className="pole-desc">{ev.description}</p>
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
                  Encerrar Evento Atual
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
