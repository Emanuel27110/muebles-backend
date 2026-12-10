import express from "express";
import Venta from "../models/Venta.js";
import { pagosDe, redondear } from "../utils/cuotas.js";

const router = express.Router();

const VENDEDORES = ["Maxi", "Claudia"];

function mesesVacios() {
  return Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    invertido: 0,
    cobrado: 0,
  }));
}

// Caja dividida por vendedor
// invertido = costo de las ventas (por fecha de inicio de la venta)
// cobrado   = suma de los pagos recibidos (cada pago en la fecha en que se hizo)
// Opcional: /api/caja?anio=2026  (año para el gráfico mensual)
router.get("/", async (req, res) => {
  try {
    const anio = Number(req.query.anio) || new Date().getFullYear();
    const ventas = await Venta.find();

    const totales = {};
    const mensual = {};
    const anualMap = {};

    for (const v of VENDEDORES) {
      totales[v] = { invertido: 0, cobrado: 0 };
      mensual[v] = mesesVacios();
      anualMap[v] = {};
    }

    for (const venta of ventas) {
      const v = venta.vendedor;
      if (!totales[v]) continue;

      // Invertido
      const fInicio = new Date(venta.fechaInicio);
      const aInicio = fInicio.getFullYear();
      const mInicio = fInicio.getMonth();

      totales[v].invertido += venta.costo;
      if (!anualMap[v][aInicio]) anualMap[v][aInicio] = { invertido: 0, cobrado: 0 };
      anualMap[v][aInicio].invertido += venta.costo;
      if (aInicio === anio) mensual[v][mInicio].invertido += venta.costo;

      // Cobrado (cada pago, en su fecha)
      for (const c of venta.cuotas) {
        for (const p of pagosDe(c)) {
          const fPago = new Date(p.fecha);
          const aPago = fPago.getFullYear();
          const mPago = fPago.getMonth();

          totales[v].cobrado += p.monto;
          if (!anualMap[v][aPago]) anualMap[v][aPago] = { invertido: 0, cobrado: 0 };
          anualMap[v][aPago].cobrado += p.monto;
          if (aPago === anio) mensual[v][mPago].cobrado += p.monto;
        }
      }
    }

    // Redondeos y armado final
    const anual = {};
    for (const v of VENDEDORES) {
      totales[v].invertido = redondear(totales[v].invertido);
      totales[v].cobrado = redondear(totales[v].cobrado);

      mensual[v] = mensual[v].map((m) => ({
        mes: m.mes,
        invertido: redondear(m.invertido),
        cobrado: redondear(m.cobrado),
      }));

      anual[v] = Object.keys(anualMap[v])
        .map(Number)
        .sort((a, b) => a - b)
        .map((a) => ({
          anio: a,
          invertido: redondear(anualMap[v][a].invertido),
          cobrado: redondear(anualMap[v][a].cobrado),
        }));
    }

    const general = {
      invertido: redondear(VENDEDORES.reduce((acc, v) => acc + totales[v].invertido, 0)),
      cobrado: redondear(VENDEDORES.reduce((acc, v) => acc + totales[v].cobrado, 0)),
    };

    res.json({ anio, totales, general, mensual, anual });
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
});

export default router;