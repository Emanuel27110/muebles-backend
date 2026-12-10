export const redondear = (n) => Math.round(n * 100) / 100;

// Pagos de una cuota.
// Las cuotas viejas (tildadas antes de que existieran los pagos parciales)
// cuentan como pagadas completas, en la fecha en que se tildaron.
export function pagosDe(cuota) {
  if (cuota.pagos && cuota.pagos.length > 0) return cuota.pagos;
  if (cuota.pagada) {
    return [
      {
        monto: cuota.monto,
        fecha: cuota.fechaPago || cuota.fechaVencimiento,
        heredado: true,
      },
    ];
  }
  return [];
}

export function pagadoDe(cuota) {
  return redondear(pagosDe(cuota).reduce((acc, p) => acc + p.monto, 0));
}

export function restanteDe(cuota) {
  return Math.max(0, redondear(cuota.monto - pagadoDe(cuota)));
}

export function estaSaldada(cuota) {
  return restanteDe(cuota) <= 0.005;
}

// Recalcula "pagada" y "fechaPago" a partir de los pagos guardados
export function recalcular(cuota) {
  const suma = redondear(cuota.pagos.reduce((acc, p) => acc + p.monto, 0));
  cuota.pagada = suma >= redondear(cuota.monto) - 0.005;
  if (cuota.pagada && cuota.pagos.length > 0) {
    cuota.fechaPago = cuota.pagos.reduce(
      (max, p) => (new Date(p.fecha) > new Date(max) ? p.fecha : max),
      cuota.pagos[0].fecha
    );
  } else {
    cuota.fechaPago = null;
  }
}

// Devuelve la venta lista para el frontend, con pagado / restante / saldada en cada cuota
export function decorarVenta(venta) {
  const v = typeof venta.toObject === "function" ? venta.toObject() : venta;
  v.cuotas = (v.cuotas || []).map((c) => {
    const pagos = pagosDe(c);
    const pagado = redondear(pagos.reduce((acc, p) => acc + p.monto, 0));
    const restante = Math.max(0, redondear(c.monto - pagado));
    return { ...c, pagos, pagado, restante, saldada: restante <= 0.005 };
  });
  return v;
}