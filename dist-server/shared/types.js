export const DEFAULT_TARIFF_CONFIG = {
    pricingMode: 'unified',
    unifiedFareBrl: 5.0,
    faresByModeBrl: {
        metro: 5.2,
        vlt: 4.8,
        bus: 4.4,
        cable_car: 3.8,
    },
    integrationEnabled: true,
    integrationWindowMinutes: 120,
    maxFreeIntegrations: 2,
};
export const LINE_MODE_SPECS = {
    metro: {
        id: 'metro',
        label: 'Metrô Pesado',
        shortLabel: 'Metrô',
        defaultPrefix: 'L',
        trainCapacity: 1200,
        costMultiplier: 1.0,
        operatingCostPerVehicleMillions: 1.4,
        allowedElevations: ['underground', 'elevated', 'street'],
        description: 'Alta capacidade e velocidade para eixos estruturais.',
    },
    vlt: {
        id: 'vlt',
        label: 'VLT (Veículo Leve)',
        shortLabel: 'VLT',
        defaultPrefix: 'V',
        trainCapacity: 420,
        costMultiplier: 0.65,
        operatingCostPerVehicleMillions: 0.65,
        allowedElevations: ['street', 'elevated', 'underground'],
        description: 'Trilhos urbanos ágeis integrados à cidade.',
    },
    bus: {
        id: 'bus',
        label: 'Ônibus / BRT',
        shortLabel: 'Ônibus',
        defaultPrefix: 'B',
        trainCapacity: 160,
        costMultiplier: 0.28,
        operatingCostPerVehicleMillions: 0.25,
        allowedElevations: ['street', 'elevated'],
        description: 'Baixo custo e alta capilaridade para alimentar terminais.',
    },
    cable_car: {
        id: 'cable_car',
        label: 'Teleférico Urbano',
        shortLabel: 'Teleférico',
        defaultPrefix: 'T',
        trainCapacity: 110,
        costMultiplier: 0.45,
        operatingCostPerVehicleMillions: 0.35,
        allowedElevations: ['aerial'],
        description: 'Cabo aéreo ideal para morros, rios e vãos sem trânsito.',
    },
};
export const ELEVATION_SPECS = {
    underground: {
        id: 'underground',
        label: 'Subterrâneo',
        shortLabel: 'Subterrâneo',
        costPerKmMillions: 180,
        maxSpeedKmh: 82,
        description: 'Túnel escavado (tatuzão). Maior velocidade e zero conflito viário, custo elevado.',
    },
    street: {
        id: 'street',
        label: 'Nível da Rua',
        shortLabel: 'Superfície',
        costPerKmMillions: 45,
        maxSpeedKmh: 42,
        description: 'Via em superfície ou corredor exclusivo. Ideal para VLT e Ônibus/BRT.',
    },
    elevated: {
        id: 'elevated',
        label: 'Elevado',
        shortLabel: 'Elevado',
        costPerKmMillions: 95,
        maxSpeedKmh: 68,
        description: 'Viaduto elevado. Boa velocidade sem interferência de cruzamentos.',
    },
    aerial: {
        id: 'aerial',
        label: 'Cabo Aéreo',
        shortLabel: 'Aéreo',
        costPerKmMillions: 52,
        maxSpeedKmh: 34,
        description: 'Cabos suspensos com torres. Supera morros, rios e áreas densas.',
    },
};
export const LINE_COLORS = [
    '#2563eb', // Azul
    '#dc2626', // Vermelho
    '#16a34a', // Verde
    '#eab308', // Amarelo
    '#9333ea', // Lilás
    '#ea580c', // Laranja
    '#0891b2', // Ciano
    '#db2777', // Rosa
];
