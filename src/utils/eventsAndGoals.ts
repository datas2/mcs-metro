import type { CityPreset, LineMode, Station, TransitLine } from '../../shared/types';
import type { Language } from './i18n';
import { hasPortOrAirportConnection } from './poiEngine';

export type CityEventType =
  | 'heavy_rain'
  | 'festival'
  | 'stadium_game'
  | 'holiday'
  | 'track_works'
  | 'power_outage';

export interface CityEvent {
  id: CityEventType;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  demandMultiplier: number;
  railBoostMultiplier: number;
  surfaceSpeedFactor: number;
  durationSec: number;
  severity?: 'info' | 'warning' | 'crisis';
  targetLat?: number;
  targetLng?: number;
  targetLabel?: string;
}

export function getLocalizedEventText(
  evt: Pick<CityEvent, 'title' | 'titleEn' | 'description' | 'descriptionEn'>,
  lang: Language
): { title: string; description: string } {
  return lang === 'en'
    ? { title: evt.titleEn, description: evt.descriptionEn }
    : { title: evt.title, description: evt.description };
}

export const CITY_EVENT_CATALOG: Record<CityEventType, CityEvent> = {
  heavy_rain: {
    id: 'heavy_rain',
    title: 'Chuva Forte',
    titleEn: 'Heavy Rain',
    description:
      'Trânsito lento nas ruas (-22% velocidade de ônibus) e +35% de demanda em metrô, VLT e monotrilho.',
    descriptionEn:
      'Slow street traffic (-22% bus speed) and +35% demand on metro, light rail, and monorail.',
    demandMultiplier: 1.18,
    railBoostMultiplier: 1.35,
    surfaceSpeedFactor: 0.78,
    durationSec: 45,
    severity: 'warning',
  },
  festival: {
    id: 'festival',
    title: 'Mega Show / Festival',
    titleEn: 'Mega Concert / Festival',
    description:
      'Grande concentração de público (+55% demanda nos eixos centrais e estações).',
    descriptionEn:
      'Large crowd surge (+55% demand along central corridors and stations).',
    demandMultiplier: 1.55,
    railBoostMultiplier: 1.45,
    surfaceSpeedFactor: 0.92,
    durationSec: 45,
    severity: 'info',
  },
  stadium_game: {
    id: 'stadium_game',
    title: 'Jogo no Estádio',
    titleEn: 'Stadium Match',
    description:
      'Pico concentrado de torcedores (+45% de demanda na rede e terminais).',
    descriptionEn:
      'Concentrated fan surge (+45% demand across the network and hubs).',
    demandMultiplier: 1.45,
    railBoostMultiplier: 1.35,
    surfaceSpeedFactor: 0.9,
    durationSec: 40,
    severity: 'info',
  },
  holiday: {
    id: 'holiday',
    title: 'Feriado na Cidade',
    titleEn: 'City Holiday',
    description:
      'Redução de 25% no fluxo pendular e maior movimento em parques, lazer e balsas.',
    descriptionEn:
      '25% drop in commuter flow and higher ridership at parks, leisure hubs, and ferries.',
    demandMultiplier: 0.78,
    railBoostMultiplier: 0.85,
    surfaceSpeedFactor: 1.08,
    durationSec: 45,
    severity: 'info',
  },
  track_works: {
    id: 'track_works',
    title: 'Obras na Via',
    titleEn: 'Road & Track Works',
    description:
      'Intervenção viária reduz velocidade em superfície (-25%) e aumenta manutenção temporária.',
    descriptionEn:
      'Roadwork reduces street-level speeds (-25%) and temporarily raises maintenance costs.',
    demandMultiplier: 1.05,
    railBoostMultiplier: 1.15,
    surfaceSpeedFactor: 0.75,
    durationSec: 38,
    severity: 'crisis',
  },
  power_outage: {
    id: 'power_outage',
    title: 'Pane Elétrica Local',
    titleEn: 'Local Power Outage',
    description:
      'Oscilação de energia reduz velocidade ferroviária/trólebus em 20% até estabilização.',
    descriptionEn:
      'Power grid fluctuation reduces rail and trolleybus speeds by 20% until stabilized.',
    demandMultiplier: 1.08,
    railBoostMultiplier: 0.88,
    surfaceSpeedFactor: 0.86,
    durationSec: 32,
    severity: 'crisis',
  },
};

export interface CityGoal {
  id: string;
  title: string;
  description: string;
  progressPct: number;
  currentText: string;
  completed: boolean;
}

