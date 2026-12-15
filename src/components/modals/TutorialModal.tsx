import { useState } from 'react';
import { HelpCircle, MapPin, Route, Sliders, TrendingUp, X } from 'lucide-react';
import type { Language } from '../../utils/i18n';

interface TutorialModalProps {
  lang: Language;
  onClose: () => void;
}

const STEPS = {
  pt: [
    {
      icon: MapPin,
      title: '1. Crie Estações & Pontos',
      body: 'Use a ferramenta Criar (tecla 1), escolha o tipo de ponto (Ponto de Ônibus, Atracadouro, Estação, Regional ou Terminal Centralizador) e passe o mouse no mapa para analisar população, demanda e CO₂ antes de clicar.',
    },
    {
      icon: Route,
      title: '2. Trace Linhas & Curvas',
      body: 'Crie ou selecione uma linha e use Ligar (tecla 2). Para Ônibus, BRT, Trólebus e VLT, ative "Seguir Ruas (OSM)" para curvas automáticas — ou clique em pontos vazios do mapa entre duas estações para desenhar curvas manuais!',
    },
    {
      icon: Sliders,
      title: '3. Ajuste Frota, Tarifas & Horários',
      body: 'No painel Linhas (direita), regule trens/ônibus, vagões, Modo Expresso e Auto-Frota no Pico. No botão Financeiro, defina tarifas, integrações gratuitas, empréstimos e acompanhe o subsídio municipal.',
    },
    {
      icon: TrendingUp,
      title: '4. Vida no Mapa, Crises & PWA Offline',
      body: 'Ative o Heatmap de demanda no menu Mapa, acompanhe a Satisfação Popular e crises na aba Cidade, e use Ctrl+Z / Ctrl+Y com 100% de reembolso. Seu progresso é salvo automaticamente no navegador!',
    },
  ],
  en: [
    {
      icon: MapPin,
      title: '1. Place Stations & Stops',
      body: 'Use the Create tool (key 1), pick a stop type (Bus Stop, Ferry Pier, Station, Regional, or Hub Terminal), and hover over the map to preview population, demand, and CO₂ impact before building.',
    },
    {
      icon: Route,
      title: '2. Draw Lines & Curved Paths',
      body: 'Create or select a line and switch to Connect (key 2). For Bus, BRT, Trolleybus, and Light Rail, enable "Follow Streets (OSM)" for automatic street routing — or click empty map spots between two stations to add manual curve waypoints!',
    },
    {
      icon: Sliders,
      title: '3. Tune Fleet, Fares & Schedules',
      body: 'In the Lines panel (right), adjust vehicles, car composition, Express Mode, and Auto-Fleet on Peak. Open Finance to configure fares, free transfers, loans, and municipal subsidies.',
    },
    {
      icon: TrendingUp,
      title: '4. Map Life, Crises & Offline PWA',
      body: 'Toggle the Demand Heatmap in Map settings, monitor Public Satisfaction and dynamic crises in City, and use Ctrl+Z / Ctrl+Y with 100% refund. Your progress auto-saves in your browser!',
    },
  ],
} as const;

export default function TutorialModal({ lang, onClose }: TutorialModalProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const list = STEPS[lang];
  const current = list[stepIdx];
  const Icon = current.icon;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <HelpCircle size={16} className="inline-icon" />{' '}
            {lang === 'en' ? 'Quick Guide — MCS Metro' : 'Guia Rápido — MCS Metro'}
          </h2>
          <button className="btn-icon-only" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="dossier-stat-box" style={{ gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon size={18} className="accent" />
            <strong>{current.title}</strong>
          </div>
          <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
            {current.body}
          </p>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
          {list.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setStepIdx(idx)}
              style={{
                width: idx === stepIdx ? 22 : 8,
                height: 8,
                borderRadius: 999,
                border: 'none',
                cursor: 'pointer',
                background: idx === stepIdx ? '#38bdf8' : 'rgba(148, 163, 184, 0.35)',
                transition: 'all 0.2s ease',
              }}
              aria-label={`Step ${idx + 1}`}
            />
          ))}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>
            {lang === 'en' ? 'Skip tutorial' : 'Pular tutorial'}
          </button>
          <div className="inline-actions">
            {stepIdx > 0 && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setStepIdx((i) => i - 1)}
              >
                {lang === 'en' ? 'Back' : 'Voltar'}
              </button>
            )}
            {stepIdx < list.length - 1 ? (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setStepIdx((i) => i + 1)}
              >
                {lang === 'en' ? 'Next' : 'Próximo'}
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={onClose}>
                {lang === 'en' ? 'Start Playing!' : 'Começar a Jogar!'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
