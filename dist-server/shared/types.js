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
        description: 'Via em superfície integrada à malha urbana. Ideal para VLT e baixo custo.',
    },
    elevated: {
        id: 'elevated',
        label: 'Elevado',
        shortLabel: 'Elevado',
        costPerKmMillions: 95,
        maxSpeedKmh: 68,
        description: 'Viaduto ferroviário elevado. Boa velocidade sem interferência de cruzamentos.',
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