export function evaluateCityGoals(params: {
  city: CityPreset;
  stations: Station[];
  lines: TransitLine[];
  carsRemovedPerDay: number;
  coveragePct: number;
  lang?: Language;
}): CityGoal[] {
  const { city, stations, lines, carsRemovedPerDay, coveragePct, lang = 'pt' } = params;
  const isEn = lang === 'en';

  const activeLines = lines.filter((l) => l.segments.length > 0);
  const activeModes = new Set<LineMode>(activeLines.map((l) => l.mode));

  const stationLineCounts = new Map<string, number>();
  for (const l of activeLines) {
    for (const sid of new Set(l.stationIds)) {
      stationLineCounts.set(sid, (stationLineCounts.get(sid) ?? 0) + 1);
    }
  }

  const hasIntegratedTerminal = stations.some(
    (s) => s.kind === 'terminal' && (stationLineCounts.get(s.id) ?? 0) >= 2
  );

  const hasAirportOrPort = stations.some(
    (s) =>
      (stationLineCounts.get(s.id) ?? 0) >= 1 &&
      hasPortOrAirportConnection(s, city) !== null
  );

  const carsTarget = 25_000;
  const covTarget = 25;

  return [
    {
      id: 'first-line',
      title: isEn ? 'First Operating Line' : 'Primeira Linha em Operação',
      description: isEn
        ? 'Connect at least 2 stops or stations in any transit mode.'
        : 'Conecte pelo menos 2 pontos em qualquer modal.',
      progressPct: activeLines.length >= 1 ? 100 : 0,
      currentText: isEn
        ? `${activeLines.length}/1 line`
        : `${activeLines.length}/1 linha`,
      completed: activeLines.length >= 1,
    },
    {
      id: 'multimodal-3',
      title: isEn ? 'Multimodal City' : 'Cidade Multimodal',
      description: isEn
        ? 'Operate 3 or more different transit modes simultaneously.'
        : 'Opere 3 ou mais modais diferentes simultaneamente.',
      progressPct: Math.min(100, Math.round((activeModes.size / 3) * 100)),
      currentText: isEn
        ? `${activeModes.size}/3 modes`
        : `${activeModes.size}/3 modais`,
      completed: activeModes.size >= 3,
    },
    {
      id: 'terminal-hub',
      title: isEn ? 'Hub Integrator' : 'Terminal Integrador',
      description: isEn
        ? 'Connect 2 or more lines into a Hub Terminal.'
        : 'Integre 2 ou mais linhas em um Terminal Centralizador.',
      progressPct: hasIntegratedTerminal ? 100 : 0,
      currentText: hasIntegratedTerminal
        ? isEn
          ? 'Integrated'
          : 'Integrado'
        : isEn
          ? 'Pending'
          : 'Pendente',
      completed: hasIntegratedTerminal,
    },
    {
      id: 'port-airport',
      title: isEn ? 'Port or Airport Link' : 'Conexão Porto ou Aeroporto',
      description: isEn
        ? 'Extend a transit line to a Port or Airport in the city.'
        : 'Leve uma linha até um Porto ou Aeroporto da cidade.',
      progressPct: hasAirportOrPort ? 100 : 0,
      currentText: hasAirportOrPort
        ? isEn
          ? 'Connected'
          : 'Conectado'
        : isEn
          ? 'Pending'
          : 'Pendente',
      completed: hasAirportOrPort,
    },
    {
      id: 'cars-25k',
      title: isEn ? 'Clearer Streets' : 'Ruas Mais Livres',
      description: isEn
        ? 'Remove at least 25,000 cars per day from the streets.'
        : 'Retire pelo menos 25.000 carros por dia das ruas.',
      progressPct: Math.min(100, Math.round((carsRemovedPerDay / carsTarget) * 100)),
      currentText: isEn
        ? `${carsRemovedPerDay.toLocaleString('en-US')} / 25,000`
        : `${carsRemovedPerDay.toLocaleString('pt-BR')} / 25.000`,
      completed: carsRemovedPerDay >= carsTarget,
    },
    {
      id: 'coverage-25',
      title: isEn ? 'Urban Coverage (25%)' : 'Cobertura Urbana (25%)',
      description: isEn
        ? 'Serve at least 25% of the city population.'
        : 'Atenda pelo menos 25% da população da cidade.',
      progressPct: Math.min(100, Math.round((coveragePct / covTarget) * 100)),
      currentText: `${coveragePct}% / ${covTarget}%`,
      completed: coveragePct >= covTarget,
    },
  ];
}
