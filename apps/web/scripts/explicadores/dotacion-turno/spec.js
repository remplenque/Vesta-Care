// "un turno de noche en una residencia de 60 personas, visto como una línea"
// Skill "factory". Una ficha = una tarea junto a la cama: una alerta o llamado que pide ir a la pieza,
// o un cambio de posición programado. Las cuidadoras son las "máquinas" de la estación que importa.
// Supuestos de ejemplo (no son datos medidos; se ajustan en el inspector de la página):
//   60 personas, turno 22:00–08:00 (10 h). Llamados y alertas que piden ir a la pieza: ~4 por hora
//   (0,07 por persona y hora). Cambios de posición: 15 personas postradas cada 3 h = 5 por hora. Total 9 por hora.
//   Cada tarea ocupa a una cuidadora ~14 min: 2 caminar + 10 atender + 2 registrar en el teléfono (cv 0,5).
//   Dotación de partida: 2 cuidadoras + 1 TENS que mira el panel y asigna (30 s por tarea).
// La regla de dimensionamiento de la página: cuidadoras = CEIL(9/h × 840 s / (3600 × 0,85)) = 3.
FactorySkill.define({
  id: 'dotacion-turno',
  prompt: 'un turno de noche en una residencia de 60 personas, visto como una línea',
  title: 'La noche, como una línea',
  fig: 'Fig 7',
  kicker: 'simulación de eventos discretos',
  sign: 'Residencia',
  signSub: 'Turno de noche · 60 personas',
  product: { name: 'tarea', unit: 'tareas', perToken: 1 },
  demand: { perHour: 9 },
  calendar: { shifts: 1, hoursPerShift: 10, startHour: 22 },
  sizing: { targetUtil: 0.85 },
  release: 'takt',
  seed: 7,
  stations: [
    { id: 'ingesta', name: 'Ingesta y reglas (Vesta)', machine: 'vision', ct: 3, cv: 0.3, buffer: 20, servers: 1, input: 'senal', stage: 'alerta', note: 'Latencia 4G ≈ 2 s + motor de reglas < 1 s. Los cambios de posición salen del plan del turno.' },
    { id: 'panel', name: 'TENS en el panel: asigna', machine: 'tester', ct: 30, cv: 0.4, buffer: 20, servers: 1, stage: 'asignada', note: 'Mira la alerta, la reconoce y avisa a una cuidadora: 30 s típico (supuesto).' },
    { id: 'pieza', name: 'Cuidadoras en la pieza', machine: 'bench', ct: 840, cv: 0.5, buffer: 40, servers: 2, reserve: 2, operators: 1, stage: 'atendida', note: '2 min caminar + 10 min atender + 2 min registrar ≈ 14 min por tarea (supuesto). Dotación de partida: 2.' },
    { id: 'cierre', name: 'Cierre y aviso a la familia', machine: 'cell', glow: '#7c6fae', ct: 2, cv: 0.2, buffer: 20, servers: 1, stage: 'cerrada', note: 'Se resuelve la alerta y, si la familia tiene consentimiento, recibe el aviso.' },
  ],
  stages: {
    senal: { shape: 'puck', color: '#b9b0d6' },
    alerta: { shape: 'puck', color: '#7c6fae' },
    asignada: { shape: 'puck', color: '#d9a35b' },
    atendida: { shape: 'puck', color: '#7fa393' },
    cerrada: { shape: 'puck', color: '#7fa393', scale: 0.9 },
  },
})
