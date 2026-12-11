// Cálculo de reservas. Cifras de referencia:
// - Agua: 4 L/persona/día (2 para beber + 2 para cocinar e higiene mínima). FEMA: ~3,8 L; OMS: 2–3 L solo bebida.
// - Energía: adulto 2.000 kcal/día, niño (<12) 1.400, mayor (65+) 1.800.
// - Mascotas: ~50 ml de agua por kg y día.
const CALC = {
  WATER_PER_PERSON: 4,
  KCAL: { adultos: 2000, ninos: 1400, mayores: 1800 },
  compute({ adultos = 0, ninos = 0, mayores = 0, mascotasKg = 0, dias = 3 }) {
    const personas = adultos + ninos + mayores;
    const aguaPersonas = personas * this.WATER_PER_PERSON * dias;
    const aguaMascotas = mascotasKg * 0.05 * dias;
    const kcal = (adultos * this.KCAL.adultos + ninos * this.KCAL.ninos + mayores * this.KCAL.mayores) * dias;
    return {
      personas,
      agua: Math.ceil(aguaPersonas + aguaMascotas),
      garrafas8: Math.ceil((aguaPersonas + aguaMascotas) / 8),
      kcal,
      latas: Math.ceil(kcal / 400),      // lata de legumbres/conserva ~400 kcal
      arrozKg: +(kcal * 0.4 / 3600).toFixed(1), // si el 40 % viene de arroz/pasta (~3.600 kcal/kg)
      pilas: Math.max(8, personas * 4),
    };
  },
};
