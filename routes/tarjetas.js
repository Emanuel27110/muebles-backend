import express from "express";
import Venta from "../models/Venta.js";
import {
  estaSaldada,
  pagadoDe,
  redondear,
  restanteDe,
} from "../utils/cuotas.js";

const router = express.Router();

function inicioDelDia(fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Diferencia en días entre a y b (positivo si a es posterior a b)
function diasEntre(a, b) {
  return Math.round((inicioDelDia(a) - inicioDelDia(b)) / 86400000);
}

// Tarjetas de clientes: una por venta, ordenadas por próxima cuota a vencer
// Opcional: /api/tarjetas?q=juan  (filtra por nombre o sobrenombre del cliente)
router.get("/", async (req, res) => {
  try {
    const ventas = await Venta.find().populate(
      "cliente",
      "nombre sobrenombre dni direccion celular ocupacion garante"
    );
    const hoy = new Date();
    const q = (req.query.q || "").toString().trim().toLowerCase();

    let tarjetas = ventas
      .filter((v) => v.cliente)
      .map((v) => {
        const saldadas = v.cuotas.filter((c) => estaSaldada(c));
        const pendientes = v.cuotas
          .filter((c) => !estaSaldada(c))
          .sort((a, b) => a.numero - b.numero);
        const proxima = pendientes[0] || null;
        const deudaRestante = redondear(
          pendientes.reduce((acc, c) => acc + restanteDe(c), 0)
        );

        let estado = "saldada";
        let diasParaVencer = null;
        let diasVencida = 0;

        if (proxima) {
          diasParaVencer = diasEntre(proxima.fechaVencimiento, hoy);
          if (diasParaVencer < 0) {
            estado = "vencida";
            diasVencida = Math.abs(diasParaVencer);
          } else if (diasParaVencer === 0) {
            estado = "vence_hoy";
          } else {
            estado = "al_dia";
          }
        }

        return {
          ventaId: v._id,
          cliente: v.cliente,
          items: v.items,
          tipoCuota: v.tipoCuota,
          cantidadCuotas: v.cantidadCuotas,
          cuotasPagadas: saldadas.length,
          numeroCuota: proxima ? proxima.numero : null,
          montoCuota: proxima ? proxima.monto : null,
          pagadoCuota: proxima ? pagadoDe(proxima) : 0,
          restanteCuota: proxima ? restanteDe(proxima) : 0,
          fechaProximaCuota: proxima ? proxima.fechaVencimiento : null,
          diasParaVencer,
          diasVencida,
          estado,
          deudaRestante,
          precioVenta: v.precioVenta,
          vendedor: v.vendedor,
          fechaInicio: v.fechaInicio,
          createdAt: v.createdAt,
        };
      });

    if (q) {
      tarjetas = tarjetas.filter(
        (t) =>
          t.cliente.nombre.toLowerCase().includes(q) ||
          (t.cliente.sobrenombre || "").toLowerCase().includes(q)
      );
    }

    tarjetas.sort((a, b) => {
      if (a.estado === "saldada" && b.estado !== "saldada") return 1;
      if (b.estado === "saldada" && a.estado !== "saldada") return -1;
      if (a.estado === "saldada" && b.estado === "saldada") {
        return new Date(b.createdAt) - new Date(a.createdAt);
      }
      return new Date(a.fechaProximaCuota) - new Date(b.fechaProximaCuota);
    });

    res.json(tarjetas);
  } catch (error) {
    res.status(500).json({ mensaje: error.message });
  }
});

export default router;